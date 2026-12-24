# 采集前和异常后的残留权益抽屉清理

2026-12-24，对应需求 096。仅修改 Web 采集和测试。

采集导航前执行 collection.clear_initial_rights。无抽屉且无遮罩时一次探测通过。根据 BOSS 域名及路径判断 ACCOUNT_RIGHTS 或 JOB_RIGHTS。存在验证、叠加弹窗、多个遮罩或无法确认安全点时不点击。鼠标移动后复核页面、抽屉类型和遮罩命中。关闭后等待抽屉与遮罩均消失。

职位权益失败时执行 purchased.clear_failed_rights，账号权益失败时执行 accountPrivileges.clear_failed_rights。沿用 state、batchNo、status 和 errorCode 记录类型、动作与结果。清理失败保留原采集错误，阻止不安全的重试和恢复导航。对已执行过正常关闭且关闭失败的情况不再重复补点。总任务取消或登录周期结束时停止操作，下次采集重新探测。

本地 434 个 Node 测试通过，包括真实探测脚本在模拟 DOM 中运行、验证与付费页面、两类权益、错误保留及登录变化。现有 Quasar 开发服务首页及采集模块 HTTP 200。npm run lint 和 npm run build 通过，构建仍有警告。未连接客户账号。
