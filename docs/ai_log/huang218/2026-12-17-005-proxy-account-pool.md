# 代理职位共享账号权益与不限查看额度

按批次用 WeakSet 标记候选对象，在去重、账号权益采集后及 Vuex 写入前确定标准分类。独立权益只匹配 PURCHASED，避免同名职位误用。已有链接的购买和 VIP 职位仍优先按链接分类。导出诊断原始行不变，新增原因 PROXY_JOB_ACCOUNT_POOL_FALLBACK。

新增代理权益、原始分类、相同名称、重复分页、缺失字段和不限查看测试。用两份日志中的三条原始职位行和模拟账号额度进行回放，两条代理职位按账号池处理，单独购买职位不变。旧日志没有账号权益接口原文，线上需确认 limit 和 usedCount 的实际文案。

npm run lint、node --test --test-concurrency=2 src/util/*.test.js（329 项）和 npm run build 通过，构建仍有已有警告。未部署，需在新快照生成后核对职位标签、查看权益展示及账号沟通额分配。
