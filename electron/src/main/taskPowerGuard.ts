import {
  app,
  ipcMain,
  powerMonitor,
  powerSaveBlocker,
  type BrowserWindow,
  type WebContents
} from 'electron'
import { captureRuntimeTask, recordRuntimeEvent } from './runtimeLog'

const SAMPLE_MS = 10_000
const STALE_MS = 90_000

export function registerTaskPowerGuard(
  getHome: () => WebContents | null,
  homeUrl: () => string,
  getWindow: () => BrowserWindow | null,
  getBossThrottling: () => boolean | undefined
): void {
  let owner: WebContents | null = null
  let previous: boolean | undefined
  let blocker: number | undefined
  let timer: NodeJS.Timeout | undefined
  let lastSignal = 0
  let lastSample = 0
  let suspended = false

  function log(phase: string, mainLagMs?: number): void {
    try {
      const win = getWindow()
      const home = owner
      recordRuntimeEvent({
        ...captureRuntimeTask(),
        group: 'client',
        step: 'power.guard',
        phase,
        onBattery: powerMonitor.isOnBatteryPower(),
        blockerActive: blocker !== undefined && powerSaveBlocker.isStarted(blocker),
        homeThrottled: home && !home.isDestroyed() ? home.getBackgroundThrottling() : undefined,
        bossThrottled: getBossThrottling(),
        windowVisible: win && !win.isDestroyed() && win.isVisible(),
        windowFocused: win && !win.isDestroyed() && win.isFocused(),
        windowMinimized: win && !win.isDestroyed() && win.isMinimized(),
        mainLagMs,
        signalAgeMs: Math.max(0, Date.now() - lastSignal)
      })
    } catch {
      // 诊断不能影响任务或资源释放。
    }
  }

  function detach(): void {
    release('DETACHED')
  }

  function release(phase: string): void {
    if (!owner) return
    clearInterval(timer)
    owner.off('destroyed', detach)
    owner.off('render-process-gone', detach)
    owner.off('did-navigate', detach)
    try {
      if (previous !== undefined && !owner.isDestroyed()) owner.setBackgroundThrottling(previous)
    } catch {
      log('RESTORE_FAILED')
    }
    try {
      if (blocker !== undefined) powerSaveBlocker.stop(blocker)
    } catch {
      log('STOP_FAILED')
    }
    blocker = undefined
    previous = undefined
    log(phase)
    owner = null
  }

  function sample(): void {
    const now = Date.now()
    const lag = Math.max(0, now - lastSample - SAMPLE_MS)
    lastSample = now
    log('CHECK', lag)
    if (now - lastSignal >= STALE_MS) release('STALE')
  }

  ipcMain.on('app:task-active', (event, active: unknown) => {
    const home = getHome()
    const frame = event.senderFrame
    if (
      !home ||
      home.isDestroyed() ||
      home !== event.sender ||
      !frame ||
      frame !== home.mainFrame ||
      typeof active !== 'boolean' ||
      suspended
    )
      return
    try {
      if (new URL(frame.url).origin !== new URL(homeUrl()).origin) return
    } catch {
      return
    }
    if (owner && owner !== home) release('REPLACED')
    if (!active) return release('END')
    lastSignal = Date.now()
    if (owner) return
    owner = home
    home.once('destroyed', detach)
    home.once('render-process-gone', detach)
    home.once('did-navigate', detach)
    lastSample = lastSignal
    timer = setInterval(sample, SAMPLE_MS)
    try {
      blocker = powerSaveBlocker.start('prevent-app-suspension')
    } catch {
      log('BLOCKER_FAILED')
    }
    try {
      previous = home.getBackgroundThrottling()
      if (previous) home.setBackgroundThrottling(false)
    } catch {
      log('THROTTLE_FAILED')
    }
    log('START')
  })
  powerMonitor.on('suspend', () => {
    suspended = true
    release('SUSPEND')
  })
  powerMonitor.on('resume', () => {
    suspended = false
  })
  app.on('before-quit', () => release('QUIT'))
}
