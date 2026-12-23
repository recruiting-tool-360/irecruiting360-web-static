import type { WebContents } from 'electron'
import type { ResumeDrag, ResumeDragResult } from '../types/resumeInput'

const active = new WeakMap<WebContents, { id: string; controller: AbortController }>()

export function inputBusy(wc: WebContents): boolean {
  return active.has(wc)
}

export function cancelDrag(wc: WebContents, id: string): void {
  const operation = active.get(wc)
  if (operation?.id === id) operation.controller.abort()
}

// 只限定等待时间。已发出的 CDP 命令无法撤回，必须另行确认释放。
export async function bounded<T>(
  work: Promise<T>,
  ms: number,
  code: string,
  signal?: AbortSignal
): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  let cancel: (() => void) | undefined
  const end = Date.now() + ms
  try {
    const value = await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(code)), ms)
        cancel = () => reject(new Error('INPUT_CANCELLED'))
        signal?.addEventListener('abort', cancel, { once: true })
        if (signal?.aborted) cancel()
      })
    ])
    if (Date.now() > end) throw new Error(code)
    return value
  } finally {
    clearTimeout(timer)
    if (cancel) signal?.removeEventListener('abort', cancel)
  }
}

export async function dragResumeScrollbar(
  wc: WebContents,
  input: ResumeDrag
): Promise<ResumeDragResult> {
  const start = Date.now()
  const { operationId, steps, x, startY, endY } = input
  const deadline = Math.min(start + 5000, input.deadline)
  let stage = 'HOVER'
  let eventCount = 0
  let pressed = false
  let code: string | undefined
  const controller = new AbortController()
  const stop = (): void => controller.abort()
  const operation = { id: operationId, controller }
  const result = (error?: string): ResumeDragResult => ({
    ok: !error,
    code: error,
    stage,
    durationMs: Date.now() - start,
    eventCount,
    safe: !inputBusy(wc)
  })
  if (inputBusy(wc)) return result('INPUT_BUSY')
  if (!Number.isSafeInteger(deadline) || deadline <= start) return result('DRAG_TIMEOUT')
  if (
    ![x, startY, endY, steps].every(Number.isSafeInteger) ||
    steps < 1 ||
    steps > 12 ||
    typeof operationId !== 'string' ||
    !operationId ||
    operationId.length > 100
  )
    return result('BAD_REQUEST')
  // BOSS 网络监听持有此会话。不能因超时 detach 共享 debugger。
  if (!wc.debugger.isAttached()) return result('CDP_NOT_ATTACHED')
  active.set(wc, operation)
  wc.once('destroyed', stop)
  wc.once('did-navigate', stop)
  const unlock = (): void => {
    wc.removeListener('did-navigate', unlock)
    if (active.get(wc) === operation) active.delete(wc)
  }
  const budget = (): number => {
    if (controller.signal.aborted || wc.isDestroyed()) throw new Error('INPUT_CANCELLED')
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('DRAG_TIMEOUT')
    return remaining
  }
  const send = async (type: string, y: number): Promise<void> => {
    const ms = Math.min(3000, budget())
    if (type === 'mousePressed') pressed = true
    eventCount++
    await bounded(
      wc.debugger.sendCommand('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: pressed ? 'left' : 'none',
        buttons: pressed ? 1 : 0,
        pointerType: 'mouse',
        ...(type === 'mousePressed' ? { clickCount: 1 } : {})
      }),
      ms,
      'CDP_INPUT_TIMEOUT',
      controller.signal
    )
  }
  const pause = async (ms: number): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, Math.min(ms, budget())))
  }
  let y = startY
  try {
    await send('mouseMoved', y)
    await pause(160)
    stage = 'PRESS'
    await send('mousePressed', y)
    stage = 'MOVE'
    await pause(60)
    for (let i = 1; i <= steps; i++) {
      y = Math.round(startY + ((endY - startY) * i) / steps)
      await send('mouseMoved', y)
      if (i < steps) await pause(24)
    }
    stage = 'RELEASE'
  } catch (error) {
    const message = (error as Error).message
    code = ['INPUT_CANCELLED', 'DRAG_TIMEOUT', 'CDP_INPUT_TIMEOUT'].includes(message)
      ? message
      : 'CDP_FAILED'
  } finally {
    wc.removeListener('destroyed', stop)
    wc.removeListener('did-navigate', stop)
    if (!pressed || wc.isDestroyed()) unlock()
    else {
      // 同一 CDP 会话按序提交清理。未确认时禁止后续点击，迟到的释放只能解自己的锁。
      try {
        eventCount++
        const release = wc.debugger
          .sendCommand('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x,
            y,
            button: 'left',
            buttons: 0,
            clickCount: 1,
            pointerType: 'mouse'
          })
          .then(unlock)
        await bounded(release, 1000, 'RELEASE_TIMEOUT')
      } catch {
        code = 'RELEASE_UNCONFIRMED'
        if (inputBusy(wc)) wc.once('did-navigate', unlock)
      }
    }
  }
  if (!code && Date.now() > deadline) code = 'DRAG_TIMEOUT'
  return result(code)
}
