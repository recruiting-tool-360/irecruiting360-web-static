/* eslint-disable @typescript-eslint/explicit-function-return-type -- Electron 本地 DOM 回归脚本 */
// 在 electron/ 下执行 node_modules/.bin/electron tests/reply-attachment.mjs。
// 内存 iframe 运行正式探测和拼接代码，输入和取帧使用合成文档，无需登录或网络。
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'
import { buildSync } from 'esbuild'

app.setPath('userData', mkdtempSync(join(tmpdir(), 'reply-attachment-')))

async function simulate(mode) {
  const total = mode === 'long' ? 8696 : mode === 'single' ? 730 : 1241
  const scale = mode === 'retina' ? 2 : 1
  const doc = document.querySelector('iframe').contentDocument
  doc.body.innerHTML = `<style>body{margin:0}.bzl-office-pdf{overflow:auto;height:730px}
    .pdfViewer{height:${total}px}.page{height:1px}</style>
    <div class="bzl-office-pdf"><div class="pdfViewer">${'<div class="page"></div>'.repeat(7)}</div></div>`
  const viewer = doc.querySelector('.pdfViewer')
  const scroller = doc.querySelector('.bzl-office-pdf')
  const addPage = () => viewer.insertAdjacentHTML('beforeend', '<div class="page"></div>')
  const changes = []
  let stopped = false
  let captures = 0
  const sheet = document.createElement('canvas')
  sheet.width = scroller.clientWidth * scale
  sheet.height = total * scale
  const ctx = sheet.getContext('2d')
  ctx.scale(scale, scale)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, sheet.width, total)
  ctx.fillStyle = '#123'
  for (let y = 0; y < total; y += 29) ctx.fillRect(5, y, 120 + (y % 217), 9)
  window.__IKUAIZHAO_NATIVE__ = {
    runtimeLog: {
      record(event) {
        if (event.step === 'attachment.layout') {
          changes.push(event.changes)
          if (mode === 'stop') stopped = true
        }
        if (event.phase === 'CAPTURED' && event.coveredHeight === total && mode === 'bottom')
          addPage()
      }
    }
  }
  window.api = {
    automation: {
      async evalOnTab({ code }) {
        if (mode === 'unstable' && scroller.scrollTop > 0) addPage()
        return { ok: true, result: window.eval(code) }
      },
      async mouseWheel({ deltaY }) {
        scroller.scrollTop -= deltaY
        const top = scroller.scrollTop
        if (mode === 'long') {
          if (top === 1533 || top === 3066) addPage()
          if (top === 2044) viewer.lastChild.remove()
        } else if (['stop', 'shift', 'height', 'resize', 'retina'].includes(mode)) {
          addPage()
          if (mode === 'height') viewer.style.height = '1500px'
          if (mode === 'resize') scroller.style.height = '710px'
        }
        return { ok: true }
      },
      async captureTab({ rect }) {
        captures++
        if (mode === 'during' && captures === 3) addPage()
        const frame = document.createElement('canvas')
        frame.width = rect.width * scale
        frame.height = rect.height * scale
        const top = scroller.scrollTop
        const shift = mode === 'shift' && top > 0 ? 12 : 0
        frame.getContext('2d').drawImage(sheet, 0, (shift - top) * scale)
        return { ok: true, data: { base64: frame.toDataURL().split(',')[1] } }
      }
    }
  }
  try {
    const result = await window.screenshot.captureBossReplyAttachmentLongScreenshot('mock', {
      shouldAbort: () => stopped
    })
    const image = new Image()
    image.src = 'data:image/png;base64,' + result.base64
    await image.decode()
    const output = document.createElement('canvas')
    output.width = image.width
    output.height = image.height
    output.getContext('2d').drawImage(image, 0, 0)
    const bytes = (canvas) =>
      canvas.getContext('2d').getImageData(0, 0, canvas.width, image.height).data
    const expected = bytes(sheet)
    const matches = bytes(output).every((byte, i) => byte === expected[i])
    return {
      changes,
      captures,
      matches,
      height: image.height,
      complete: result.complete,
      reason: result.endReason,
      positions: result.scrollPositions
    }
  } catch (error) {
    return { error: error.code || error.message }
  }
}

async function run() {
  const win = new BrowserWindow({
    show: false,
    width: 640,
    height: 880,
    webPreferences: { partition: 'reply-attachment-test', backgroundThrottling: false }
  })
  const wc = win.webContents
  const html =
    '<div class="resume-common-dialog"><iframe class="attachment-iframe" width="420" height="730"></iframe></div>'
  await wc.loadURL('data:text/html,' + encodeURIComponent(html))
  const bundle = buildSync({
    entryPoints: [
      fileURLToPath(new URL('../../src/util/automation/bossResumeScreenshot.js', import.meta.url))
    ],
    bundle: true,
    write: false,
    globalName: 'screenshot',
    define: { 'process.env.NODE_ENV': '"test"' }
  })
  await wc.executeJavaScript(
    bundle.outputFiles[0].text +
      `
    window.screenshot = screenshot;
    const timer = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms) => timer(fn, ms < 10000 ? 0 : ms);
    void 0`
  )
  const check = async (mode) => {
    const result = await wc.executeJavaScript(`(${simulate.toString()})('${mode}')`)
    console.log(mode, result.reason || result.error, result.height, result.matches)
    return result
  }
  for (const mode of ['long', 'during', 'bottom', 'single', 'normal', 'retina']) {
    const result = await check(mode)
    assert.equal(result.complete, true)
    assert.equal(result.matches, true)
    assert.equal(
      result.height,
      mode === 'long' ? 8696 : mode === 'single' ? 730 : mode === 'retina' ? 2482 : 1241
    )
    if (mode === 'long') {
      assert.deepEqual(result.positions.slice(0, 4), [0, 511, 1022, 1533])
      assert.deepEqual(
        result.changes.map((c) => c.innerPageCount),
        [
          [7, 8],
          [8, 7],
          [7, 8]
        ]
      )
    } else if (['during', 'bottom'].includes(mode)) {
      assert.equal(result.captures, 6)
      assert.equal(result.changes.length, 1)
    } else {
      assert.equal(result.captures, mode === 'single' ? 2 : 4)
    }
  }
  for (const [mode, reason] of Object.entries({
    shift: 'ATTACHMENT_OVERLAP_MISMATCH',
    height: 'ATTACHMENT_LAYOUT_CHANGED',
    resize: 'ATTACHMENT_LAYOUT_CHANGED',
    unstable: 'ATTACHMENT_LAYOUT_UNSTABLE'
  })) {
    const result = await check(mode)
    assert.equal(result.reason, reason)
    assert.equal(result.complete, false)
    assert.equal(result.matches, true)
    assert.equal(result.height, 730)
  }
  assert.equal((await check('stop')).error, 'TASK_STOPPED')
  win.destroy()
}

app
  .whenReady()
  .then(run)
  .then(() => app.exit(0))
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
