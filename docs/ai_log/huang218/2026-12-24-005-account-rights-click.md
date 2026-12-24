# BOSS 账号权益入口点击与抽屉校验

2026-12-24，对应需求 095。仅改 Web 采集和测试，不修改 Electron、后端、接口字段、职位权益采集或全局日志白名单。

客户日志显示点击后未捕获详情。样本 DOM 中内层标签和父级文字相同，旧逻辑可能点到父元素。页头只使用带 header_nav_rights 标识且文本匹配的节点。沿用原监听和路由检查，点击后 1.5 秒仍未出现抽屉、遮罩、导航或接口结果时仅补点一次，补点前再次检查。保留原接口等待时间，取消、系统休眠等原始错误继续上报。

accountPrivileges.click_target 的 state 仅记录可信点击是否匹配 label-name 和 header_nav_rights，无法观察时为 UNKNOWN。accountPrivileges.drawer 记录抽屉、遮罩或导航状态。两次无可见反应记 ACCOUNT_PRIVILEGES_CLICK_INEFFECTIVE，出现遮罩或发生允许的导航但未见抽屉记 ACCOUNT_PRIVILEGES_DRAWER_NOT_OPEN，抽屉已开仍无响应保留 API_TIMEOUT。

418 个 Node 测试通过，npm run lint 和 npm run build 成功，构建有既有警告。现有 Quasar 开发服务首页和两个采集模块返回 HTTP 200。未使用客户账号实测，仍需验证真实点击和详情响应。
