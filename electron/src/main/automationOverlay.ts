/**
 * 自动化遮罩（Automation Overlay）
 *
 * 在 BOSS / 智联 / 51job 等招聘站 tab 上叠加一个**半透明锁屏 view**，告诉用户：
 *   "AI 聚合搜索客户端正在执行中，请耐心等待，请勿同步操作 XXX 账号"
 *
 * 实现要点（为啥不直接在 H5 SPA 里画蒙层）：
 *   - 招聘站 tab 是 Electron 原生 WebContentsView，**不在 i 快招 SPA 的 DOM 树里**，
 *     SPA 的 z-index 蒙层根本盖不到它
 *   - 不能在 BOSS 页面里 executeJavaScript 注入 DOM 蒙层 —— BOSS 反爬会立刻识别
 *     "三方工具修改页面"，触发账号封禁（详见 docs/boss地址资料.md 反爬警告区）
 *
 * 正确做法：
 *   - 创建一个独立的 `WebContentsView`（叫 overlayView），加载一段本地 inline HTML
 *     （data:text/html;base64,...，零外部依赖）
 *   - 把它 addChildView 到 mainWindow.contentView，**在所有 tab view 之上**
 *   - setBounds 跟当前 active tab 完全对齐（标签栏下面整片）
 *   - HTML 用半透明白底 + backdrop-blur + 居中卡片，对齐 ihraisaas 的 PlatformSimulation 设计
 *   - 非覆盖页签仅隐藏；任务结束时摘除，不 destroy，后续任务复用提速
 *
 * 安全：overlay view 完全空白，不挂任何 IPC bridge，sandbox=true，
 * 即便 BOSS 想通过 window.opener 之类找它也找不到。
 */

import { BrowserWindow, WebContentsView, type WebContents } from 'electron'

/** 跟 TabManager.CHROME_HEIGHT 保持一致（壳层 = 标题栏 + 标签栏） */
const CHROME_HEIGHT = 40

export interface OverlayPayload {
  /** 主标题（默认 "AI 聚合搜索进行中"） */
  title?: string
  /** 副标题（默认通用文案，建议传入"操作 BOSS直聘 / 智联招聘"等 channel 名 highlight） */
  message?: string
  /** 渠道名（影响主题色 + 子句高亮） */
  channelName?: string
  /**
   * 只覆盖哪些 channel 的 tab。默认 ['boss', 'zhilian', 'job51', 'liepin']。
   * - active tab 的 channel 在列表里 → 显示蒙层
   * - 否则（如 active 是 home / ihr-manage） → 蒙层隐藏，用户能正常操作主页
   *
   * 设计意图：聚合搜索时只锁住"招聘站 tab"防止用户手动操作触发风控，
   * 主页 tab 是 i 快招自己的 SPA，用户在那里看搜索进度 / 操作 UI 不应被打扰。
   */
  coverChannels?: string[]
  /** 任务级 owner；任务串行执行，只用于拒绝旧任务迟到的 hide。 */
  ownerId?: string
}

export interface OverlayHidePayload {
  ownerId?: string
}

export interface OverlayResult {
  ok: boolean
  ready: boolean
  ownerId: string
  state: OverlayState
  error?: string
  ignored?: boolean
}

type OverlayState = 'IDLE' | 'PREPARING' | 'VISIBLE' | 'CLOSING'

function getChannelTheme(channelName?: string): { color: string; chip: string } {
  const c = (channelName || '').toLowerCase()
  if (c.includes('boss')) return { color: '#00D7C6', chip: '#E6FAF8' }
  if (c.includes('智联')) return { color: '#2D5AF2', chip: '#E8EEFF' }
  if (c.includes('前程') || c.includes('51')) return { color: '#FF6600', chip: '#FFEFE0' }
  if (c.includes('猎聘')) return { color: '#FFB400', chip: '#FFF7E0' }
  return { color: '#10b981', chip: '#ECFDF5' }
}

/** 渲染蒙层 HTML（return data URL） */
function buildOverlayDataUrl(payload: OverlayPayload): string {
  const { color, chip } = getChannelTheme(payload.channelName)
  const channelName = payload.channelName || ''
  const title = payload.title || 'AI 寻聘进行中'
  // ihraisaas/PlatformSimulation.tsx L329-331 副文同款，channel 高亮
  const message =
    payload.message ||
    `AI 寻聘客户端正在执行中，请耐心等待，请勿同步操作 <span class="channel">${channelName || '招聘'}</span> 账号`

  // 不依赖任何外部 CSS / JS / 字体；纯 inline 跑得动
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: 100%; width: 100%; overflow: hidden; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif;
    /* 使用稳定的半透明暗底，不再模糊底层页面；提示卡和文字在 Windows 下也保持清晰。 */
    background: rgba(15, 23, 42, 0.42);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    /* 整个 body 接管点击，让 BOSS view 完全不能被用户碰到 */
    pointer-events: auto;
    cursor: not-allowed;
    user-select: none;
    -webkit-user-select: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }
  .card {
    background: rgba(255, 255, 255, 0.98);
    padding: 24px 32px;
    border-radius: 24px;
    box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.9);
    display: flex;
    align-items: center;
    gap: 24px;
    width: min(640px, calc(100% - 32px));
    animation: pop .35s cubic-bezier(.22,.61,.36,1);
  }
  @keyframes pop {
    0%   { opacity: 0; transform: translateY(-32px) scale(.95); }
    100% { opacity: 1; transform: translateY(0)    scale(1); }
  }
  .icon {
    width: 56px;
    height: 56px;
    border-radius: 16px;
    flex-shrink: 0;
    background: ${chip};
    box-shadow: 0 12px 24px -6px ${color}40;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
  }
  .icon::before {
    content: '';
    position: absolute;
    inset: 0;
    background: rgba(255, 255, 255, 0.2);
    animation: pulse 2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 0.3; }
    50%      { opacity: 0.8; }
  }
  .spinner {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 4px solid #f5f5f5;
    border-top-color: ${color};
    animation: spin 1.1s linear infinite;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1;
  }
  .spinner::after {
    content: '';
    width: 8px;
    height: 8px;
    background: ${color};
    border-radius: 50%;
  }
  @keyframes spin { to { transform: rotate(360deg); } }

  .body { flex: 1; }
  .title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .title {
    font-size: 18px;
    font-weight: 900;
    color: #1f2937;
    letter-spacing: -0.01em;
  }
  .status-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 4px 12px;
    border-radius: 999px;
    background: #fafafa;
    border: 1px solid #f5f5f5;
    font-size: 11px;
    font-weight: 900;
    color: #6b7280;
    letter-spacing: -0.01em;
  }
  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #10b981;
    animation: pulse 1.8s ease-in-out infinite;
    box-shadow: 0 0 0 0 #10b98180;
  }
  .message {
    margin-top: 6px;
    font-size: 13px;
    font-weight: 700;
    color: ${color};
    opacity: 0.9;
    line-height: 1.5;
  }
  .message .channel {
    font-weight: 900;
    text-decoration: underline;
    text-underline-offset: 4px;
    text-decoration-thickness: 2px;
  }

</style>
</head>
<body>
  <div class="card">
    <div class="icon"><div class="spinner"></div></div>
    <div class="body">
      <div class="title-row">
        <span class="title">${escapeHtml(title)}</span>
        <span class="status-chip">
          <span class="status-dot"></span>
          <span>正在搜索: ${escapeHtml(channelName || '招聘渠道')}</span>
        </span>
      </div>
      <p class="message">${message}</p>
    </div>
  </div>
</body>
</html>`
  // base64 编码避免中文 / 特殊字符在 URL 里的转义问题
  const b64 = Buffer.from(html, 'utf8').toString('base64')
  return `data:text/html;charset=UTF-8;base64,${b64}`
}

/** 防 XSS：title / channelName 这种用户可控字段做基础转义 */
function escapeHtml(s: string): string {
  return String(s).replace(/[<>&"']/g, (c) =>
    c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c === '"' ? '&quot;' : '&#39;'
  )
}

let overlayView: WebContentsView | null = null
let overlayState: OverlayState = 'IDLE'
let overlayOwnerId = ''
let overlayGeneration = 0
let mainWinRef: BrowserWindow | null = null
let coverChannels: string[] = []
let currentActiveChannel: string | null = null
const DEFAULT_COVER_CHANNELS = ['boss', 'zhilian', 'job51', 'liepin']

/** WebContentsView 目标关闭后 webContents 可能直接变成 undefined，禁止继续解引用。 */
function getOverlayWebContents(): WebContents | null {
  if (!overlayView) return null
  try {
    const wc = (overlayView as unknown as { webContents?: WebContents }).webContents
    return wc && !wc.isDestroyed() ? wc : null
  } catch {
    return null
  }
}

/** 在主进程启动时调一次（TabManager.setMainWindow 之后） */
export function setOverlayMainWindow(win: BrowserWindow): void {
  mainWinRef = win
  win.on('resize', () => applyOverlayPresentation())
  win.on('enter-full-screen', () => applyOverlayPresentation())
  win.on('leave-full-screen', () => applyOverlayPresentation())
  win.once('closed', () => {
    if (mainWinRef !== win) return
    // 窗口关闭后 Chromium 自行回收子视图；这里只清 JS 状态，避免再次操作失效原生对象。
    mainWinRef = null
    overlayView = null
    overlayState = 'IDLE'
    overlayOwnerId = ''
    overlayGeneration += 1
    currentActiveChannel = null
    coverChannels = []
  })
}

/**
 * TabManager 在 activate(id) 时调用，只同步蒙层在当前页签的 bounds/visible。
 * 蒙层是否挂载由任务开始/结束决定，页签切换不得调整原生子视图顺序。
 */
export function setActiveChannel(channelKey: string | null): void {
  const prev = currentActiveChannel
  currentActiveChannel = channelKey ? channelKey.toLowerCase() : null
  console.log(
    `[automationOverlay] setActiveChannel: ${prev || '-'} → ${currentActiveChannel || '-'} ` +
      `(state=${overlayState}, owner=${overlayOwnerId || '-'}, cover=[${coverChannels.join(',')}])`
  )
  // 页签切换只允许调整 bounds/visible，禁止在这里增加、移除或重排 contentView 子视图。
  applyOverlayPresentation()
}

/** 当前是否有任务持有蒙层生命周期；不代表蒙层一定在 active 页签可见。 */
export function isOverlayTaskActive(): boolean {
  return overlayState === 'PREPARING' || overlayState === 'VISIBLE'
}

/**
 * 新页签首次 attach 会天然排到 contentView 末尾。只有这种拓扑变化才允许把已挂载的
 * 蒙层重新提到最上层；页签切换和页面导航不得调用。
 */
export function reassertOverlayAfterTabAttach(): void {
  if (overlayState !== 'VISIBLE' || !overlayView || !isOverlayViewAttached()) return
  try {
    const children = mainWinRef?.isDestroyed() ? [] : (mainWinRef?.contentView.children ?? [])
    if (children[children.length - 1] === overlayView) {
      applyOverlayPresentation()
      return
    }
    mainWinRef?.contentView.addChildView(overlayView)
    applyOverlayPresentation()
    console.log(
      `[automationOverlay] action=reorder reason=tab-attached owner=${overlayOwnerId || '-'} ` +
        `active=${currentActiveChannel || '-'} children=${children.length}`
    )
  } catch (e) {
    console.warn(`[automationOverlay] reorder after tab attach failed: ${(e as Error).message}`)
  }
}

function isOverlayViewAttached(): boolean {
  if (!overlayView || !mainWinRef || mainWinRef.isDestroyed()) return false
  try {
    return mainWinRef.contentView.children.includes(overlayView)
  } catch {
    return false
  }
}

function ensureOverlayView(): WebContentsView {
  if (overlayView && getOverlayWebContents()) return overlayView
  if (overlayView && !getOverlayWebContents()) {
    // 失效原生 view 不再调用 remove/setBounds，避免 Electron 宿主层断言。
    overlayView = null
    overlayState = 'IDLE'
  }
  overlayView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 不挂任何 preload；蒙层是纯展示页，无业务能力
      transparent: true
    } as Electron.WebPreferences
  })
  // 透明背景（兼容 macOS / Windows，部分 Electron 版本上 transparent webPreferences 不够）
  // setBackgroundColor 在 WebContentsView 实例上而不是 webContents 上
  try {
    ;(overlayView as unknown as { setBackgroundColor?: (c: string) => void }).setBackgroundColor?.(
      '#00000000'
    )
  } catch {
    /* ignore */
  }
  return overlayView
}

/** 把 overlay 摆到 active tab 内容区域同一位置（标签栏下面整片）。 */
function applyOverlayPresentation(): void {
  if (!overlayView || !mainWinRef || mainWinRef.isDestroyed() || !isOverlayViewAttached()) return
  if (!getOverlayWebContents()) {
    overlayState = 'IDLE'
    overlayView = null
    return
  }
  const shouldShow =
    overlayState === 'VISIBLE' &&
    !!currentActiveChannel &&
    coverChannels.includes(currentActiveChannel)
  try {
    if (shouldShow) {
      const bounds = mainWinRef.getContentBounds()
      overlayView.setBounds({
        x: 0,
        y: CHROME_HEIGHT,
        width: bounds.width,
        height: Math.max(0, bounds.height - CHROME_HEIGHT)
      })
      overlayView.setVisible(true)
    } else {
      overlayView.setBounds({ x: 0, y: 0, width: 0, height: 0 })
      overlayView.setVisible(false)
    }
  } catch (e) {
    console.warn(`[automationOverlay] update presentation failed: ${(e as Error).message}`)
  }
}

function normalizeCoverChannels(channels?: string[]): string[] {
  return (channels && channels.length > 0 ? channels : DEFAULT_COVER_CHANNELS).map((c) =>
    c.toLowerCase()
  )
}

function makeResult(
  ok: boolean,
  ready: boolean,
  state: OverlayState,
  extra: Pick<OverlayResult, 'error' | 'ignored'> = {}
): OverlayResult {
  return { ok, ready, ownerId: overlayOwnerId, state, ...extra }
}

function attachOverlayOnce(view: WebContentsView, generation: number): boolean {
  if (!mainWinRef || mainWinRef.isDestroyed()) return false
  if (isOverlayViewAttached()) return true
  try {
    mainWinRef.contentView.addChildView(view)
    const childCount = mainWinRef.contentView.children.length
    console.log(
      `[automationOverlay] state=VISIBLE action=attach generation=${generation} ` +
        `owner=${overlayOwnerId || '-'} active=${currentActiveChannel || '-'} children=${childCount}`
    )
    return isOverlayViewAttached()
  } catch (e) {
    console.warn(
      `[automationOverlay] addChildView failed generation=${generation}: ${(e as Error).message}`
    )
    return false
  }
}

function detachOverlayOnce(reason: string): boolean {
  const view = overlayView
  if (!view || !mainWinRef || mainWinRef.isDestroyed() || !isOverlayViewAttached()) return true
  try {
    mainWinRef.contentView.removeChildView(view)
    const childCount = mainWinRef.contentView.children.length
    console.log(
      `[automationOverlay] state=IDLE action=detach reason=${reason} owner=${overlayOwnerId || '-'} ` +
        `active=${currentActiveChannel || '-'} children=${childCount}`
    )
    return true
  } catch (e) {
    console.warn(
      `[automationOverlay] removeChildView failed reason=${reason}: ${(e as Error).message}`
    )
    return false
  }
}

/**
 * 业务侧"我开始一个会锁住招聘站 tab 的流程了，请挂蒙层"。
 *
 * 实际**显示**与否还要看 `currentActiveChannel ∈ coverChannels`：
 *   - active 是招聘站 tab → 立刻挂上覆盖 view
 *   - active 是主页 / 其它 tab → 先不显示，等用户切到招聘站 tab 时才覆盖
 *
 * 这样的好处：用户在主页操作 i 快招 SPA 时不会被打扰，但只要他切到 BOSS tab
 * 想去手动操作就立刻看到 "Read-Only" 蒙层，被阻止。
 */
export async function showOverlay(payload: OverlayPayload = {}): Promise<OverlayResult> {
  if (!mainWinRef || mainWinRef.isDestroyed()) {
    console.warn('[automationOverlay] showOverlay called before setOverlayMainWindow')
    return { ok: false, ready: false, ownerId: '', state: 'IDLE', error: 'MAIN_WINDOW_NOT_READY' }
  }
  const generation = ++overlayGeneration
  overlayState = 'PREPARING'
  overlayOwnerId = payload.ownerId?.trim() || `overlay-${generation}`
  coverChannels = normalizeCoverChannels(payload.coverChannels)

  const view = ensureOverlayView()
  const url = buildOverlayDataUrl(payload)
  const wc = getOverlayWebContents()
  console.log(
    `[automationOverlay] state=PREPARING generation=${generation} owner=${overlayOwnerId} ` +
      `channelName=${payload.channelName || '-'} cover=[${coverChannels.join(',')}] ` +
      `active=${currentActiveChannel || '-'} attached=${isOverlayViewAttached()}`
  )
  if (!wc) {
    overlayState = 'IDLE'
    return makeResult(false, false, overlayState, { error: 'OVERLAY_VIEW_NOT_READY' })
  }

  try {
    // 本地 data URL 加载完成前不挂载，也不允许 RPA 继续。
    await wc.loadURL(url)
    if (generation !== overlayGeneration || overlayState !== 'PREPARING') {
      return makeResult(false, false, overlayState, { ignored: true })
    }
    overlayState = 'VISIBLE'
    if (!attachOverlayOnce(view, generation)) {
      overlayState = 'CLOSING'
      detachOverlayOnce('attach-failed')
      overlayState = 'IDLE'
      return makeResult(false, false, overlayState, { error: 'OVERLAY_ATTACH_FAILED' })
    }
    applyOverlayPresentation()
    console.log(
      `[automationOverlay] state=VISIBLE generation=${generation} owner=${overlayOwnerId} ` +
        `active=${currentActiveChannel || '-'} children=${mainWinRef.contentView.children.length}`
    )
    return makeResult(true, true, overlayState)
  } catch (e) {
    if (generation !== overlayGeneration || overlayState !== 'PREPARING') {
      return makeResult(false, false, overlayState, { ignored: true })
    }
    const error = (e as Error)?.message || String(e)
    console.warn(`[automationOverlay] load failed generation=${generation}: ${error}`)
    overlayState = 'CLOSING'
    detachOverlayOnce('load-failed')
    overlayState = 'IDLE'
    return makeResult(false, false, overlayState, { error })
  }
}

/**
 * 业务侧"流程结束/出错了，关蒙层"。view 不销毁，下次 showOverlay 复用。
 */
export function hideOverlay(payload: OverlayHidePayload = {}): OverlayResult {
  const requestedOwner = payload.ownerId?.trim() || ''
  if (requestedOwner && overlayOwnerId && requestedOwner !== overlayOwnerId) {
    console.warn(
      `[automationOverlay] ignored stale hide requestedOwner=${requestedOwner} currentOwner=${overlayOwnerId}`
    )
    return makeResult(true, overlayState === 'VISIBLE', overlayState, { ignored: true })
  }
  if (overlayState === 'IDLE' && !isOverlayViewAttached()) {
    return makeResult(true, false, overlayState)
  }

  overlayGeneration += 1
  overlayState = 'CLOSING'
  const removed = detachOverlayOnce('task-ended')
  overlayState = 'IDLE'
  overlayOwnerId = ''
  console.log(`[automationOverlay] state=IDLE action=hide success=${removed}`)
  return makeResult(removed, false, overlayState, removed ? {} : { error: 'OVERLAY_DETACH_FAILED' })
}

/** 业务侧用：true 表示当前任务持有蒙层生命周期，但不代表当前页签可见。 */
export function isOverlayVisible(): boolean {
  return isOverlayTaskActive()
}
