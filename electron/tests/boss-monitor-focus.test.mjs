import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// 运行主进程实际代码，隔离原生窗口与真实定时器。
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Node 原生 JS 测试
function fixture() {
  const timers = new Map()
  const states = []
  const win = { focused: true, visible: true, minimized: false, destroyed: false }
  const deps = {
    electron: {},
    './siteNetworkCapture': {},
    './automationOverlay': { isOverlayVisible: () => win.overlay },
    './runtimeLog': { recordRuntimeEvent: (e) => states.push(e.state) },
    './util/logRedaction': { sanitizeLogUrl: String, summarizeErrorForLog: String }
  }
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Node 原生 JS 测试
  function load(name) {
    const source = readFileSync(new URL('../src/main/' + name + '.ts', import.meta.url), 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    })
    const exports = {}
    runInNewContext(outputText, {
      exports,
      URL,
      require: (id) => deps[id],
      setInterval: (fn, ms) => timers.set(ms, fn) && ms,
      clearInterval: (ms) => timers.delete(ms)
    })
    return exports
  }
  deps['./TabManager'] = load('TabManager')
  const manager = deps['./TabManager'].tabManager
  manager.setMainWindow({
    on: () => undefined,
    isDestroyed: () => win.destroyed,
    isVisible: () => win.visible,
    isFocused: () => win.focused,
    isMinimized: () => win.minimized
  })
  let loads = 0
  let ensures = 0
  const tab = { id: 'boss', url: 'https://example.org/web/chat/job/list' }
  tab.view = {
    webContents: {
      isDestroyed: () => false,
      getURL: () => tab.url,
      loadURL: () => loads++
    }
  }
  manager.bossTabId = tab.id
  manager.tabs.set(tab.id, tab)
  manager.ensureBossSingletonTab = () => ensures++
  manager.destroyBossTab = () => {}
  const watcher = load('bossLoginWatcher')
  watcher.startBossLoginWatcher()
  ensures = 0
  return { win, manager, tab, states, timers, watcher, counts: () => [loads, ensures] }
}

test('后台不刷新，仍识别登录失效，前台下一周期恢复刷新', () => {
  const { win, tab, states, timers, watcher, counts } = fixture()
  win.focused = false
  tab.url = 'https://example.org/web/user/login'
  timers.get(30000)()
  assert.deepEqual(states, ['LOGGED_IN', 'LOGGED_OUT'])
  for (const state of [
    {},
    { focused: true, minimized: true },
    { minimized: false, visible: false },
    { visible: true, destroyed: true }
  ]) {
    Object.assign(win, state)
    timers.get(180000)()
  }
  assert.deepEqual(counts(), [0, 0])
  win.destroyed = false
  timers.get(180000)()
  assert.deepEqual(counts(), [1, 0])
  watcher.stopBossLoginWatcher()
  assert.equal(timers.size, 0)
})

test('两个定时器均不在后台重建缺失的主签', () => {
  const { win, manager, timers, counts } = fixture()
  manager.tabs.clear()
  win.focused = false
  timers.get(30000)()
  timers.get(180000)()
  assert.deepEqual(counts(), [0, 0])
  win.focused = true
  timers.get(30000)()
  assert.deepEqual(counts(), [0, 1])
})

test('前台保留当前页、业务锁、蒙层与推荐列表保护', () => {
  const { win, manager, timers, tab, counts } = fixture()
  const refresh = timers.get(180000)
  manager.activeId = tab.id
  refresh()
  manager.activeId = 'home'
  tab.locked = true
  refresh()
  tab.locked = false
  win.overlay = true
  refresh()
  win.overlay = false
  tab.url = 'https://example.org/web/frame/recommend'
  refresh()
  assert.deepEqual(counts(), [0, 0])
})
