import {
  createTaskContext,
  jobExportLines,
  sanitizeEvent,
  type RuntimeLogFilter
} from '../../../shared/runtimeLog.mjs'
import { app, dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { appendFile, mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join, resolve, sep } from 'node:path'
import { tabManager } from './TabManager'

const DAY = 86400000
const CHUNK = 5 * 1024 * 1024
const dir = (): string => join(app.getPath('logs'), 'runtime')
const tasks = createTaskContext()
export const captureRuntimeTask = (): Readonly<{ taskId?: string; taskChannelId?: string }> =>
  tasks.capture()
let dropped = 0
let sequence = 0
let queued = 0
let writes = Promise.resolve()
let segment = ''
let segmentSize = 0

async function files(): Promise<string[]> {
  await mkdir(dir(), { recursive: true, mode: 0o700 })
  return (await readdir(dir())).filter((name) => /^\d{13}\.jsonl$/.test(name)).sort()
}

async function rotate(now: number): Promise<void> {
  const names = await files()
  let total = 0
  for (const name of names.reverse()) {
    const path = join(dir(), name)
    const size = (await stat(path)).size
    if (Number(name.slice(0, 13)) < now - 7 * DAY || total + size > 19 * CHUNK) await rm(path)
    else total += size
  }
  segment = String(now) + '.jsonl'
  segmentSize = 0
}

export function recordRuntimeEvent(input: Record<string, unknown>): void {
  const event = sanitizeEvent(input, !app.isPackaged)
  if (!event) return
  tasks.update(event)
  if (queued >= 1024) {
    dropped++
    return
  }
  const now = Date.now()
  queued++
  writes = writes
    .then(async () => {
      const row = {
        time: new Date(now).toISOString(),
        sequence: ++sequence,
        version: app.getVersion(),
        ...event
      }
      const lost = dropped
      let line = JSON.stringify(row) + '\n'
      if (lost) {
        line +=
          JSON.stringify({
            time: new Date().toISOString(),
            sequence: ++sequence,
            version: row.version,
            group: 'client',
            step: 'log.dropped',
            phase: 'RECOVERED',
            droppedCount: lost
          }) + '\n'
      }
      if (
        !segment ||
        segmentSize + line.length > CHUNK ||
        Math.floor(now / DAY) !== Math.floor(Number(segment.slice(0, 13)) / DAY)
      )
        await rotate(now)
      await appendFile(join(dir(), segment), line, { mode: 0o600 })
      segmentSize += Buffer.byteLength(line)
      dropped -= lost
    })
    .catch(() => {
      dropped++
      segment = ''
    })
    .finally(() => {
      queued--
    })
}

export function registerRuntimeLog(
  homeUrl: () => string,
  getWindow: () => BrowserWindow | null | undefined,
  allowDiagnosticImages: boolean
): void {
  app.on('web-contents-created', (_event, contents) => {
    const clearHomeTask = (): void => {
      if (contents === tabManager.getHomeWebContents()) tasks.clear()
    }
    function surface(): 'client' | 'boss' | undefined {
      if (contents === tabManager.getHomeWebContents()) return 'client'
      if (/^https:\/\/(?:[a-z0-9-]+\.)*zhipin\.com\//i.test(contents.getURL())) return 'boss'
      return undefined
    }
    contents.on('render-process-gone', (_event, details) => {
      const group = surface()
      if (group && details.reason !== 'clean-exit')
        recordRuntimeEvent({
          ...captureRuntimeTask(),
          group,
          step: 'renderer.exit',
          phase: 'FAILED',
          reason: details.reason.toUpperCase().replace(/-/g, '_'),
          exitCode: details.exitCode
        })
      clearHomeTask()
    })
    contents.on('unresponsive', () => {
      const group = surface()
      if (group)
        recordRuntimeEvent({
          ...captureRuntimeTask(),
          group,
          step: 'renderer.unresponsive',
          phase: 'FAILED'
        })
    })
    contents.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
      const group = surface()
      if (group && mainFrame && code !== -3)
        recordRuntimeEvent({
          ...captureRuntimeTask(),
          group,
          step: 'navigation.load',
          phase: 'FAILED',
          netError: code
        })
    })
    contents.on('did-navigate', clearHomeTask)
  })
  function trusted(event: IpcMainInvokeEvent): boolean {
    const frame = event.senderFrame
    return (
      !!frame &&
      event.sender === tabManager.getHomeWebContents() &&
      frame === event.sender.mainFrame &&
      new URL(frame.url).origin === new URL(homeUrl()).origin
    )
  }
  if (allowDiagnosticImages) {
    ipcMain.handle('runtimeLog:saveBlankAttachment', async (event, input) => {
      if (!trusted(event)) throw new Error('无权保存附件诊断图')
      const { taskId, taskChannelId, run, attempt, base64 } = input
      if (![taskId, taskChannelId].every(v => typeof v === 'string' && /^\d{1,20}$/.test(v)) ||
          !Number.isSafeInteger(run) || ![1, 2].includes(attempt) ||
          typeof base64 !== 'string' || base64.length > 32 * 1024 * 1024)
        throw new Error('附件诊断参数无效')
      const image = Buffer.from(base64, 'base64')
      if (image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('需要 PNG 图片')
      const directory = join(app.getPath('downloads'), 'i快招附件诊断')
      await mkdir(directory, { recursive: true, mode: 0o700 })
      await writeFile(join(directory, `${taskId}-${taskChannelId}-${run}-${attempt}.png`), image, {
        flag: 'wx', mode: 0o600
      })
    })
  }
  ipcMain.handle('runtimeLog:record', (event, input) => {
    if (trusted(event) && input && typeof input === 'object') recordRuntimeEvent(input)
  })
  ipcMain.handle('runtimeLog:export', async (event, filter: RuntimeLogFilter) => {
    if (!trusted(event)) throw new Error('无权导出运行日志')
    const { start, end, taskId } = filter || {}
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start ||
      typeof taskId !== 'string' ||
      !/^\d{0,20}$/.test(taskId)
    )
      throw new Error('导出条件无效')
    const extra = jobExportLines(filter, app.getVersion())
    const parent = getWindow()
    if (!parent || parent.isDestroyed()) throw new Error('客户端窗口不可用')
    const choice = await dialog.showSaveDialog(parent, {
      ...(extra.length && {
        title: '导出日志（含未脱敏职位和完整权益链接）'
      }),
      defaultPath: extra.length
        ? `i快招运行日志-完整-${filter.jobBatch?.collectionId}.jsonl`
        : 'i快招运行日志.jsonl',
      filters: [{ name: 'JSONL', extensions: ['jsonl'] }]
    })
    if (choice.canceled || !choice.filePath) return null
    if (resolve(choice.filePath).startsWith(resolve(dir()) + sep)) throw new Error('请选择其他目录')
    if (!trusted(event)) throw new Error('无权导出运行日志')
    await writes
    const temporary = choice.filePath + '.' + randomUUID() + '.tmp'
    const output = await open(temporary, 'wx', 0o600)
    let count = 0
    try {
      for (const name of await files()) {
        const lines = (await readFile(join(dir(), name), 'utf8')).split('\n')
        const selected = lines.filter((line) => {
          if (!line) return false
          try {
            const row = JSON.parse(line)
            const time = Date.parse(row.time)
            return time >= start && time < end && (!taskId || row.taskId === taskId)
          } catch {
            return false
          }
        })
        if (selected.length) await output.writeFile(selected.join('\n') + '\n')
        count += selected.length
      }
      if (extra.length) {
        await output.writeFile(extra.join(''))
        count += extra.length
      }
      await output.close()
      await rename(temporary, choice.filePath)
    } catch (error) {
      await output.close()
      await rm(temporary, { force: true })
      throw error
    }
    return count
  })
  recordRuntimeEvent({ group: 'client', step: 'lifecycle', phase: 'START' })
}
