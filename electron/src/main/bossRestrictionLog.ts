import { app } from 'electron'
import { recordRuntimeEvent } from './runtimeLog'

// 只观察提示框和系统通知，匹配结果限定为枚举，不回传页面文本。
function observeRestriction(): Promise<string> {
  return new Promise((resolve) => {
    const selector =
      '[role="alert"],[role="dialog"],.dialog-wrap,.dialog-container,.toast,.boss-toast'
    function check(): void {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        if (!element.getClientRects().length) continue
        const text = element.innerText || ''
        if (/可能.{0,12}(封禁|受限)|防止.{0,8}封禁/.test(text)) continue
        const reason = /(?:账号|帐号|账户).{0,18}(封禁|封停|冻结)/.test(text)
          ? 'ACCOUNT_BANNED'
          : /(?:账号|帐号|账户|沟通功能).{0,24}(被限制|已限制|受限|限制使用|限制登录|限制沟通)/.test(
                text
              )
            ? 'ACCOUNT_RESTRICTED'
            : ''
        if (reason) {
          observer.disconnect()
          resolve(reason)
          return
        }
      }
    }
    let scheduled = false
    const observer = new MutationObserver(() => {
      if (!scheduled) {
        scheduled = true
        setTimeout(() => {
          scheduled = false
          check()
        }, 120)
      }
    })
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    })
    check()
  })
}

export function registerBossRestrictionLog(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('dom-ready', () => {
      if (!/^https:\/\/(?:[a-z0-9-]+\.)*zhipin\.com\//i.test(contents.getURL())) return
      void contents
        .executeJavaScriptInIsolatedWorld(1001, [
          { code: '(' + observeRestriction.toString() + ')()' }
        ])
        .then((reason) => {
          if (reason === 'ACCOUNT_BANNED' || reason === 'ACCOUNT_RESTRICTED') {
            recordRuntimeEvent({ group: 'boss', step: 'restriction', phase: 'OBSERVED', reason })
          }
        })
        .catch(() => {
          /* 页面导航或关闭会中止观察。 */
        })
    })
  })
}
