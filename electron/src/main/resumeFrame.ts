import { bounded } from './resumeInput'

/**
 * 后台 WebContentsView 不能用 capturePage：
 * Electron 38 在 macOS 上会通过 IncrementCapturerCount 短暂改变 view 的可见性，
 * 把被遮挡的 BOSS view 提升到壳层上方一帧，表现为 i快招顶部 tab 栏闪成 BOSS header。
 *
 * beginFrameSubscription 通过目标 RenderWidgetHost 的 FrameSinkVideoCapturer 取帧，
 * 不参与父窗口的 view 合成，也不会改变可见 view 栈。它返回完整 webContents viewport，
 * 再按 captureTab 的 CSS 像素 rect 裁剪。高 DPI 下主进程 NativeImage.crop 对帧坐标的
 * 解释不稳定，rawFrame 模式会返回完整帧，由渲染端按实际 PNG 尺寸裁切。
 * 其他兄弟 WebContentsView 不会进入图片。
 */
export interface CaptureViewport {
  width: number
  height: number
  devicePixelRatio: number
}

async function readCaptureViewport(wc: Electron.WebContents): Promise<CaptureViewport> {
  const viewport = await wc.executeJavaScript(
    `(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio
    }))()`,
    false
  )
  const width = Number(viewport?.width)
  const height = Number(viewport?.height)
  const devicePixelRatio = Number(viewport?.devicePixelRatio)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    throw new Error('FRAME_VIEWPORT_UNAVAILABLE')
  }
  return {
    width,
    height,
    devicePixelRatio: Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1
  }
}

const subscribedPages = new WeakSet<Electron.WebContents>()

export async function captureBackgroundTabFrame(
  wc: Electron.WebContents,
  rect?: Electron.Rectangle,
  rawFrame = false,
  repaint = false,
  deadline = Date.now() + 4000,
  stats = { emptyFrameCount: 0 }
): Promise<{ image: Electron.NativeImage; viewport: CaptureViewport }> {
  const remaining = (): number => {
    const ms = Math.min(2000, deadline - Date.now())
    if (ms <= 0) throw new Error('FRAME_SUBSCRIPTION_TIMEOUT')
    return ms
  }
  const viewportBudget = remaining()
  const viewport = await bounded(readCaptureViewport(wc), viewportBudget, 'FRAME_VIEWPORT_TIMEOUT')
  if (wc.isDestroyed()) throw new Error('WEB_CONTENTS_DESTROYED')
  if (subscribedPages.has(wc)) throw new Error('FRAME_SUBSCRIPTION_BUSY')
  const frameBudget = remaining()
  const frameEnd = Date.now() + frameBudget
  subscribedPages.add(wc)
  return new Promise((resolve, reject) => {
    let settled = false
    let subscribed = false
    let timeout: NodeJS.Timeout | null = null

    const cleanup = (): void => {
      if (timeout) {
        clearTimeout(timeout)
        timeout = null
      }
      subscribedPages.delete(wc)
      wc.removeListener('destroyed', onDestroyed)
      wc.removeListener('did-navigate', onNavigated)
      if (subscribed) {
        subscribed = false
        if (!wc.isDestroyed()) {
          try {
            wc.endFrameSubscription()
          } catch {
            /* renderer may already be gone */
          }
        }
      }
    }
    const finish = (error: Error | null, image?: Electron.NativeImage): void => {
      if (settled) return
      settled = true
      cleanup()
      if (error) reject(error)
      else resolve({ image: image as Electron.NativeImage, viewport })
    }
    const onDestroyed = (): void => finish(new Error('WEB_CONTENTS_DESTROYED'))

    const onNavigated = (): void => finish(new Error('FRAME_NAVIGATED'))
    wc.once('did-navigate', onNavigated)
    wc.once('destroyed', onDestroyed)
    try {
      subscribed = true
      wc.beginFrameSubscription(false, (image) => {
        if (settled) return
        if (image.isEmpty()) {
          stats.emptyFrameCount++
          return
        }
        if (Date.now() > frameEnd) return finish(new Error('FRAME_SUBSCRIPTION_TIMEOUT'))
        try {
          finish(null, rect && !rawFrame ? image.crop(rect) : image)
        } catch (e) {
          finish(new Error(`FRAME_CROP_FAILED: ${(e as Error)?.message || String(e)}`))
        }
      })
      if (!settled) {
        timeout = setTimeout(() => {
          finish(new Error('FRAME_SUBSCRIPTION_TIMEOUT'))
        }, frameBudget)
        if (repaint) wc.invalidate()
      }
    } catch (e) {
      finish(new Error(`FRAME_SUBSCRIPTION_FAILED: ${(e as Error)?.message || String(e)}`))
    }
  })
}
