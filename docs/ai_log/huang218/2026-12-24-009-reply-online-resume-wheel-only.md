# 回复任务在线简历只使用滚轮

2026-12-24，对应[需求 099](../../requirements/huang218/099-reply-online-resume-wheel-only.md) 和 ADR-062。原逻辑在原生、CDP 滚轮都无法确认位移时执行 DOM 写入，未取到可比采样也会进入该分支。

## 改动

从 bossReplyScanner.js 删除在线简历 DOM 滚动脚本和调用。两种滚轮都未确认位移时，返回本轮未滚动，保留输入方式和错误。仍只读采样，未改未读列表、搜索、附件、Electron 桥或日志兼容枚举。

## 等待和清理

页面就绪后计划 3–6 轮，每种输入的位移检查约 1.2 秒。滚动结束只补足 4–8 秒目标停留时间，随后尝试点击关闭并检查弹窗是否消失。调用和清理耗时可能超出目标，底层 IPC 一直不返回时没有整体截止时间。全部轮次无位移仍可能返回 VIEWED，位移以 scrolled 为准。沿用任务停止、登录和权益错误的处理，未改变渠道掉线判断或后续动作。

## 验证

在 resumeScrollDiagnostics.test.js 中模拟桌面桥和计时。改动前五项定向测试中四项捕获额外 DOM 回退，改动后五项均通过，覆盖部分成功、无位移、无测量值、输入异常与停止。检查传给页面的脚本不写滚动位置。根目录 npm run lint 和 node --test src/util/*.test.js 通过，共 447 项。npm run dev 本地检查首页、IndexPage 和执行模块返回正常，模块中已无 DOM 回退脚本。npm run build 成功，仍有 console、CSS 和浏览器数据过期警告。git diff --check 通过。未连接真实 BOSS 账号、发送消息或部署。
