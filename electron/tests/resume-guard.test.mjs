import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

// 只替换 Chromium 和时钟，执行主进程的真实取帧、取消与输入清理代码。
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function fixture() {
  const timers = new Map()
  const calls = []
  const wc = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    executeJavaScript: async () => ({ width: 1000, height: 740 }),
    beginFrameSubscription: (_, cb) => {
      calls.push('subscribe')
      wc.frame = cb
    },
    endFrameSubscription: () => calls.push('end'),
    invalidate: () => calls.push('invalidate'),
    debugger: {
      isAttached: () => true,
      sendCommand: async (_, params) => {
        calls.push(params.type)
      }
    }
  })
  const api = {}
  for (const name of ['resumeInput', 'resumeFrame']) {
    const source = readFileSync(new URL('../src/main/' + name + '.ts', import.meta.url), 'utf8')
    const js = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS
      }
    }).outputText
    runInNewContext(js, {
      exports: api,
      require: () => api,
      AbortController,
      Date,
      setTimeout: (cb, ms) => {
        timers.set(cb, ms)
        return cb
      },
      clearTimeout: (cb) => timers.delete(cb)
    })
  }
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Node 原生 JS 测试
  const tick = async (ms) => {
    await new Promise((resolve) => setImmediate(resolve))
    if (!ms) return
    const timer = [...timers].find(([, delay]) => delay === ms)
    assert.ok(timer, '缺少计时器 ' + ms)
    timers.delete(timer[0])
    timer[0]()
  }
  const input = {
    operationId: 'one',
    x: 10,
    startY: 50,
    endY: 90,
    steps: 1,
    deadline: Date.now() + 12000
  }
  return { wc, api, calls, tick, input, timers }
}

test('首轮不重绘，超时后取消订阅。重试先订阅再重绘，忽略空帧和迟到帧', async () => {
  const { api, wc, tick, calls, timers } = fixture()
  const first = api.captureBackgroundTabFrame(wc)
  await tick(2000)
  await assert.rejects(first, /FRAME_SUBSCRIPTION_TIMEOUT/)
  const late = wc.frame
  const stats = { emptyFrameCount: 0 }
  const second = api.captureBackgroundTabFrame(wc, undefined, true, true, Date.now() + 5000, stats)
  await tick()
  late({ isEmpty: () => false })
  wc.frame({ isEmpty: () => true })
  wc.frame({ isEmpty: () => false })
  await second
  assert.equal(stats.emptyFrameCount, 1)
  assert.deepEqual(calls, ['subscribe', 'end', 'subscribe', 'invalidate', 'end'])
  assert.equal(timers.size, 0)
})

test('视口无响应有独立上限，销毁时移除监听并清理订阅', async () => {
  const { api, wc, tick, calls, timers } = fixture()
  wc.executeJavaScript = () => new Promise(() => {})
  const pending = api.captureBackgroundTabFrame(wc)
  await tick(2000)
  await assert.rejects(pending, /FRAME_VIEWPORT_TIMEOUT/)
  assert.deepEqual(calls, [])
  wc.executeJavaScript = async () => ({ width: 10, height: 20 })
  const next = api.captureBackgroundTabFrame(wc)
  await tick()
  wc.emit('destroyed')
  await assert.rejects(next, /WEB_CONTENTS_DESTROYED/)
  assert.equal(timers.size, 0)
  assert.equal(wc.listenerCount('destroyed'), 0)
})

test('正常拖动只发四个事件，拒绝并发拖动和过期指令', async () => {
  const { api, wc, tick, calls, input } = fixture()
  const drag = api.dragResumeScrollbar(wc, input)
  assert.equal((await api.dragResumeScrollbar(wc, input)).code, 'INPUT_BUSY')
  await tick(160)
  await tick(60)
  assert.equal((await drag).ok, true)
  assert.equal((await api.dragResumeScrollbar(wc, { ...input, deadline: 0 })).code, 'DRAG_TIMEOUT')
  assert.deepEqual(calls, ['mouseMoved', 'mousePressed', 'mouseMoved', 'mouseReleased'])
})

for (const mode of ['cancel', 'timeout']) {
  test('按下无响应后释放，释放迟到期间隔离新输入 ' + mode, async () => {
    const { api, wc, tick, calls, input } = fixture()
    let finishPress, finishRelease
    wc.debugger.sendCommand = async (_, p) => {
      calls.push(p.type)
      if (p.type === 'mousePressed')
        await new Promise((resolve) => {
          finishPress = resolve
        })
      if (p.type === 'mouseReleased')
        await new Promise((resolve) => {
          finishRelease = resolve
        })
    }
    const drag = api.dragResumeScrollbar(wc, input)
    await tick(160)
    await tick()
    if (mode === 'cancel') api.cancelDrag(wc, input.operationId)
    else await tick(3000)
    await tick(1000)
    const result = await drag
    assert.equal(result.safe, false)
    assert.equal(result.code, 'RELEASE_UNCONFIRMED')
    assert.equal((await api.dragResumeScrollbar(wc, input)).code, 'INPUT_BUSY')
    finishPress()
    finishRelease()
    await tick()
    assert.equal(api.inputBusy(wc), false)
    assert.deepEqual(calls, ['mouseMoved', 'mousePressed', 'mouseReleased'])
  })
}
