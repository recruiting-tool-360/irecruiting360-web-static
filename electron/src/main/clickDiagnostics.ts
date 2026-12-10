import type { WebContents } from 'electron'
import { domTags, type TaskContext } from '../../../shared/runtimeLog.mjs'
import { recordRuntimeEvent } from './runtimeLog'

// 此函数序列化到隔离世界执行，不能引用模块变量。
function observePoint(x: number, y: number): Promise<{ actualTag: string; domChange: string }> {
  let doc = document
  let hit = doc.elementFromPoint(x, y)
  while (hit instanceof doc.defaultView!.HTMLIFrameElement) {
    const child = hit.contentDocument
    if (!child) break
    const rect = hit.getBoundingClientRect()
    x -= rect.left + hit.clientLeft
    y -= rect.top + hit.clientTop
    doc = child
    hit = doc.elementFromPoint(x, y)
  }
  return new Promise((resolve) => {
    let tag = 'UNKNOWN'
    let observer: MutationObserver | undefined
    const finish = (domChange: string): void => {
      clearTimeout(timer)
      doc.removeEventListener('click', clicked, true)
      observer?.disconnect()
      resolve({ actualTag: tag, domChange })
    }
    const clicked = (event: MouseEvent): void => {
      if (!event.isTrusted || Math.abs(event.clientX - x) > 2 || Math.abs(event.clientY - y) > 2)
        return
      doc.removeEventListener('click', clicked, true)
      const target = event.composedPath()[0] as Element | undefined
      tag = target?.tagName || 'OTHER'
      observer = new MutationObserver(() => finish('CHANGED'))
      observer.observe(doc, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true
      })
      clearTimeout(timer)
      timer = setTimeout(() => finish('UNCHANGED'), 500)
    }
    let timer = setTimeout(() => finish('UNKNOWN'), 1200)
    doc.addEventListener('click', clicked, true)
  })
}

let sequence = 0
export function safeTag(value?: string): string {
  if (!value) return 'UNKNOWN'
  const tag = value.toUpperCase()
  return domTags.has(tag) ? tag : 'OTHER'
}

export function nextClickId(): number {
  return ++sequence
}

export function observeRelease(
  wc: WebContents,
  x: number,
  y: number,
  clickId: number,
  context: TaskContext
): void {
  // 同一 renderer 消息序列中先注册监听，再发送 mouseReleased；不等待观测窗口。
  void wc
    .executeJavaScriptInIsolatedWorld(1001, [
      {
        code: `(${observePoint.toString()})(${Number(x)},${Number(y)})`
      }
    ])
    .then((result) => {
      recordRuntimeEvent({
        ...context,
        group: 'boss',
        step: 'dom.click',
        phase: 'OBSERVED',
        clickId,
        actualTag: safeTag(result?.actualTag),
        domChange: result?.domChange
      })
    })
    .catch(() => {
      recordRuntimeEvent({
        ...context,
        group: 'boss',
        step: 'dom.click',
        phase: 'OBSERVED',
        clickId,
        actualTag: 'UNKNOWN',
        domChange: 'UNKNOWN'
      })
    })
}
