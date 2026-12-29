import { nativeSelector } from "./bossNativeSelector.js";
import { replyScrollMetrics } from "./resumeScrollDiagnostics.js";
import { captureRuntimeTask, runtimeEvent } from "../runtimeLog.js";
import {
  BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR,
  BOSS_REPLY_ATTACHMENT_SHELL_SELECTOR,
  BOSS_REPLY_ATTACHMENT_STATE_NOT_READY,
  BOSS_REPLY_CHAT_PAGE_NOT_READY,
  BOSS_REPLY_COMMON_PHRASE_NOT_READY,
  bossUidFromConversationDataId,
  buildMaskedReplyIdentity,
  inspectBossReplyAttachmentDomState,
  inspectBossReplyCommonPhraseDomState,
  inspectBossReplyToolbarActionDomState,
  inspectBossReplyCandidateListReadiness,
  inspectBossReplyChatPageReadiness,
  inspectBossReplyClickableDomState,
  inspectBossReplyConversationReadiness,
  inspectBossOnlineResumeDomState,
  isFatalReplyTaskErrorCode,
  normalizeReplyScanMaxCandidates,
  pollBossReplyDomState,
  randomOnlineResumeDwellMs,
  REPLY_SCAN_MAX_CANDIDATES,
  resolveOnlineResumeScrollProgress,
  stableReplyHash,
  validateBossGeekInfo,
} from "../aiRecruitReplyTask.js";
import {
  BOSS_ENTITLEMENT_REQUIRED,
  closeBossEntitlementDialog,
  detectBossEntitlementDialog,
} from "./bossEntitlementDialog.js";
import {
  BOSS_NAVIGATION_TARGET,
  ensureBossMainTab,
  navigateBossMenuTarget,
} from "./bossMenuNavigation.js";
import { waitReplyOperationInterval } from "./bossReplyHumanize.js";
import {
  maskLogIdentifier,
  sanitizeLogUrl,
  summarizeErrorForLog,
} from "../logRedaction.js";

const REPLY_LOG_PREFIX = "[任务流程] [AI寻聘回复任务]";
const READY_LOG_INTERVAL = 5;
const CANDIDATE_LIST_SELECTOR = ".user-container .user-list, .user-list";
const CANDIDATE_LIST_READY_ATTEMPTS = 40;
const CANDIDATE_LIST_READY_INTERVAL_MS = 250;
const UNREAD_FILTER_READY_ATTEMPTS = 20;
const UNREAD_FILTER_READY_INTERVAL_MS = 250;
const JOB_SWITCH_MAX_ATTEMPTS = 6;
const JOB_SWITCH_READY_ATTEMPTS = 24;
const CONVERSATION_READY_ATTEMPTS = 24;
const ATTACHMENT_STATE_READY_ATTEMPTS = 40;
const REPLY_ELEMENT_READY_ATTEMPTS = 40;
const TOOLBAR_ACTION_READY_ATTEMPTS = 40;
const TOOLBAR_CONFIRM_READY_ATTEMPTS = 40;
const TOOLBAR_SETTLE_READY_ATTEMPTS = 24;
const COMMON_PHRASE_READY_ATTEMPTS = 24;
const ATTACHMENT_CLOSE_READY_ATTEMPTS = 20;
const ONLINE_RESUME_DIALOG_READY_ATTEMPTS = 40;
const ONLINE_RESUME_CLOSE_READY_ATTEMPTS = 20;
const ONLINE_RESUME_SCROLL_VERIFY_TIMEOUT_MS = 1200;
const ONLINE_RESUME_SCROLL_VERIFY_INTERVAL_MS = 120;
const ONLINE_RESUME_CDP_WHEEL_MAX_STEP_PX = 120;
const ONLINE_RESUME_CDP_WHEEL_STEP_INTERVAL_MS = 28;
const TOOLBAR_ACTION_READY_INTERVAL_MS = 250;
const TOOLBAR_ACTION_FAST_READY_ATTEMPTS = 8;
const SCAN_ROOT_RECOVERY_ATTEMPTS = 3;

const COMMON_PHRASE_TRIGGER_SELECTOR =
  ".conversation-operate .toolbar-box-left .operate-icon-item .toolbar-icon.changyongyu";
const COMMON_PHRASE_FIRST_ITEM_SELECTOR =
  ".conversation-operate .phrase-content ul > li:first-child";
const COMMON_PHRASE_FIRST_SEND_SELECTOR = `${COMMON_PHRASE_FIRST_ITEM_SELECTOR} .phrase-send`;
const ATTACHMENT_DIALOG_SELECTOR = ".resume-common-dialog";
const ATTACHMENT_IFRAME_SELECTOR = ".attachment-iframe";
const ONLINE_RESUME_BUTTON_SELECTOR =
  ".conversation-main .resume-btn-online";
const ONLINE_RESUME_DIALOG_SELECTOR =
  ".boss-dialog__body .resume-recommend.resume-common-wrap";
const BOSS_GEEK_INFO_URL = "/wapi/zpjob/chat/geek/info";
const BOSS_GEEK_INFO_TIMEOUT_MS = 12000;

const ACTION_LABELS = Object.freeze({
  REQUEST_RESUME: "求简历",
  EXCHANGE_PHONE: "换电话",
  EXCHANGE_WECHAT: "换微信",
});

const conversationCache = new Map();

function replyLogDetails(logContext = {}, details = {}) {
  return {
    taskId: maskLogIdentifier(logContext.taskId),
    taskChannelId: maskLogIdentifier(logContext.taskChannelId),
    externalJobId: maskLogIdentifier(logContext.externalJobId),
    jobName: String(logContext.jobName || ""),
    ...details,
  };
}

function logReplyStep(step, phase, logContext = {}, details = {}) {
  console.log(
    `${REPLY_LOG_PREFIX} step=${step} phase=${phase}`,
    replyLogDetails(logContext, details)
  );
}

function warnReplyStep(step, phase, logContext = {}, details = {}) {
  console.warn(
    `${REPLY_LOG_PREFIX} step=${step} phase=${phase}`,
    replyLogDetails(logContext, details)
  );
}

async function readTabState(tabId) {
  try {
    const tabs = await window.api?.tabs?.list?.();
    const tab = (Array.isArray(tabs) ? tabs : []).find(
      (item) => item?.id === tabId
    );
    if (!tab) return { tabId, tabFound: false };
    return {
      tabId,
      tabFound: true,
      tabUrl: String(tab.url || ""),
      tabLoading: tab.loading === true,
      tabActive: tab.active === true,
    };
  } catch (error) {
    return {
      tabId,
      tabFound: false,
      tabReadError: String(error?.message || error || "tabs.list failed"),
    };
  }
}

function tabStateDiagnostics(tabState) {
  if (!tabState?.tabFound) return tabState;
  const readiness = inspectBossReplyChatPageReadiness({
    tabUrl: tabState.tabUrl,
  });
  return {
    ...tabState,
    tabUrl: sanitizeLogUrl(tabState.tabUrl || ""),
    tabUrlMatched: readiness.tabUrlMatched,
  };
}

async function readTabDiagnostics(tabId) {
  return tabStateDiagnostics(await readTabState(tabId));
}

function createBossReplyChatPageNotReadyError(message) {
  const error = new Error(`BOSS 回复消息页未就绪: ${message}`);
  error.code = BOSS_REPLY_CHAT_PAGE_NOT_READY;
  return error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitReplyHumanizedStep(
  operation,
  logContext = {},
  beforeOperation = null
) {
  if (typeof beforeOperation === "function") {
    await beforeOperation();
  }
  const waitMs = await waitReplyOperationInterval(operation, {
    onDelay: (waitMs) =>
      logReplyStep("humanize", "WAIT", logContext, {
        operation,
        waitMs,
      }),
  });
  if (typeof beforeOperation === "function") {
    await beforeOperation();
  }
  return waitMs;
}

async function pollTabDomScript({
  tabId,
  code,
  isReady,
  attempts = CANDIDATE_LIST_READY_ATTEMPTS,
  intervalMs = CANDIDATE_LIST_READY_INTERVAL_MS,
  awaitPromise = false,
  beforeAttempt = null,
}) {
  const startedAt = Date.now();
  const logContext = captureRuntimeTask();
  const poll = await pollBossReplyDomState({
    attempts,
    intervalMs,
    beforeAttempt,
    read: () => evalOnTab(tabId, code, awaitPromise),
    isReady,
  });
  if (!poll.ready) {
    const state = poll.error ? null : poll.result;
    runtimeEvent("reply", "dom.wait", "TIMEOUT", {
      ...logContext,
      durationMs: Date.now() - startedAt,
      targetFound: state?.found, targetVisible: state?.visible,
      targetDisabled: state?.disabled, errorCode: poll.error?.code,
    });
  }
  return poll;
}

async function waitForElementReady(
  tabId,
  selector,
  {
    attempts = REPLY_ELEMENT_READY_ATTEMPTS,
    intervalMs = CANDIDATE_LIST_READY_INTERVAL_MS,
    entitlementPhase = "",
  } = {}
) {
  return pollTabDomScript({
    tabId,
    code: buildElementReadyScript(selector),
    attempts,
    intervalMs,
    beforeAttempt: entitlementPhase
      ? () => throwIfBossReplyEntitlementRequired(tabId, entitlementPhase)
      : null,
    isReady: (state) => inspectBossReplyClickableDomState(state).ready,
  });
}

async function clickReadyElement(
  tabId,
  selector,
  { entitlementPhase = "", maxClickAttempts = 2 } = {}
) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxClickAttempts; attempt += 1) {
    const ready = await waitForElementReady(tabId, selector, {
      entitlementPhase,
    });
    if (!ready.ready) {
      const error = new Error(`BOSS 元素未就绪: ${selector}`);
      error.code = "BOSS_REPLY_ELEMENT_NOT_READY";
      error.lastState = ready.result || null;
      throw error;
    }
    try {
      await clickOnTab(tabId, selector);
      return ready.result;
    } catch (error) {
      lastError = error;
      if (!isElementFoundError(error) || attempt >= maxClickAttempts) break;
    }
  }
  throw lastError;
}

async function throwIfBossReplyEntitlementRequired(tabId, phase) {
  const entitlement = await detectBossEntitlementDialog(tabId);
  if (!entitlement?.found) return;

  const closed = await closeBossEntitlementDialog(tabId, entitlement);
  console.warn(`${REPLY_LOG_PREFIX} BOSS 沟通权益不足，停止当前职位`, {
    phase,
    variant: entitlement.variant || "",
    close:
      closed?.closed === true ? "closed" : closed?.errorCode || "close_failed",
  });
  const error = new Error("BOSS 回复沟通权益不足，当前职位任务停止");
  error.code = BOSS_ENTITLEMENT_REQUIRED;
  error.phase = phase;
  error.dialogVariant = entitlement.variant || "";
  throw error;
}

function hasAutomationBridge() {
  return Boolean(
    typeof window !== "undefined" &&
      window.api?.tabs?.list &&
      window.api?.automation?.evalOnTab &&
      window.api?.automation?.clickOnTab
  );
}

async function evalOnTab(tabId, code, awaitPromise = false) {
  const result = await window.api.automation.evalOnTab({
    tabId,
    code,
    awaitPromise,
  });
  if (!result?.ok) {
    const error = new Error(result?.error?.message || "BOSS 页面脚本执行失败");
    error.code = result?.error?.code || "BOSS_EVAL_FAILED";
    throw error;
  }
  return result.result;
}

async function clickOnTab(tabId, selector, options = {}) {
  const result = await window.api.automation.clickOnTab({
    tabId,
    selector,
    requireVisible: true,
    ...options,
  });
  if (!result?.ok) {
    const error = new Error(result?.error?.message || "BOSS 元素点击失败");
    error.code = result?.error?.code || "BOSS_CLICK_FAILED";
    throw error;
  }
  return result;
}

// 真实操作等待期间列表、工具栏或弹窗可能重绘。按业务条件重新定位，
// 不复用等待前的位置选择器。目标丢失时沿用原有重试和停止路径。
async function currentClickTarget(tabId, code) {
  const target = await evalOnTab(tabId, code);
  if (!target?.selector || target.disabled) {
    const error = new Error("BOSS 点击目标已变化或不可用");
    error.code = "ELEMENT_NOT_FOUND";
    throw error;
  }
  return target;
}

async function clickCurrentTarget(tabId, code, replyGuard = {}) {
  const target = await currentClickTarget(tabId, code);
  return clickOnTab(tabId, target.selector, { replyGuard });
}

function isElementFoundError(error) {
  return [
    "ELEMENT_NOT_FOUND",
    "ELEMENT_NOT_VISIBLE",
    "ELEMENT_NOT_STABLE",
    "ELEMENT_OCCLUDED",
  ].includes(String(error?.code || ""));
}

function cleanInline(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanScanExclusion(value) {
  return String(value || "").trim();
}

function jobTextMatches(actual, expected) {
  const actualText = cleanInline(actual)
    .replace(/[_\-—]/g, " ")
    .toLowerCase();
  const expectedText = cleanInline(expected)
    .replace(/[_\-—]/g, " ")
    .toLowerCase();
  if (!expectedText) return false;
  return (
    actualText === expectedText || actualText.startsWith(`${expectedText} `)
  );
}

function buildJobStateScript() {
  return `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const label = document.querySelector('.job-select .chat-select-job');
    const selected = document.querySelector('.job-select .ui-dropmenu-list li.active[value]');
    const dropdown = document.querySelector('.job-select .ui-dropmenu-list');
    const currentJobName = clean(label?.textContent || selected?.textContent);
    const currentJobValue = clean(selected?.getAttribute('value'));
    const href = String(location.href || '');
    const loginPage = /login|passport/i.test(href);
    const userList = document.querySelector(${JSON.stringify(
      CANDIDATE_LIST_SELECTOR
    )});
    const unreadFilterActive = Array.from(document.querySelectorAll(
      '.chat-message-filter-left > span'
    )).some((node) =>
      clean(node.textContent) === '未读' && node.classList.contains('active')
    );
    const hasChatShell = Boolean(document.querySelector(
      '.chat-message-list,.user-list,.conversation-editor,.chat-top-filter,.chat-global-conversation'
    ));
    const hasUserList = Boolean(userList);
    return {
      href,
      currentJobName,
      currentJobValue,
      jobDropdownVisible: isVisible(dropdown),
      loginPage,
      hasChatShell,
      hasUserList,
      hasCandidateList: hasUserList,
      unreadFilterActive,
      loggedIn: !loginPage && hasChatShell
    };
  })()`;
}

function buildJobToggleScript() {
  return `(() => {
    const isVisible = (element) => {
      const rect = element?.getBoundingClientRect?.();
      const style = element ? getComputedStyle(element) : null;
      return Boolean(
        rect && rect.width > 0 && rect.height > 0 &&
        style && style.display !== 'none' && style.visibility !== 'hidden'
      );
    };
    const candidates = Array.from(document.querySelectorAll(
      '.job-select .chat-select-job,.job-select .ui-dropmenu-label'
    )).filter(isVisible);
    const target = candidates[0];
    if (!target) return { found: false, selector: null };
    const base = target.matches('.chat-select-job')
      ? '.job-select .chat-select-job' : '.job-select .ui-dropmenu-label';
    const selector = (${nativeSelector})(target, base);
    return { found: Boolean(selector), selector };
  })()`;
}

function buildJobOptionScript(jobName) {
  return `(() => {
    const targetName = ${JSON.stringify(String(jobName || ""))};
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const normalize = (value) => clean(value)
      .replace(/[_\\-—]/g, ' ')
      .toLowerCase();
    const expected = normalize(targetName);
    const isVisible = (element) => {
      const rect = element?.getBoundingClientRect?.();
      const style = element ? getComputedStyle(element) : null;
      return Boolean(
        rect && rect.width > 0 && rect.height > 0 &&
        style && style.display !== 'none' && style.visibility !== 'hidden'
      );
    };
    const options = Array.from(document.querySelectorAll(
      '.job-select .ui-dropmenu-list li[value]'
    )).filter(isVisible);
    const target = options.find((option) => {
      const text = normalize(option.textContent);
      return expected && (text === expected || text.startsWith(expected + ' '));
    });
    if (!target) {
      return {
        found: false,
        selector: null,
        optionCount: options.length,
        searchEmpty: Boolean(document.querySelector('.job-select .search-empty'))
      };
    }
    const value = target.getAttribute('value');
    const selector = (${nativeSelector})(target,
      '.job-select .ui-dropmenu-list li[value="' + CSS.escape(value) + '"]');
    return { found: Boolean(selector), selector, value };
  })()`;
}

function buildTypeJobSearchScript(jobName) {
  return `(() => {
    const input = document.querySelector('.job-select input.chat-job-search[placeholder="请输入职位名称"]');
    if (!input) return { found: false };
    const value = ${JSON.stringify(String(jobName || ""))};
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { found: true, value: input.value };
  })()`;
}

function buildUnreadFilterScript() {
  return `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const nodes = Array.from(document.querySelectorAll(
      '.chat-message-filter-left > span'
    ));
    const matches = nodes.filter((node) =>
      clean(node.textContent) === '未读' && node.getClientRects().length &&
      getComputedStyle(node).visibility !== 'hidden'
    );
    if (matches.length !== 1) return { found: false, active: false, selector: null };
    const [target] = matches;
    const selector = (${nativeSelector})(target, '.chat-message-filter-left > span');
    return {
      found: Boolean(selector),
      active: target.classList.contains('active'),
      selector
    };
  })()`;
}

function buildScanUnreadScript(
  jobName,
  externalJobId,
  maxCandidates = REPLY_SCAN_MAX_CANDIDATES,
  excludedDataIds = []
) {
  return `(async () => {
    const targetJobName = ${JSON.stringify(String(jobName || ""))};
    const targetExternalJobId = ${JSON.stringify(String(externalJobId || ""))};
    const maxCount = ${normalizeReplyScanMaxCandidates(maxCandidates)};
    const excludedDataIds = new Set(${JSON.stringify(
      (Array.isArray(excludedDataIds) ? excludedDataIds : [])
        .map((value) => cleanScanExclusion(value))
        .filter(Boolean)
    )});
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const stableHash = (value) => {
      let hash = 0x811c9dc5;
      const text = String(value || '');
      for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
      }
      return (hash >>> 0).toString(36);
    };
    const isVisible = (element) => {
      const rect = element?.getBoundingClientRect?.();
      const style = element ? getComputedStyle(element) : null;
      return Boolean(
        rect && rect.width > 20 && rect.height > 20 &&
        style && style.display !== 'none' && style.visibility !== 'hidden'
      );
    };
    const unreadFilterNodes = Array.from(document.querySelectorAll(
      '.chat-message-filter-left > span'
    ));
    const unreadActive = unreadFilterNodes.some((node) =>
      clean(node.textContent) === '未读' && node.classList.contains('active')
    );
    const unreadFor = (element) => {
      const badge = element.querySelector('.badge-count');
      return unreadActive || Boolean(clean(badge?.textContent));
    };
    const getListRoot = () => document.querySelector(
      ${JSON.stringify(CANDIDATE_LIST_SELECTOR)}
    );
    const initialListRoot = getListRoot();
    let listRootReplaced = false;
    const candidateNodes = () => Array.from(
      getListRoot()?.querySelectorAll('.geek-item[data-id]') || []
    ).filter(isVisible);
    const scroller = getListRoot();
    const findScrollable = () => {
      if (scroller?.scrollHeight > scroller?.clientHeight + 20) return scroller;
      let node = scroller?.parentElement || null;
      while (node && node !== document.body) {
        if (node.scrollHeight > node.clientHeight + 20) return node;
        node = node.parentElement;
      }
      return null;
    };
    const candidates = new Map();
    const collect = () => {
      const currentRoot = getListRoot();
      if (currentRoot && initialListRoot && currentRoot !== initialListRoot) {
        listRootReplaced = true;
        return;
      }
      for (const element of candidateNodes()) {
        if (candidates.size >= maxCount) break;
        const dataId = clean(element.getAttribute('data-id'));
        if (!dataId || !unreadFor(element)) continue;
        if (excludedDataIds.has(dataId)) continue;
        if (candidates.has(dataId)) continue;
        const locatorKey = (targetExternalJobId || targetJobName) + '|' + dataId;
        const legacyKey = targetJobName + '|' + dataId;
        const hash = stableHash(locatorKey);
        const legacyHash = stableHash(legacyKey);
        const conversationId = 'boss_conv_' + hash;
        candidates.set(dataId, {
          conversationId,
          candidateRef: 'boss_candidate_' + hash,
          locatorHash: hash,
          legacyConversationId: 'boss_conv_' + legacyHash,
          legacyCandidateRef: 'boss_candidate_' + legacyHash,
          dataId,
          uid: dataId.includes('-') ? dataId.slice(0, dataId.indexOf('-')) : dataId,
          unread: true,
          hasAttachment: false
        });
      }
    };
    collect();
    const scrollNode = findScrollable();
    if (!listRootReplaced && scrollNode && candidates.size < maxCount) {
      const originalTop = scrollNode.scrollTop;
      const step = Math.max(120, Math.floor(scrollNode.clientHeight * 0.75));
      let stableBottomRounds = 0;
      let lastBottomSignature = '';
      scrollNode.scrollTop = 0;
      scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
      await new Promise((resolve) => setTimeout(
        resolve,
        220 + Math.floor(Math.random() * 180)
      ));
      collect();

      for (let round = 0; round < 240 && candidates.size < maxCount; round += 1) {
        const maxTop = Math.max(0, scrollNode.scrollHeight - scrollNode.clientHeight);
        const atBottom = scrollNode.scrollTop >= maxTop - 4;
        if (atBottom) {
          const signature = scrollNode.scrollHeight + ':' + candidates.size;
          stableBottomRounds = signature === lastBottomSignature
            ? stableBottomRounds + 1 : 0;
          lastBottomSignature = signature;
          if (stableBottomRounds >= 3) break;
          scrollNode.scrollTop = maxTop;
        } else {
          stableBottomRounds = 0;
          lastBottomSignature = '';
          scrollNode.scrollTop = Math.min(maxTop, scrollNode.scrollTop + step);
        }
        scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
        await new Promise((resolve) => setTimeout(
          resolve,
          220 + Math.floor(Math.random() * 180)
        ));
        collect();
        if (listRootReplaced) break;
      }

      if (!listRootReplaced && scrollNode.isConnected) {
        scrollNode.scrollTop = originalTop;
        scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
    }
    const finalListRoot = getListRoot();
    if (finalListRoot && initialListRoot && finalListRoot !== initialListRoot) {
      listRootReplaced = true;
    }
    return {
      href: clean(location.href),
      hasChatShell: Boolean(document.querySelector(
        '.chat-message-list,.user-list,.conversation-editor,.chat-top-filter,.chat-global-conversation'
      )),
      currentJobName: clean(document.querySelector('.job-select .chat-select-job')?.textContent),
      currentJobValue: clean(
        document.querySelector('.job-select .ui-dropmenu-list li.active[value]')
          ?.getAttribute('value')
      ),
      unreadFilterFound: unreadFilterNodes.length > 0,
      unreadActive,
      listRootReplaced,
      hasUserList: Boolean(getListRoot()),
      candidateDomCount:
        getListRoot()?.querySelectorAll('.geek-item[data-id]').length || 0,
      visibleCandidateCount: candidateNodes().length,
      candidates: Array.from(candidates.values()).slice(0, maxCount)
    };
  })()`;
}

function buildElementReadyScript(selector) {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(
      String(selector || "")
    )});
    if (!element) return { found: false, visible: false, disabled: false };
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const visible = rect.width > 0 && rect.height > 0 &&
      style.display !== 'none' && style.visibility !== 'hidden';
    const disabled = element.disabled === true ||
      element.getAttribute('aria-disabled') === 'true' ||
      element.classList.contains('disabled');
    return { found: true, visible, disabled };
  })()`;
}

function buildConversationStateScript() {
  return `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const listRoot = document.querySelector(${JSON.stringify(
      CANDIDATE_LIST_SELECTOR
    )});
    const candidates = Array.from(listRoot?.querySelectorAll('.geek-item[data-id]') || []);
    const active = candidates.find((node) =>
      node.classList.contains('active') ||
      node.classList.contains('selected') ||
      node.getAttribute('aria-selected') === 'true' ||
      Boolean(node.closest(
        '.geek-item.active,.geek-item.selected,.geek-item[aria-selected="true"]'
      ))
    );
    return {
      currentJobName: clean(document.querySelector('.job-select .chat-select-job')?.textContent),
      activeDataId: clean(active?.getAttribute('data-id')),
      hasConversation: Boolean(document.querySelector(
        '.conversation-message,.chat-message-list,.conversation-editor,.resume-btn-content'
      ))
    };
  })()`;
}

function buildInspectAttachmentScript() {
  return `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const shell = document.querySelector(
      ${JSON.stringify(BOSS_REPLY_ATTACHMENT_SHELL_SELECTOR)}
    );
    const buttons = Array.from(document.querySelectorAll(
      ${JSON.stringify(BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR)}
    )).filter(isVisible);
    const enabled = buttons.filter((button) =>
      !button.classList.contains('disabled') &&
      button.getAttribute('aria-disabled') !== 'true' &&
      !button.hasAttribute('disabled')
    );
    // 多个可用入口可能来自新旧会话同时渲染。继续轮询，不能当作无附件。
    if (enabled.length > 1) return { shellFound: true, available: false };
    const [available] = enabled;
    if (available) {
      const selector = (${nativeSelector})(available,
        ${JSON.stringify(BOSS_REPLY_ATTACHMENT_BUTTON_SELECTOR)});
      if (!selector) return { shellFound: Boolean(shell), available: false };
      return {
        shellFound: Boolean(shell),
        buttonCount: buttons.length,
        available: true,
        disabled: false,
        selector,
        fileName: clean(available.textContent)
      };
    }
    const disabled = buttons.find((button) =>
      button.classList.contains('disabled') ||
      button.getAttribute('aria-disabled') === 'true' ||
      button.hasAttribute('disabled')
    );
    return {
      shellFound: Boolean(shell),
      buttonCount: buttons.length,
      available: false,
      disabled: Boolean(disabled),
      selector: null,
      fileName: clean(disabled?.textContent)
    };
  })()`;
}

function buildAttachmentPreviewStateScript() {
  return `(() => {
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const dialog = Array.from(document.querySelectorAll('${ATTACHMENT_DIALOG_SELECTOR}'))
      .find(isVisible);
    const frame = dialog?.querySelector('${ATTACHMENT_IFRAME_SELECTOR}');
    const loading = dialog?.querySelector('.data-tips .attachment-blank');
    const ready = Boolean(dialog && isVisible(frame) && !isVisible(loading));
    const rect = frame?.getBoundingClientRect?.();
    return {
      dialogVisible: Boolean(dialog),
      frameVisible: Boolean(frame && isVisible(frame)),
      loading: Boolean(loading && isVisible(loading)),
      ready,
      rect: rect ? {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height
      } : null
    };
  })()`;
}

function buildResumeCloseScript(dialogSelector) {
  return `(() => {
    const scope = ${JSON.stringify(dialogSelector)};
    const dialogs = Array.from(document.querySelectorAll(scope)).filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    });
    // 动画期间可能有新旧两个弹窗，等到只剩一个可见弹窗才允许关窗。
    if (dialogs.length !== 1) {
      return { found: false, selector: null, dialogVisible: dialogs.length > 0 };
    }
    const [dialog] = dialogs;
    const locate = ${nativeSelector};
    const buttons = Array.from(dialog.querySelectorAll('.close-btn')).filter((node) =>
      node.closest(scope) === dialog && node.getClientRects().length &&
      getComputedStyle(node).visibility !== 'hidden' &&
      !node.matches(':disabled, [disabled], .disabled, [aria-disabled="true"]')
    );
    const button = buttons.length === 1 ? buttons[0] : null;
    const dialogSelector = locate(dialog, scope);
    const selector = dialogSelector && locate(button, dialogSelector + ' .close-btn');
    return { found: Boolean(selector), selector, dialogVisible: true };
  })()`;
}

function buildOnlineResumeButtonScript() {
  return `(() => {
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const buttons = Array.from(document.querySelectorAll(
      ${JSON.stringify(ONLINE_RESUME_BUTTON_SELECTOR)}
    ));
    const visible = buttons.filter(isVisible);
    const button = visible.length === 1 ? visible[0] : null;
    if (!button) {
      return { found: false, visible: false, disabled: false, selector: null };
    }
    const disabled = button.disabled === true ||
      button.getAttribute('aria-disabled') === 'true' ||
      button.classList.contains('disabled');
    const selector = (${nativeSelector})(button, ${JSON.stringify(ONLINE_RESUME_BUTTON_SELECTOR)});
    return {
      found: true,
      visible: true,
      disabled,
      selector
    };
  })()`;
}

function buildOnlineResumeDialogStateScript() {
  return `(() => {
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const dialog = Array.from(document.querySelectorAll(
      ${JSON.stringify(ONLINE_RESUME_DIALOG_SELECTOR)}
    )).find(isVisible);
    if (!dialog) {
      return {
        dialogVisible: false,
        contentVisible: false,
        loading: false,
        ready: false,
        rect: null
      };
    }
    const root = dialog.querySelector('.new-resume-online-main-ui') || dialog;
    const scrollViewportCandidate = dialog.querySelector('.resume-detail-wrap');
    const scrollViewport = isVisible(scrollViewportCandidate)
      ? scrollViewportCandidate
      : null;
    const detail = dialog.querySelector('.resume-detail');
    const frame = dialog.querySelector('.resume-detail iframe,.attachment-iframe');
    const resumeBox = dialog.querySelector('.resume-box');
    const loading = dialog.querySelector('.data-tips .attachment-blank');
    const content = [frame, resumeBox, detail].find(isVisible) || null;
    const contentVisible = Boolean(content);
    const loadingVisible = Boolean(loading && isVisible(loading));
    const target = scrollViewport || content || root;
    const rect = target.getBoundingClientRect();
    return {
      dialogVisible: true,
      contentVisible,
      loading: loadingVisible,
      ready: contentVisible && !loadingVisible,
      rect: {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height
      }
    };
  })()`;
}

function buildOnlineResumeScrollStateScript() {
  return `(() => {
    const isRendered = (element) => {
      if (!element || !element.isConnected) return false;
      const rect = element.getBoundingClientRect();
      const style = element.ownerDocument.defaultView.getComputedStyle(element);
      return rect.width > 8 && rect.height > 8 &&
        style.display !== 'none' && style.visibility !== 'hidden' &&
        Number(style.opacity || '1') > 0;
    };
    const dialog = Array.from(document.querySelectorAll(
      ${JSON.stringify(ONLINE_RESUME_DIALOG_SELECTOR)}
    )).find(isRendered);
    if (!dialog) return { found: false, targets: [], signature: '' };

    const targets = [];
    const seenDocuments = new Set();
    const buildElementKey = (element, framePath) => {
      const doc = element.ownerDocument;
      const segments = [];
      let node = element;
      while (node && node.nodeType === 1) {
        const tagName = String(node.tagName || '').toLowerCase();
        if (!tagName) break;
        let index = 1;
        let sibling = node.previousElementSibling;
        while (sibling) {
          if (String(sibling.tagName || '').toUpperCase() === String(node.tagName || '').toUpperCase()) {
            index += 1;
          }
          sibling = sibling.previousElementSibling;
        }
        segments.unshift(tagName + '[' + index + ']');
        if (node === doc.documentElement) break;
        node = node.parentElement;
      }
      return framePath + ':' + (segments.join('/') || 'root');
    };
    const collectDocument = (doc, framePath, root, depth) => {
      if (!doc || seenDocuments.has(doc) || depth > 3) return;
      seenDocuments.add(doc);
      const elements = [
        doc.scrollingElement,
        doc.documentElement,
        doc.body,
        ...Array.from(root.querySelectorAll('*'))
      ];
      const seenElements = new Set();
      elements.forEach((element) => {
        if (!element || seenElements.has(element) || !isRendered(element)) return;
        seenElements.add(element);
        const scrollHeight = Number(element.scrollHeight) || 0;
        const clientHeight = Number(element.clientHeight) || 0;
        if (scrollHeight <= clientHeight + 4) return;
        targets.push({
          key: buildElementKey(element, framePath),
          framePath,
          tag: String(element.tagName || '').toLowerCase(),
          className: String(element.className || '').slice(0, 160),
          scrollTop: Number(element.scrollTop) || 0,
          scrollHeight,
          clientHeight
        });
      });
      Array.from(root.querySelectorAll('iframe')).forEach((frame, index) => {
        try {
          collectDocument(
            frame.contentDocument,
            framePath + '/iframe-' + index,
            frame.contentDocument,
            depth + 1
          );
        } catch {}
      });
    };
    collectDocument(document, 'document', dialog, 0);
    return {
      found: true,
      targets,
      signature: JSON.stringify(targets.map((target) => [
        target.key,
        target.scrollTop
      ]))
    };
  })()`;
}

// 点击、确认和等待气泡消失都按当前动作文本查找，避免重排后沿用旧位置。
function buildReplyActionScript(actionType, phase = "trigger") {
  return `(() => {
    const phase = ${JSON.stringify(phase)};
    const label = ${JSON.stringify(ACTION_LABELS[actionType] || "")};
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    };
    const scope = '.operate-exchange-left > .operate-icon-item';
    const items = Array.from(document.querySelectorAll(scope));
    const matching = items.filter((node) =>
      clean(node.querySelector('.operate-btn')?.textContent) === label
    );
    const visibleItems = matching.filter((node) => isVisible(node.querySelector('.operate-btn')));
    if (visibleItems.length > 1) {
      return { found: false, state: 'NOT_READY', selector: null, settled: false };
    }
    const item = visibleItems[0] || (matching.length === 1 ? matching[0] : null);
    const trigger = item?.querySelector('.operate-btn');
    const locate = ${nativeSelector};
    if (phase === 'trigger') {
      if (!isVisible(trigger) || trigger.classList.contains('disabled') ||
          trigger.getAttribute('aria-disabled') === 'true' || trigger.hasAttribute('disabled')) {
        return { found: false, state: trigger ? 'UNAVAILABLE' : 'MISSING', selector: null };
      }
      const selector = locate(trigger, scope + ' .operate-btn');
      return { found: Boolean(selector), state: selector ? 'AVAILABLE' : 'MISSING', selector };
    }
    const confirm = '.exchange-tooltip .boss-btn-primary';
    const buttons = Array.from(item?.querySelectorAll(confirm) || []).filter(isVisible);
    if (phase === 'settled') {
      return { settled: !buttons.length, triggerFound: Boolean(trigger), confirmationVisible: buttons.length > 0 };
    }
    if (buttons.length !== 1 || buttons[0].matches(':disabled, [disabled], .disabled, [aria-disabled="true"]')) {
      return { found: false, selector: null };
    }
    const [button] = buttons;
    const itemSelector = locate(item, scope);
    const selector = itemSelector && locate(button, itemSelector + ' ' + confirm);
    return { found: Boolean(selector), selector };
  })()`;
}

function buildHasReplyMessageScript(message) {
  return `(() => {
    const expected = ${JSON.stringify(String(message || ""))};
    const normalize = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    return Array.from(document.querySelectorAll('.item-myself .text-content')).some(
      (node) => normalize(node.textContent) === expected
    );
  })()`;
}

function buildBossCommonPhraseStateScript() {
  return `(() => {
    const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
    const isVisible = (element) => {
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' && style.visibility !== 'hidden' &&
        Number(style.opacity || 1) !== 0;
    };
    const root = document.querySelector('.conversation-operate');
    const trigger = root?.querySelector(
      '.toolbar-box-left .operate-icon-item .toolbar-icon.changyongyu'
    ) || null;
    const triggerItem = trigger?.closest('.operate-icon-item') || null;
    const panel = triggerItem?.querySelector('.phrase-content') ||
      root?.querySelector('.phrase-content') || null;
    const items = panel
      ? Array.from(panel.querySelectorAll(':scope > ul > li'))
      : [];
    const first = items[0] || null;
    const send = first?.querySelector('.phrase-send') || null;
    const textNode = first?.cloneNode(true) || null;
    textNode?.querySelector('.phrase-send')?.remove();
    return {
      triggerFound: Boolean(trigger),
      triggerVisible: isVisible(trigger),
      panelVisible: isVisible(panel),
      itemCount: items.length,
      firstItemVisible: isVisible(first),
      firstItemText: clean(first?.getAttribute('title') || textNode?.textContent),
      sendButtonFound: Boolean(send),
      sendButtonVisible: isVisible(send)
    };
  })()`;
}

async function waitForConversation(
  tabId,
  jobName,
  conversationId,
  expectedDataId = ""
) {
  const polled = await pollTabDomScript({
    tabId,
    code: buildConversationStateScript(),
    attempts: CONVERSATION_READY_ATTEMPTS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "wait_conversation"),
    isReady: (state) => {
      if (
        state?.currentJobName &&
        !jobTextMatches(state.currentJobName, jobName)
      ) {
        const error = new Error("BOSS 沟通职位在会话切换过程中发生变化");
        error.code = "BOSS_CHAT_JOB_CHANGED";
        throw error;
      }
      return inspectBossReplyConversationReadiness({
        hasConversation: state?.hasConversation === true,
        activeDataId: state?.activeDataId || "",
        expectedDataId,
      }).ready;
    },
  });
  if (polled.ready) return polled.result;
  const error = new Error(`BOSS 会话详情未加载: ${conversationId}`);
  error.code = "BOSS_REPLY_CONVERSATION_NOT_READY";
  throw error;
}

async function revealConversationTarget(tabId, dataId) {
  const targetDataId = String(dataId || "");
  if (!targetDataId) return null;
  return evalOnTab(
    tabId,
    `(async () => {
      const targetDataId = ${JSON.stringify(targetDataId)};
      const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
      const isVisible = (element) => {
        if (!element) return false;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 20 && rect.height > 20 &&
          style.display !== 'none' && style.visibility !== 'hidden';
      };
      const findTarget = () => Array.from(
        document.querySelector(
          ${JSON.stringify(CANDIDATE_LIST_SELECTOR)}
        )?.querySelectorAll('.geek-item[data-id]') || []
      ).find((node) => clean(node.getAttribute('data-id')) === targetDataId);
      const scroller = document.querySelector(
        ${JSON.stringify(CANDIDATE_LIST_SELECTOR)}
      );
      let node = scroller?.parentElement || null;
      let scrollNode = scroller?.scrollHeight > scroller?.clientHeight + 20
        ? scroller : null;
      while (!scrollNode && node && node !== document.body) {
        if (node.scrollHeight > node.clientHeight + 20) scrollNode = node;
        node = node.parentElement;
      }
      let target = findTarget();
      if (!target && scrollNode) {
        const originalTop = scrollNode.scrollTop;
        const step = Math.max(120, Math.floor(scrollNode.clientHeight * 0.75));
        let stableBottomRounds = 0;
        let lastBottomSignature = '';
        scrollNode.scrollTop = 0;
        scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
        await new Promise((resolve) => setTimeout(
          resolve,
          180 + Math.floor(Math.random() * 160)
        ));
        target = findTarget();
        for (let round = 0; !target && round < 240; round += 1) {
          const maxTop = Math.max(0, scrollNode.scrollHeight - scrollNode.clientHeight);
          const atBottom = scrollNode.scrollTop >= maxTop - 4;
          if (atBottom) {
            const signature = scrollNode.scrollHeight + ':' + scrollNode.scrollTop;
            stableBottomRounds = signature === lastBottomSignature
              ? stableBottomRounds + 1 : 0;
            lastBottomSignature = signature;
            if (stableBottomRounds >= 3) break;
            scrollNode.scrollTop = maxTop;
          } else {
            stableBottomRounds = 0;
            lastBottomSignature = '';
            scrollNode.scrollTop = Math.min(maxTop, scrollNode.scrollTop + step);
          }
          scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
          await new Promise((resolve) => setTimeout(
            resolve,
            180 + Math.floor(Math.random() * 160)
          ));
          target = findTarget();
        }
        if (!target && scrollNode.isConnected) {
          scrollNode.scrollTop = originalTop;
          scrollNode.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }
      if (!target || !isVisible(target)) return { found: false, selector: null };
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
      await new Promise((resolve) => setTimeout(
        resolve,
        120 + Math.floor(Math.random() * 120)
      ));
      // 虚拟列表滚动后可能复用或替换节点，按原始 data-id 重新查找。
      target = findTarget();
      const selector = target && (${nativeSelector})(target,
        '.user-list .geek-item[data-id="' + CSS.escape(target.getAttribute('data-id')) + '"]');
      return { found: Boolean(selector), visible: isVisible(target), selector };
    })()`,
    true
  );
}

async function activateUnreadFilter(tabId, logContext = {}) {
  logReplyStep("unread.filter", "START", logContext, { tabId });
  const filterPoll = await pollTabDomScript({
    tabId,
    code: buildUnreadFilterScript(),
    attempts: UNREAD_FILTER_READY_ATTEMPTS,
    intervalMs: UNREAD_FILTER_READY_INTERVAL_MS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "before_unread_filter"),
    isReady: (state) => state?.found === true && Boolean(state?.selector),
  });
  const initialTarget = filterPoll.result;
  if (!filterPoll.ready) {
    warnReplyStep("unread.filter", "MISSING", logContext, {
      attempts: filterPoll.attempts,
      error: filterPoll.error ? summarizeErrorForLog(filterPoll.error) : null,
      ...(await readTabDiagnostics(tabId)),
    });
    throw createBossReplyChatPageNotReadyError("未找到“未读”筛选");
  }
  if (!initialTarget.active) {
    logReplyStep("unread.filter", "CLICK", logContext, { tabId });
    let clicked = false;
    let lastError = null;
    for (let attempt = 0; attempt < 2 && !clicked; attempt += 1) {
      const currentTarget =
        attempt === 0
          ? initialTarget
          : (
              await pollTabDomScript({
                tabId,
                code: buildUnreadFilterScript(),
                attempts: UNREAD_FILTER_READY_ATTEMPTS,
                intervalMs: UNREAD_FILTER_READY_INTERVAL_MS,
                beforeAttempt: () =>
                  throwIfBossReplyEntitlementRequired(
                    tabId,
                    "retry_unread_filter"
                  ),
                isReady: (state) =>
                  state?.found === true && Boolean(state?.selector),
              })
            ).result;
      if (currentTarget?.active) {
        clicked = true;
        break;
      }
      if (!currentTarget?.selector) continue;
      try {
        await waitReplyHumanizedStep("unread.filter", logContext);
        const current = await currentClickTarget(tabId, buildUnreadFilterScript());
        if (!current.active) {
          await clickOnTab(tabId, current.selector, { replyGuard: { label: "未读" } });
        }
        clicked = true;
      } catch (error) {
        lastError = error;
        await throwIfBossReplyEntitlementRequired(
          tabId,
          "unread_filter_click_failed"
        );
        if (!isElementFoundError(error) || attempt >= 1) throw error;
      }
    }
    if (!clicked && !lastError && !initialTarget.active) {
      throw createBossReplyChatPageNotReadyError("未找到可点击的“未读”筛选");
    }
  } else {
    logReplyStep("unread.filter", "ALREADY_ACTIVE", logContext, { tabId });
  }
  let activeState = initialTarget.active ? initialTarget : null;
  let filterAttempts = initialTarget.active ? 1 : 0;
  for (
    let attempt = 0;
    (!activeState?.found || !activeState?.active) &&
    attempt < UNREAD_FILTER_READY_ATTEMPTS;
    attempt += 1
  ) {
    await sleep(attempt === 0 ? 300 : UNREAD_FILTER_READY_INTERVAL_MS);
    await throwIfBossReplyEntitlementRequired(tabId, "after_unread_filter");
    filterAttempts = attempt + 1;
    try {
      activeState = await evalOnTab(tabId, buildUnreadFilterScript());
    } catch (error) {
      activeState = null;
      warnReplyStep("unread.filter", "RETRY", logContext, {
        attempt: filterAttempts,
        error: summarizeErrorForLog(error),
      });
    }
  }
  logReplyStep("unread.filter", "RESULT", logContext, {
    found: activeState?.found === true,
    active: activeState?.active === true,
    attempts: filterAttempts,
    ...(await readTabDiagnostics(tabId)),
  });
  if (!activeState?.found || !activeState?.active) {
    throw createBossReplyChatPageNotReadyError("“未读”筛选未成功激活");
  }
  return { found: true, active: true };
}

async function waitForBossReplyCandidateListReady(tabId, logContext = {}) {
  const startedAt = Date.now();
  let lastDiagnostics = null;

  for (
    let attempt = 1;
    attempt <= CANDIDATE_LIST_READY_ATTEMPTS;
    attempt += 1
  ) {
    const tabState = await readTabState(tabId);
    let pageState = null;
    let pageEvalError = null;
    try {
      pageState = await evalOnTab(tabId, buildJobStateScript());
    } catch (error) {
      pageEvalError = summarizeErrorForLog(error);
    }
    const readiness = inspectBossReplyCandidateListReadiness({
      tabUrl: tabState?.tabUrl || "",
      tabLoading: tabState?.tabLoading === true,
      documentUrl: pageState?.href || "",
      hasChatShell: pageState?.hasChatShell === true,
      hasCandidateList: pageState?.hasCandidateList === true,
      unreadFilterActive: pageState?.unreadFilterActive === true,
    });
    lastDiagnostics = {
      attempt,
      maxAttempts: CANDIDATE_LIST_READY_ATTEMPTS,
      elapsedMs: Date.now() - startedAt,
      pageUrl: sanitizeLogUrl(pageState?.href || ""),
      pageUrlMatched: readiness.documentUrlMatched,
      tabUrlMatched: readiness.tabUrlMatched,
      tabLoading: readiness.loading,
      hasChatShell: readiness.hasChatShell,
      hasCandidateList: readiness.hasCandidateList,
      unreadFilterActive: readiness.unreadFilterActive,
      pageEvalError,
      ...tabStateDiagnostics(tabState),
    };
    if (attempt === 1 || attempt % READY_LOG_INTERVAL === 0) {
      logReplyStep(
        "unread.candidate_list",
        "WAIT",
        logContext,
        lastDiagnostics
      );
    }
    if (readiness.ready) {
      logReplyStep(
        "unread.candidate_list",
        "READY",
        logContext,
        lastDiagnostics
      );
      return { tabState, pageState, readiness, diagnostics: lastDiagnostics };
    }
    if (attempt < CANDIDATE_LIST_READY_ATTEMPTS) {
      await sleep(CANDIDATE_LIST_READY_INTERVAL_MS);
    }
  }

  warnReplyStep(
    "unread.candidate_list",
    "TIMEOUT",
    logContext,
    lastDiagnostics
  );
  const error = createBossReplyChatPageNotReadyError(
    "扫描前等待 BOSS 候选人列表容器 .user-list 超时"
  );
  error.diagnostics = lastDiagnostics;
  throw error;
}

export async function ensureBossReplyChatJob({ jobName, logContext = {} }) {
  const startedAt = Date.now();
  const taskLogContext = { ...logContext, jobName };
  if (!hasAutomationBridge()) {
    const error = new Error("当前不是桌面客户端，无法执行 BOSS 回复任务");
    error.code = "NOT_IN_CLIENT";
    throw error;
  }
  if (!jobName) {
    const error = new Error("回复任务缺少 BOSS 职位名称");
    error.code = "BOSS_JOB_NAME_REQUIRED";
    throw error;
  }

  logReplyStep("chat.job", "OPEN", taskLogContext, {
    path: "/web/chat/index",
    background: true,
    activateTab: false,
    navigation: "menu_click",
  });
  // 与搜索任务一致：BOSS 主签保持后台真实渲染，active 继续停在 i快招。
  const opened = await ensureBossMainTab();
  const tabId = opened?.tabId;
  if (!tabId) {
    const error = new Error("无法打开 BOSS 沟通页面");
    error.code = "BOSS_CHAT_TAB_NOT_FOUND";
    throw error;
  }
  logReplyStep("chat.job", "OPENED", taskLogContext, {
    tabId,
    elapsedMs: Date.now() - startedAt,
    ...(await readTabDiagnostics(tabId)),
  });
  await navigateBossMenuTarget(tabId, BOSS_NAVIGATION_TARGET.CHAT, {
    timeoutMs: 25_000,
    retryClickAfterMs: 5_000,
  });
  logReplyStep("chat.job", "NAVIGATED", taskLogContext, {
    tabId,
    elapsedMs: Date.now() - startedAt,
    path: "/web/chat/index",
    ...(await readTabDiagnostics(tabId)),
  });
  await window.api.tabs
    ?.setLocked?.({ id: tabId, locked: true })
    .catch(() => {});

  let lastState = null;
  let lastTabState = null;
  let lastReadiness = null;
  let lastPageEvalError = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    lastTabState = await readTabState(tabId);
    lastPageEvalError = null;
    try {
      lastState = await evalOnTab(tabId, buildJobStateScript());
    } catch (error) {
      lastState = null;
      lastPageEvalError = summarizeErrorForLog(error);
    }
    lastReadiness = inspectBossReplyChatPageReadiness({
      tabUrl: lastTabState?.tabUrl || "",
      tabLoading: lastTabState?.tabLoading === true,
      documentUrl: lastState?.href || "",
      hasChatShell: lastState?.hasChatShell === true,
    });
    if (attempt === 0 || attempt % READY_LOG_INTERVAL === 0) {
      logReplyStep("chat.ready", "WAIT", taskLogContext, {
        attempt: attempt + 1,
        pageUrl: sanitizeLogUrl(lastState?.href || ""),
        pageUrlMatched: lastReadiness.documentUrlMatched,
        hasChatShell: lastReadiness.hasChatShell,
        loginPage: lastState?.loginPage === true,
        pageEvalError: lastPageEvalError,
        ...tabStateDiagnostics(lastTabState),
      });
    }
    if (lastState?.loginPage) {
      warnReplyStep("chat.ready", "LOGIN_REQUIRED", taskLogContext, {
        attempt: attempt + 1,
        pageUrl: sanitizeLogUrl(lastState?.href || ""),
        ...(await readTabDiagnostics(tabId)),
      });
      const error = new Error("BOSS 未登录");
      error.code = "CHANNEL_NOT_LOGGED_IN";
      throw error;
    }
    if (lastReadiness.ready) break;
    await sleep(500);
  }
  if (!lastReadiness?.ready) {
    warnReplyStep("chat.ready", "TIMEOUT", taskLogContext, {
      elapsedMs: Date.now() - startedAt,
      pageUrl: sanitizeLogUrl(lastState?.href || ""),
      pageUrlMatched: lastReadiness?.documentUrlMatched === true,
      hasChatShell: lastReadiness?.hasChatShell === true,
      pageEvalError: lastPageEvalError,
      ...tabStateDiagnostics(lastTabState),
    });
    throw createBossReplyChatPageNotReadyError(
      "实际页签 URL、页面 URL 或聊天 DOM 尚未进入 /web/chat/index"
    );
  }
  logReplyStep("chat.ready", "READY", taskLogContext, {
    elapsedMs: Date.now() - startedAt,
    pageUrl: sanitizeLogUrl(lastState?.href || ""),
    pageUrlMatched: lastReadiness.documentUrlMatched,
    hasChatShell: lastReadiness.hasChatShell,
    ...tabStateDiagnostics(lastTabState),
  });

  logReplyStep("chat.job", "SWITCH_START", taskLogContext, {
    currentJobName: cleanInline(lastState?.currentJobName),
    ...(await readTabDiagnostics(tabId)),
  });
  for (let attempt = 0; attempt < JOB_SWITCH_MAX_ATTEMPTS; attempt += 1) {
    const state = await evalOnTab(tabId, buildJobStateScript());
    if (jobTextMatches(state?.currentJobName, jobName)) {
      logReplyStep("chat.job", "READY", taskLogContext, {
        attempt: attempt + 1,
        currentJobName: cleanInline(state?.currentJobName),
        currentJobId: maskLogIdentifier(state?.currentJobValue),
        ...(await readTabDiagnostics(tabId)),
      });
      return {
        tabId,
        currentJobName: jobName,
        currentJobId: cleanInline(state?.currentJobValue),
      };
    }

    if (!state?.jobDropdownVisible) {
      const togglePoll = await pollTabDomScript({
        tabId,
        code: buildJobToggleScript(),
        attempts: JOB_SWITCH_READY_ATTEMPTS,
        isReady: (candidate) =>
          candidate?.found === true && Boolean(candidate?.selector),
      });
      if (!togglePoll.ready) {
        logReplyStep("chat.job", "TOGGLE_NOT_READY", taskLogContext, {
          attempt: attempt + 1,
          attempts: togglePoll.attempts,
        });
        continue;
      }
      await waitReplyHumanizedStep("chat.job.toggle", taskLogContext);
      const toggle = await evalOnTab(tabId, buildJobToggleScript());
      if (!toggle?.selector) continue;
      try {
        await clickOnTab(tabId, toggle.selector, { replyGuard: {} });
      } catch (error) {
        if (!isElementFoundError(error)) throw error;
        continue;
      }
    }

    await waitReplyHumanizedStep("chat.job.option", taskLogContext);
    let optionPoll = await pollTabDomScript({
      tabId,
      code: buildJobOptionScript(jobName),
      attempts: 8,
      isReady: (candidate) =>
        candidate?.found === true && Boolean(candidate?.selector),
    });
    if (!optionPoll.ready) {
      const typedPoll = await pollTabDomScript({
        tabId,
        code: buildTypeJobSearchScript(jobName),
        attempts: JOB_SWITCH_READY_ATTEMPTS,
        isReady: (typed) => typed?.found === true,
      });
      if (typedPoll.ready) {
        optionPoll = await pollTabDomScript({
          tabId,
          code: buildJobOptionScript(jobName),
          attempts: JOB_SWITCH_READY_ATTEMPTS,
          isReady: (candidate) =>
            candidate?.found === true && Boolean(candidate?.selector),
        });
      }
    }
    const option = optionPoll.result;
    if (option?.found && option.selector) {
      try {
        await waitReplyHumanizedStep("chat.job.option", taskLogContext);
        const current = await currentClickTarget(tabId, buildJobOptionScript(jobName));
        if (current.value !== option.value) continue;
        await clickOnTab(tabId, current.selector, { replyGuard: {} });
      } catch (error) {
        if (!isElementFoundError(error)) throw error;
        continue;
      }
      const selectedPoll = await pollTabDomScript({
        tabId,
        code: buildJobStateScript(),
        attempts: JOB_SWITCH_READY_ATTEMPTS,
        isReady: (selectedState) =>
          jobTextMatches(selectedState?.currentJobName, jobName),
      });
      if (selectedPoll.ready) {
        const selectedState = selectedPoll.result;
        logReplyStep("chat.job", "READY", taskLogContext, {
          attempt: attempt + 1,
          currentJobName: cleanInline(selectedState?.currentJobName),
          currentJobId: maskLogIdentifier(
            option.value || selectedState?.currentJobValue
          ),
          switched: true,
          ...(await readTabDiagnostics(tabId)),
        });
        return {
          tabId,
          currentJobName: jobName,
          currentJobId: cleanInline(
            option.value || selectedState?.currentJobValue
          ),
        };
      }
      continue;
    }
    logReplyStep("chat.job", "OPTION_NOT_READY", taskLogContext, {
      attempt: attempt + 1,
      currentJobName: cleanInline(state?.currentJobName),
      optionFound: option?.found === true,
      optionCount: Number(option?.optionCount || 0),
      searchEmpty: option?.searchEmpty === true,
    });
  }

  const finalState = await evalOnTab(tabId, buildJobStateScript());
  warnReplyStep("chat.job", "SWITCH_FAILED", taskLogContext, {
    targetJobName: jobName,
    currentJobName: cleanInline(finalState?.currentJobName),
    pageUrl: sanitizeLogUrl(finalState?.href || ""),
    elapsedMs: Date.now() - startedAt,
    ...(await readTabDiagnostics(tabId)),
  });
  const error = new Error(
    `BOSS 沟通职位未切换到目标职位: ${jobName || "-"} (current=${
      cleanInline(finalState?.currentJobName) || "-"
    })`
  );
  error.code = "BOSS_CHAT_JOB_SWITCH_FAILED";
  throw error;
}

export async function scanBossUnreadConversations({
  tabId,
  jobName,
  externalJobId = "",
  maxCandidates = REPLY_SCAN_MAX_CANDIDATES,
  excludedDataIds = [],
  logContext = {},
}) {
  const effectiveMaxCandidates = normalizeReplyScanMaxCandidates(maxCandidates);
  const effectiveExcludedDataIds = (
    Array.isArray(excludedDataIds) ? excludedDataIds : []
  )
    .map((value) => cleanScanExclusion(value))
    .filter(Boolean);
  const taskLogContext = { ...logContext, jobName, externalJobId };
  const startedAt = Date.now();
  logReplyStep("unread.scan", "START", taskLogContext, {
    maxCandidates: effectiveMaxCandidates,
    excludedCandidateCount: effectiveExcludedDataIds.length,
    ...(await readTabDiagnostics(tabId)),
  });
  let unreadFilter = { found: false, active: false };
  let result = null;
  let scanAttempt = 0;
  try {
    await throwIfBossReplyEntitlementRequired(tabId, "before_scan_unread");
    unreadFilter = await activateUnreadFilter(tabId, taskLogContext);
    for (
      scanAttempt = 1;
      scanAttempt <= SCAN_ROOT_RECOVERY_ATTEMPTS;
      scanAttempt += 1
    ) {
      if (scanAttempt > 1) {
        unreadFilter = await activateUnreadFilter(tabId, taskLogContext);
      }
      const readyState = await waitForBossReplyCandidateListReady(
        tabId,
        taskLogContext
      );
      const preScanState = readyState.pageState;
      const preScanReadiness = readyState.readiness;
      if (!preScanReadiness.ready) {
        throw createBossReplyChatPageNotReadyError(
          "扫描前消息页 URL、聊天 DOM、未读筛选或候选人列表未就绪"
        );
      }
      if (preScanState?.hasUserList !== true) {
        throw createBossReplyChatPageNotReadyError(
          "扫描前未找到 BOSS 候选人列表容器 .user-list"
        );
      }
      result = await evalOnTab(
        tabId,
        buildScanUnreadScript(
          jobName,
          externalJobId,
          effectiveMaxCandidates,
          effectiveExcludedDataIds
        ),
        true
      );
      if (result?.listRootReplaced === true) {
        warnReplyStep("unread.scan", "LIST_REMOUNTED", taskLogContext, {
          attempt: scanAttempt,
          maxAttempts: SCAN_ROOT_RECOVERY_ATTEMPTS,
          ...(await readTabDiagnostics(tabId)),
        });
        if (scanAttempt < SCAN_ROOT_RECOVERY_ATTEMPTS) continue;
        throw createBossReplyChatPageNotReadyError(
          "扫描期间 BOSS 候选人列表持续重挂载"
        );
      }
      break;
    }
    const tabState = await readTabState(tabId);
    const readiness = inspectBossReplyChatPageReadiness({
      tabUrl: tabState?.tabUrl || "",
      tabLoading: tabState?.tabLoading === true,
      documentUrl: result?.href || "",
      hasChatShell: result?.hasChatShell === true,
    });
    if (!readiness.ready) {
      throw createBossReplyChatPageNotReadyError(
        "扫描时消息页 URL 或聊天 DOM 已失效"
      );
    }
    if (result?.hasUserList !== true) {
      throw createBossReplyChatPageNotReadyError(
        "未找到 BOSS 候选人列表容器 .user-list"
      );
    }
    if (
      !unreadFilter?.found ||
      !unreadFilter?.active ||
      result?.unreadActive !== true
    ) {
      throw createBossReplyChatPageNotReadyError("扫描前“未读”筛选未就绪");
    }
    if (
      result?.currentJobName &&
      !jobTextMatches(result.currentJobName, jobName)
    ) {
      const error = new Error("BOSS 沟通职位在扫描过程中发生变化");
      error.code = "BOSS_CHAT_JOB_CHANGED";
      throw error;
    }
    await throwIfBossReplyEntitlementRequired(tabId, "after_scan_unread");
  } catch (error) {
    warnReplyStep("unread.scan", "FAILED", taskLogContext, {
      elapsedMs: Date.now() - startedAt,
      error: summarizeErrorForLog(error),
      ...(await readTabDiagnostics(tabId)),
    });
    throw error;
  }
  const candidates = Array.isArray(result?.candidates) ? result.candidates : [];
  const scanDetails = {
    candidateCount: candidates.length,
    candidateDomCount: Number(result?.candidateDomCount || 0),
    visibleCandidateCount: Number(result?.visibleCandidateCount || 0),
    excludedCandidateCount: effectiveExcludedDataIds.length,
    unreadFilterFound: unreadFilter.found === true,
    unreadActive: result?.unreadActive === true,
    listRootReplaced: result?.listRootReplaced === true,
    scanAttempts: scanAttempt,
    hasUserList: result?.hasUserList === true,
    currentJobName: cleanInline(result?.currentJobName),
    currentJobId: maskLogIdentifier(result?.currentJobValue),
    pageUrl: sanitizeLogUrl(result?.href || ""),
    elapsedMs: Date.now() - startedAt,
    ...(await readTabDiagnostics(tabId)),
  };
  if (candidates.length === 0) {
    warnReplyStep("unread.scan", "EMPTY", taskLogContext, scanDetails);
  } else {
    logReplyStep("unread.scan", "SUCCESS", taskLogContext, scanDetails);
  }
  for (const candidate of candidates) {
    if (candidate?.conversationId) {
      conversationCache.set(candidate.conversationId, {
        ...candidate,
        externalJobId,
      });
    }
  }
  return candidates.map((candidate) => ({ ...candidate, externalJobId }));
}

async function clickConversationAndVerify({
  tabId,
  candidate,
  jobName,
  currentJobId,
  externalJobId,
  conversationId,
  logContext = {},
  beforeOperation = null,
}) {
  const siteNetwork = window.api?.siteNetwork;
  if (!siteNetwork?.waitForResponse) {
    const error = new Error("BOSS 候选人身份监听不可用，不能安全执行回复任务");
    error.code = "BOSS_GEEK_INFO_LISTENER_UNAVAILABLE";
    throw error;
  }

  const taskLogContext = {
    ...logContext,
    jobName,
    externalJobId,
    conversationId: maskLogIdentifier(conversationId),
  };
  await waitReplyHumanizedStep(
    "candidate.reveal",
    taskLogContext,
    beforeOperation
  );
  const revealed = await revealConversationTarget(tabId, candidate?.dataId);
  if (!revealed?.found || !revealed?.visible || !revealed?.selector) {
    const error = new Error("未找到目标 BOSS 未读会话");
    error.code = "BOSS_REPLY_CONVERSATION_NOT_FOUND";
    throw error;
  }

  const sinceTs = Date.now();
  const infoWait = siteNetwork.waitForResponse({
    siteKey: "boss",
    urlPattern: BOSS_GEEK_INFO_URL,
    timeoutMs: BOSS_GEEK_INFO_TIMEOUT_MS,
    sinceTs,
  });
  await waitReplyHumanizedStep(
    "candidate.open",
    taskLogContext,
    beforeOperation
  );
  await clickOnTab(tabId, revealed.selector, { replyGuard: {} });
  const conversationState = await waitForConversation(
    tabId,
    jobName,
    conversationId,
    candidate?.dataId
  );
  const infoResponse = await infoWait;
  if (!infoResponse?.ok) {
    const error = new Error(
      `BOSS 候选人信息接口未返回: ${
        infoResponse?.message || infoResponse?.code || "TIMEOUT"
      }`
    );
    error.code =
      infoResponse?.code === "NOT_ATTACHED"
        ? "BOSS_GEEK_INFO_LISTENER_UNAVAILABLE"
        : infoResponse?.code || "BOSS_GEEK_INFO_TIMEOUT";
    throw error;
  }
  const expectedUid =
    candidate?.uid || bossUidFromConversationDataId(candidate?.dataId);
  const validation = validateBossGeekInfo(infoResponse.data?.bodyJson, {
    uid: expectedUid,
    jobId: currentJobId,
    externalJobId,
  });
  if (!validation.ok) {
    const error = new Error(validation.message);
    error.code = validation.code;
    throw error;
  }
  return { ...conversationState, geekInfo: validation.info };
}

export async function selectBossReplyConversation({
  tabId,
  jobName,
  conversationId,
  conversation = null,
  currentJobId = "",
  externalJobId = "",
  logContext = {},
  beforeOperation = null,
}) {
  const taskLogContext = {
    ...logContext,
    jobName,
    externalJobId,
    conversationId: maskLogIdentifier(conversationId),
  };
  logReplyStep("candidate.select", "START", taskLogContext, {
    currentJobId: maskLogIdentifier(currentJobId),
  });
  await throwIfBossReplyEntitlementRequired(
    tabId,
    "before_select_conversation"
  );
  let candidate = conversation || conversationCache.get(conversationId);
  if (!candidate?.dataId) {
    const candidates = await scanBossUnreadConversations({
      tabId,
      jobName,
      externalJobId,
      maxCandidates: REPLY_SCAN_MAX_CANDIDATES,
      logContext,
    });
    candidate = candidates.find(
      (item) => item.conversationId === conversationId
    );
  }
  if (!candidate?.dataId) {
    const error = new Error("未找到目标 BOSS 未读会话");
    error.code = "BOSS_REPLY_CONVERSATION_NOT_FOUND";
    throw error;
  }

  try {
    const selected = await clickConversationAndVerify({
      tabId,
      candidate,
      jobName,
      currentJobId,
      externalJobId: externalJobId || candidate.externalJobId || "",
      conversationId,
      logContext,
      beforeOperation,
    });
    logReplyStep("candidate.select", "READY", taskLogContext, {
      currentJobName: cleanInline(selected?.currentJobName),
    });
    return selected;
  } catch (error) {
    if (String(error?.code || "").startsWith("BOSS_GEEK_INFO_")) {
      warnReplyStep("candidate.select", "FAILED", taskLogContext, {
        error: summarizeErrorForLog(error),
      });
      throw error;
    }
    warnReplyStep("candidate.select", "RETRY", taskLogContext, {
      error: summarizeErrorForLog(error),
    });
    const candidates = await scanBossUnreadConversations({
      tabId,
      jobName,
      externalJobId: externalJobId || candidate.externalJobId || "",
      maxCandidates: REPLY_SCAN_MAX_CANDIDATES,
      logContext,
    });
    const refreshed = candidates.find(
      (item) => item.conversationId === conversationId
    );
    if (!refreshed) throw error;
    conversationCache.set(conversationId, refreshed);
    try {
      const selected = await clickConversationAndVerify({
        tabId,
        candidate: refreshed,
        jobName,
        currentJobId,
        externalJobId: externalJobId || refreshed.externalJobId || "",
        conversationId,
        logContext,
        beforeOperation,
      });
      logReplyStep("candidate.select", "READY", taskLogContext, {
        currentJobName: cleanInline(selected?.currentJobName),
        retried: true,
      });
      return selected;
    } catch (retryError) {
      warnReplyStep("candidate.select", "FAILED", taskLogContext, {
        error: summarizeErrorForLog(retryError),
        retried: true,
      });
      throw retryError;
    }
  }
}

export async function inspectBossReplyAttachment({
  tabId,
  jobName,
  conversationId,
  conversation = null,
  currentJobId = "",
  externalJobId = "",
  logContext = {},
  beforeOperation = null,
}) {
  await selectBossReplyConversation({
    tabId,
    jobName,
    conversationId,
    conversation,
    currentJobId,
    externalJobId,
    logContext,
    beforeOperation,
  });
  await throwIfBossReplyEntitlementRequired(tabId, "before_inspect_attachment");
  const polled = await pollTabDomScript({
    tabId,
    code: buildInspectAttachmentScript(),
    attempts: ATTACHMENT_STATE_READY_ATTEMPTS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "wait_inspect_attachment"),
    isReady: (state) => inspectBossReplyAttachmentDomState(state).ready,
  });
  const result = polled.result;
  const attachmentState = inspectBossReplyAttachmentDomState(result);
  if (!polled.ready || !attachmentState.ready) {
    const error = new Error("BOSS 候选人附件按钮状态未就绪");
    error.code = BOSS_REPLY_ATTACHMENT_STATE_NOT_READY;
    error.lastState = result || null;
    throw error;
  }
  return {
    found: attachmentState.found,
    state: attachmentState.state,
    selector: result?.selector || null,
    fileName: String(result?.fileName || ""),
  };
}

export async function openBossReplyAttachmentPreview({
  tabId,
  selector,
  expectedDataId,
  beforeOperation = null,
}) {
  if (!selector) {
    const error = new Error("缺少附件按钮选择器");
    error.code = "BOSS_ATTACHMENT_BUTTON_MISSING";
    throw error;
  }
  let clicked = false;
  let lastError = null;
  for (let attempt = 0; attempt < 2 && !clicked; attempt += 1) {
    if (attempt > 0) {
      const refreshed = await pollTabDomScript({
        tabId,
        code: buildInspectAttachmentScript(),
        attempts: ATTACHMENT_STATE_READY_ATTEMPTS,
        beforeAttempt: () =>
          throwIfBossReplyEntitlementRequired(
            tabId,
            "refresh_attachment_preview"
          ),
        isReady: (state) =>
          inspectBossReplyAttachmentDomState(state).state === "AVAILABLE",
      });
      if (!refreshed.ready || !refreshed.result?.selector) {
        const error = new Error("BOSS 附件按钮在预览打开前发生变化");
        error.code = BOSS_REPLY_ATTACHMENT_STATE_NOT_READY;
        throw error;
      }
    }
    try {
      await waitReplyHumanizedStep("attachment.open", {}, beforeOperation);
      await clickCurrentTarget(tabId, buildInspectAttachmentScript(), { dataId: expectedDataId });
      clicked = true;
    } catch (error) {
      lastError = error;
      await throwIfBossReplyEntitlementRequired(
        tabId,
        "attachment_preview_click_failed"
      );
      if (!isElementFoundError(error) || attempt >= 1) throw error;
    }
  }
  if (!clicked) {
    throw lastError;
  }
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await throwIfBossReplyEntitlementRequired(tabId, "wait_attachment_preview");
    const state = await evalOnTab(tabId, buildAttachmentPreviewStateScript());
    if (state?.ready && state?.rect?.width > 8 && state?.rect?.height > 8) {
      return state;
    }
    await sleep(250);
  }
  const error = new Error("BOSS 附件预览未加载完成");
  error.code = "BOSS_ATTACHMENT_PREVIEW_NOT_READY";
  throw error;
}

export async function closeBossReplyAttachmentPreview({
  tabId,
  beforeOperation = null,
} = {}) {
  if (!tabId) return;
  try {
    const closePoll = await pollTabDomScript({
      tabId,
      code: buildResumeCloseScript(ATTACHMENT_DIALOG_SELECTOR),
      attempts: ATTACHMENT_CLOSE_READY_ATTEMPTS,
      isReady: (state) => state?.found === true && Boolean(state?.selector),
    });
    if (!closePoll.ready) {
      if (closePoll.result?.dialogVisible !== true) return;
      const noButton = new Error("BOSS 附件预览关闭按钮未就绪");
      noButton.code = "BOSS_ATTACHMENT_CLOSE_NOT_READY";
      throw noButton;
    }
    let closed = false;
    for (let attempt = 0; attempt < 2 && !closed; attempt += 1) {
      if (attempt > 0) {
        const refreshed = await pollTabDomScript({
          tabId,
          code: buildResumeCloseScript(ATTACHMENT_DIALOG_SELECTOR),
          attempts: ATTACHMENT_CLOSE_READY_ATTEMPTS,
          isReady: (state) => state?.found === true && Boolean(state?.selector),
        });
        if (!refreshed.ready) {
          const previewState = await evalOnTab(
            tabId,
            buildAttachmentPreviewStateScript()
          );
          closed = previewState?.dialogVisible !== true;
          break;
        }
      }
      try {
        await waitReplyHumanizedStep("attachment.close", {}, beforeOperation);
        await clickCurrentTarget(tabId, buildResumeCloseScript(ATTACHMENT_DIALOG_SELECTOR));
      } catch (error) {
        if (isElementFoundError(error)) {
          const previewState = await evalOnTab(
            tabId,
            buildAttachmentPreviewStateScript()
          );
          if (previewState?.dialogVisible !== true) {
            closed = true;
            break;
          }
          if (attempt < 1) continue;
        }
        throw error;
      }
      const state = await pollTabDomScript({
        tabId,
        code: buildAttachmentPreviewStateScript(),
        attempts: ATTACHMENT_CLOSE_READY_ATTEMPTS,
        isReady: (previewState) => previewState?.dialogVisible !== true,
      });
      closed = state.ready;
    }
    if (!closed) {
      const error = new Error("BOSS 附件预览关闭后仍未消失");
      error.code = "BOSS_ATTACHMENT_CLOSE_UNCONFIRMED";
      throw error;
    }
  } catch (error) {
    console.warn(
      `${REPLY_LOG_PREFIX} 关闭 BOSS 附件预览失败:`,
      error?.message || String(error)
    );
  }
}

function sampleRandomUnit(random = Math.random) {
  return Math.max(0, Math.min(0.999999, Number(random()) || 0));
}

async function waitOnlineResumeInterval(
  durationMs,
  { beforeOperation = null, delay = sleep } = {}
) {
  let remaining = Math.max(0, Number(durationMs) || 0);
  while (remaining > 0) {
    if (typeof beforeOperation === "function") {
      await beforeOperation();
    }
    const chunk = Math.min(remaining, 700 + Math.floor(Math.random() * 500));
    await delay(chunk);
    remaining -= chunk;
  }
}

async function readOnlineResumeDialogState(tabId) {
  return evalOnTab(tabId, buildOnlineResumeDialogStateScript());
}

async function readOnlineResumeScrollState(tabId) {
  try {
    return await evalOnTab(tabId, buildOnlineResumeScrollStateScript());
  } catch (error) {
    return {
      found: false,
      targets: [],
      signature: "",
      errorCode: String(error?.code || "ONLINE_RESUME_SCROLL_STATE_READ_FAILED"),
    };
  }
}

async function waitForOnlineResumeScrollProgress(
  tabId,
  before,
  requestedDeltaY,
  { beforeOperation = null } = {}
) {
  const startedAt = Date.now();
  let after = await readOnlineResumeScrollState(tabId);
  let progress = resolveOnlineResumeScrollProgress(before, after, requestedDeltaY);
  while (
    !progress.scrolled &&
    Date.now() - startedAt < ONLINE_RESUME_SCROLL_VERIFY_TIMEOUT_MS
  ) {
    if (typeof beforeOperation === "function") {
      await beforeOperation();
    }
    await sleep(ONLINE_RESUME_SCROLL_VERIFY_INTERVAL_MS);
    after = await readOnlineResumeScrollState(tabId);
    progress = resolveOnlineResumeScrollProgress(before, after, requestedDeltaY);
  }
  return { after, progress };
}

async function scrollOnlineResumeOnce(
  tabId,
  state,
  { random = Math.random, beforeOperation = null, context } = {}
) {
  const rect = state?.rect || {};
  const width = Math.max(1, Number(rect.width) || 0);
  const height = Math.max(1, Number(rect.height) || 0);
  const x = Math.round(
    (Number(rect.x) || 0) + width * (0.35 + sampleRandomUnit(random) * 0.3)
  );
  const y = Math.round(
    (Number(rect.y) || 0) + height * (0.4 + sampleRandomUnit(random) * 0.3)
  );
  const deltaY = 320 + Math.floor(sampleRandomUnit(random) * 301);
  const targetX = Math.max(1, x);
  const targetY = Math.max(1, y);
  const automation = window.api?.automation;
  if (typeof beforeOperation === "function") {
    await beforeOperation();
  }
  const before = await readOnlineResumeScrollState(tabId);
  let startedAt;
  let inputMode;
  function record(phase, fields = {}) {
    runtimeEvent("reply", "candidate.online_resume.scroll", phase, {
      ...context, inputMode, requestedDeltaY: deltaY, ...fields,
    });
  }
  function start(mode) {
    inputMode = mode;
    startedAt = Date.now();
    record("START");
  }
  function failed(errorCode) {
    record("FAILED", { errorCode, durationMs: Date.now() - startedAt });
  }
  async function verify(inputEventCount) {
    const { after, progress } = await waitForOnlineResumeScrollProgress(
      tabId, before, deltaY, { beforeOperation }
    );
    record(progress.scrolled ? "SUCCESS" : "TIMEOUT", {
      ...replyScrollMetrics(before, after, progress),
      inputEventCount, durationMs: Date.now() - startedAt,
      errorCode: before?.errorCode || after?.errorCode,
    });
    return progress;
  }

  let nativeError = "";
  let cdpError = "";

  if (automation?.mouseWheel) {
    start("native-wheel");
    try {
      const wheel = await automation.mouseWheel({
        tabId,
        x: targetX,
        y: targetY,
        // Electron 原生滚轮正值向上，CDP 和页面 scrollTop 正值向下。
        deltaY: -deltaY,
      });
      if (!wheel?.ok) {
        nativeError = wheel?.error?.code || "NATIVE_MOUSE_WHEEL_FAILED";
        failed(nativeError);
      } else {
        const progress = await verify(wheel.data?.eventCount);
        if (progress.scrolled) {
          return {
            scrolled: true,
            method: "native-wheel",
            x: targetX,
            y: targetY,
            deltaY,
            progress,
          };
        }
        nativeError = "NATIVE_MOUSE_WHEEL_NO_PROGRESS";
      }
    } catch (error) {
      failed(error?.code || "SCROLL_INPUT_FAILED");
      if (isFatalReplyTaskErrorCode(error?.code)) throw error;
      nativeError = String(error?.code || "NATIVE_MOUSE_WHEEL_FAILED");
    }
  }

  if (automation?.sendCdp) {
    start("cdp-wheel");
    try {
      if (typeof beforeOperation === "function") {
        await beforeOperation();
      }
      await automation.sendCdp({
        tabId,
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseMoved",
          x: targetX,
          y: targetY,
          button: "none",
          pointerType: "mouse",
        },
      });
      await sleep(80);
      const eventCount = Math.max(
        1,
        Math.ceil(Math.abs(deltaY) / ONLINE_RESUME_CDP_WHEEL_MAX_STEP_PX)
      );
      const direction = Math.sign(deltaY) || 1;
      for (let index = 0; index < eventCount; index += 1) {
        const remaining =
          Math.abs(deltaY) - index * ONLINE_RESUME_CDP_WHEEL_MAX_STEP_PX;
        const step =
          direction *
          Math.min(ONLINE_RESUME_CDP_WHEEL_MAX_STEP_PX, remaining);
        await automation.sendCdp({
          tabId,
          method: "Input.dispatchMouseEvent",
          params: {
            type: "mouseWheel",
            x: targetX,
            y: targetY,
            deltaX: 0,
            deltaY: step,
            pointerType: "mouse",
          },
        });
        if (index < eventCount - 1) {
          await sleep(ONLINE_RESUME_CDP_WHEEL_STEP_INTERVAL_MS);
        }
      }
      const progress = await verify(eventCount);
      if (progress.scrolled) {
        return {
          scrolled: true,
          method: "cdp-wheel",
          x: targetX,
          y: targetY,
          deltaY,
          eventCount,
          progress,
          nativeError,
        };
      }
      cdpError = "CDP_MOUSE_WHEEL_NO_PROGRESS";
    } catch (error) {
      failed(error?.code || "SCROLL_INPUT_FAILED");
      if (isFatalReplyTaskErrorCode(error?.code)) throw error;
      cdpError = String(error?.code || "CDP_MOUSE_WHEEL_FAILED");
    }
  }

  // 在线简历只读滚动位置。两种滚轮均未确认位移时结束本轮。
  return {
    scrolled: false,
    method: inputMode || "unavailable",
    deltaY,
    nativeError,
    cdpError,
    reason: cdpError || nativeError || "WHEEL_UNAVAILABLE",
  };
}

async function closeBossReplyOnlineResume(
  tabId,
  logContext = {},
  beforeOperation = null
) {
  if (!tabId) return { closed: false, reason: "TAB_MISSING" };
  try {
    const closePoll = await pollTabDomScript({
      tabId,
      code: buildResumeCloseScript(ONLINE_RESUME_DIALOG_SELECTOR),
      attempts: ONLINE_RESUME_CLOSE_READY_ATTEMPTS,
      isReady: (state) => state?.found === true && Boolean(state?.selector),
    });
    if (!closePoll.ready) {
      if (closePoll.result?.dialogVisible !== true) {
        return { closed: true, alreadyClosed: true };
      }
      const error = new Error("BOSS 在线简历关闭按钮未就绪");
      error.code = "BOSS_ONLINE_RESUME_CLOSE_NOT_READY";
      throw error;
    }
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "before_online_resume_close"
    );
    await waitReplyHumanizedStep(
      "onlineResume.close",
      logContext,
      beforeOperation
    );
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "after_online_resume_close_wait"
    );
    await clickCurrentTarget(tabId, buildResumeCloseScript(ONLINE_RESUME_DIALOG_SELECTOR));
    const closed = await pollTabDomScript({
      tabId,
      code: buildOnlineResumeDialogStateScript(),
      attempts: ONLINE_RESUME_CLOSE_READY_ATTEMPTS,
      isReady: (state) => state?.dialogVisible !== true,
    });
    if (!closed.ready) {
      const error = new Error("BOSS 在线简历关闭后仍未消失");
      error.code = "BOSS_ONLINE_RESUME_CLOSE_UNCONFIRMED";
      throw error;
    }
    return { closed: true };
  } catch (error) {
    warnReplyStep("candidate.online_resume", "CLOSE_FAILED", logContext, {
      errorCode: String(error?.code || ""),
      errorMessage: String(error?.message || error || ""),
    });
    return {
      closed: false,
      reason: String(error?.code || "BOSS_ONLINE_RESUME_CLOSE_FAILED"),
      fatalError: isFatalReplyTaskErrorCode(error?.code) ? error : null,
    };
  }
}

export async function viewBossOnlineResume({
  tabId,
  expectedDataId,
  logContext = {},
  beforeOperation = null,
  random = Math.random,
} = {}) {
  let clickAttempted = false;
  let dialogSeen = false;
  let result = {
    status: "SKIPPED",
    reason: "ONLINE_RESUME_NOT_AVAILABLE",
  };
  let fatalError = null;
  logReplyStep("candidate.online_resume", "START", logContext);
  try {
    const buttonPoll = await pollTabDomScript({
      tabId,
      code: buildOnlineResumeButtonScript(),
      attempts: REPLY_ELEMENT_READY_ATTEMPTS,
      beforeAttempt: async () => {
        if (typeof beforeOperation === "function") {
          await beforeOperation();
        }
        await throwIfBossReplyEntitlementRequired(
          tabId,
          "before_online_resume"
        );
      },
      isReady: (state) => {
        const inspected = inspectBossOnlineResumeDomState(state);
        return inspected.available || inspected.found;
      },
    });
    const buttonState = inspectBossOnlineResumeDomState(buttonPoll.result);
    if (!buttonPoll.ready || !buttonState.available || !buttonPoll.result?.selector) {
      result = {
        status: "SKIPPED",
        reason: buttonState.disabled
          ? "ONLINE_RESUME_DISABLED"
          : "ONLINE_RESUME_BUTTON_MISSING",
      };
      logReplyStep("candidate.online_resume", "SKIPPED", logContext, result);
      return result;
    }

    await waitReplyHumanizedStep(
      "onlineResume.open",
      logContext,
      beforeOperation
    );
    clickAttempted = true;
    await clickCurrentTarget(tabId, buildOnlineResumeButtonScript(), { dataId: expectedDataId });

    const dialogPoll = await pollTabDomScript({
      tabId,
      code: buildOnlineResumeDialogStateScript(),
      attempts: ONLINE_RESUME_DIALOG_READY_ATTEMPTS,
      beforeAttempt: async () => {
        if (typeof beforeOperation === "function") {
          await beforeOperation();
        }
        await throwIfBossReplyEntitlementRequired(
          tabId,
          "wait_online_resume"
        );
      },
      isReady: (state) => {
        const inspected = inspectBossOnlineResumeDomState(state);
        return inspected.ready;
      },
    });
    dialogSeen = dialogPoll.result?.dialogVisible === true;
    if (!dialogPoll.ready) {
      const error = new Error("BOSS 在线简历弹窗未加载完成");
      error.code = "BOSS_ONLINE_RESUME_NOT_READY";
      throw error;
    }

    const dwellMs = randomOnlineResumeDwellMs(random);
    const scrollCount = 3 + Math.floor(sampleRandomUnit(random) * 4);
    const scrollContext = {
      taskId: logContext.taskId, taskChannelId: logContext.taskChannelId,
      taskLeaseEpoch: logContext.taskLeaseEpoch, candidateIndex: logContext.candidateIndex,
      dwellMs, scrollCount,
    };
    runtimeEvent("reply", "candidate.online_resume.scroll", "PLAN", scrollContext);
    const startedAt = Date.now();
    let scrollResult = null;
    let didScroll = false;
    for (let index = 0; index < scrollCount; index += 1) {
      if (index > 0) {
        const elapsed = Date.now() - startedAt;
        const remainingSlots = scrollCount - index + 1;
        const remainingBudget = Math.max(0, dwellMs - elapsed);
        const betweenMs = Math.min(
          700 + Math.floor(sampleRandomUnit(random) * 801),
          Math.max(250, Math.floor(remainingBudget / remainingSlots))
        );
        await waitOnlineResumeInterval(betweenMs, { beforeOperation });
      }
      await throwIfBossReplyEntitlementRequired(
        tabId,
        "online_resume_scroll"
      );
      const state = await readOnlineResumeDialogState(tabId);
      const inspected = inspectBossOnlineResumeDomState(state);
      if (!inspected.ready) {
        const error = new Error("BOSS 在线简历在查看过程中未就绪");
        error.code = "BOSS_ONLINE_RESUME_CONTENT_NOT_READY";
        throw error;
      }
      dialogSeen = true;
      scrollResult = await scrollOnlineResumeOnce(tabId, state, {
        context: { ...scrollContext, scrollIndex: index + 1 },
        random,
        beforeOperation,
      });
      if (scrollResult?.scrolled === true) didScroll = true;
      logReplyStep("candidate.online_resume", "SCROLL", logContext, {
        scrollIndex: index + 1,
        scrollCount,
        method: scrollResult?.method || "",
        scrolled: scrollResult?.scrolled === true,
        deltaY: Number(scrollResult?.deltaY || 0),
        reason: String(scrollResult?.reason || ""),
        nativeError: String(scrollResult?.nativeError || ""),
        cdpError: String(scrollResult?.cdpError || ""),
        changedTargets: Array.isArray(scrollResult?.progress?.changedTargets)
          ? scrollResult.progress.changedTargets.slice(0, 3)
          : [],
      });
    }
    const elapsedMs = Date.now() - startedAt;
    await waitOnlineResumeInterval(Math.max(0, dwellMs - elapsedMs), {
      beforeOperation,
    });
    await throwIfBossReplyEntitlementRequired(tabId, "after_online_resume");
    result = {
      status: "VIEWED",
      dwellMs,
      scrollCount,
      scrolled: didScroll,
    };
    logReplyStep("candidate.online_resume", "VIEWED", logContext, result);
  } catch (error) {
    if (isFatalReplyTaskErrorCode(error?.code)) {
      fatalError = error;
      throw error;
    }
    result = {
      status: "FAILED",
      reason: String(error?.code || "BOSS_ONLINE_RESUME_FAILED"),
      errorMessage: String(error?.message || error || "在线简历查看失败"),
    };
    warnReplyStep("candidate.online_resume", "FAILED", logContext, result);
  } finally {
    if (fatalError) {
      if (clickAttempted || dialogSeen) {
        logReplyStep("candidate.online_resume", "STOPPED_PRESERVED", logContext, {
          reason: String(fatalError.code || "BOSS_REPLY_TASK_STOPPED"),
          closed: false,
        });
      }
    } else if (clickAttempted || dialogSeen) {
      const closed = await closeBossReplyOnlineResume(
        tabId,
        logContext,
        beforeOperation
      );
      if (closed.fatalError) throw closed.fatalError;
      result.closed = closed.closed === true;
      if (!closed.closed) result.closeReason = closed.reason || "";
      logReplyStep(
        "candidate.online_resume",
        closed.closed ? "CLOSED" : "CLOSE_FAILED",
        logContext,
        {
          status: result.status,
          closed: closed.closed === true,
          reason: closed.reason || "",
        }
      );
    }
  }
  return result;
}

function createBossCommonPhraseNotReadyError(state = {}) {
  const reason = !state.triggerFound
    ? "常用语入口不存在"
    : !state.panelVisible
      ? "常用语面板未展开"
      : state.itemCount <= 0
        ? "常用语列表为空"
        : !state.firstItemVisible
          ? "常用语第一条不可见"
          : "常用语第一条缺少文案";
  const error = new Error(`BOSS 常用语未就绪: ${reason}`);
  error.code = BOSS_REPLY_COMMON_PHRASE_NOT_READY;
  error.state = state;
  return error;
}

async function readBossCommonPhraseState(tabId) {
  return inspectBossReplyCommonPhraseDomState(
    await evalOnTab(tabId, buildBossCommonPhraseStateScript())
  );
}

async function openBossCommonPhrasePanel(
  tabId,
  beforeOperation = null
) {
  let state = await readBossCommonPhraseState(tabId);
  if (!state.panelVisible) {
    if (!state.triggerFound) {
      throw createBossCommonPhraseNotReadyError(state);
    }
    try {
      await waitReplyHumanizedStep("reply.input", {}, beforeOperation);
      await clickReadyElement(tabId, COMMON_PHRASE_TRIGGER_SELECTOR, {
        entitlementPhase: "common_phrase_trigger_failed",
      });
    } catch (error) {
      await throwIfBossReplyEntitlementRequired(
        tabId,
        "common_phrase_trigger_failed"
      );
      throw error;
    }
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "after_common_phrase_trigger"
    );
  }

  const polled = await pollTabDomScript({
    tabId,
    code: buildBossCommonPhraseStateScript(),
    attempts: COMMON_PHRASE_READY_ATTEMPTS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "wait_common_phrase"),
    isReady: (raw) => inspectBossReplyCommonPhraseDomState(raw).ready,
  });
  state = inspectBossReplyCommonPhraseDomState(polled.result);
  if (!polled.ready || !state.ready) {
    throw createBossCommonPhraseNotReadyError(state);
  }
  return state;
}

async function closeBossCommonPhrasePanel(tabId) {
  try {
    const state = await readBossCommonPhraseState(tabId);
    if (!state.panelVisible || !state.triggerFound) return false;
    await clickOnTab(tabId, COMMON_PHRASE_TRIGGER_SELECTOR);
    return true;
  } catch {
    return false;
  }
}

export async function sendBossFixedReply({ tabId, beforeOperation = null, onClick, expectedDataId }) {
  await throwIfBossReplyEntitlementRequired(tabId, "before_reply");
  const phrase = await openBossCommonPhrasePanel(tabId, beforeOperation);
  const message = phrase.firstItemText;
  if (await evalOnTab(tabId, buildHasReplyMessageScript(message))) {
    await closeBossCommonPhrasePanel(tabId);
    return { status: "SUCCESS", duplicate: true, commonPhrase: true };
  }

  let lastClickError = null;
  await waitReplyHumanizedStep("reply.send", {}, beforeOperation);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await clickOnTab(tabId, COMMON_PHRASE_FIRST_SEND_SELECTOR, {
        replyGuard: { dataId: expectedDataId },
        hoverSelector: COMMON_PHRASE_FIRST_ITEM_SELECTOR,
        hoverWaitMs: 180 + Math.floor(Math.random() * 181),
      });
      onClick?.("message.send");
      lastClickError = null;
      break;
    } catch (error) {
      lastClickError = error;
      if (!isElementFoundError(error) || attempt >= 1) break;
    }
  }
  if (lastClickError) {
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "common_phrase_send_click_failed"
    );
    throw lastClickError;
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(250);
    await throwIfBossReplyEntitlementRequired(tabId, "wait_reply_sent");
    if (await evalOnTab(tabId, buildHasReplyMessageScript(message))) {
      await closeBossCommonPhrasePanel(tabId);
      return { status: "SUCCESS", duplicate: false, commonPhrase: true };
    }
  }
  await throwIfBossReplyEntitlementRequired(tabId, "reply_send_unconfirmed");
  const error = new Error("常用语发送后未在会话中出现");
  error.code = "BOSS_REPLY_COMMON_PHRASE_SEND_UNCONFIRMED";
  throw error;
}

export async function inspectBossReplyToolbarAction({
  tabId,
  actionType,
  beforeOperation = null,
}) {
  if (!ACTION_LABELS[actionType]) {
    return {
      actionType,
      found: false,
      available: false,
      state: "UNSUPPORTED",
    };
  }
  await throwIfBossReplyEntitlementRequired(
    tabId,
    "before_inspect_toolbar_action"
  );
  const actionPoll = await pollTabDomScript({
    tabId,
    code: buildReplyActionScript(actionType),
    attempts: TOOLBAR_ACTION_READY_ATTEMPTS,
    beforeAttempt: async () => {
      if (typeof beforeOperation === "function") {
        await beforeOperation();
      }
      await throwIfBossReplyEntitlementRequired(
        tabId,
        "wait_inspect_toolbar_action"
      );
    },
    isReady: (state) =>
      state?.found === true ||
      state?.state === "UNAVAILABLE" ||
      state?.state === "MISSING",
  });
  const initialTarget = actionPoll.result;
  const state = actionPoll.ready
    ? String(initialTarget?.state || "MISSING")
    : "NOT_READY";
  const inspected = inspectBossReplyToolbarActionDomState({
    found: actionPoll.ready && initialTarget?.found === true,
    state,
  });
  return {
    actionType,
    found: inspected.found,
    available: inspected.available,
    state: inspected.state,
  };
}

export async function performBossReplyToolbarAction({
  tabId, onClick,
  expectedDataId,
  actionType,
  beforeOperation = null,
  availabilityTimeoutMs = 0,
}) {
  await throwIfBossReplyEntitlementRequired(tabId, "before_toolbar_action");
  if (!ACTION_LABELS[actionType]) {
    return {
      status: "SKIPPED",
      errorCode: "ACTION_NOT_SUPPORTED",
      errorMessage: "当前回复动作不支持",
    };
  }
  const replyGuard = { label: ACTION_LABELS[actionType], dataId: expectedDataId };
  const availabilityAttempts =
    Number(availabilityTimeoutMs) > 0
      ? Math.ceil(
          Number(availabilityTimeoutMs) / TOOLBAR_ACTION_READY_INTERVAL_MS
        )
      : TOOLBAR_ACTION_FAST_READY_ATTEMPTS;
  const waitForAvailableAction = async (entitlementPhase) => {
    const actionPoll = await pollTabDomScript({
      tabId,
      code: buildReplyActionScript(actionType),
      attempts: availabilityAttempts,
      intervalMs: TOOLBAR_ACTION_READY_INTERVAL_MS,
      beforeAttempt: async () => {
        if (typeof beforeOperation === "function") {
          await beforeOperation();
        }
        await throwIfBossReplyEntitlementRequired(tabId, entitlementPhase);
      },
      isReady: (state) =>
        inspectBossReplyToolbarActionDomState(state).available,
    });
    return {
      ...actionPoll,
      inspected: inspectBossReplyToolbarActionDomState(actionPoll.result),
    };
  };
  const actionPoll = await waitForAvailableAction("wait_toolbar_action");
  const initialTarget = actionPoll.result;
  if (
    !actionPoll.ready ||
    !actionPoll.inspected.available ||
    !initialTarget?.found ||
    !initialTarget?.selector
  ) {
    const unavailableState = actionPoll.inspected.state || "NOT_READY";
    return {
      status: "SKIPPED",
      errorCode: "ACTION_UNAVAILABLE",
      actionState: unavailableState,
      errorMessage:
        unavailableState === "UNAVAILABLE"
          ? `${ACTION_LABELS[actionType]}当前不可用`
          : `${ACTION_LABELS[actionType]}按钮不存在或已完成`,
    };
  }

  let clicked = false;
  for (let attempt = 0; attempt < 2 && !clicked; attempt += 1) {
    const currentTarget =
      attempt === 0
        ? initialTarget
        : (await waitForAvailableAction("retry_toolbar_action")).result;
    const currentState = inspectBossReplyToolbarActionDomState(currentTarget);
    if (!currentState.available || !currentTarget?.selector) {
      return {
        status: "SKIPPED",
        errorCode: "ACTION_UNAVAILABLE",
        actionState: currentState.state,
        errorMessage:
          currentState.state === "UNAVAILABLE"
            ? `${ACTION_LABELS[actionType]}当前不可用`
            : `${ACTION_LABELS[actionType]}按钮不存在或已完成`,
      };
    }
    try {
      await waitReplyHumanizedStep("toolbar.trigger", {}, beforeOperation);
      await clickCurrentTarget(tabId, buildReplyActionScript(actionType), replyGuard);
      onClick?.("toolbar.trigger");
      clicked = true;
    } catch (error) {
      await throwIfBossReplyEntitlementRequired(
        tabId,
        "toolbar_trigger_click_failed"
      );
      if (!isElementFoundError(error) || attempt >= 1) {
        if (isElementFoundError(error)) {
          return {
            status: "SKIPPED",
            errorCode: "ACTION_UNAVAILABLE",
            errorMessage: `${ACTION_LABELS[actionType]}按钮不存在或已完成`,
          };
        }
        throw error;
      }
    }
  }

  const confirmPoll = await pollTabDomScript({
    tabId,
    code: buildReplyActionScript(actionType, "confirm"),
    attempts: TOOLBAR_CONFIRM_READY_ATTEMPTS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "after_toolbar_trigger"),
    isReady: (state) => state?.found === true && Boolean(state?.selector),
  });
  const confirm = confirmPoll.result;
  if (!confirmPoll.ready || !confirm?.found || !confirm.selector) {
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "toolbar_confirmation_missing"
    );
    return {
      status: "SKIPPED",
      errorCode: "ACTION_CONFIRMATION_UNAVAILABLE",
      errorMessage: `${ACTION_LABELS[actionType]}确认入口不存在或已完成`,
    };
  }
  try {
    await waitReplyHumanizedStep("toolbar.confirm", {}, beforeOperation);
    await clickCurrentTarget(tabId, buildReplyActionScript(actionType, "confirm"), replyGuard);
    onClick?.("toolbar.confirm");
  } catch (error) {
    await throwIfBossReplyEntitlementRequired(
      tabId,
      "toolbar_confirm_click_failed"
    );
    throw error;
  }
  const settled = await pollTabDomScript({
    tabId,
    code: buildReplyActionScript(actionType, "settled"),
    attempts: TOOLBAR_SETTLE_READY_ATTEMPTS,
    beforeAttempt: () =>
      throwIfBossReplyEntitlementRequired(tabId, "after_toolbar_confirm"),
    isReady: (state) => state?.settled === true,
  });
  if (!settled.ready) {
    const error = new Error(`${ACTION_LABELS[actionType]}确认后状态未收敛`);
    error.code = "BOSS_REPLY_ACTION_CONFIRM_UNCONFIRMED";
    throw error;
  }
  return { status: "SUCCESS" };
}

export async function unlockBossReplyTab(tabId) {
  if (!tabId) return;
  await window.api?.tabs
    ?.setLocked?.({ id: tabId, locked: false })
    .catch(() => {});
}

export function buildBossConversationIdentity(rawKey) {
  return buildMaskedReplyIdentity(rawKey);
}

export default {
  ensureBossReplyChatJob,
  scanBossUnreadConversations,
  selectBossReplyConversation,
  inspectBossReplyAttachment,
  openBossReplyAttachmentPreview,
  closeBossReplyAttachmentPreview,
  viewBossOnlineResume,
  sendBossFixedReply,
  inspectBossReplyToolbarAction,
  performBossReplyToolbarAction,
  unlockBossReplyTab,
};
