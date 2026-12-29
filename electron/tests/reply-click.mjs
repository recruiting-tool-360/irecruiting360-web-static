/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron 本地 DOM 回归脚本 */
// 在 electron/ 下执行 node_modules/.bin/electron tests/reply-click.mjs。
// 仅加载本地内存页面，用真实 Chromium 查询和输入分发验证重绘时序。
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { app, BrowserWindow } from 'electron'
import ts from 'typescript'
import {
  closeBossReplyAttachmentPreview,
  openBossReplyAttachmentPreview,
  performBossReplyToolbarAction,
  sendBossFixedReply
} from '../../src/util/automation/bossReplyScanner.js'

app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-click-')))
const page = `
  <style>button{padding:12px} [hidden]{display:none}</style>
  <div class="user-list"><div class="geek-item active" data-id="test-only"></div></div>
  <div class="operate-exchange-left" id="bar">
    <div class="operate-icon-item">
      <button id="request" class="operate-btn">求简历</button>
      <div class="exchange-tooltip"><button hidden id="confirm" class="boss-btn-primary">确认</button></div>
    </div>
    <div class="operate-icon-item"><button id="phone" class="operate-btn">换电话</button></div>
  </div>
  <div class="resume-file-content">
    <button class="resume-btn-file">文件一</button><button class="resume-btn-file">文件二</button>
  </div>
  <div class="resume-common-dialog" id="preview">
    <button hidden class="close-btn">隐藏</button><button id="closeFile" class="close-btn">关闭</button>
  </div>
  <div class="conversation-operate">
    <div class="toolbar-box-left"><div class="operate-icon-item">
      <button id="phraseToggle" class="toolbar-icon changyongyu">常用语</button>
      <div class="phrase-content"><ul><li>示例<button class="phrase-send" id="send">发送</button></li></ul></div>
    </div></div>
  </div>
  <div class="item-myself"><div class="text-content"></div></div>
  <script>
    window.clicks = [];
    document.addEventListener('click', ({target}) => {
      clicks.push(target.id);
      if (target.id === 'request') document.getElementById('confirm').hidden = false;
      if (target.id === 'confirm') target.hidden = true;
      if (target.id === 'closeFile') preview.hidden = true;
      if (target.id === 'send') document.querySelector('.text-content').textContent = '示例';
    });
  </script>`

async function run() {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { partition: 'reply-click-test', backgroundThrottling: false }
  })
  const wc = win.webContents
  const evaluate = (code) => wc.executeJavaScript(code)
  const dispatcher = {
    nextClickId: () => 1,
    canContinueInput: () => true,
    inputPowerGeneration: () => 0,
    captureRuntimeTask: () => ({}),
    observeRelease: () => {},
    recordRuntimeEvent: () => {},
    safeTag: () => ''
  }
  const source = readFileSync(new URL('../src/main/cdpInputDispatcher.ts', import.meta.url), 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText
  runInNewContext(js, { exports: dispatcher, require: () => dispatcher, setTimeout })
  // 只缩短 Web 操作等待。主进程保持实际的按下、释放和稳定检查间隔。
  const timer = globalThis.setTimeout
  globalThis.setTimeout = (fn, ms, ...args) => timer(fn, Math.min(ms, 5), ...args)
  let beforeClick
  globalThis.window = {
    api: {
      automation: {
        evalOnTab: async ({ code }) => ({ ok: true, result: await evaluate(code) }),
        clickOnTab: async ({ selector, ...options }) => {
          if (beforeClick) {
            await evaluate(beforeClick)
            beforeClick = null
          }
          const result = await dispatcher.dispatchClick(wc, selector, options)
          assert.ok(!JSON.stringify(result).includes('test-only'))
          return result
        }
      }
    }
  }
  async function reset() {
    await wc.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(page))
    await wc.debugger.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: 1,
      y: 1
    })
  }
  wc.debugger.attach('1.3')
  const opts = { tabId: 'fixture', expectedDataId: 'test-only', actionType: 'REQUEST_RESUME' }
  const reorder = 'bar.append(bar.firstElementChild)'
  for (const phase of ['ipc', 'hover']) {
    await reset()
    if (phase === 'ipc') beforeClick = reorder
    else
      await evaluate("request.addEventListener('mouseenter', () => " + reorder + ', {once:true})')
    const result = await performBossReplyToolbarAction(opts)
    assert.equal(result.status, 'SUCCESS')
    assert.deepEqual(await evaluate('clicks'), ['request', 'confirm'], phase)
  }
  await reset()
  beforeClick = "document.querySelector('.geek-item').dataset.id = 'changed'"
  await performBossReplyToolbarAction(opts)
  assert.deepEqual(await evaluate('clicks'), [])
  await reset()
  await closeBossReplyAttachmentPreview(opts)
  assert.deepEqual(await evaluate('clicks'), ['closeFile'])
  await reset()
  await evaluate("document.getElementById('confirm').classList.add('disabled')")
  await performBossReplyToolbarAction(opts)
  assert.deepEqual(await evaluate('clicks'), ['request'])
  await reset()
  await evaluate('bar.append(bar.firstElementChild.cloneNode(true))')
  await performBossReplyToolbarAction(opts)
  assert.deepEqual(await evaluate('clicks'), [])
  await assert.rejects(openBossReplyAttachmentPreview({ ...opts, selector: '.resume-btn-file' }), {
    code: 'BOSS_REPLY_ATTACHMENT_STATE_NOT_READY'
  })
  assert.deepEqual(await evaluate('clicks'), [])
  await reset()
  await evaluate("request.addEventListener('mousedown', () => " + reorder + ', {once:true})')
  await assert.rejects(performBossReplyToolbarAction(opts), {
    code: 'ELEMENT_CHANGED_BEFORE_RELEASE'
  })
  assert.deepEqual(await evaluate('clicks'), [])
  await reset()
  assert.equal((await sendBossFixedReply(opts)).status, 'SUCCESS')
  assert.deepEqual(await evaluate('clicks'), ['send', 'phraseToggle'])
  await reset()
  beforeClick = "document.querySelector('.geek-item').dataset.id = 'changed'"
  await assert.rejects(sendBossFixedReply(opts), { code: 'ELEMENT_NOT_FOUND' })
  assert.deepEqual(await evaluate('clicks'), [])
  globalThis.setTimeout = timer
  win.destroy()
}

app
  .whenReady()
  .then(run)
  .then(() => {
    console.log('回复定位模拟页验证通过')
    app.exit(0)
  })
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
