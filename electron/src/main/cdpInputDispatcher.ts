/**
 * CDP Input 模拟点击 / 输入（同进程 CDP，零反爬指纹）
 *
 * 跟 `siteNetworkCapture.ts` 共用同一套 `webContents.debugger`：
 *   - 不开 `--remote-debugging-port`（2026-05-18 二次事故已实测：哪怕不连 Playwright，
 *     只要开了这个 switch，BOSS 反爬就识别。详见 docs/boss地址资料.md "二次事故"区）
 *   - 不连 WebSocket，不暴露 navigator.webdriver
 *   - `Input.dispatchMouseEvent` 发出的鼠标事件 `isTrusted=true`，从 BOSS 页面 JS
 *     的视角看跟用户真实点击**完全无差别**
 *
 * 元素定位策略：
 *   1) 主 frame 先 `document.querySelector(selector)`
 *   2) 找不到再扫所有同源 iframe（BOSS 推荐宿主页 + iframe 同 zhipin.com 域），
 *      `iframe.contentDocument.querySelector(selector)`
 *   3) 找到后用 `getBoundingClientRect()` + iframe 自身 offset 拿 viewport 绝对坐标
 *   4) 主进程用这个坐标发 `Input.dispatchMouseEvent` 三连：mouseMoved → mousePressed → mouseReleased
 *
 * 安全：本模块**只对外暴露 click**，不暴露 type / keypress 等，避免被滥用做密码输入之类。
 */

import type { ReplyClickGuard } from '../types/replyClick'
import { canContinueInput, inputPowerGeneration } from './systemPower'
import { nextClickId, observeRelease, safeTag } from './clickDiagnostics'
import { recordRuntimeEvent, captureRuntimeTask } from './runtimeLog'
import type { Debugger, WebContents } from 'electron'

/** 鼠标按下到释放的默认 dwell（ms），50ms 接近真实人类点击 */
const DEFAULT_PRESS_HOLD_MS = 50
const BOSS_REPLY_INPUT_SELECTOR = '#boss-chat-editor-input[contenteditable="true"]'
const BOSS_REPLY_INPUT_START_DELAY_MIN_MS = 140
const BOSS_REPLY_INPUT_START_DELAY_MAX_MS = 320
const BOSS_REPLY_INPUT_CHAR_DELAY_MIN_MS = 28
const BOSS_REPLY_INPUT_CHAR_DELAY_MAX_MS = 86
const BOSS_REPLY_INPUT_PUNCTUATION_DELAY_MIN_MS = 110
const BOSS_REPLY_INPUT_PUNCTUATION_DELAY_MAX_MS = 240
const BOSS_REPLY_INPUT_END_DELAY_MIN_MS = 160
const BOSS_REPLY_INPUT_END_DELAY_MAX_MS = 360
const BOSS_REPLY_INPUT_MAX_ATTEMPTS = 2
const BOSS_REPLY_INPUT_TYPO_PROBABILITY = 0.035
const BOSS_REPLY_INPUT_MAX_CORRECTIONS = 2

interface AsciiKeyDescriptor {
  key: string
  code: string
  windowsVirtualKeyCode: number
  modifiers: number
}

interface BossReplyTypingStats {
  asciiKeyEventCount: number
  unicodeInsertCount: number
  correctionCount: number
}

const sleep = (durationMs: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, durationMs))

function randomInteger(minimum: number, maximum: number): number {
  return minimum + Math.floor(Math.random() * (maximum - minimum + 1))
}

function isChinesePunctuation(character: string): boolean {
  return /[\u2014\u2026\u3001\u3002\u2018\u2019\u201c\u201d\uff01\uff0c\uff1a\uff1b\uff1f]/u.test(
    character
  )
}

function isPrintableAscii(character: string): boolean {
  return /^[\x20-\x7e]$/.test(character)
}

function describeAsciiKey(character: string): AsciiKeyDescriptor | null {
  if (!isPrintableAscii(character)) return null
  if (/[a-z]/i.test(character)) {
    const upper = character.toUpperCase()
    return {
      key: character,
      code: `Key${upper}`,
      windowsVirtualKeyCode: upper.charCodeAt(0),
      modifiers: character === upper ? 8 : 0
    }
  }
  if (/[0-9]/.test(character)) {
    return {
      key: character,
      code: `Digit${character}`,
      windowsVirtualKeyCode: character.charCodeAt(0),
      modifiers: 0
    }
  }
  if (character === ' ') {
    return { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 0 }
  }

  const punctuation: Record<string, Omit<AsciiKeyDescriptor, 'key'>> = {
    '`': { code: 'Backquote', windowsVirtualKeyCode: 192, modifiers: 0 },
    '~': { code: 'Backquote', windowsVirtualKeyCode: 192, modifiers: 8 },
    '!': { code: 'Digit1', windowsVirtualKeyCode: 49, modifiers: 8 },
    '@': { code: 'Digit2', windowsVirtualKeyCode: 50, modifiers: 8 },
    '#': { code: 'Digit3', windowsVirtualKeyCode: 51, modifiers: 8 },
    $: { code: 'Digit4', windowsVirtualKeyCode: 52, modifiers: 8 },
    '%': { code: 'Digit5', windowsVirtualKeyCode: 53, modifiers: 8 },
    '^': { code: 'Digit6', windowsVirtualKeyCode: 54, modifiers: 8 },
    '&': { code: 'Digit7', windowsVirtualKeyCode: 55, modifiers: 8 },
    '*': { code: 'Digit8', windowsVirtualKeyCode: 56, modifiers: 8 },
    '(': { code: 'Digit9', windowsVirtualKeyCode: 57, modifiers: 8 },
    ')': { code: 'Digit0', windowsVirtualKeyCode: 48, modifiers: 8 },
    '-': { code: 'Minus', windowsVirtualKeyCode: 189, modifiers: 0 },
    _: { code: 'Minus', windowsVirtualKeyCode: 189, modifiers: 8 },
    '=': { code: 'Equal', windowsVirtualKeyCode: 187, modifiers: 0 },
    '+': { code: 'Equal', windowsVirtualKeyCode: 187, modifiers: 8 },
    '[': { code: 'BracketLeft', windowsVirtualKeyCode: 219, modifiers: 0 },
    '{': { code: 'BracketLeft', windowsVirtualKeyCode: 219, modifiers: 8 },
    ']': { code: 'BracketRight', windowsVirtualKeyCode: 221, modifiers: 0 },
    '}': { code: 'BracketRight', windowsVirtualKeyCode: 221, modifiers: 8 },
    '\\': { code: 'Backslash', windowsVirtualKeyCode: 220, modifiers: 0 },
    '|': { code: 'Backslash', windowsVirtualKeyCode: 220, modifiers: 8 },
    ';': { code: 'Semicolon', windowsVirtualKeyCode: 186, modifiers: 0 },
    ':': { code: 'Semicolon', windowsVirtualKeyCode: 186, modifiers: 8 },
    "'": { code: 'Quote', windowsVirtualKeyCode: 222, modifiers: 0 },
    '"': { code: 'Quote', windowsVirtualKeyCode: 222, modifiers: 8 },
    ',': { code: 'Comma', windowsVirtualKeyCode: 188, modifiers: 0 },
    '<': { code: 'Comma', windowsVirtualKeyCode: 188, modifiers: 8 },
    '.': { code: 'Period', windowsVirtualKeyCode: 190, modifiers: 0 },
    '>': { code: 'Period', windowsVirtualKeyCode: 190, modifiers: 8 },
    '/': { code: 'Slash', windowsVirtualKeyCode: 191, modifiers: 0 },
    '?': { code: 'Slash', windowsVirtualKeyCode: 191, modifiers: 8 }
  }
  const descriptor = punctuation[character]
  return descriptor ? { key: character, ...descriptor } : null
}

export interface ClickResult {
  ok: boolean
  data?: {
    x: number
    y: number
    width: number
    height: number
    /** 元素在哪个 frame 找到的：主页面 / iframe href substring */
    foundIn: 'mainFrame' | string
    elapsedMs: number
  }
  error?: {
    code:
      | 'BAD_REQUEST'
      | 'WC_DESTROYED'
      | 'CDP_NOT_ATTACHED'
      | 'SYSTEM_SUSPEND'
      | 'ELEMENT_NOT_FOUND'
      | 'ELEMENT_NOT_VISIBLE'
      | 'ELEMENT_OCCLUDED'
      | 'ELEMENT_HIT_TEST_UNAVAILABLE'
      | 'ELEMENT_NOT_STABLE'
      | 'ELEMENT_CHANGED_BEFORE_RELEASE'
      | 'DISPATCH_FAILED'
    message: string
  }
  /** 调试 log */
  logs: string[]
}

export interface TextInputResult {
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
  error?: {
    code:
      | 'BAD_REQUEST'
      | 'WC_DESTROYED'
      | 'CDP_NOT_ATTACHED'
      | 'ELEMENT_NOT_FOUND'
      | 'INPUT_NOT_EDITABLE'
      | 'INPUT_NOT_EMPTY'
      | 'INPUT_CLEAR_FAILED'
      | 'INPUT_VERIFY_FAILED'
      | 'DISPATCH_FAILED'
    message: string
  }
  logs: string[]
}

interface FindElementResult {
  found: boolean
  x?: number
  y?: number
  width?: number
  height?: number
  visible?: boolean
  hitTest?: 'target' | 'descendant' | 'ancestor' | 'host' | 'none' | 'other'
  hitTag?: string
  hitClass?: string
  hitText?: string
  hitFrameIndex?: number
  frameDepth?: number
  /** 'mainFrame' 或 iframe src 关键字 */
  foundIn?: string
  /** 没找到时附带的诊断信息（看到了哪些匹配 / iframe） */
  diag?: string[]
}

/**
 * 用 `wc.executeJavaScript` 跑一段查找逻辑，返回元素的 viewport 绝对坐标。
 *
 * 这段 JS 在主 frame 跑，但能 recursive 进入**同源** iframe 找元素。
 * BOSS 推荐宿主 chat/recommend 跟内嵌 iframe /web/frame/recommend 同 zhipin.com 域，
 * `iframe.contentDocument` 可读 → 完美适配 BOSS 推荐场景。
 */
async function findElement(
  wc: WebContents,
  selector: string,
  guard?: ReplyClickGuard
): Promise<FindElementResult> {
  // 用 JSON.stringify 让 selector 字符串安全嵌入（防止 ' " 之类导致语法错）
  const sel = JSON.stringify(selector)
  const script = `(function findElement_${Date.now()}() {
    var diag = [];
    var selector = ${sel};
    var selectorParts = selector.split(/\\s*>>>\\s*/).filter(function(part) {
      return part && part.trim();
    });
    if (!selectorParts.length) {
      return { found: false, diag: ['empty selector'] };
    }
    function querySelectorDeep(doc) {
      if (selectorParts.length === 1) {
        return doc.querySelector(selector);
      }
      var current = [];
      var firstNodes = doc.querySelectorAll(selectorParts[0]);
      for (var i = 0; i < firstNodes.length; i++) current.push(firstNodes[i]);
      for (var partIndex = 1; partIndex < selectorParts.length; partIndex++) {
        var next = [];
        for (var nodeIndex = 0; nodeIndex < current.length; nodeIndex++) {
          var root = current[nodeIndex] && current[nodeIndex].shadowRoot;
          if (!root) continue;
          var matched = root.querySelectorAll(selectorParts[partIndex]);
          for (var matchIndex = 0; matchIndex < matched.length; matchIndex++) {
            next.push(matched[matchIndex]);
          }
        }
        current = next;
        if (!current.length) break;
      }
      return current[0] || null;
    }
    function rectAbsolute(el, frame) {
      var r = el.getBoundingClientRect();
      var localX = r.left + r.width / 2;
      var localY = r.top + r.height / 2;
      var frameChain = [{
        frame: frame,
        x: localX,
        y: localY,
        childFrameElement: null
      }];
      var current = frame;
      while (current && current.frameElement) {
        var frameElement = current.frameElement;
        var frameRect = frameElement.getBoundingClientRect();
        var childEntry = frameChain[frameChain.length - 1];
        var parentX = childEntry.x + frameRect.left;
        var parentY = childEntry.y + frameRect.top;
        try {
          current = current.parent;
        } catch (e) {
          break;
        }
        frameChain.push({
          frame: current,
          x: parentX,
          y: parentY,
          childFrameElement: frameElement
        });
      }
      frameChain.reverse();
      var topEntry = frameChain[0] || { x: localX, y: localY, frame: window };
      var topWindow = topEntry.frame;
      var style = null;
      try {
        style = frame.document.defaultView
          ? frame.document.defaultView.getComputedStyle(el)
          : null;
      } catch (e) {}
      var opacity = style && style.opacity !== '' ? Number(style.opacity) : 1;
      var visible = (
        el.isConnected !== false &&
        r.width > 0 && r.height > 0 &&
        (!style || style.display !== 'none') &&
        (!style || (style.visibility !== 'hidden' && style.visibility !== 'collapse')) &&
        (!Number.isFinite(opacity) || opacity > 0) &&
        (!style || style.pointerEvents !== 'none') &&
        topEntry.x >= 0 && topEntry.y >= 0 &&
        topEntry.x <= (topWindow.innerWidth || 0) &&
        topEntry.y <= (topWindow.innerHeight || 0)
      );
      var hit = null;
      var hitTest = 'none';
      var hitFrameIndex = -1;
      for (var chainIndex = 0; chainIndex < frameChain.length; chainIndex++) {
        var frameEntry = frameChain[chainIndex];
        hitFrameIndex = chainIndex;
        try {
          hit = frameEntry.frame.document.elementFromPoint(frameEntry.x, frameEntry.y);
        } catch (e) {
          hit = null;
        }
        if (!hit) {
          hitTest = 'none';
          break;
        }
        if (frameEntry.childFrameElement) {
          if (
            hit !== frameEntry.childFrameElement &&
            !frameEntry.childFrameElement.contains(hit)
          ) {
            hitTest = 'other';
            break;
          }
          hitTest = 'host';
          continue;
        }
        var root = el.getRootNode && el.getRootNode();
        var host = root && root.host;
        if (hit === el || el.contains(hit)) hitTest = 'target';
        else if (hit.contains(el)) hitTest = 'ancestor';
        else if (host && (hit === host || hit.contains(host))) hitTest = 'host';
        else hitTest = 'other';
      }
      var hitText = '';
      try {
        hitText = String((hit && (hit.innerText || hit.textContent)) || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
      } catch (e) {}
      return {
        x: topEntry.x,
        y: topEntry.y,
        width: r.width,
        height: r.height,
        visible: visible,
        hitTest: hitTest,
        hitTag: hit ? String(hit.tagName || '').toLowerCase() : '',
        hitClass: hit ? String(hit.className || '').slice(0, 120) : '',
        hitText: hitText,
        hitFrameIndex: hitFrameIndex,
        frameDepth: frameChain.length
      };
    }
    // 原生位置选择器可能在 IPC 或鼠标移入期间命中另一个动作。
    // 每次测量（含按下前、释放前）均在同一次页面执行中先核对目标，再取坐标。
    var guard = ${JSON.stringify(guard ?? null)};
    if (guard) {
      var missing = { found: false };
      var index = guard.frameIndex ?? -1;
      var frame = index === -1 ? window : document.querySelectorAll('iframe')[index]?.contentWindow;
      if (!frame) return missing;
      var matches = frame.document.querySelectorAll(selector);
      if (matches.length !== 1) return missing;
      var target = matches[0];
      if (target.matches(':disabled, [disabled], [aria-disabled="true"], .disabled')) return missing;
      if (guard.label) {
        var labelNode = guard.label === '未读' ? target :
          target.closest('.operate-icon-item')?.querySelector('.operate-btn');
        var text = String(labelNode?.textContent || '').replace(/\\s+/g, ' ').trim();
        if (text !== guard.label) return missing;
        if (guard.label === '未读' && target.classList.contains('active')) return missing;
      }
      if (guard.dataId) {
        var selected = document.querySelectorAll(
          '.user-list .geek-item[data-id]:is(.active,.selected,[aria-selected="true"])'
        );
        for (var row of selected) {
          if (row.getAttribute('data-id').trim() !== guard.dataId) return missing;
        }
      }
      return Object.assign({ found: true, foundIn: index === -1 ? 'mainFrame' : 'iframe[' + index + ']' },
        rectAbsolute(target, frame));
    }
    // 1) 主 frame
    try {
      var el = querySelectorDeep(document);
      if (el) {
        var info = rectAbsolute(el, window);
        return Object.assign({ found: true, foundIn: 'mainFrame' }, info);
      }
      diag.push('mainFrame: selector ' + selector + ' = null');
    } catch (e) {
      diag.push('mainFrame query err: ' + (e && e.message || e));
    }
    // 2) 同源 iframe（recursive 一层即可，BOSS 推荐就一层）
    var iframes = document.querySelectorAll('iframe');
    diag.push('iframes count = ' + iframes.length);
    for (var i = 0; i < iframes.length; i++) {
      var iframe = iframes[i];
      var src = iframe.src || iframe.getAttribute('src') || '';
      try {
        var idoc = iframe.contentDocument;
        if (!idoc) { diag.push('iframe[' + i + '] src=' + src + ' contentDocument=null (cross-origin?)'); continue; }
        var iel = querySelectorDeep(idoc);
        if (iel) {
          var info2 = rectAbsolute(iel, iframe.contentWindow || window);
          return Object.assign({ found: true, foundIn: src || ('iframe[' + i + ']') }, info2);
        }
        diag.push('iframe[' + i + '] src=' + src + ' selector ' + selector + ' = null');
      } catch (e) {
        diag.push('iframe[' + i + '] src=' + src + ' err: ' + (e && e.message || e));
      }
    }
    return { found: false, diag: diag };
  })()`
  try {
    const r = (await wc.executeJavaScript(script, true)) as FindElementResult
    return r || { found: false }
  } catch (e) {
    return {
      found: false,
      diag: [`executeJavaScript err: ${(e as Error).message}`]
    }
  }
}

/**
 * 在指定 webContents 上，模拟用户点击一个 CSS selector 命中的元素。
 *
 * @param wc       目标 webContents（一般是某个招聘站 tab 的 view.webContents）
 * @param selector CSS selector，主进程内部会扫主 frame + 同源 iframe
 * @param opts.pressHoldMs  按下到释放的间隔（ms），默认 50。太短可能被风控识别。
 * @param opts.requireVisible 默认 true：元素必须在 viewport 内才点。
 * @param opts.strictHitTest 默认 false。敏感点击可开启：按下前和释放前都必须
 *   明确命中目标；目标在按住期间消失、移动或被遮挡时中止本次点击。
 */
type ClickOptions = {
  pressHoldMs?: number
  requireVisible?: boolean
  /** 先把真实鼠标移动到该元素，等待 hover UI 出现后再定位并点击 selector。 */
  hoverSelector?: string
  hoverWaitMs?: number
  strictHitTest?: boolean
  replyGuard?: ReplyClickGuard
}

interface ClickTrace {
  context: ReturnType<typeof captureRuntimeTask>
  id: number
  stage: string
  sample?: FindElementResult
}

export async function dispatchClick(
  wc: WebContents,
  selector: string,
  opts?: ClickOptions
): Promise<ClickResult> {
  const trace: ClickTrace = { id: nextClickId(), stage: 'LOCATE', context: captureRuntimeTask() }
  const result = await executeClick(wc, selector, trace, opts)
  recordRuntimeEvent({
    group: 'boss',
    ...trace.context,
    step: 'dom.click',
    phase: result.ok ? 'DISPATCHED' : 'FAILED',
    clickId: trace.id,
    clickStage: trace.stage,
    errorCode: result.error?.code,
    targetFound: trace.sample?.found,
    targetVisible: trace.sample?.visible,
    pointHit: trace.sample?.hitTest?.toUpperCase(),
    pointTag: safeTag(trace.sample?.hitTag)
  })
  return result
}

async function executeClick(
  wc: WebContents,
  selector: string,
  trace: ClickTrace,
  opts?: ClickOptions
): Promise<ClickResult> {
  const generation = inputPowerGeneration()
  const powerStop: ClickResult = {
    ok: false,
    error: { code: 'SYSTEM_SUSPEND', message: '电脑已休眠，点击已停止' },
    logs: []
  }
  if (!canContinueInput(generation)) return powerStop
  const inspect = async (target: string): Promise<FindElementResult> => {
    trace.sample = await findElement(
      wc,
      target,
      trace.stage === 'HOVER' ? undefined : opts?.replyGuard
    )
    return trace.sample
  }
  const logs: string[] = []
  const log = (m: string): void => {
    logs.push(`[${new Date().toISOString()}] ${m}`)
    console.log(`[cdpInput] ${m}`)
  }

  if (!wc || wc.isDestroyed()) {
    return { ok: false, error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }, logs }
  }
  if (typeof selector !== 'string' || !selector.trim()) {
    return { ok: false, error: { code: 'BAD_REQUEST', message: 'selector required' }, logs }
  }

  const startedAt = Date.now()
  const pressHoldMs = opts?.pressHoldMs ?? DEFAULT_PRESS_HOLD_MS
  const requireVisible = opts?.requireVisible !== false
  const hoverSelector = opts?.hoverSelector?.trim() || ''
  const hoverWaitMs = Math.max(0, opts?.hoverWaitMs ?? 180)
  const strictHitTest = opts?.strictHitTest === true || Boolean(opts?.replyGuard)
  const isExactHit = (candidate: FindElementResult): boolean =>
    candidate.found === true &&
    (!opts?.replyGuard || candidate.visible === true) &&
    (candidate.hitTest === 'target' ||
      candidate.hitTest === 'descendant' ||
      candidate.hitTest === 'host')

  // 1) debugger attach 检查。如果 siteNetworkCapture 已经 attach 过（招聘站 tab 创建时
  //    自动 attach），这里直接复用；否则现 attach 一次。
  let dbg: Debugger
  try {
    dbg = wc.debugger
    if (!dbg.isAttached()) {
      log('debugger not attached, attaching now')
      dbg.attach('1.3')
    }
  } catch (e) {
    return {
      ok: false,
      error: { code: 'CDP_NOT_ATTACHED', message: (e as Error).message },
      logs
    }
  }

  // 2) 可选：先真实 hover 容器。用于 BOSS 互动页这类“鼠标移入卡片才显示操作按钮”的 UI。
  if (hoverSelector) {
    log(`querying hover element: ${hoverSelector}`)
    trace.stage = 'HOVER'
    const hoverFound = await inspect(hoverSelector)
    if (!hoverFound.found || !hoverFound.visible) {
      return {
        ok: false,
        error: {
          code: hoverFound.found ? 'ELEMENT_NOT_VISIBLE' : 'ELEMENT_NOT_FOUND',
          message: `hover selector "${hoverSelector}" ${
            hoverFound.found ? 'is not visible' : 'was not found'
          }`
        },
        logs
      }
    }
    const hoverX = Number(hoverFound.x)
    const hoverY = Number(hoverFound.y)
    if (!Number.isFinite(hoverX) || !Number.isFinite(hoverY)) {
      return {
        ok: false,
        error: {
          code: 'ELEMENT_NOT_VISIBLE',
          message: `invalid hover coords x=${hoverX} y=${hoverY}`
        },
        logs
      }
    }
    await dbg.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: hoverX,
      y: hoverY,
      button: 'none',
      buttons: 0,
      modifiers: 0
    })
    if (hoverWaitMs > 0) await new Promise((r) => setTimeout(r, hoverWaitMs))
  }

  // 3) 找元素 + 拿坐标。hover 后重新查询，确保刚出现的按钮已有真实尺寸。
  // 回复任务的原生选择器包含会话或职位标识。定位仍用原值，日志和 IPC 错误不回显。
  const sensitive = Boolean(opts?.replyGuard?.dataId) || /\[(?:data-id|value)=/i.test(selector)
  const targetLabel = sensitive ? '[redacted selector]' : selector
  log(`querying element: ${targetLabel}`)
  trace.stage = 'LOCATE'
  const found = await inspect(selector)
  if (!found.found) {
    if (opts?.replyGuard) {
      return {
        ok: false,
        error: { code: 'ELEMENT_NOT_FOUND', message: '回复点击目标已变化或不可用' },
        logs
      }
    }
    return {
      ok: false,
      error: {
        code: 'ELEMENT_NOT_FOUND',
        message: `selector "${targetLabel}" not found in mainFrame or same-origin iframes; diag: ${(sensitive
          ? []
          : found.diag || []
        ).join(' | ')}`
      },
      logs
    }
  }
  log(
    `found ${targetLabel} in ${found.foundIn}, center=(${found.x},${found.y}) size=${found.width}x${found.height} visible=${found.visible} hitTest=${found.hitTest || 'unknown'}`
  )

  if (requireVisible && !found.visible) {
    return {
      ok: false,
      error: {
        code: 'ELEMENT_NOT_VISIBLE',
        message: `element found but not in viewport (x=${found.x}, y=${found.y})`
      },
      logs
    }
  }

  if (found.hitTest === 'other' || found.hitTest === 'ancestor') {
    return {
      ok: false,
      error: {
        code: 'ELEMENT_OCCLUDED',
        message:
          `element is covered at click point; hitTest=${found.hitTest || 'unknown'} ` +
          `hit=${found.hitTag || 'unknown'}.${found.hitClass || ''} ` +
          `text="${sensitive ? '' : found.hitText || ''}"`
      },
      logs
    }
  }
  if (found.hitTest === 'none') {
    if (strictHitTest) {
      return {
        ok: false,
        error: {
          code: 'ELEMENT_HIT_TEST_UNAVAILABLE',
          message:
            `strict click requires an exact hit test at ${targetLabel}; ` +
            `frame=${found.hitFrameIndex ?? 'unknown'}/${found.frameDepth ?? 'unknown'}`
        },
        logs
      }
    }
    log(
      `hit test unavailable at ${targetLabel}, continuing with exact selector; ` +
        `frame=${found.hitFrameIndex ?? 'unknown'}/${found.frameDepth ?? 'unknown'}`
    )
  }
  if (
    strictHitTest &&
    found.hitTest !== 'target' &&
    found.hitTest !== 'descendant' &&
    found.hitTest !== 'host'
  ) {
    return {
      ok: false,
      error: {
        code: 'ELEMENT_OCCLUDED',
        message:
          `strict click did not resolve to the target; hitTest=${found.hitTest || 'unknown'} ` +
          `hit=${found.hitTag || 'unknown'}.${found.hitClass || ''} ` +
          `text="${sensitive ? '' : found.hitText || ''}"`
      },
      logs
    }
  }

  let x = Number(found.x)
  let y = Number(found.y)
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return {
      ok: false,
      error: { code: 'ELEMENT_NOT_VISIBLE', message: `invalid coords x=${x} y=${y}` },
      logs
    }
  }

  // 4) 发 CDP Input 三连：mouseMoved → mousePressed → mouseReleased
  //    `Input.dispatchMouseEvent` 产生的事件 isTrusted=true，BOSS 视角下跟用户真实点击无差别。
  try {
    await dbg.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'none',
      buttons: 0,
      modifiers: 0
    })

    if (strictHitTest) {
      const hasMoved = (candidate: FindElementResult): boolean =>
        Number.isFinite(Number(candidate.x)) &&
        Number.isFinite(Number(candidate.y)) &&
        (Math.abs(Number(candidate.x) - x) > 1.5 || Math.abs(Number(candidate.y) - y) > 1.5)

      let stableCheck = found
      let stabilized = false
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await new Promise((r) => setTimeout(r, 70))
        stableCheck = await inspect(selector)
        if (!isExactHit(stableCheck)) break
        if (!hasMoved(stableCheck)) {
          stabilized = true
          break
        }
        x = Number(stableCheck.x)
        y = Number(stableCheck.y)
        log(`strict target still moving before press, following to (${x},${y})`)
        await dbg.sendCommand('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x,
          y,
          button: 'none',
          buttons: 0,
          modifiers: 0
        })
      }
      if (!stabilized) {
        await new Promise((r) => setTimeout(r, 70))
        stableCheck = await inspect(selector)
        if (isExactHit(stableCheck) && !hasMoved(stableCheck)) {
          stabilized = true
        }
      }
      if (!stabilized) {
        return {
          ok: false,
          error: {
            code: 'ELEMENT_NOT_STABLE',
            message:
              `target did not stabilize before press; hitTest=${stableCheck.hitTest || 'unknown'} ` +
              `center=(${stableCheck.x ?? 'unknown'},${stableCheck.y ?? 'unknown'})`
          },
          logs
        }
      }
      log(`strict target stable before press at (${x},${y})`)
    }

    if (!canContinueInput(generation)) return powerStop
    observeRelease(wc, x, y, trace.id, trace.context)
    trace.stage = 'PRESS'
    log(`dispatching Input.dispatchMouseEvent at (${x}, ${y})`)
    await dbg.sendCommand('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
      modifiers: 0
    })
    // 模拟"按住"50ms，让 BOSS 风控看到的 timing 接近真实人类
    await new Promise((r) => setTimeout(r, pressHoldMs))

    if (strictHitTest) {
      let releaseCheck = await inspect(selector)
      let releaseReady = false
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (!isExactHit(releaseCheck)) break
        const nextX = Number(releaseCheck.x)
        const nextY = Number(releaseCheck.y)
        const moved = Math.abs(nextX - x) > 1.5 || Math.abs(nextY - y) > 1.5
        if (!moved) {
          releaseReady = true
          break
        }
        x = nextX
        y = nextY
        log(`strict target moved while pressed, following to (${x},${y})`)
        await dbg.sendCommand('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x,
          y,
          button: 'none',
          buttons: 1,
          modifiers: 0
        })
        await new Promise((r) => setTimeout(r, 40))
        releaseCheck = await inspect(selector)
      }
      if (!releaseReady && isExactHit(releaseCheck)) {
        const finalX = Number(releaseCheck.x)
        const finalY = Number(releaseCheck.y)
        if (Math.abs(finalX - x) <= 1.5 && Math.abs(finalY - y) <= 1.5) {
          releaseReady = true
        }
      }
      if (!releaseReady) {
        const reason = !releaseCheck.found
          ? 'target disappeared'
          : `hit changed or kept moving; hitTest=${releaseCheck.hitTest || 'unknown'} ` +
            `center=(${releaseCheck.x ?? 'unknown'},${releaseCheck.y ?? 'unknown'})`
        log(`strict click canceled before release: ${reason}`)
        // 不向已变化的目标发正常 mouseUp。先在安全坐标释放按键，避免浏览器
        // 把 mouseup 落到菜单消失后的下层职位卡片上。
        try {
          await dbg.sendCommand('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: 1,
            y: 1,
            button: 'left',
            buttons: 0,
            clickCount: 1,
            modifiers: 0
          })
          log('mouseReleased canceled at safe point')
        } catch (releaseError) {
          log(`cancel mouseReleased failed: ${(releaseError as Error).message}`)
        }
        return {
          ok: false,
          error: {
            code: 'ELEMENT_CHANGED_BEFORE_RELEASE',
            message: `refused to release on changed target: ${reason}`
          },
          logs
        }
      }
      log(`strict release check ok at (${x},${y}) hitTest=${releaseCheck.hitTest}`)
    }

    if (!canContinueInput(generation)) {
      await dbg.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: 1,
        y: 1,
        button: 'left',
        buttons: 0,
        clickCount: 1
      })
      return powerStop
    }
    trace.stage = 'RELEASE'
    await dbg.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1,
      modifiers: 0
    })
    log('mouseReleased ok')
  } catch (e) {
    return {
      ok: false,
      error: { code: 'DISPATCH_FAILED', message: (e as Error).message },
      logs
    }
  }

  return {
    ok: true,
    data: {
      x,
      y,
      width: Number(found.width) || 0,
      height: Number(found.height) || 0,
      foundIn: found.foundIn || 'mainFrame',
      elapsedMs: Date.now() - startedAt
    },
    logs
  }
}

async function focusBossReplyInput(
  wc: WebContents,
  requireEmpty: boolean
): Promise<{ ok: boolean; code?: string }> {
  const selectorJson = JSON.stringify(BOSS_REPLY_INPUT_SELECTOR)
  const script = `(function () {
    const selector = ${selectorJson};
    const requireEmpty = ${JSON.stringify(requireEmpty)};
    function findInput(frame) {
      try {
        const direct = frame.document.querySelector(selector);
        if (direct) return direct;
        const iframes = Array.from(frame.document.querySelectorAll('iframe'));
        for (const iframe of iframes) {
          try {
            const nested = iframe.contentDocument?.querySelector(selector);
            if (nested) return nested;
          } catch (_e) {}
        }
      } catch (_e) {}
      return null;
    }
    const input = findInput(window);
    if (!input) return { ok: false, code: 'ELEMENT_NOT_FOUND' };
    if (input.getAttribute('contenteditable') !== 'true') {
      return { ok: false, code: 'INPUT_NOT_EDITABLE' };
    }
    if (requireEmpty && String(input.textContent || '').trim()) {
      return { ok: false, code: 'INPUT_NOT_EMPTY' };
    }
    input.focus();
    const ownerDocument = input.ownerDocument;
    const range = ownerDocument.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const selection = ownerDocument.defaultView?.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return { ok: true };
  })()`
  return (await wc.executeJavaScript(script, true)) as {
    ok: boolean
    code?: string
  }
}

async function readBossReplyInputState(
  wc: WebContents,
  expectedText = ''
): Promise<{
  ok: boolean
  code?: string
  matched?: boolean
  expectedLength?: number
  actualLength?: number
}> {
  const selectorJson = JSON.stringify(BOSS_REPLY_INPUT_SELECTOR)
  const verifyScript = `(function () {
    const selector = ${selectorJson};
    const expected = ${JSON.stringify(expectedText)};
    function normalize(value) {
      return String(value || '')
        .replace(/\\u200B/g, '')
        .replace(/\\u00A0/g, ' ')
        .replace(/\\s+/g, ' ')
        .trim();
    }
    function findInput(frame) {
      try {
        const direct = frame.document.querySelector(selector);
        if (direct) return direct;
        const iframes = Array.from(frame.document.querySelectorAll('iframe'));
        for (const iframe of iframes) {
          try {
            const nested = iframe.contentDocument?.querySelector(selector);
            if (nested) return nested;
          } catch (_e) {}
        }
      } catch (_e) {}
      return null;
    }
    const input = findInput(window);
    if (!input) return { ok: false, code: 'ELEMENT_NOT_FOUND' };
    const expectedText = normalize(expected);
    const actualText = normalize(input.textContent || '');
    return {
      ok: true,
      matched: actualText === expectedText,
      expectedLength: Array.from(expectedText).length,
      actualLength: Array.from(actualText).length
    };
  })()`
  return (await wc.executeJavaScript(verifyScript, true)) as {
    ok: boolean
    code?: string
    matched?: boolean
    expectedLength?: number
    actualLength?: number
  }
}

async function dispatchAsciiCharacter(
  dbg: Debugger,
  character: string,
  log: (message: string) => void
): Promise<boolean> {
  const descriptor = describeAsciiKey(character)
  if (!descriptor) return false
  const base = {
    key: descriptor.key,
    code: descriptor.code,
    windowsVirtualKeyCode: descriptor.windowsVirtualKeyCode,
    nativeVirtualKeyCode: descriptor.windowsVirtualKeyCode,
    modifiers: descriptor.modifiers
  }
  await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await dbg.sendCommand('Input.dispatchKeyEvent', {
    type: 'char',
    ...base,
    text: character,
    unmodifiedText: character
  })
  await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  log(`dispatched ASCII key=${JSON.stringify(character)} code=${descriptor.code}`)
  return true
}

async function dispatchBackspace(dbg: Debugger): Promise<void> {
  const base = {
    key: 'Backspace',
    code: 'Backspace',
    windowsVirtualKeyCode: 8,
    nativeVirtualKeyCode: 8,
    modifiers: 0
  }
  await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}

async function clearBossReplyInput(
  wc: WebContents,
  dbg: Debugger,
  log: (message: string) => void
): Promise<boolean> {
  const focusResult = await focusBossReplyInput(wc, false)
  if (!focusResult.ok) return false
  const selectAllModifiers = process.platform === 'darwin' ? 4 : 2
  const selectAll = {
    key: 'a',
    code: 'KeyA',
    windowsVirtualKeyCode: 65,
    nativeVirtualKeyCode: 65,
    modifiers: selectAllModifiers
  }
  await dbg.sendCommand('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    ...selectAll
  })
  await dbg.sendCommand('Input.dispatchKeyEvent', {
    type: 'keyUp',
    ...selectAll
  })
  await sleep(randomInteger(60, 120))
  await dispatchBackspace(dbg)
  await sleep(randomInteger(120, 240))
  const state = await readBossReplyInputState(wc, '')
  const cleared = state.ok === true && state.matched === true
  log(`clear reply input ok=${cleared}`)
  return cleared
}

function chooseAsciiTypo(character: string): string {
  if (/[a-z]/i.test(character)) return character.toLowerCase() === 'a' ? 's' : 'a'
  if (/[0-9]/.test(character)) return character === '0' ? '1' : '0'
  return ''
}

async function typeBossReplyHybridHumanize(
  dbg: Debugger,
  text: string,
  log: (message: string) => void
): Promise<BossReplyTypingStats> {
  const characters = Array.from(text)
  const stats: BossReplyTypingStats = {
    asciiKeyEventCount: 0,
    unicodeInsertCount: 0,
    correctionCount: 0
  }
  await sleep(
    randomInteger(BOSS_REPLY_INPUT_START_DELAY_MIN_MS, BOSS_REPLY_INPUT_START_DELAY_MAX_MS)
  )
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index]
    const typo = chooseAsciiTypo(character)
    if (
      typo &&
      stats.correctionCount < BOSS_REPLY_INPUT_MAX_CORRECTIONS &&
      Math.random() < BOSS_REPLY_INPUT_TYPO_PROBABILITY
    ) {
      await dispatchAsciiCharacter(dbg, typo, log)
      await sleep(randomInteger(70, 150))
      await dispatchBackspace(dbg)
      await sleep(randomInteger(45, 110))
      stats.correctionCount += 1
      stats.asciiKeyEventCount += 1
    }

    if (isPrintableAscii(character)) {
      if (!(await dispatchAsciiCharacter(dbg, character, log))) {
        await dbg.sendCommand('Input.insertText', { text: character })
        stats.unicodeInsertCount += 1
      } else {
        stats.asciiKeyEventCount += 1
      }
    } else {
      await dbg.sendCommand('Input.insertText', { text: character })
      stats.unicodeInsertCount += 1
    }
    if (index < characters.length - 1) {
      let delayMs = randomInteger(
        BOSS_REPLY_INPUT_CHAR_DELAY_MIN_MS,
        BOSS_REPLY_INPUT_CHAR_DELAY_MAX_MS
      )
      if (isChinesePunctuation(character)) {
        delayMs += randomInteger(
          BOSS_REPLY_INPUT_PUNCTUATION_DELAY_MIN_MS,
          BOSS_REPLY_INPUT_PUNCTUATION_DELAY_MAX_MS
        )
      }
      await sleep(delayMs)
    }
  }
  await sleep(randomInteger(BOSS_REPLY_INPUT_END_DELAY_MIN_MS, BOSS_REPLY_INPUT_END_DELAY_MAX_MS))
  return stats
}

/**
 * 只在 BOSS 固定回复输入框内写入文本。
 *
 * 选择器由主进程固定，渲染端不能传入任意 selector。ASCII 字符走
 * `Input.dispatchKeyEvent`，中文逐字走 `Input.insertText`；发送前必须校验
 * 完整文本，校验失败最多受控清空重输一次，仍不一致时不得点击发送。
 */
export async function dispatchBossReplyText(
  wc: WebContents,
  text: string
): Promise<TextInputResult> {
  const logs: string[] = []
  const log = (message: string): void => {
    logs.push(`[${new Date().toISOString()}] ${message}`)
    console.log(`[cdpInput] ${message}`)
  }
  const startedAt = Date.now()

  if (!wc || wc.isDestroyed()) {
    return { ok: false, error: { code: 'WC_DESTROYED', message: 'webContents destroyed' }, logs }
  }
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 500 ||
    text.includes(String.fromCharCode(0)) ||
    text.includes('\r') ||
    text.includes('\n')
  ) {
    return {
      ok: false,
      error: { code: 'BAD_REQUEST', message: 'text must be 1-500 chars without control newlines' },
      logs
    }
  }

  let dbg: Debugger
  try {
    dbg = wc.debugger
    if (!dbg.isAttached()) {
      log('debugger not attached, attaching now')
      dbg.attach('1.3')
    }
  } catch (e) {
    return {
      ok: false,
      error: { code: 'CDP_NOT_ATTACHED', message: (e as Error).message },
      logs
    }
  }

  try {
    log(`focusing BOSS reply input: ${BOSS_REPLY_INPUT_SELECTOR}`)
    const focusResult = await focusBossReplyInput(wc, true)
    if (!focusResult?.ok) {
      const code = focusResult?.code
      return {
        ok: false,
        error: {
          code:
            code === 'ELEMENT_NOT_FOUND'
              ? 'ELEMENT_NOT_FOUND'
              : code === 'INPUT_NOT_EMPTY'
                ? 'INPUT_NOT_EMPTY'
                : 'INPUT_NOT_EDITABLE',
          message: `BOSS reply input focus failed: ${code || 'UNKNOWN'}`
        },
        logs
      }
    }
    let aggregateStats: BossReplyTypingStats = {
      asciiKeyEventCount: 0,
      unicodeInsertCount: 0,
      correctionCount: 0
    }
    for (let attempt = 0; attempt < BOSS_REPLY_INPUT_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        log('reply input verification failed; clearing once before retry')
        if (!(await clearBossReplyInput(wc, dbg, log))) {
          return {
            ok: false,
            error: {
              code: 'INPUT_CLEAR_FAILED',
              message: 'BOSS reply input could not be cleared for retry'
            },
            logs
          }
        }
      }

      const stats = await typeBossReplyHybridHumanize(dbg, text, log)
      aggregateStats = {
        asciiKeyEventCount: aggregateStats.asciiKeyEventCount + stats.asciiKeyEventCount,
        unicodeInsertCount: aggregateStats.unicodeInsertCount + stats.unicodeInsertCount,
        correctionCount: aggregateStats.correctionCount + stats.correctionCount
      }
      const verifyResult = await readBossReplyInputState(wc, text)
      if (!verifyResult?.ok) {
        return {
          ok: false,
          error: {
            code:
              verifyResult?.code === 'ELEMENT_NOT_FOUND'
                ? 'ELEMENT_NOT_FOUND'
                : 'INPUT_VERIFY_FAILED',
            message: `BOSS reply input verify failed: ${verifyResult?.code || 'UNKNOWN'}`
          },
          logs
        }
      }
      if (verifyResult.matched === true) {
        log(`hybrid humanize input verified textLength=${text.length} attempt=${attempt + 1}`)
        return {
          ok: true,
          data: {
            selector: BOSS_REPLY_INPUT_SELECTOR,
            textLength: text.length,
            inputMode: 'hybridHumanize',
            retryCount: attempt,
            asciiKeyEventCount: aggregateStats.asciiKeyEventCount,
            unicodeInsertCount: aggregateStats.unicodeInsertCount,
            correctionCount: aggregateStats.correctionCount,
            elapsedMs: Date.now() - startedAt
          },
          logs
        }
      }
      log(
        `hybrid humanize input mismatch attempt=${attempt + 1} expectedLength=${Number(
          verifyResult.expectedLength
        )} actualLength=${Number(verifyResult.actualLength)}`
      )
    }
    return {
      ok: false,
      error: {
        code: 'INPUT_VERIFY_FAILED',
        message: 'BOSS reply input text still does not match after one retry'
      },
      logs
    }
  } catch (e) {
    return {
      ok: false,
      error: { code: 'DISPATCH_FAILED', message: (e as Error).message },
      logs
    }
  }
}
