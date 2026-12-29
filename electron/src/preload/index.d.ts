import type { ReplyClickGuard } from '../types/replyClick'
import type { ResumeDrag, ResumeDragResult } from '../types/resumeInput'
import type { RuntimeLogFilter } from '../../../shared/runtimeLog.mjs'
import { ElectronAPI } from '@electron-toolkit/preload'

export interface UniversalRequestArgs {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: unknown
  credentials?: string
  tabUrl?: string
}

export interface UniversalRequestResult {
  success: boolean
  data?: unknown
  status?: number
  message?: string
}

export interface CapturedHeaders {
  url: string
  headersData: Record<string, string>
}

export interface CapturedCookies {
  url: string
  cookieData: string
}

export interface RecruitBridge {
  openSiteWindow(
    channel: string,
    url: string,
    opts?: { bossMode?: 'main' | 'detail'; background?: boolean }
  ): Promise<{ success: boolean; message?: string; tabId?: string }>

  getCapturedHeaders(storageKey: string): Promise<CapturedHeaders | null>

  getCapturedCookies(storageKey: string): Promise<CapturedCookies | null>

  universalRequest(req: UniversalRequestArgs): Promise<UniversalRequestResult>

  /**
   * 监听某渠道登录态可能发生变化的事件（header 抓到 / 站点窗口加载完成）
   * @returns 取消订阅函数
   */
  onChannelStatusChanged(
    callback: (data: { channel: string; reason: 'headers' | 'site-window' }) => void
  ): () => void
}

/**
 * BOSS 常驻登录态监视 bridge（main 进程 bossLoginWatcher.ts）。
 * 常驻隐藏窗口加载 BOSS「我的职位列表」页，只用导航 URL 判定登录态。
 * 快照采集仅由设置页手动触发，不通过本 bridge 自动启动。
 */
export interface BossWatcherBridge {
  /** 启动常驻监视（幂等） */
  start(): Promise<{ ok: boolean }>
  /** 停止常驻监视 */
  stop(): Promise<{ ok: boolean }>
  /**
   * 监听 BOSS 登录态变化（失效→已登录 / 已登录→失效）
   * @returns 取消订阅函数
   */
  onLoginStatus(callback: (data: { login: boolean; reason?: string }) => void): () => void
}

/** 客户端窗口级事件（区别于网页 window 事件） */
export interface AppWindowBridge {
  /** 监听客户端主窗口获得焦点（app 回到前台）。返回取消订阅函数 */
  onFocus(callback: () => void): () => void
}

/** 客户端正常退出前的 SPA 会话关闭握手。 */
export interface AppLifecycleBridge {
  syncTaskActive(active: boolean): void
  onPowerTransition(callback: (signal: 'suspend' | 'resume') => void): () => void
  onBeforeQuit(callback: (data: { requestId: string }) => void): () => void
  beforeQuitDone(requestId: string): void
}

/** Vue 根组件完成挂载后通知主进程，供主页白屏自愈逻辑判断启动成功。 */
export interface ClientRecoveryBridge {
  markHomeReady(): void
}

export interface DeepLinkPayload {
  action: string
  version: number
  payload: Record<string, unknown>
  rawUrl: string
}

export interface StoredLauncherData {
  /** 上次 deep link 写入的 i 人事 manage URL */
  ihrManageUrl?: string
  /** 上次 deep link payload 的完整副本（含 ssoConfig / sysConfig 等业务字段） */
  lastInitPayload?: Record<string, unknown>
  /** 写入时间戳 */
  savedAt?: number
  /** 写入来源（'deep-link' / 'setManageUrl' 等） */
  source?: string
}

export interface HandoverBridge {
  getPendingPayload(): Promise<DeepLinkPayload | null>
  onDeepLink(callback: (data: DeepLinkPayload) => void): () => void
  /** 跨次启动持久化的 launcher 数据，业务侧用作冷启动兜底 */
  getStoredLauncherData(): Promise<StoredLauncherData>
  clearStoredLauncherData(): Promise<boolean>
}

export interface TabState {
  id: string
  pinned: boolean
  role: 'home' | 'boss-main' | 'boss-detail' | 'site'
  closable: boolean
  channel?: string
  title: string
  url: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  active: boolean
  /** 业务侧动态锁定（不可关 + X 按钮隐藏），跟 home pinned 区分。详见 main 进程 TabManager. */
  locked: boolean
}

export interface TabsBridge {
  list(): Promise<TabState[]>
  create(opts: {
    url: string
    channel?: string
    title?: string
    bossMode?: 'main' | 'detail'
  }): Promise<string | null>
  activate(id: string): Promise<boolean>
  close(id: string): Promise<boolean>
  setLocked(opts: { id: string; locked: boolean }): Promise<boolean>
  reorder(orderedIds: string[]): Promise<boolean>
  goBack(id: string): Promise<void>
  goForward(id: string): Promise<void>
  reload(id: string): Promise<void>
  loadUrl(id: string, url: string): Promise<void>
  onState(callback: (state: TabState[]) => void): () => void
}

export interface IhrApiResult<T = unknown> {
  success: boolean
  code?: number | string
  message?: string
  data?: T
  httpStatus?: number
  /** 'AUTH_EXPIRED' 表示招聘授权失效，需要终止任务并重新授权 */
  errorCode?: 'NOT_LOGGED_IN' | 'AUTH_EXPIRED' | 'NETWORK' | 'PARSE' | 'OTHER'
}

export interface IhrManageAuthStatus {
  /** IHR_MANAGE_URL 是否已配（false 表示走 mock 模式，无需登录） */
  enabled: boolean
  hasCookies: boolean
  cookieCount: number
  manageUrl: string
  /** noauth 接口鉴权所需的 accessToken 状态（docs/07-ihr-client-usage.md） */
  hasAccessToken: boolean
  accessTokenExpired: boolean
  /** token 剩余有效时间（ms）；0 表示无 token 或已过期 */
  accessTokenRemainMs: number
}

export interface IhrAccessTokenStatus {
  hasToken: boolean
  /** ms 时间戳；0 表示无 token */
  expireAt: number
  /** 剩余有效时间（ms）；0 表示无 token 或已过期 */
  remainMs: number
  expired: boolean
  /** 每次 accessToken 变化递增，用于忽略旧 token 的迟到失败事件 */
  tokenGeneration: number
}

export interface IhrAuthExpiredEvent {
  tokenGeneration: number
  code?: number | string
  message: string
  httpStatus?: number
  sourcePath: string
  occurredAt: number
}

export interface CandidateFileInfo {
  fileName?: string
  contentType?: string
  fileUrl?: string
  fileSize?: string | number
}

export interface IhrBridge {
  getApplicationPosition(): Promise<IhrApiResult>
  /** 是否有 i 快招使用权限（GET client/noauth/hasAuthority，无入参） */
  hasAuthority(): Promise<IhrApiResult>
  getSharedCandidateResume(): Promise<IhrApiResult>
  sharedCandidateResumeInit(): Promise<IhrApiResult>
  batchGetPositionDetailByIds(ids: string[]): Promise<IhrApiResult>
  assignPositions(req: Record<string, unknown>): Promise<IhrApiResult>
  addPools(req: Record<string, unknown>): Promise<IhrApiResult>
  uploadFile(arg: {
    arrayBuffer: ArrayBuffer
    name: string
    mime?: string
    centralUpload?: boolean
  }): Promise<IhrApiResult>
  /** 根据简历 fileId 查询原始文件信息（fileUrl 可能为 PDF 或图片） */
  getCandidateFileInfo(fileId: string): Promise<IhrApiResult<CandidateFileInfo>>
  /** 检查 manage partition 是否已登录 + accessToken 状态 */
  checkManageAuth(): Promise<IhrManageAuthStatus>
  /** 单独查询 accessToken 状态（不查 cookie） */
  getAccessTokenStatus(): Promise<IhrAccessTokenStatus>
  /** 招聘授权在实际请求中被拒绝时触发；同一 tokenGeneration 只通知一次 */
  onAuthExpired(callback: (event: IhrAuthExpiredEvent) => void): () => void
  /**
   * 引导用户登录 i 人事 manage 系统。
   * @param opts.useSystemBrowser true → shell.openExternal 走系统浏览器
   *                              false / undefined → 主窗口新开 tab
   * @param opts.loginPath 拼到 manageUrl 后面的登录路径，默认 '/'
   */
  openManageLoginTab(opts?: { useSystemBrowser?: boolean; loginPath?: string }): Promise<{
    ok: boolean
    manageUrl: string
    message?: string
    via?: 'systemBrowser' | 'clientTab'
  }>
}

/**
 * 浏览器 → 客户端 SPA 数据通道
 *
 * 来源：浏览器侧 POST http://127.0.0.1:53531/__ikuaizhao/dispatch
 *      → probe server 透传到 home tab webContents
 *      → preload 把它整理成 on/onAny 订阅 API
 *
 * 业务侧只关心 type，主进程层不参与 type/payload 校验，新增 type 不需要客户端发版。
 */
export interface BrowserBridgeMessage {
  v: 1
  type: string
  payload?: unknown
  requestId?: string
}

export interface BrowserBridge {
  /**
   * 订阅指定 type 的浏览器消息
   * @returns 取消订阅函数
   */
  on(
    type: string,
    callback: (payload: unknown, ctx: { type: string; requestId?: string; v: 1 }) => void
  ): () => void
  /**
   * 订阅所有 type 的兜底监听（debug / logger 用，业务一般用 on(type, cb)）
   * @returns 取消订阅函数
   */
  onAny(callback: (data: BrowserBridgeMessage) => void): () => void
}

/**
 * Automation：隐藏 view 抓接口
 *
 * 在 main 进程起 show:false 的 BrowserWindow，加载 pageUrl，
 * 用 CDP 监听匹配的接口 response body。窗口对用户完全不可见，
 * 拿到第一条匹配的响应（或超时）后自动销毁。
 */
export interface HiddenCaptureRequest {
  /** 要加载的页面 URL（接口由该页面自然触发） */
  pageUrl: string
  /** session partition，与对应招聘 tab 共用以继承登录态，如 'persist:ihr360-boss' */
  partition: string
  /** 抓取规则 */
  capture: {
    /** URL 包含的子串 */
    urlIncludes?: string
    /** URL 正则（字符串形式，main 进程 new RegExp(p)） */
    urlPattern?: string
    /** HTTP 方法过滤；不传 = 任意 */
    method?: string
    /** 命中第一条立即返回（默认 true） */
    matchFirst?: boolean
  }
  /** 单次任务超时 ms，默认 15000 */
  timeoutMs?: number
  /** 覆盖默认桌面 Chrome UA */
  userAgent?: string
  /** 额外请求头（追加到所有出站请求） */
  extraHeaders?: Record<string, string>
}

export interface HiddenCaptured {
  url: string
  method: string
  status: number
  /** 尝试 JSON.parse 后的 body；失败时为 null */
  bodyJson: unknown | null
  /** 文本 body（base64 已解码） */
  bodyText: string | null
  /** body 字节数（解码后） */
  bodyBytes: number
  responseHeaders: Record<string, string>
  durationMs: number
}

export interface HiddenCaptureResult {
  ok: boolean
  data?: HiddenCaptured
  error?: {
    code:
      | 'TIMEOUT'
      | 'PAGE_LOAD_FAILED'
      | 'CDP_ATTACH_FAILED'
      | 'CDP_ERROR'
      | 'GET_BODY_FAILED'
      | 'BAD_REQUEST'
      | 'CANCELLED'
    message: string
  }
  logs?: string[]
}

export interface TabFetchRequest {
  /** 招聘站渠道：'boss' / 'zhilian' / 'job51' / ... */
  channel: string
  /** tab 加载的页面 URL（决定 Referer / 同源） */
  pageUrl: string
  /** tab 加载完成后要在 tab 上下文里 fetch 的接口 URL */
  apiUrl: string
  method?: string
  headers?: Record<string, string>
  body?: string
  /** 抓完是否保留 tab，默认 false 抓完关 */
  keepTab?: boolean
  /** 是否让 tab 出现在 TabBar 并 activate（默认 false：hidden 模式，用户无感知） */
  visible?: boolean
  navTimeoutMs?: number
  fetchTimeoutMs?: number
}

export interface TabFetchData {
  status: number
  url: string
  bodyText: string
  bodyJson: unknown | null
  bodyBytes: number
  durationMs: number
  finalPageUrl: string
}

export interface TabFetchResult {
  ok: boolean
  data?: TabFetchData
  error?: {
    code:
      | 'BAD_REQUEST'
      | 'NAV_TIMEOUT'
      | 'NAV_FAILED'
      | 'FETCH_FAILED'
      | 'FETCH_TIMEOUT'
      | 'TAB_NOT_FOUND'
      | 'UNEXPECTED'
    message: string
  }
  logs?: string[]
}

/* ===== Playwright runScript（docs/automation-protocol.md §4.5/§4.6） ===== */

export interface RunScriptRequest {
  tabId: string
  scriptCode: string
  ctx?: unknown
  timeoutMs?: number
  /**
   * 期望 tab 已加载到的 host（如 'zhipin.com'）。runner 会 poll 等待 webContents URL
   * 命中后再连 CDP，解决 openOrActivate 后 loadURL 异步未完成的竞态。
   */
  expectedHost?: string
}

export interface RunScriptResult {
  ok: boolean
  data?: unknown
  error?: {
    code:
      | 'BAD_REQUEST'
      | 'TAB_NOT_FOUND'
      | 'PAGE_NOT_FOUND'
      | 'CDP_CONNECT_FAILED'
      | 'TIMEOUT'
      | 'CANCELLED'
      | 'SCRIPT_ERROR'
    message: string
    name?: string
    stack?: string
    scriptCode?: string
  }
  elapsedMs: number
  logs: string[]
}

export interface ActiveTabInfo {
  tabId: string | null
  url: string
  channel: string | null
}

export interface AutomationBridge {
  captureFromHiddenView(req: HiddenCaptureRequest): Promise<HiddenCaptureResult>
  captureViaNewTab(req: TabFetchRequest): Promise<TabFetchResult>

  /** 在已有 tab 内执行 Playwright 脚本（runScript 通用入口） */
  runScript(req: RunScriptRequest): Promise<RunScriptResult>

  /** 当前激活 tab 信息（先拿 tabId 再 runScript） */
  getActiveTab(): Promise<ActiveTabInfo>

  /** 打开或激活某个招聘站 tab，返回 tabId */
  openOrActivate(opts: {
    channel: string
    url: string
    hidden?: boolean
    /** true → 后台模式：tab 栏显示 + 真实渲染但不抢焦点（active 仍停在 home） */
    background?: boolean
  }): Promise<{ tabId: string }>

  /** 取消所有在跑的脚本 */
  cancelAll(): Promise<{ cancelled: number }>

  /**
   * 蒙层：聚合搜索 / 自动化期间锁住所有招聘站 tab，提示"客户端执行中，请勿操作"。
   * 详见 main 进程 automationOverlay.ts。
   */
  showOverlay(payload?: {
    title?: string
    message?: string
    channelName?: string
    coverChannels?: string[]
    ownerId?: string
  }): Promise<{
    ok: boolean
    ready: boolean
    ownerId: string
    state: 'IDLE' | 'PREPARING' | 'VISIBLE' | 'CLOSING'
    error?: string
    ignored?: boolean
  }>
  hideOverlay(payload?: { ownerId?: string }): Promise<{
    ok: boolean
    ready: boolean
    ownerId: string
    state: 'IDLE' | 'PREPARING' | 'VISIBLE' | 'CLOSING'
    error?: string
    ignored?: boolean
  }>
  isOverlayVisible(): Promise<boolean>

  /**
   * CDP Input dispatchMouseEvent —— 在指定 tab 上模拟用户点击。
   * 同进程 CDP（webContents.debugger），无 --remote-debugging-port、无端口暴露，
   * `isTrusted=true` 跟用户真实点击无差别。
   *
   * 详见 main 进程 cdpInputDispatcher.ts。
   */
  clickOnTab(opts: {
    tabId: string
    selector: string
    pressHoldMs?: number
    requireVisible?: boolean
    hoverSelector?: string
    hoverWaitMs?: number
    strictHitTest?: boolean
    replyGuard?: ReplyClickGuard
  }): Promise<{
    ok: boolean
    data?: {
      x: number
      y: number
      width: number
      height: number
      foundIn: string
      elapsedMs: number
    }
    error?: { code: string; message: string }
    logs: string[]
  }>

  /** 仅向 BOSS 固定回复输入框写入受控文本。 */
  typeBossReplyMessage(opts: { tabId: string; text: string }): Promise<{
    ok: boolean
    data?: {
      selector: string
      textLength: number
      inputMode?: 'hybridHumanize'
      retryCount?: number
      asciiKeyEventCount?: number
      unicodeInsertCount?: number
      correctionCount?: number
      elapsedMs: number
    }
    error?: { code: string; message: string }
    logs: string[]
  }>

  /** 通过 Chromium 原生输入链发送鼠标移动和滚轮事件。 */
  mouseWheel(opts: {
    tabId: string
    x: number
    y: number
    deltaX?: number
    deltaY: number
  }): Promise<{
    ok: boolean
    data?: {
      x: number
      y: number
      deltaX: number
      deltaY: number
      eventCount: number
    }
    error?: { code: string; message: string }
  }>

  /** 搜索简历专用，按同页操作编号取消拖动。 */
  resumeDrag(opts: ResumeDrag): Promise<ResumeDragResult>
  cancelResumeDrag(tabId: string, id: string): Promise<void>
  /** 长截图使用的受限 CDP 通道（输入事件）。 */
  sendCdp(opts: {
    tabId: string
    method: 'Input.dispatchMouseEvent' | 'Page.captureScreenshot'
    params?: Record<string, unknown>
  }): Promise<{
    ok: boolean
    result?: unknown
    error?: { code: string; message: string }
  }>

  /**
   * 在 tab 的 page 上下文跑任意 JS（webContents.executeJavaScript），不连 CDP。
   * 详见 main 进程 IPC handler `automation:evalOnTab` 头注释。
   */
  evalOnTab(opts: { tabId: string; code: string; awaitPromise?: boolean }): Promise<{
    ok: boolean
    result?: unknown
    error?: { code: string; message: string }
  }>

  /**
   * 截取指定 tab 的可见区域（PNG base64）。
   * rect 为 CSS 像素，省略时截整个可见页面；详见 main 进程 `automation:captureTab`。
   * captureMode 可显式锁定截图模式；省略时根据 tab 是否活跃自动选择。
   * frameSubscription 可传 rawFrame=true 返回完整帧，由渲染端按 sourceViewport 裁切。
   */
  captureTab(opts: {
    tabId: string
    rect?: { x: number; y: number; width: number; height: number }
    captureMode?: 'capturePage' | 'frameSubscription'
    repaint?: boolean
    restoreViewport?: boolean
    deadline?: number
    rawFrame?: boolean
  }): Promise<{
    ok: boolean
    data?: {
      base64: string
      width: number
      height: number
      bytes: number
      foundRect: { x: number; y: number; width: number; height: number } | null
      captureMode: 'capturePage' | 'frameSubscription'
      emptyFrameCount?: number
      mainDurationMs?: number
      mainBase64Ms?: number
      tabActive?: boolean
      windowMinimized?: boolean
      rawFrame: boolean
      sourceViewport: {
        width: number
        height: number
        devicePixelRatio: number
      } | null
    }
    error?: {
      code: string
      message: string
      emptyFrameCount?: number
      mainDurationMs?: number
      tabActive?: boolean
      windowMinimized?: boolean
    }
  }>
}

/**
 * siteNetwork：长驻 CDP 抓包查询（替代 Playwright page.waitForResponse 路径）。
 * 招聘站 tab 一打开 main 进程就 attach 了 debugger，命中 SITE_CAPTURE_MATCHERS
 * 的接口响应进环形缓冲。
 */
export interface SiteNetworkCapturedResponse {
  receivedAt: number
  url: string
  method: string
  status: number
  /** 已尝试 JSON.parse 的 body；非 JSON 时 null */
  bodyJson: unknown | null
  /** 解码后的文本 body；非 utf8 时 null */
  bodyText: string | null
  bodyBytes: number
}

export type SiteNetworkWaitResult =
  | { ok: true; data: SiteNetworkCapturedResponse }
  | { ok: false; code: string; message: string }

export interface SiteNetworkCacheEntry {
  url: string
  receivedAt: number
  status: number
  bodyBytes: number
}

export interface SiteNetworkBridge {
  /** 等下一条匹配的响应；先扫缓存命中即返回，没命中挂等到 timeoutMs */
  waitForResponse(opts: {
    siteKey: string
    /** 指定后按完整路径和查询参数值匹配 */
    query?: Record<string, string>
    urlPattern: string
    timeoutMs?: number
    /** 仅接受 receivedAt > sinceTs 的响应（一般传 tab 打开前 Date.now()） */
    sinceTs?: number
  }): Promise<SiteNetworkWaitResult>

  /** 立刻取桶里最新一条匹配（不等） */
  getLatest(opts: { siteKey: string; urlPattern: string }): Promise<SiteNetworkWaitResult>

  /** 清空某个 siteKey 的缓存 */
  clearCache(siteKey: string): Promise<{ ok: boolean }>

  /** 调试：列出当前缓存 */
  listCache(siteKey: string): Promise<SiteNetworkCacheEntry[]>
}

export interface IKuaiZhaoNative {
  runtimeLog?: {
    readonly supportsJobBatch?: boolean
    readonly supportsJobListResponses?: boolean
    saveBlankAttachment?(input: { taskId: string; taskChannelId: string; run: number; attempt: number; base64: string }): Promise<void>
    record(event: Record<string, unknown>): Promise<void>
    export(filter: RuntimeLogFilter): Promise<number | null>
  }
  mode: 'electron'
  version: string
  platform: NodeJS.Platform
  arch: string
}

/**
 * 自动更新 bridge（基于 electron-updater）
 * 详见 main 进程 setupAutoUpdater（electron/src/main/autoUpdater.ts）
 */
export interface AppUpdaterStatus {
  phase:
    | 'idle'
    | 'checking'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'unsignedFallback'
  currentVersion: string
  newVersion: string | null
  releaseDate?: string | null
  releaseNotes?: string | null
  progress: {
    percent: number
    transferred: number
    total: number
    bytesPerSecond: number
  } | null
  error: string | null
  /** 当前可用更新的完整下载 URL（拼好 base + filename）；签名失败 fallback 用。 */
  downloadUrl: string | null
}

export interface AppUpdaterCheckResult {
  /** 是否有可用更新（server 版本号高于本地 app.getVersion()） */
  hasUpdate: boolean
  /** 当前客户端版本（app.getVersion()） */
  currentVersion: string
  /** 可用的新版本号（hasUpdate=true 时存在） */
  newVersion?: string
  releaseDate?: string
  releaseNotes?: string
  /** check 过程中的错误信息（网络失败 / latest.yml 404 等） */
  error?: string
}

export interface AppUpdaterBridge {
  /** ★ 获取客户端版本号（立即返回，不发网络请求）。 */
  getCurrentVersion(): Promise<string>
  /** ★ 主动检查更新（语义清晰版本，新代码推荐用这个）。返回 hasUpdate + newVersion 等。 */
  checkUpdate(): Promise<AppUpdaterCheckResult>
  /** [兼容] 旧 check 接口。新代码请用 checkUpdate。 */
  check(): Promise<{
    ok: boolean
    version?: string
    currentVersion?: string
    available?: boolean
    message?: string
  }>
  /** 主动下载（autoDownload=false 时使用） */
  download(): Promise<{ ok: boolean; message?: string }>
  /**
   * 立刻退出 + 安装（已 update-downloaded 状态下调用）。
   * dev 模式 fallback 到 app.quit()，返回 { ok:true, devMode:true, message:'...' }。
   */
  quitAndInstall(): Promise<{ ok: boolean; devMode?: boolean; message?: string }>
  /**
   * fallback：在系统浏览器打开安装包下载链接。
   * 用于签名校验失败 / nosign 测试包等无法自动安装的场景。
   */
  openDownloadInBrowser(): Promise<{ ok: boolean; url?: string; message?: string }>
  /**
   * 一次性拉当前状态（解决 renderer 晚于首次 update-available 事件 mount 错过事件的问题）。
   * UpdateModal / LeftMenu mount 时建议调一次 hydrate。
   */
  getStatus(): Promise<AppUpdaterStatus>
  /**
   * 订阅自动更新事件，返回 unsubscribe 函数。
   * - checking: 开始检查
   * - available: 检测到新版本（payload: { version, releaseDate, releaseNotes, downloadUrl }）
   * - not-available: 已是最新（payload: { version }）
   * - progress: 下载进度（payload: { percent, transferred, total, bytesPerSecond }）
   * - downloaded: 下载完成（payload: { version }）
   * - error: 错误（payload: { message }）
   * - unsigned-fallback: 签名校验失败 → 触发"浏览器下载"fallback
   *   （payload: { message, downloadUrl, version }）
   */
  on(
    event:
      | 'checking'
      | 'available'
      | 'not-available'
      | 'progress'
      | 'downloaded'
      | 'error'
      | 'unsigned-fallback',
    cb: (payload: unknown) => void
  ): () => void
}

export interface RuntimeConfigValues {
  /** true 时把 BOSS 已查看候选人纳入任务；默认 false，即跳过已读候选人。 */
  includeViewedCandidates: boolean
}

/**
 * 仅当前 Electron 进程有效的运行时配置。
 * 不持久化，应用退出后恢复默认值。set/reset 仅允许在 QA2 客户端或非打包开发模式执行。
 */
export interface RuntimeConfigBridge {
  get(): RuntimeConfigValues
  get<K extends keyof RuntimeConfigValues>(key: K): RuntimeConfigValues[K]
  /** 仅 QA2 客户端或非打包开发模式可用；线上 release 会抛错。 */
  set<K extends keyof RuntimeConfigValues>(
    key: K,
    value: RuntimeConfigValues[K]
  ): RuntimeConfigValues
  /** 仅 QA2 客户端或非打包开发模式可用；线上 release 会抛错。 */
  reset(): RuntimeConfigValues
  /** 仅 QA2 客户端或非打包开发模式可用；线上 release 会抛错。 */
  reset<K extends keyof RuntimeConfigValues>(key: K): RuntimeConfigValues
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      recruitBridge: RecruitBridge
      bossWatcher: BossWatcherBridge
      appWindow: AppWindowBridge
      appLifecycle: AppLifecycleBridge
      clientRecovery: ClientRecoveryBridge
      handover: HandoverBridge
      tabs: TabsBridge
      ihrBridge: IhrBridge
      browserBridge: BrowserBridge
      automation: AutomationBridge
      siteNetwork: SiteNetworkBridge
      appUpdater: AppUpdaterBridge
      runtimeConfig: RuntimeConfigBridge
    }
    /** 主页 DevTools 控制台可直接调用的运行时配置入口。 */
    ikuaizhaoConfig: RuntimeConfigBridge
    __IKUAIZHAO_NATIVE__?: IKuaiZhaoNative
  }
}
