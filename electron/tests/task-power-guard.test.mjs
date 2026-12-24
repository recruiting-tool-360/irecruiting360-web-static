import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const { outputText } = ts.transpileModule(
  readFileSync(new URL('../src/main/taskPowerGuard.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
)

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function fixture(throttled = true) {
  let now = 0
  let timer
  const calls = []
  const rows = []
  const url = 'https://home.test/'
  const home = Object.assign(new EventEmitter(), {
    mainFrame: { url },
    isDestroyed: () => false,
    getBackgroundThrottling: () => throttled,
    setBackgroundThrottling: (v) => {
      throttled = v
    }
  })
  const electron = {
    app: new EventEmitter(),
    ipcMain: new EventEmitter(),
    powerMonitor: Object.assign(new EventEmitter(), { isOnBatteryPower: () => true }),
    powerSaveBlocker: {
      start: (mode) => {
        calls.push(mode)
        return 0
      },
      isStarted: (id) => id === 0,
      stop: (id) => calls.push(id)
    }
  }
  const api = {}
  runInNewContext(outputText, {
    exports: api,
    URL,
    Date: { now: () => now },
    setInterval: (cb) => {
      timer = cb
    },
    clearInterval: () => {
      timer = null
    },
    require: (name) =>
      name === 'electron'
        ? electron
        : {
            captureRuntimeTask: () => ({}),
            recordRuntimeEvent: (row) => rows.push(row)
          }
  })
  api.registerTaskPowerGuard(
    () => home,
    () => url,
    () => null,
    () => false
  )
  return {
    ...electron,
    home,
    calls,
    rows,
    send: (active, senderFrame = home.mainFrame) =>
      electron.ipcMain.emit('app:task-active', { sender: home, senderFrame }, active),
    tick: (ms) => {
      now += ms
      timer?.()
    }
  }
}

test('仅可信主页可申请，重复同步复用，结束还原原值', () => {
  for (const previous of [true, false]) {
    const f = fixture(previous)
    f.send(true, { url: f.home.mainFrame.url })
    f.send(1)
    f.home.mainFrame.url = 'https://other.test/'
    f.send(true)
    assert.equal(f.calls.length, 0)
    f.home.mainFrame.url = 'https://home.test/'
    f.send(true)
    f.tick(12000)
    assert.equal(f.rows.at(-1).mainLagMs, 2000)
    assert.equal(f.rows.at(-1).homeThrottled, false)
    f.send(true)
    f.send(false)
    f.send(false)
    assert.deepEqual(f.calls, ['prevent-app-suspension', 0])
    assert.equal(f.home.getBackgroundThrottling(), previous)
    assert.equal(f.home.listenerCount('destroyed'), 0)
  }
})

test('导航、崩溃、销毁、休眠、退出、主页失联均解除保护', () => {
  for (const event of [
    'did-navigate',
    'render-process-gone',
    'destroyed',
    'suspend',
    'before-quit',
    'timeout'
  ]) {
    const f = fixture()
    f.send(true)
    if (event === 'timeout') {
      f.tick(60000)
      f.send(true)
      f.tick(60000)
      assert.equal(f.calls.length, 1)
      f.tick(30000)
    } else if (event === 'suspend') {
      f.powerMonitor.emit(event)
      f.send(true)
      f.powerMonitor.emit('resume')
    } else if (event === 'before-quit') f.app.emit(event)
    else f.home.emit(event)
    assert.deepEqual(f.calls, ['prevent-app-suspension', 0])
    assert.equal(f.home.getBackgroundThrottling(), true)
  }
})

test('节流恢复异常仍释放电源保护', () => {
  const f = fixture()
  f.send(true)
  f.home.setBackgroundThrottling = () => {
    throw Error()
  }
  f.send(false)
  assert.equal(f.calls.at(-1), 0)
  assert.equal(f.rows.at(-2).phase, 'RESTORE_FAILED')
})
