import { app, shell, BrowserWindow, ipcMain, Menu, nativeImage } from 'electron'
import path, { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import icon128 from '../../resources/icons/128x128.png?asset'
import iconIco from '../../resources/icons/128x128.png?asset'
import { registerBossRestrictionLog } from './bossRestrictionLog'
import { registerSystemPower } from './systemPower'
import { recordRuntimeEvent, registerRuntimeLog } from './runtimeLog'
import { tabManager, pickChannelForUrl } from './TabManager'
import {
  registerRecruitBridgeIpc,
  setupSiteSessions,
  hydrateLoggedInSites,
  setHomeWebContentsForBridge
} from './recruitBridge'
import {
  registerIhrBridgeIpc,
  setManageUrl,
  setAccessToken,
  syncCookiesFromLauncher
} from './ihrBridge'
import { registerHiddenViewIpc } from './hiddenViewRunner'
import { registerTabFetcherIpc } from './tabFetcher'
import { registerAutomationRunnerIpc } from './automation/runner'
import { setupAutoUpdater } from './autoUpdater'
import {
  waitForResponse as siteNetworkWait,
  getLatest as siteNetworkGetLatest,
  clearCache as siteNetworkClearCache,
  listCache as siteNetworkListCache
} from './siteNetworkCapture'
import {
  setOverlayMainWindow,
  showOverlay,
  hideOverlay,
  isOverlayVisible,
  type OverlayHidePayload,
  type OverlayPayload
} from './automationOverlay'
import { dispatchClick as cdpDispatchClick, dispatchBossReplyText } from './cdpInputDispatcher'
import {
  startBossLoginWatcher,
  stopBossLoginWatcher,
  setHomeWebContentsForBossWatcher
} from './bossLoginWatcher'
import {
  applyPendingHomePartitionRecovery,
  disposeClientRecoveryMonitor,
  monitorHomeWebContents,
  registerClientRecoveryIpc
} from './clientRecovery'

/**
 * ⚠️⚠️⚠️ 不要开 `--remote-debugging-port`！
 *
 * 历史教训（2026-05-18）：
 *   - 开了 9223 → BOSS 探测固定端口，触发反爬 → web 端账号被封 24h
 *   - 改成 0（随机端口） → BOSS 仍能通过其它指纹（navigator.webdriver / Runtime.evaluate
 *     痕迹 / DevTools attach 信号等）判断 Chromium 处于 debug 模式 → 同样封 24h
 *
 * 一旦开了这个 switch，Chromium 就**在内部留下"被远程调试"的痕迹**，BOSS 风控的
 * JS 探测就能识别。即使我们不连 Playwright、端口随机，痕迹也存在。
 *
 * → **彻底关掉**这个 switch，让 Electron 跟普通用户 Chrome 一样不暴露 debug 入口。
 * → 代价：playwright-core 的 `chromium.connectOverCDP()` 失效，runScript 接口完全不能用。
 * → 后续如果要做 BOSS 自动化，**只能用 `webContents.executeJavaScript`**（参考
 *    tabFetcher.ts / bossJobListAutoFetch.js，已经验证过 BOSS 检测不到），
 *    而不是 Playwright 方案。
 *
 * 如果以后要做"非招聘站"的自动化（不会被风控的内部页面 / 调试用），可以加 env
 * `ENABLE_REMOTE_DEBUG=1` 时再打开。生产 / 招聘站场景**永远关闭**。
 */
if (process.env.ENABLE_REMOTE_DEBUG === '1') {
  console.warn(
    '[main] ⚠️ ENABLE_REMOTE_DEBUG=1，打开 Chromium 远程调试端口。BOSS / 智联 / 51job / 猎聘 等反爬站点会识别并封号，仅用于内部调试！'
  )
  app.commandLine.appendSwitch('remote-debugging-port', '0')
}

/**
 * ⚠️ 不要给 `--remote-allow-origins` 设白名单！
 *
 * 一旦显式设了（哪怕 'http://localhost'），Chromium 改成 strict 模式：
 *   - 必须有 Origin header 且在白名单内才允许
 *   - playwright-core 用 Node.js `ws` 客户端连 CDP，**不发 Origin header**
 *   - → playwright-core 自己也被拦，`chromium.connectOverCDP()` 永远等不到 WS 握手
 *
 * Chromium 默认行为（不设 switch）：
 *   - 没 Origin header → 允许（playwright-core 这种 cli 工具走这条）
 *   - 有 Origin 且不是 localhost → 拒绝（BOSS / 智联等页面 JS 探测走这条）
 *     并打 ERROR 日志：
 *       "Rejected an incoming WebSocket connection from the https://www.zhipin.com origin"
 *
 * 这个 reject 是好事（防反爬），但 BOSS 拿到的是"连接失败"信号，依然能反推
 * "页面跑在被远程调试的 Chromium 里"，触发风控。短期接受这条日志，
 * 专注业务行为伪装；长期可考虑 `--remote-debugging-port=0` 随机端口 +
 * 通过 CDP devtools page list API 拿到真实端口给 playwright（避开端口探测）。
 */
import {
  loadStoredLauncherData,
  persistDeepLinkPayload,
  clearStoredLauncherData
} from './util/launcherStore'
import { parseDeepLink, isPayloadFresh, type ParsedDeepLink } from './util/deepLinkCodec'
import { startProbeServer, setHomeWebContentsForProbe } from './probeServer'
import { sanitizeLogUrl, summarizeErrorForLog } from './util/logRedaction'

/**
 * 远端 SPA 部署地址。
 *   - release 包（productName="i快招"）        → https://login.ihire365.com  生产
 *   - QA2 包  （productName="i快招 QA2"）      → https://test.ihire365.com   测试
 *
 * 通过 process.execPath（可执行文件完整路径）反查 productName 区分。
 *
 * ⚠️ 为啥不用 app.getName()：electron/package.json 的 name 字段写的是 "electron"
 *   （dev 阶段刻意保持不动避免 userData 漂移），且没在里面写 productName（只在 electron-builder.yml）。
 *   app.getName() 优先读 package.json 的 productName 字段，没有就 fallback name → 返回 "electron"。
 *   所以无法用 app.getName() 区分 QA2 vs release，只能从打包后的 .app 路径反推。
 *
 *   process.execPath 在打包后形如：
 *     /Applications/i快招 QA2.app/Contents/MacOS/i快招 QA2
 *     /Applications/i快招.app/Contents/MacOS/i快招
 *   含 "QA2" 就是 QA2 包。
 */
const PROD_TARGET_URL_RELEASE = 'https://login.ihire365.com'
const PROD_TARGET_URL_QA2 = 'https://test.ihire365.com'

/** 是否运行在 QA2 打包版本里（用 execPath 路径反查 productName） */
function isQa2Build(): boolean {
  try {
    const execPath = process.execPath || ''
    if (/qa2/i.test(execPath)) return true
    const appPath = app.getAppPath() || ''
    if (/qa2/i.test(appPath)) return true
  } catch {
    /* silent */
  }
  return false
}

const DEEP_LINK_PROTOCOL = 'ikuaizhao'

/**
 * 主窗口（"壳层"）的标题。
 * 自绘标题栏后系统标题不再可见，但保留以便 macOS 任务管理器 / Win 任务栏 hover 提示
 *
 * ⚠️ 关于"为什么 dev 模式下系统弹窗仍然显示 Electron"：
 *   - macOS LaunchServices 在 deep link 唤起时弹的对话框、dock 图标的应用名，
 *     都是基于 .app bundle 的 Info.plist 的 CFBundleName 决定的；dev 模式下跑的是
 *     node_modules/electron/dist/Electron.app，里面写的就是 "Electron"。
 *   - 打包后 electron-builder 会用 yml 里的 productName（i快招）写新的 Info.plist，
 *     系统弹窗 / dock 自动变成 "要打开 i快招 吗？" 和 "i快招" 图标。
 *   - 不要在 dev 模式 app.setName('i快招')！这会改 userData 路径，
 *     导致所有 partition cookie 失效（用户重新登录所有招聘站）。
 */
const WINDOW_TITLE = 'i快招 - 智能招聘助手'

/**
 * 主页 tab 加载哪个地址：
 *   1. dev 模式 + DEV_TARGET_URL env 优先（dev:el:local 用，指向本地 quasar dev）
 *   2. 按 app.getName()（= electron-builder.yml 的 productName）区分发版渠道：
 *        - "i快招"     → release  → https://login.ihire365.com
 *        - "i快招 QA2" → qa2      → https://test.ihire365.com
 *   3. 兜底 → release 域名
 *
 * 这样 QA2 客户端启动后自动加载 test 环境的 SPA，跟它的 ClientLauncher / 自动更新地址
 * （ikuaizhao-qa2/ 桶）保持环境一致。
 */
function resolveTargetUrl(): string {
  if (is.dev && process.env.DEV_TARGET_URL) {
    return process.env.DEV_TARGET_URL
  }
  if (isQa2Build()) {
    return PROD_TARGET_URL_QA2
  }
  return PROD_TARGET_URL_RELEASE
}

/**
 * 把 baseUrl 拼上 path，处理结尾斜杠
 */
function joinPath(baseUrl: string, p: string): string {
  const base = baseUrl.replace(/\/$/, '')
  const path = p.startsWith('/') ? p : '/' + p
  return base + path
}

/**
 * deep link action → SPA 路由路径的映射（让客户端启动后命中正确页面）
 *
 * 设计原则：
 *   - 客户端冷启动时用户尚未登录，所有 intent 都必须先经过 /sso-login 完成 SSO
 *   - SSO 成功后 SPA `router.push('/')` 进主页
 *   - 主页 / 业务模块从 sessionStorage('ikuaizhao:initPayload') 取 payload，
 *     根据 payload.intent 字段（或 payload.action）分发到具体业务（导入简历 / 打开聊天 / ...）
 *
 * 因此本函数当前仅区分"已知 vs 未知"——已知 action 一律走 /sso-login，
 * 未知 action 返回 null（main/index.ts 走默认主页加载逻辑）。
 */
const KNOWN_ACTIONS = new Set(['sso', 'open-chat', 'import-resume'])

function pathForAction(action: string): string | null {
  if (KNOWN_ACTIONS.has(action)) {
    return '/sso-login'
  }
  return null
}

let mainWindow: BrowserWindow | null = null

const CLIENT_CLOSE_WAIT_MS = 1500
let clientCloseCompletedWebContentsId: number | null = null
let clientCloseWait: Promise<void> | null = null
let quitRequestedByApp = false
let pendingClientCloseRequest: {
  requestId: string
  timer: NodeJS.Timeout
  finish: () => void
} | null = null

function resetClientLifecycleCloseState(): void {
  clientCloseCompletedWebContentsId = null
  clientCloseWait = null
  quitRequestedByApp = false
}

function finishClientCloseRequest(): void {
  const pending = pendingClientCloseRequest
  if (!pending) return
  pendingClientCloseRequest = null
  clearTimeout(pending.timer)
  pending.finish()
}

function requestClientLifecycleClose(): Promise<void> {
  const home = tabManager.getHomeWebContents()
  if (!home || home.isDestroyed()) return Promise.resolve()
  if (clientCloseCompletedWebContentsId === home.id) return Promise.resolve()
  if (clientCloseWait) return clientCloseWait

  const homeWebContentsId = home.id
  const requestId = `ai-recruit-close-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  clientCloseWait = new Promise<void>((resolve) => {
    const finish = (): void => resolve()
    const timer = setTimeout(() => {
      console.warn(
        `[AI寻聘会话] 客户端退出关闭心跳等待超时，homeWebContentsId=${homeWebContentsId}`
      )
      finishClientCloseRequest()
    }, CLIENT_CLOSE_WAIT_MS)
    pendingClientCloseRequest = { requestId, timer, finish }
    try {
      home.send('app:before-quit', { requestId })
    } catch (error) {
      console.warn(
        '[AI寻聘会话] 发送客户端退出握手失败:',
        summarizeErrorForLog(error)
      )
      finishClientCloseRequest()
    }
  }).finally(() => {
    clientCloseCompletedWebContentsId = homeWebContentsId
    clientCloseWait = null
  })
  return clientCloseWait
}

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
interface CaptureViewport {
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

async function captureBackgroundTabFrame(
  wc: Electron.WebContents,
  rect?: Electron.Rectangle,
  rawFrame = false
): Promise<{ image: Electron.NativeImage; viewport: CaptureViewport }> {
  const viewport = await readCaptureViewport(wc)
  return new Promise((resolve, reject) => {
    let settled = false
    let subscribed = false
    let timeout: NodeJS.Timeout | null = null

    const cleanup = (): void => {
      if (timeout) {
        clearTimeout(timeout)
        timeout = null
      }
      wc.removeListener('destroyed', onDestroyed)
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

    wc.once('destroyed', onDestroyed)
    try {
      subscribed = true
      wc.beginFrameSubscription(false, (image) => {
        if (settled || image.isEmpty()) return
        try {
          finish(null, rect && !rawFrame ? image.crop(rect) : image)
        } catch (e) {
          finish(new Error(`FRAME_CROP_FAILED: ${(e as Error)?.message || String(e)}`))
        }
      })
      if (!settled) {
        timeout = setTimeout(() => {
          finish(new Error('FRAME_SUBSCRIPTION_TIMEOUT'))
        }, 2000)
      }
    } catch (e) {
      finish(new Error(`FRAME_SUBSCRIPTION_FAILED: ${(e as Error)?.message || String(e)}`))
    }
  })
}

// =============== Deep Link 处理 ===============

/**
 * 主进程缓存的"待消费 deep link"。
 * - 冷启动时被 deep link 唤起（macOS 走 open-url 事件、Windows/Linux 走 process.argv），
 *   主页 tab 还没就绪 → 缓存到这里，渲染端 ready 后调 handover:getPending 取。
 * - 已运行中收到新 deep link → 立即推送 'app:deep-link' 事件给主页 tab。
 */
let pendingDeepLink: ParsedDeepLink | null = null

function rememberPendingDeepLink(parsed: ParsedDeepLink): void {
  if (!isPayloadFresh(parsed.payload)) {
    console.warn('[main] deep link payload expired, dropping:', parsed.action)
    return
  }
  pendingDeepLink = parsed
  console.log('[main] pending deep link queued:', parsed.action, 'v=' + parsed.version)
}

/**
 * 解析并处理一条 deep link URL（不区分冷启动/运行中）
 *
 * 关键：根据 action 强制把【主页 tab】 navigate 到对应 SPA 路由（不是壳层主窗口！），
 * 这样 SSOLogin.vue onMounted 时能通过 handover.getPendingPayload 取到 payload 接管业务。
 */
function handleDeepLink(url: string): void {
  const parsed = parseDeepLink(url)
  if (!parsed) {
    console.warn('[main] handleDeepLink: failed to parse url:', sanitizeLogUrl(url))
    return
  }
  console.log('[main] deep link received:', parsed.action, 'v=' + parsed.version)

  // 把 launcher 探测到的 i 人事父页 origin 透传给 ihrBridge
  // 让"加入人才库/分配职位"等业务请求走对应环境（qa2 / vip / 私有部署 manage 域）
  const ihrManageUrl = (parsed.payload as { ihrManageUrl?: unknown })?.ihrManageUrl
  if (typeof ihrManageUrl === 'string' && ihrManageUrl) {
    setManageUrl(ihrManageUrl)
  }

  // 把 launcher 调 client/launch 拿到的 accessToken 注入 ihrBridge
  // 所有 /candidate/AiManager/client/noauth/** 业务调用都会自动拼 ?accessToken=...
  // 详见 docs/07-ihr-client-usage.md
  const accessToken = (parsed.payload as { accessToken?: unknown })?.accessToken
  if (typeof accessToken === 'string' && accessToken) {
    const accessTokenExpireAt = (parsed.payload as { accessTokenExpireAt?: unknown })
      ?.accessTokenExpireAt
    setAccessToken(
      accessToken,
      typeof accessTokenExpireAt === 'string' || typeof accessTokenExpireAt === 'number'
        ? accessTokenExpireAt
        : null
    )
  }

  // 把 launcher 拿到的 manage cookie 字符串写入 partition（兜底，仅用于非 noauth 接口）
  // （前提：i 人事 manage 父页的非 HttpOnly cookie 通过 postMessage 推给了 launcher）
  const manageCookies = (parsed.payload as { manageCookies?: unknown })?.manageCookies
  if (typeof manageCookies === 'string' && manageCookies) {
    void syncCookiesFromLauncher(manageCookies).then((res) => {
      console.log(`[main] syncCookiesFromLauncher: ok=${res.ok} written=${res.written}`)
    })
  }

  // 把整个 deep link payload 持久化到磁盘
  // 下次用户直接启动客户端（不走 deep link）时，业务侧可通过 launcher:getStoredPayload IPC 兜底拿数据
  try {
    persistDeepLinkPayload(parsed.payload as Record<string, unknown>)
  } catch (e) {
    console.warn('[main] persist launcher payload failed:', summarizeErrorForLog(e))
  }

  rememberPendingDeepLink(parsed)

  if (!mainWindow || mainWindow.isDestroyed()) {
    // 主窗口还没创建（冷启动）：payload 已缓存，等 createMainWindow → createHomeTab 时根据
    // pendingDeepLink 决定加载 /sso-login，SSOLogin.vue onMounted 会主动调 getPending 取走
    return
  }

  const homeTabId = tabManager.getHomeTabId()
  const homeWc = tabManager.getHomeWebContents()
  if (!homeTabId || !homeWc || homeWc.isDestroyed()) return

  // 切到主页 tab
  tabManager.activate(homeTabId)

  // 根据 action 决定 navigate 还是只发事件给主页 tab 的渲染端
  //
  // ★ 时序策略（2026-05-29 修正）：
  //   - 当前已在目标 path（典型：在 /sso-login）→ 直接推送事件，SSOLogin onDeepLink 监听器响应；
  //     SSOLogin 已 mount，能即时消费 → 安全清 pendingDeepLink。
  //   - 当前**不在** SSO 页面（已完成 SSO 进入主业务页面，或未登录停在主页）→
  //     **不再 navigate 整页**（避免清空已登录用户的业务状态），只把 deep link 推给 renderer，
  //     由 MainLayout 的全局 deep link handler 判定：
  //       已登录同一用户 → 静默刷新职位列表（不跳页）
  //       未登录 / 不同用户 → router.replace('/sso-login') 整页重走 SSO
  //     ⚠️ 这里**不能清 pendingDeepLink**：未登录场景 MainLayout 会路由到 /sso-login，
  //        但那时 app:deep-link 事件已经发完（只有 MainLayout 监听器收到），SSOLogin 还没 mount，
  //        必须靠 pendingDeepLink 让 SSOLogin onMounted 时 getPendingPayload 兜底拿到 payload。
  //        （首次登录 bug：之前这里清了 → SSOLogin 拿不到 payload → generateToken 不触发 → 登录失败）
  //        同用户静默刷新场景 MainLayout 会主动 drain 掉 pendingDeepLink，避免后续残留误消费。
  const path = pathForAction(parsed.action)
  if (path) {
    const currentUrl = homeWc.getURL()
    const onTargetPath = currentUrl.includes(path)
    homeWc.send('app:deep-link', parsed)
    if (onTargetPath) {
      // 已在 SSO 页面 → SSOLogin onDeepLink 即时消费，可清
      pendingDeepLink = null
    }
    // else：在业务页面 → 保留 pendingDeepLink 作为 SSOLogin 路由过去后的兜底
  } else {
    homeWc.send('app:deep-link', parsed)
    pendingDeepLink = null
  }

  // 仅在窗口被最小化 / 隐藏时才恢复显示并聚焦。
  // 窗口已经可见（哪怕被其它程序盖在后面）时**不再** show/focus —— 否则用户在客户端内
  // （或嵌在客户端里的 i人事 manage 页）触发任务时，内嵌 launcher 会发 ikuaizhao:// deep link，
  // 经 open-url / second-instance 又回到这里，导致每执行一次任务就把整个窗口弹到最前，
  // 打断用户在浏览器或其它程序里的操作。
  // （冷启动场景 mainWindow 尚未创建，前面已 return，窗口由 createMainWindow / ready-to-show 正常显示。）
  const needRaise = mainWindow.isMinimized() || !mainWindow.isVisible()
  if (needRaise) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()

    // ★ 来回唤起客户端后主页 tab 偶发黑屏（WebContentsView 不重绘）→ 重新聚焦主页 tab 触发重绘，
    //   等价于用户手动点一下「i快招」主页 tab。仅在刚把窗口恢复/显示出来时才需要做（立刻 +
    //   下一帧各一次，覆盖「show 还没真正出画就 focus」的竞态），focusHomeTab 幂等，重复调用无副作用。
    //   窗口本来就可见时不做，避免无谓的 wc.focus() 把窗口抢到前台。
    const refocusHome = (): void => {
      try {
        tabManager.focusHomeTab()
      } catch (e) {
        console.warn('[main] focusHomeTab failed:', summarizeErrorForLog(e))
      }
    }
    refocusHome()
    setTimeout(refocusHome, 80)
  }
}

/**
 * 协议注册：让操作系统知道 ikuaizhao:// 由本应用处理
 *
 * ⚠️ 关于 dev 模式：
 *   `electron-vite dev` 跑的是 node_modules/electron/dist/Electron.app（裸 Electron），
 *   如果调用 setAsDefaultProtocolClient(scheme, execPath, [argv[1]])，会把
 *   ikuaizhao:// 协议在 macOS LaunchServices 数据库里**永久绑定**到 node_modules
 *   下那个 Electron.app（bundle id = com.github.Electron，CFBundleName = "Electron"）。
 *
 *   后果：
 *     - dev 进程退出后注册依然在
 *     - 用户已安装的正式 i快招.app **未运行**时，浏览器再触发 ikuaizhao:// 会弹
 *       「要打开 Electron 吗？」并启动 node_modules 里的裸 Electron demo
 *     - 安装的 i快招.app 运行时表现正常（macOS 把 URL 路由给运行中的实例）
 *
 *   所以 dev 模式下默认**不注册**全局协议，避免污染 LSDB。
 *   如果开发者确实需要在 dev 下测试 deep link 唤起，设 DEV_REGISTER_PROTOCOL=1。
 *   生产打包后由 electron-builder 通过 Info.plist 的 CFBundleURLTypes 自动注册，
 *   不会走这条路径，is.dev 始终是 false。
 */
function registerProtocolClient(): void {
  if (is.dev) {
    if (process.env.DEV_REGISTER_PROTOCOL !== '1') {
      console.log(
        `[main] dev mode: skip setAsDefaultProtocolClient('${DEEP_LINK_PROTOCOL}') ` +
          `to avoid polluting macOS LaunchServices with node_modules/electron/dist/Electron.app. ` +
          `Set DEV_REGISTER_PROTOCOL=1 to enable.`
      )
      return
    }
    console.warn(
      `[main] dev mode + DEV_REGISTER_PROTOCOL=1: registering ${DEEP_LINK_PROTOCOL}:// to ` +
        `${process.execPath}. ` +
        `This will override the installed i快招.app's protocol registration on macOS. ` +
        `Run 'npm run reset-protocol' (or the lsregister command in docs) after dev exits to clean up.`
    )
  }

  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL, process.execPath, [
        path.resolve(process.argv[1])
      ])
    }
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL)
  }
}

// =============== Single Instance Lock ===============

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

app.on('second-instance', (_event, argv) => {
  const url = argv.find((a) => typeof a === 'string' && a.startsWith(`${DEEP_LINK_PROTOCOL}://`))
  if (url) {
    handleDeepLink(url)
  } else if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
})

// =============== macOS：open-url 必须在 whenReady 之前注册 ===============

app.on('open-url', (event, url) => {
  event.preventDefault()
  handleDeepLink(url)
})

// =============== 主窗口（壳层）创建 ===============

/**
 * 创建主窗口（"浏览器外壳"）。
 *
 * 关键设计：
 *   - 主窗口的 webContents 加载内置 renderer（壳层 UI：自绘标题栏 + 标签栏）
 *   - 真实业务页面（主页 H5、招聘站点）全部走 WebContentsView 由 TabManager 管理
 *   - 不再 setWindowOpenHandler 在主窗口（壳几乎不会发起 window.open；真正的拦截在主页 tab）
 *
 * 标题栏（决策 A.a：Chrome 同款单行）：
 *   - macOS：titleBarStyle: 'hiddenInset' 保留红绿灯（系统会在窗口左上自动绘制）
 *   - Win/Linux：titleBarStyle: 'hidden' + titleBarOverlay 自绘三按钮（系统在右上 138x40 区域绘制）
 */
function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow
  }

  const isMac = process.platform === 'darwin'

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: WINDOW_TITLE,
    backgroundColor: '#171717',
    autoHideMenuBar: true,
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    // Win/Linux：让系统自绘三按钮在右上 138x40 区域，颜色与壳层标题栏一致（深色主题）
    titleBarOverlay: isMac
      ? false
      : {
          color: '#171717',
          symbolColor: '#e5e7eb',
          height: 40
        },
    ...(process.platform === 'linux' ? { icon } : {}),
    icon:
      !isMac && process.platform !== 'linux'
        ? path.join(__dirname, process.platform === 'win32' ? iconIco : icon128)
        : undefined,
    webPreferences: {
      // 壳层和主页 tab 共用同一个 preload（preload 内同时暴露 tabs / recruitBridge / handover；
      // 招聘站 tab 不挂 preload，互不干扰）
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  // 防止页面 <title> 覆盖窗口标题
  mainWindow.on('page-title-updated', (e) => e.preventDefault())

  // 安装版沿用 macOS 应用包图标，开发模式为 Electron 设置项目图标。
  if (isMac && !app.isPackaged) {
    const canvasSize = 128
    const inset = 13
    const size = canvasSize - inset * 2
    const pixels = nativeImage.createFromPath(icon128).resize({ width: size, height: size }).toBitmap()
    const canvas = Buffer.alloc(canvasSize * canvasSize * 4)
    for (let y = 0; y < size; y++) {
      const offset = ((y + inset) * canvasSize + inset) * 4
      pixels.copy(canvas, offset, y * size * 4, (y + 1) * size * 4)
    }
    app.dock?.setIcon(nativeImage.createFromBitmap(canvas, { width: canvasSize, height: canvasSize }))
  }

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // SPA 先通过客户端会话心跳上报 CLOSED，主进程收到确认或短超时后再销毁页面。
  // 如果渲染进程已经崩溃或页面无响应，则这里无法产生正常关闭心跳，后端最终按心跳超时判异常。
  mainWindow.on('close', (event) => {
    const windowToClose = mainWindow
    const home = tabManager.getHomeWebContents()
    if (!windowToClose || !home || clientCloseCompletedWebContentsId === home.id) return
    event.preventDefault()
    void requestClientLifecycleClose().then(() => {
      if (quitRequestedByApp) {
        app.quit()
      } else if (windowToClose && !windowToClose.isDestroyed()) {
        windowToClose.close()
      }
    })
  })

  // ★ 客户端窗口获得焦点 → 通知主页 SPA（LeftMenu 据此刷新职位列表，及时获取新增/隐藏的职位）。
  //   这是"客户端聚焦"而非"网页聚焦"：即使当前停在 BOSS tab，app 一回到前台也会触发。
  mainWindow.on('focus', () => {
    // ★ 拦截"后台监视视图 reload 把整个 app 顶到前台"的非法聚焦：
    //   后台 BOSS 登录监视 tab 每 3 分钟 reload 职位管理页，reload 后页面 autofocus
    //   会让这个后台子视图获得焦点 → macOS 激活 app → 窗口跳到最前打断用户。
    //   若判定本次聚焦来自这种后台加载（且加载前 app 不在前台）→ 立即 blur 退回后台，
    //   且**不**发 app:window-focus（避免触发 LeftMenu 刷新职位等一连串副作用）。
    try {
      if (tabManager.shouldRejectFocusFromBackgroundLoad()) {
        console.log('[main] 拦截后台监视视图引起的非法聚焦 → blur 退回后台，不打扰用户')
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.blur()
        return
      }
    } catch (e) {
      console.warn('[main] background-load focus guard error (ignored):', summarizeErrorForLog(e))
    }
    try {
      const wc = tabManager.getHomeWebContents()
      if (wc && !wc.isDestroyed()) wc.send('app:window-focus')
    } catch (e) {
      console.warn(
        '[main] send app:window-focus failed:',
        summarizeErrorForLog(e)
      )
    }
  })

  // 壳层基本不会调 window.open；保险起见，全部走系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.on('closed', () => {
    disposeClientRecoveryMonitor()
    tabManager.destroyAll()
    mainWindow = null
  })

  // 加载壳层（内置 React renderer）
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // 主窗口绑定到 TabManager
  tabManager.setMainWindow(mainWindow)

  // 蒙层 view 也绑定主窗口（用于跟随尺寸变化），首次 showOverlay 时才真正创建 view
  setOverlayMainWindow(mainWindow)

  // 壳层 React 加载好之后再创建主页 tab，避免太早 broadcast 状态丢失
  mainWindow.webContents.once('did-finish-load', () => {
    const baseUrl = resolveTargetUrl()
    const path = pendingDeepLink ? pathForAction(pendingDeepLink.action) : null
    const homeUrl = path ? joinPath(baseUrl, path) : baseUrl
    console.log('[main] creating home tab:', sanitizeLogUrl(homeUrl))

    const homeTabId = tabManager.createHomeTab({
      url: homeUrl,
      preloadPath: join(__dirname, '../preload/index.js')
    })

    // 把主页 tab 的 webContents 注入 recruitBridge / probe dispatch，
    // 让 header 抓取事件、浏览器侧 POST /__ikuaizhao/dispatch 都能推到 SPA
    const homeWc = tabManager.getHomeWebContents()
    if (homeWc) {
      resetClientLifecycleCloseState()
      setHomeWebContentsForBridge(homeWc)
      setHomeWebContentsForProbe(homeWc)
      setHomeWebContentsForBossWatcher(homeWc)
      const recoveryWindow = mainWindow
      if (recoveryWindow && !recoveryWindow.isDestroyed()) {
        monitorHomeWebContents(recoveryWindow, homeWc)
      }
    }

    // 主窗口创建之后再做 hydrate（让主页 SPA 先正常加载）
    void hydrateLoggedInSites()

    // 开启 home tab devtools 的条件（满足任一即开）：
    //   1. OPEN_HOME_DEVTOOLS=1     env 强制开（dev / 任意 packaged 包都有效）
    //   2. QA2 打包                  isQa2Build() 命中 → 默认开（测试包方便调试 + 排查问题）
    //
    // release 包默认不开（避免给最终用户看到 devtools）。
    if (homeWc && !homeWc.isDestroyed()) {
      const envForceOn = process.env.OPEN_HOME_DEVTOOLS === '1'
      const qa2 = isQa2Build()
      if (envForceOn || qa2) {
        homeWc.openDevTools({ mode: 'detach' })
        console.log(
          `[main] home tab devtools 已打开 (envForceOn=${envForceOn} isQa2=${qa2}` +
            ` execPath=${process.execPath} appPath=${app.getAppPath()})`
        )
      } else {
        console.log(`[main] home tab devtools 跳过 (envForceOn=${envForceOn} isQa2=${qa2})`)
      }
    }

    void homeTabId
  })

  // 壳层（标签栏 / React UI）devtools 开启条件（同 home tab 三档判定）：
  //   1. is.dev + OPEN_SHELL_DEVTOOLS=1
  //   2. 任意时刻 OPEN_SHELL_DEVTOOLS=1（强制）
  //   3. QA2 打包默认开（注释 QA2 默认只开 home tab 那个就够用，壳层 devtools 一般不需要）
  // 这里只保留 1+2，QA2 不默认开壳层 devtools（双 devtools 太干扰）。
  if (process.env.OPEN_SHELL_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  }

  return mainWindow
}

// =============== IPC handlers ===============

function registerIpc(): void {
  registerClientRecoveryIpc()
  ipcMain.on('ping', () => console.log('pong'))

  ipcMain.on('app:before-quit-done', (_event, requestId: unknown) => {
    if (typeof requestId === 'string' && pendingClientCloseRequest?.requestId === requestId) {
      finishClientCloseRequest()
    }
  })

  // preload 无法直接读取 app.isPackaged。运行时配置的 set/reset 需要在
  // 非打包开发模式和 QA2 包中开放，因此由主进程提供同步环境标记。
  ipcMain.on('app:getRuntimeConfigPermission', (event) => {
    event.returnValue = {
      isPackaged: app.isPackaged,
      isQa2: isQa2Build()
    }
  })

  /**
   * 渲染端启动后调用一次，取走主进程缓存的 deep link payload。
   */
  ipcMain.handle('handover:getPending', () => {
    const pending = pendingDeepLink
    pendingDeepLink = null
    return pending
  })

  // ========== Launcher 持久化数据 IPC ==========
  //
  // 用户首次通过 deep link 唤起客户端时，payload（含 ihrManageUrl / ssoConfig / sysConfig / ...）
  // 被写入 userData/launcher-data.json。
  // 下次用户直接启动客户端（双击图标，没 deep link），SPA 可以读这里兜底。

  /** 拿磁盘上持久化的整个 launcher 数据（含 ihrManageUrl + 上次 deep link payload） */
  ipcMain.handle('launcher:getStored', () => {
    try {
      return loadStoredLauncherData()
    } catch (e) {
      console.warn('[main] launcher:getStored failed:', summarizeErrorForLog(e))
      return {}
    }
  })

  /** 清除持久化数据（用户退出登录时调） */
  ipcMain.handle('launcher:clearStored', () => {
    clearStoredLauncherData()
    return true
  })

  // ========== 标签管理 IPC ==========

  ipcMain.handle('tabs:list', () => tabManager.getTabs())

  ipcMain.handle(
    'tabs:create',
    (
      _e,
      opts: {
        url: string
        channel?: string
        title?: string
        bossMode?: 'main' | 'detail'
      }
    ) => {
      if (!opts || typeof opts.url !== 'string') return null
      const channel = opts.channel ?? pickChannelForUrl(opts.url) ?? 'unknown'
      return tabManager.openOrActivateSiteTab(channel, opts.url, { bossMode: opts.bossMode })
    }
  )

  ipcMain.handle('tabs:activate', (_e, id: string) => {
    if (typeof id !== 'string') return false
    tabManager.activate(id)
    return true
  })

  ipcMain.handle('tabs:close', (_e, id: string) => {
    if (typeof id !== 'string') return false
    return tabManager.close(id)
  })

  /**
   * 动态锁定/解锁 tab：locked=true 时 TabBar 隐藏 X 按钮 + close 拒绝。
   * 业务侧（如 BOSS 推荐自动化）开 tab 后立刻 setLocked(true)，任务跑完调 setLocked(false)。
   */
  ipcMain.handle('tabs:setLocked', (_e, opts: { id: string; locked: boolean }) => {
    if (!opts || typeof opts.id !== 'string') return false
    return tabManager.setLocked(opts.id, !!opts.locked)
  })

  ipcMain.handle('tabs:reorder', (_e, ids: string[]) => {
    if (!Array.isArray(ids)) return false
    tabManager.reorder(ids)
    return true
  })

  ipcMain.handle('tabs:goBack', (_e, id: string) => {
    if (typeof id !== 'string') return
    tabManager.goBack(id)
  })

  ipcMain.handle('tabs:goForward', (_e, id: string) => {
    if (typeof id !== 'string') return
    tabManager.goForward(id)
  })

  ipcMain.handle('tabs:reload', (_e, id: string) => {
    if (typeof id !== 'string') return
    tabManager.reload(id)
  })

  ipcMain.handle('tabs:loadUrl', (_e, id: string, url: string) => {
    if (typeof id !== 'string' || typeof url !== 'string' || !url) return
    tabManager.loadUrl(id, url)
  })

  // ========== Automation：隐藏 view 抓接口 ==========
  //
  // 用户不可见地起一个 BrowserWindow（show:false），加载指定页面，
  // 通过 CDP 监听某个接口 response body，拿到后立即销毁窗口。
  // 与 tab 系统完全解耦：不进 TabBar、不影响主窗口、cookie 走指定 partition。
  registerHiddenViewIpc()

  // ========== Automation：新开 tab 抓接口（用户视觉可见） ==========
  //
  // 复用现有 TabManager 创建一个真实的招聘站 tab（用户能在 TabBar 上看到，
  // 但焦点会立刻切回原来的 tab，不打断浏览）。tab 加载完成后用
  // webContents.executeJavaScript 在 tab 上下文里发 fetch 拿数据，然后关闭 tab。
  // 替代 hiddenViewRunner 的兜底方案（hidden BrowserWindow 在某些 Electron / macOS 版本下不稳）。
  registerTabFetcherIpc()

  // ========== Automation：Playwright 脚本运行时（docs/automation-protocol.md §4.5/§4.6） ==========
  //
  // vm 沙箱 + playwright-core CDP 连接，注入 page/ctx/log/sleep/jitter/AbortSignal，
  // 前端把"完整 async function body 字符串"发过来在沙箱内执行。
  registerAutomationRunnerIpc()

  // ========== siteNetworkCapture：长驻 CDP 抓包（替代 Playwright waitForResponse） ==========
  //
  // 招聘站 tab 在创建时 TabManager 已经自动 attach。这里只暴露查询接口：
  //   - waitForResponse: 等下一条匹配 URL 的响应（缓存兜底）
  //   - getLatest:        立刻取最新一条匹配的（不等）
  //   - clearCache:       清空缓存（"加载下一页前清掉旧响应"用）
  ipcMain.handle(
    'siteNetwork:waitForResponse',
    async (
      _e,
      opts: { siteKey: string; urlPattern: string; timeoutMs?: number; sinceTs?: number }
    ) => siteNetworkWait(opts)
  )
  ipcMain.handle(
    'siteNetwork:getLatest',
    async (_e, opts: { siteKey: string; urlPattern: string }) => siteNetworkGetLatest(opts)
  )
  ipcMain.handle('siteNetwork:clearCache', async (_e, siteKey: string) => {
    siteNetworkClearCache(siteKey)
    return { ok: true }
  })
  ipcMain.handle('siteNetwork:listCache', async (_e, siteKey: string) =>
    siteNetworkListCache(siteKey)
  )

  // ========== Automation：聚合搜索蒙层 ==========
  //
  // 用户启动"AI 聚合搜索"期间，把 BOSS / 智联 / 51job tab 锁住（蒙层覆盖），
  // 避免用户同步操作触发风控。蒙层是一个独立的 WebContentsView 叠在所有 tab 之上。
  // 详见 automationOverlay.ts 顶部注释。
  ipcMain.handle('automation:showOverlay', async (_e, payload: OverlayPayload) => {
    const normalized = payload || {}
    const normalizedCover = (normalized.coverChannels || []).map((channel) => channel.toLowerCase())
    // BOSS 主签由登录监视常驻创建；先确保拓扑存在，避免任务运行中首次挂载主签把 BOSS
    // view 加到已挂载蒙层之上。这里仍保持 background，不主动激活 BOSS。
    if (normalizedCover.length === 0 || normalizedCover.includes('boss')) {
      tabManager.ensureBossSingletonTab()
    }
    const collecting = normalized.title === '正在查看渠道权益'
    const started = Date.now()
    if (collecting) recordRuntimeEvent({ group: 'collection', step: 'overlay.native', phase: 'START' })
    const result = await showOverlay(normalized)
    if (collecting) recordRuntimeEvent({
      group: 'collection', step: 'overlay.native', phase: result.ready ? 'SUCCESS' : 'FAILED',
      durationMs: Date.now() - started
    })
    return result
  })
  ipcMain.handle('automation:hideOverlay', async (_e, payload: OverlayHidePayload) => {
    return hideOverlay(payload || {})
  })
  ipcMain.handle('automation:isOverlayVisible', async () => isOverlayVisible())

  // ========== BOSS 常驻登录态监视 ==========
  //
  // SPA（MainLayout）在客户端模式 + BOSS 渠道启用时调 boss:startLoginWatcher：
  // main 创建一个可见的 background BOSS 主签加载「我的职位列表」页，只靠导航 URL 判定登录态，
  // active 仍停留在 i快招。
  // 登录态变化只通知 SPA 更新状态，由 SPA 渠道同步流程决定是否自动启动快照采集。
  // 详见 bossLoginWatcher.ts 顶部注释。
  ipcMain.handle('boss:startLoginWatcher', async () => {
    startBossLoginWatcher()
    return { ok: true }
  })
  ipcMain.handle('boss:stopLoginWatcher', async () => {
    stopBossLoginWatcher()
    return { ok: true }
  })
  // ========== CDP Input dispatch：同进程 CDP 模拟点击 ==========
  //
  // 用途：在招聘站 tab 上"以用户身份"点击元素。同进程 CDP（webContents.debugger）
  // 发的 Input.dispatchMouseEvent 是 isTrusted=true 的合法事件，跟用户真实点击无差别。
  //
  // ❗❗❗ 重要：**必须**不开 `--remote-debugging-port` 启动客户端。本路径的安全前提
  // 是同进程 CDP，跟 Playwright `connectOverCDP` 完全不同。详见 docs/boss地址资料.md。
  ipcMain.handle(
    'automation:clickOnTab',
    async (
      _e,
      opts: {
        tabId: string
        selector: string
        pressHoldMs?: number
        requireVisible?: boolean
        hoverSelector?: string
        hoverWaitMs?: number
        strictHitTest?: boolean
      }
    ) => {
      if (!opts || typeof opts.tabId !== 'string' || typeof opts.selector !== 'string') {
        return { ok: false, error: { code: 'BAD_REQUEST', message: 'tabId & selector required' } }
      }
      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      // ★ 焦点守卫：CDP 模拟点击（Input.dispatchMouseEvent）会让被点的（后台）招聘站 view
      //   获得焦点 → 在 Windows 上把整个客户端窗口顶到前台。自动任务（尤其 BOSS 推荐）执行中
      //   会反复点击，导致用户在其它程序办公时被反复抢焦点。
      //   对策：点击前记录主窗口是否本就有焦点；若用户原本不在本应用（无焦点），点击后把因点击
      //   而被抢到的焦点还回去（blur），让客户端退回后台、不打扰用户。
      //   （点击前用户就在本应用 → wasFocused=true → 不动，保证正常交互。）
      const guardWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
      const wasFocusedBeforeClick = guardWin ? guardWin.isFocused() : false
      const clickResult = await cdpDispatchClick(wc, opts.selector, {
        pressHoldMs: opts.pressHoldMs,
        requireVisible: opts.requireVisible,
        hoverSelector: opts.hoverSelector,
        hoverWaitMs: opts.hoverWaitMs,
        strictHitTest: opts.strictHitTest
      })
      if (guardWin && !wasFocusedBeforeClick) {
        const restoreIfStolen = (): void => {
          try {
            if (!guardWin.isDestroyed() && guardWin.isFocused()) guardWin.blur()
          } catch {
            /* ignore */
          }
        }
        // 立刻 + 下一帧各查一次：CDP 点击导致的焦点切换是异步的，可能在 dispatch 返回后才落地。
        restoreIfStolen()
        setTimeout(restoreIfStolen, 120)
      }
      return clickResult
    }
  )

  ipcMain.handle(
    'automation:typeBossReplyMessage',
    async (_e, opts: { tabId: string; text: string }) => {
      if (!opts || typeof opts.tabId !== 'string' || typeof opts.text !== 'string') {
        return { ok: false, error: { code: 'BAD_REQUEST', message: 'tabId & text required' } }
      }
      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      return dispatchBossReplyText(wc, opts.text)
    }
  )

  // ========== 原生滚轮 on tab：走 Chromium 输入事件链 ==========
  //
  // 与 renderer 直接修改 scrollTop 不同，这里把鼠标移动和滚轮事件交给 Chromium
  // 处理，让页面自行完成命中、wheel、scroll 和懒加载。
  ipcMain.handle(
    'automation:mouseWheel',
    async (
      _e,
      opts: {
        tabId: string
        x: number
        y: number
        deltaX?: number
        deltaY: number
      }
    ) => {
      if (
        !opts ||
        typeof opts.tabId !== 'string' ||
        ![opts.x, opts.y, opts.deltaX ?? 0, opts.deltaY].every(Number.isFinite)
      ) {
        return {
          ok: false,
          error: { code: 'BAD_REQUEST', message: 'tabId, x, y & deltaY are required' }
        }
      }
      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      if (wc.isDestroyed()) {
        return {
          ok: false,
          error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }
        }
      }

      const x = Math.round(opts.x)
      const y = Math.round(opts.y)
      const deltaX = opts.deltaX ?? 0
      const deltaY = opts.deltaY
      if (Math.abs(deltaX) > 10000 || Math.abs(deltaY) > 10000) {
        return {
          ok: false,
          error: { code: 'BAD_REQUEST', message: 'wheel delta is too large' }
        }
      }

      try {
        wc.sendInputEvent({ type: 'mouseMove', x, y })
        const maxStep = 120
        const eventCount = Math.max(1, Math.ceil(Math.abs(deltaY) / maxStep))
        for (let index = 0; index < eventCount; index += 1) {
          const remaining = deltaY - index * Math.sign(deltaY) * maxStep
          const step =
            index === eventCount - 1
              ? remaining
              : Math.sign(deltaY) * Math.min(maxStep, Math.abs(deltaY))
          wc.sendInputEvent({
            type: 'mouseWheel',
            x,
            y,
            deltaX,
            deltaY: step,
            canScroll: true,
            hasPreciseScrollingDeltas: true
          })
          if (eventCount > 1 && index < eventCount - 1) {
            await new Promise((resolve) => setTimeout(resolve, 16))
          }
        }
        return { ok: true, data: { x, y, deltaX, deltaY, eventCount } }
      } catch (e) {
        return {
          ok: false,
          error: { code: 'INPUT_FAILED', message: (e as Error)?.message || String(e) }
        }
      }
    }
  )

  // ========== 截图业务使用的受限 CDP 命令 ==========
  //
  // 长截图用当前招聘站 tab 的 CDP 会话发送原生滚轮；截图单独走
  // automation:captureTab（webContents.capturePage），避免抓取共享合成面。
  ipcMain.handle(
    'automation:sendCdp',
    async (
      _e,
      opts: {
        tabId: string
        method: 'Input.dispatchMouseEvent' | 'Page.captureScreenshot'
        params?: Record<string, unknown>
      }
    ) => {
      if (!opts || typeof opts.tabId !== 'string' || typeof opts.method !== 'string') {
        return {
          ok: false,
          error: { code: 'BAD_REQUEST', message: 'tabId & method are required' }
        }
      }
      if (opts.method !== 'Input.dispatchMouseEvent' && opts.method !== 'Page.captureScreenshot') {
        return {
          ok: false,
          error: {
            code: 'METHOD_NOT_ALLOWED',
            message: `CDP method is not allowed: ${opts.method}`
          }
        }
      }

      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      if (wc.isDestroyed()) {
        return {
          ok: false,
          error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }
        }
      }

      let attachedHere = false
      try {
        const debuggerApi = wc.debugger
        if (!debuggerApi.isAttached()) {
          debuggerApi.attach('1.3')
          attachedHere = true
        }
        const result = await debuggerApi.sendCommand(opts.method, opts.params || {})
        return { ok: true, result }
      } catch (e) {
        return {
          ok: false,
          error: { code: 'CDP_FAILED', message: (e as Error)?.message || String(e) }
        }
      } finally {
        if (attachedHere) {
          try {
            if (!wc.isDestroyed() && wc.debugger.isAttached()) wc.debugger.detach()
          } catch {
            /* noop */
          }
        }
      }
    }
  )

  // ========== JS eval on tab：在指定 tab 的 page 上下文执行任意 JS ==========
  //
  // 走 `wc.executeJavaScript()`，**不连 CDP**——Electron 自带的 V8 binding 通道，
  // 不会暴露 navigator.webdriver / DevTools attach 痕迹。
  //
  // 用途（safe primitives）：
  //   - 读 DOM 数据（document.querySelector / getBoundingClientRect）
  //   - 调整截图前的布局约束并等待页面内容出现
  //   - 等元素出现（MutationObserver / 轮询）
  //   - 注入引导浮层（独立 DOM，不污染页面 state）
  //
  // ⚠️ 不要用本 API 做 `el.click()` / `dispatchEvent(new Event('click'))` 等模拟点击 ——
  // 这类事件 `isTrusted=false`，BOSS 一行 JS 就能识破。点击必须走 clickOnTab（CDP）。
  ipcMain.handle(
    'automation:evalOnTab',
    async (_e, opts: { tabId: string; code: string; awaitPromise?: boolean }) => {
      if (!opts || typeof opts.tabId !== 'string' || typeof opts.code !== 'string') {
        return { ok: false, error: { code: 'BAD_REQUEST', message: 'tabId & code required' } }
      }
      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      if (wc.isDestroyed()) {
        return {
          ok: false,
          error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }
        }
      }
      try {
        // 第 2 参数 userGesture=false（默认）；awaitPromise=true 时 executeJavaScript 会 await
        // 注入脚本返回的 Promise 再 resolve，方便上层写 async IIFE。
        const result = await wc.executeJavaScript(opts.code, !!opts.awaitPromise)
        return { ok: true, result }
      } catch (e) {
        return {
          ok: false,
          error: { code: 'EVAL_FAILED', message: (e as Error)?.message || String(e) }
        }
      }
    }
  )

  // ========== 截图 on tab：抓取指定 tab 的可见区域 ==========
  //
  // 用途：BOSS 推荐详情接口（zpitem/web/boss/search/geek/info）不可用后，
  // 改为打开候选人详情面板截图，再把图片走 resume/upload 交给后端解析/评分。
  //
  // rect 使用 CSS 像素（与 getBoundingClientRect 一致），省略时截整个可见页面。
  // 可显式指定 captureMode；未指定时保持活跃 tab 用 capturePage、后台 tab 用 frameSubscription。
  // 使用 Electron 原生截图能力，不向招聘站页面发送 CDP 截图命令。
  ipcMain.handle(
    'automation:captureTab',
    async (
      _e,
      opts: {
        tabId: string
        rect?: { x: number; y: number; width: number; height: number }
        captureMode?: 'capturePage' | 'frameSubscription'
        rawFrame?: boolean
      }
    ) => {
      if (!opts || typeof opts.tabId !== 'string') {
        return { ok: false, error: { code: 'BAD_REQUEST', message: 'tabId required' } }
      }
      if (
        opts.captureMode &&
        opts.captureMode !== 'capturePage' &&
        opts.captureMode !== 'frameSubscription'
      ) {
        return {
          ok: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'captureMode must be capturePage or frameSubscription'
          }
        }
      }
      const wc = tabManager.getWebContentsById(opts.tabId)
      if (!wc) {
        return {
          ok: false,
          error: { code: 'TAB_NOT_FOUND', message: `tabId=${opts.tabId} not found` }
        }
      }
      if (wc.isDestroyed()) {
        return {
          ok: false,
          error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }
        }
      }

      let rect: { x: number; y: number; width: number; height: number } | undefined
      if (opts.rect) {
        const { x, y, width, height } = opts.rect
        if (![x, y, width, height].every((n) => Number.isFinite(n))) {
          return {
            ok: false,
            error: { code: 'BAD_REQUEST', message: 'rect must be finite numbers' }
          }
        }
        rect = {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height)
        }
        if (rect.x < 0 || rect.y < 0 || rect.width < 1 || rect.height < 1) {
          return {
            ok: false,
            error: { code: 'BAD_REQUEST', message: 'rect x/y must be >= 0 and width/height >= 1' }
          }
        }
      }

      try {
        const isActive = opts.tabId === tabManager.getActiveTabId()
        const resolvedCaptureMode =
          opts.captureMode || (isActive ? 'capturePage' : 'frameSubscription')
        let sourceViewport: CaptureViewport | null = null
        let image: Electron.NativeImage
        if (resolvedCaptureMode === 'capturePage') {
          image = await wc.capturePage(rect, { stayHidden: true })
        } else {
          const captured = await captureBackgroundTabFrame(wc, rect, !!opts.rawFrame)
          image = captured.image
          sourceViewport = captured.viewport
        }
        if (image.isEmpty()) {
          return {
            ok: false,
            error: { code: 'EMPTY_IMAGE', message: 'screenshot returned an empty image' }
          }
        }
        const size = image.getSize()
        const png = image.toPNG()
        return {
          ok: true,
          data: {
            base64: png.toString('base64'),
            width: size.width,
            height: size.height,
            bytes: png.length,
            foundRect: rect || null,
            captureMode: resolvedCaptureMode,
            rawFrame: resolvedCaptureMode === 'frameSubscription' && !!opts.rawFrame,
            sourceViewport
          }
        }
      } catch (e) {
        return {
          ok: false,
          error: { code: 'CAPTURE_FAILED', message: (e as Error)?.message || String(e) }
        }
      }
    }
  )
}

// =============== App 生命周期 ===============

/**
 * 安装自定义应用菜单。
 *
 * 目的：默认菜单里「关于/隐藏/退出」标签是 `About/Hide/Quit ${app.name}` 拼出来的，
 * dev 模式 app.name='electron' → 显示成 "About electron"。这里显式给 macOS appMenu 的
 * about/hide/quit 指定带 displayName 的标签；其余项保留 role（系统自动本地化 + 快捷键），
 * 从而不必调 app.setName()（避免 userData 路径漂移 → cookie 失效）。
 *
 * 非 macOS 维持系统默认菜单（顶部应用名问题不存在），直接返回。
 */
function setupApplicationMenu(displayName: string): void {
  if (process.platform !== 'darwin') return

  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: displayName,
      submenu: [
        { role: 'about', label: `关于 ${displayName}` },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: `隐藏 ${displayName}` },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: `退出 ${displayName}` }
      ]
    },
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.whenReady().then(() => {
  const diagnosticOrigin = new URL(resolveTargetUrl())
  const localDev = !app.isPackaged && ['localhost', '127.0.0.1', '[::1]'].includes(diagnosticOrigin.hostname)
  const qaDiagnostics = diagnosticOrigin.origin === PROD_TARGET_URL_QA2 && (!app.isPackaged || isQa2Build())
  registerRuntimeLog(resolveTargetUrl, () => mainWindow, localDev || qaDiagnostics)
  registerSystemPower(() => tabManager.getHomeWebContents())
  registerBossRestrictionLog()
  // 用户确认二级修复后，必须在创建 persist:ihr360-main session 之前备份旧分区。
  // BOSS 等招聘渠道分区与 launcher-data.json 都不在该目录内，不受影响。
  const recoveryResult = applyPendingHomePartitionRecovery()
  if (recoveryResult) {
    console.log(
      `[main] pending home partition recovery applied ok=${recoveryResult.ok}` +
        ` backup=${recoveryResult.backupPath || 'none'}`
    )
  }

  electronApp.setAppUserModelId('com.ihire365.ikuaizhao')

  // 应用展示名：生产取 app.getName()（= electron-builder.yml 的 productName，i快招 / i快招 QA2）；
  //   dev 模式 app.getName() 是 'electron'，回退成 'i快招'。
  const displayName = app.getName() === 'electron' ? 'i快招' : app.getName()

  // 「关于」面板：显示正确的应用名 + 版本号 + 版权 + logo。
  //   注意：这里只改「关于」对话框，不调 app.setName()——后者会改 userData 路径导致 partition
  //   cookie 失效（见 WINDOW_TITLE 注释）。
  app.setAboutPanelOptions({
    applicationName: displayName,
    applicationVersion: app.getVersion(),
    version: app.getVersion(),
    copyright: `© ${new Date().getFullYear()} ihire365.com`,
    // 默认会显示 Electron 原子 logo（dev 跑的是 Electron.app）→ 指定成应用图标
    iconPath: icon128
  })

  // 自定义应用菜单：默认菜单的「关于/隐藏/退出」标签用 app.name 拼（dev 下 = 'electron' →
  // 显示 "About electron"）。这里显式给 appMenu 的 about/hide/quit 加 displayName 标签，
  // 其余沿用 role（系统自动本地化），避免动 app.setName()。
  setupApplicationMenu(displayName)

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerProtocolClient()

  // 启动 127.0.0.1:53531 health probe server，让浏览器侧（i 快招 H5 /client-launcher）
  // 能用 fetch 确定性探测客户端是否在跑，取代基于 window.blur 的启发式探测
  startProbeServer()

  // 启动时一次性给 4 个招聘站 partition 装配 webRequest 抓 header
  setupSiteSessions()

  registerRecruitBridgeIpc()

  // i 人事招聘业务桥（取代 iframe 模式下父端 React 调网关 + postMessage 推送的角色）
  registerIhrBridgeIpc()

  registerIpc()

  createMainWindow()

  // ★ 自动更新（基于 electron-updater）
  //   - dev 模式跳过（看 autoUpdater.ts is.dev 判断）
  //   - 生产：启动 5s 后首次检查，之后每 4h 检查一次
  //   - 流程：检测到新版 → dialog 询问下载 → 下载完 → dialog 询问立刻安装
  //   - 渲染层可通过 IPC 主动触发（autoUpdater:check / :download / :quitAndInstall）
  //   - publish 配置见 electron-builder.yml / electron-builder.qa2.yml 的 publish 块
  setupAutoUpdater(mainWindow)

  // Windows / Linux 冷启动 deep link
  if (process.platform !== 'darwin') {
    const initialUrl = process.argv.find(
      (a) => typeof a === 'string' && a.startsWith(`${DEEP_LINK_PROTOCOL}://`)
    )
    if (initialUrl) {
      handleDeepLink(initialUrl)
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  quitRequestedByApp = true
})
