# AI 寻聘助手 V2.1 四项目 9 日开发排期

> 周期：2026-11-20 至 2026-12-02
> 工时口径：按每个项目 9 天压缩评估，每日不超过 24h。

| 项目 | 任务数 | 9 日工时 | 日均工时 |
|---|---:|---:|---:|
| i快招后端 | 35 | 192h | 21.3h |
| i快招前端/桌面端 | 29 | 192h | 21.3h |
| 招聘后端 | 26 | 192h | 21.3h |
| 招聘前端 | 20 | 188h | 20.9h |
| **合计** | **110** | **764h** | **21.2h/项目日** |

## 当前剩余闭环排期

> 周期：2026-11-25 至 2026-12-07，共 9 个工作日；11/29、12/6 周末不计。
> 口径：仅列本轮剩余闭环工作，不覆盖上面的历史估算。任务拆分使用“3h、4h、6h、8h”颗粒度。

<table>
  <thead>
    <tr>
      <th>日期</th>
      <th>项目</th>
      <th>剩余任务</th>
      <th align="right">工时</th>
      <th>完成口径</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="4"><strong>第1天</strong><br>2026-11-25</td>
      <td>i快招后端</td>
      <td>画像 ID 冻结、详情评分画像查询、失败码和回复任务 `TASK_CONTEXT` 收敛</td>
      <td align="right">4h</td>
      <td>代码已完成，补文档与定向测试</td>
    </tr>
    <tr>
      <td>招聘后端</td>
      <td>配置事件补齐 `positionHarnessProfileId`</td>
      <td align="right">2h</td>
      <td>代码与单测已完成，补文档</td>
    </tr>
    <tr>
      <td>i快招前端/桌面端</td>
      <td>回复任务改为消费 `TASK_CONTEXT + taskKind=REPLY`</td>
      <td align="right">3h</td>
      <td>代码与 Node 测试已完成，真实回复待联调</td>
    </tr>
    <tr>
      <td>招聘前端</td>
      <td>对齐画像、配置和绑定展示字段，确认不再复制画像正文</td>
      <td align="right">4h</td>
      <td>字段与接口契约核对完成</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第2天</strong><br>2026-11-26</td>
      <td>i快招前端/桌面端</td>
      <td>真实 BOSS 列表批量预筛：先订阅 SSE，再提交结构化候选人并回填 `PASS/REJECTED/UNKNOWN`</td>
      <td align="right">8h</td>
      <td>用户主导联调，批次结果可准确回填</td>
    </tr>
    <tr>
      <td>i快招后端</td>
      <td>批量预筛回调、批次游标和批次完成 SSE 联调支持</td>
      <td align="right">4h</td>
      <td>真实 Harness 回调可完成批次闭环</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第3天</strong><br>2026-11-27</td>
      <td>i快招前端/桌面端</td>
      <td>详情打开、截图、开批、封批和 Harness 评分结果关联</td>
      <td align="right">8h</td>
      <td>候选人唯一标识可准确关联详情结果</td>
    </tr>
    <tr>
      <td>i快招后端</td>
      <td>详情评分画像上下文、当前画像查询和失败恢复</td>
      <td align="right">4h</td>
      <td>画像缺失、查询失败和回调成功均可落终态</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第4天</strong><br>2026-11-30</td>
      <td>i快招前端/桌面端</td>
      <td>筛选并打招呼、服务端额度闸门、职位结束和下一职位切换</td>
      <td align="right">8h</td>
      <td>成功、已沟通、额度不足、账号退出和列表翻完均能正确收口</td>
    </tr>
    <tr>
      <td>i快招后端</td>
      <td>自动沟通计数、额度判断和任务结束状态联调</td>
      <td align="right">4h</td>
      <td>AI 自动沟通与手动沟通统计口径一致</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第5天</strong><br>2026-12-01</td>
      <td>i快招前端/桌面端</td>
      <td>回复任务未读扫描、固定文案、求简历、换电话、换微信动作</td>
      <td align="right">6h</td>
      <td>动作幂等、失败重试和 `SKIPPED` 状态可验证</td>
    </tr>
    <tr>
      <td>i快招后端</td>
      <td>回复任务触发、职位串行领取、动作回传和整轮重新计时</td>
      <td align="right">6h</td>
      <td>整轮回复结束后可生成下一次触发时间</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第6天</strong><br>2026-12-02</td>
      <td>i快招前端/桌面端</td>
      <td>附件简历识别、同源下载、文件中心上传和评分轮询</td>
      <td align="right">8h</td>
      <td>附件稳定引用和重复附件可正确去重</td>
    </tr>
    <tr>
      <td>i快招后端</td>
      <td>回复附件评分、分数线判定、查重导入和 `PENDING_CONFIRM`</td>
      <td align="right">6h</td>
      <td>成功、低分、重复、失败和结果未知均有终态</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第7天</strong><br>2026-12-03</td>
      <td>i快招前端/桌面端</td>
      <td>搜索/回复任务结果、候选人状态、附件和失败原因展示</td>
      <td align="right">6h</td>
      <td>结果页可区分搜索、回复、沟通和附件状态</td>
    </tr>
    <tr>
      <td>招聘后端</td>
      <td>任务与候选人二方查询、`PENDING_CONFIRM` 对账和日报聚合接口</td>
      <td align="right">6h</td>
      <td>招聘可按企业、职位、业务日和类型查询</td>
    </tr>
    <tr>
      <td>招聘前端</td>
      <td>任务结果、最后同步时间、BOSS 未登录和旧数据提示</td>
      <td align="right">6h</td>
      <td>数据新鲜度与查询失败可直接识别</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第8天</strong><br>2026-12-04</td>
      <td>i快招后端</td>
      <td>跨服务事件、SSE 重连、任务租约、重启和异常退出回归</td>
      <td align="right">4h</td>
      <td>无重复任务、旧会话或错误账号状态</td>
    </tr>
    <tr>
      <td>i快招前端/桌面端</td>
      <td>客户端重启、BOSS 退出、SSE 断线、任务中断和恢复验证</td>
      <td align="right">4h</td>
      <td>正常退出与异常退出路径均可解释</td>
    </tr>
    <tr>
      <td>招聘后端</td>
      <td>配置、绑定、权益和客户端投影同步回归；DDL 回退演练</td>
      <td align="right">4h</td>
      <td>同步失败可感知，回退脚本可执行</td>
    </tr>
    <tr>
      <td>招聘前端</td>
      <td>配置保存、账号切换、客户端离线和查询失败回归</td>
      <td align="right">4h</td>
      <td>页面状态与后端投影一致</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第9天</strong><br>2026-12-07</td>
      <td>i快招后端</td>
      <td>最终回归、日志排障和已知失败码核对</td>
      <td align="right">4h</td>
      <td>定向测试通过，遗留问题有明确归属</td>
    </tr>
    <tr>
      <td>i快招前端/桌面端</td>
      <td>真实 BOSS 长跑回归、运行面板和剩余兼容问题</td>
      <td align="right">4h</td>
      <td>搜索链与回复链具备交付或明确阻塞证据</td>
    </tr>
    <tr>
      <td>招聘后端</td>
      <td>联调问题修复、接口权限与错误码最终核对</td>
      <td align="right">4h</td>
      <td>跨服务契约冻结</td>
    </tr>
    <tr>
      <td>招聘前端</td>
      <td>配置、任务结果和旧数据提示最终回归</td>
      <td align="right">4h</td>
      <td>无阻断性展示或交互问题</td>
    </tr>
  </tbody>
</table>

本轮剩余估算合计：125h。第2至第4天的搜索任务真实页面长跑由用户主导联调，开发侧按联调结果修复；未完成真实 BOSS、Harness 或跨服务验证前，不把搜索链标记为交付完成。

## i快招后端（`ihire-solution`）

> 任务：35 个；9 日工时：192h；日均：21.3h

<table>
  <thead>
    <tr>
      <th>日期</th>
      <th>任务ID</th>
      <th>任务</th>
      <th align="right">工时</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="4"><strong>第1天</strong><br>2026-11-20</td>
      <td>IHB-01</td>
      <td>完成 7 张新表、5 张现有表 18 个新增列、唯一键、索引、历史回填、回退脚本和迁移说明</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-02</td>
      <td>实现 <code>ai_client_instance/ai_client_session</code> 数据访问、主键约束和活动会话查询</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-03</td>
      <td>实现 <code>channel_account</code> 数据访问、账号 ID 生成和账号/公司上下文唯一约束</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-04</td>
      <td>实现 <code>ai_recruit_day_plan/reply_task_candidate</code> 数据访问与状态枚举映射</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第2天</strong><br>2026-11-23</td>
      <td>IHB-05</td>
      <td>实现 <code>sync_outbox/sync_inbox</code> 数据访问、抢占投递和 <code>sync_inbox</code> 最新事件查询</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-06</td>
      <td>建立同步命令/事件信封、内部认证、<code>eventId</code> 幂等、版本防乱序、traceId 和统一错误码</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-07</td>
      <td>实现招聘配置发布命令，保存完整配置事件并提供最新事件读取</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-08</td>
      <td>实现招聘职位绑定发布命令和桌面端发起的单职位绑定修改命令</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第3天</strong><br>2026-11-24</td>
      <td>IHB-09</td>
      <td>实现自动任务执行上下文发布，并写入当前或下一业务日计划</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-10</td>
      <td>实现 AI 寻聘开关启用/停用命令和后续任务准入判断</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-11</td>
      <td>实现 <code>session/open</code>，服务端生成并返回 <code>clientInstanceId/clientSessionId/sessionEpoch</code></td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-12</td>
      <td>实现心跳、活动会话租约、账号执行互斥、超时关闭和旧 epoch 拒绝</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第4天</strong><br>2026-11-25</td>
      <td>IHB-13</td>
      <td>实现 <code>channel-state</code> 登录态状态机、适配器版本和 <code>extSchemaVersion</code> 校验</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-14</td>
      <td>实现 BOSS 账号信息、公司上下文和账号权益归一化落库及 outbox 事件</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-15</td>
      <td>实现 BOSS 全量职位列表归一化、职位权益来源判断、完整性校验和 outbox 同步</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-16</td>
      <td>将 SSE 注册和 Redis 路由从 <code>userId</code> 改为 <code>clientSessionId</code>，校验 epoch 并发送日计划快照</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第5天</strong><br>2026-11-26</td>
      <td>IHB-17</td>
      <td>实现按需创建日计划、自动职位集合固定、职位顺序和账号级幂等</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-18</td>
      <td>实现搜索/手动搜索/回复统一队列排序、任务租约领取和职位串行执行</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-19</td>
      <td>实现自动搜索任务创建、<code>task_kind=SEARCH</code>、<code>trigger_source=SYSTEM</code> 和任务幂等</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-20</td>
      <td>实现 <code>manual-search-context</code>，返回招聘同步配置、当前有效关联和可搜索状态</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第6天</strong><br>2026-11-27</td>
      <td>IHB-21</td>
      <td>扩展现有 <code>/search/task/create</code>，支持 <code>requestId/headcountId/externalJobId</code> 和执行快照</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-22</td>
      <td>实现列表预筛接口、单调请求序号、游标复用和 <code>prefilter_total_count</code> 原子累计</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-23</td>
      <td>扩展开批、详情、封批和评分流程，固化任务配置快照并写入 <code>score_batch_no</code></td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-24</td>
      <td>实现自动打招呼统一动作结果，仅成功时写 <code>communication_type=0</code> 和 <code>immediate_chat_flag=1</code></td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第7天</strong><br>2026-11-30</td>
      <td>IHB-25</td>
      <td>实现职位沟通额度实时聚合、BOSS 权益不足判断和职位停止/继续下一职位</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-26</td>
      <td>实现自动搜索全部完成后生成账号级回复任务，并随机设置下一次触发时间</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-27</td>
      <td>实现回复任务未读候选人扫描、可回复职位过滤和固定动作幂等</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-28</td>
      <td>实现附件简历识别、评分关联、上传 <code>fileId</code> 并复用分配职位导入接口</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第8天</strong><br>2026-12-01</td>
      <td>IHB-29</td>
      <td>实现正常退出和异常退出任务终止事件，以及会话级通知幂等</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-30</td>
      <td>实现任务二方查询接口，支持按企业、授权职位、业务日、类型和状态过滤</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-31</td>
      <td>实现候选人二方查询接口，统一搜索与回复任务结果并处理权限过滤</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-32</td>
      <td>实现运营日报所需的按企业/业务日/职位/沟通类型聚合查询和明细查询</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第9天</strong><br>2026-12-02</td>
      <td>IHB-33</td>
      <td>补齐结构化日志、指标、错误码、敏感字段脱敏和同步/任务排障字段</td>
      <td align="right">4.5h</td>
    </tr>
    <tr>
      <td>IHB-34</td>
      <td>完成接口契约自测、并发/幂等/乱序用例和跨服务联调包</td>
      <td align="right">6.5h</td>
    </tr>
    <tr>
      <td>IHB-35</td>
      <td>实现招聘当前画像读取、i快招修改回写和 Harness 评分代理接入</td>
      <td align="right">7h</td>
    </tr>
  </tbody>
</table>
## i快招前端/桌面端（`irecruiting360-web-static`）

> 任务：29 个；9 日工时：192h；日均：21.3h

<table>
  <thead>
    <tr>
      <th>日期</th>
      <th>任务ID</th>
      <th>任务</th>
      <th align="right">工时</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="4"><strong>第1天</strong><br>2026-11-20</td>
      <td>IHF-01</td>
      <td>固化桌面端 <code>ChannelAdapter</code>、执行器接口、兼容版本和能力声明</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-02</td>
      <td>建立新接口客户端、现有 <code>satoken</code> 和客户端会话上下文、<code>clientInstanceId</code> 本地持久化和错误模型</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-03</td>
      <td>SSO 成功后调用 <code>session/open</code> 并建立客户端会话上下文</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-04</td>
      <td>实现 10 秒心跳、当前任务/渠道状态上报、断线重连和失联提示</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第2天</strong><br>2026-11-23</td>
      <td>IHF-05</td>
      <td>实现 BOSS 登录态状态机和账号/公司切换后关闭旧会话并重新 open</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-06</td>
      <td>先监听 <code>/wapi/zpboss/h5/chat/config</code>，再进入 <code>/web/chat/user-center</code> 采集账号和公司信息</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-07</td>
      <td>先监听职位列表接口，再进入 <code>/web/chat/job/list</code> 并滚动加载全部职位</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第3天</strong><br>2026-11-24</td>
      <td>IHF-08</td>
      <td>点击账号权益入口，监听账号权益接口并采集 VIP 账号总权益</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-09</td>
      <td>对单独购买职位先监听购买权益接口，再打开一次权益抽屉并批量采集</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-10</td>
      <td>实现 BOSS 快照归一化、字段校验、权益来源判断和 adapter/ext 版本校验</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第4天</strong><br>2026-11-25</td>
      <td>IHF-11</td>
      <td>实现账号、职位和权益快照上报、分阶段失败、重试和用户可见错误</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-12</td>
      <td>按 <code>clientSessionId + sessionEpoch</code> 建立 SSE，接收日计划快照并支持断线恢复</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-13</td>
      <td>实现日计划、职位队列、当前任务、回复等待和手动搜索队列状态展示</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第5天</strong><br>2026-11-26</td>
      <td>IHF-14</td>
      <td>改造现有手动搜索配置面板，只保留 BOSS 职位选择并隐藏迁移后的本地面向配置项</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-15</td>
      <td>手动搜索读取招聘同步配置、展示关联有效性，并支持编辑后先同步招聘再继续</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-16</td>
      <td>手动搜索生成 requestId、调用现有创建任务接口并保证重试幂等</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第6天</strong><br>2026-11-27</td>
      <td>IHF-17</td>
      <td>改造搜索执行器以区分自动任务和手动任务，并从正确快照读取配置/职位上下文</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-18</td>
      <td>接入列表预筛，PASS 进入详情，REJECTED 直接跳过，UNKNOWN 按失败或待确认处理</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-19</td>
      <td>扩展开批、详情截图、封批和评分回传，支持新批次字段和执行上下文校验</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第7天</strong><br>2026-11-30</td>
      <td>IHF-20</td>
      <td>执行筛选并打招呼，统一上报 <code>GREETING</code> 结果，成功后才显示已沟通</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-21</td>
      <td>实现权益不足、账号退出、租约失效、时间段结束和异常时的任务停止与继续下一职位</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-22</td>
      <td>接收回复任务并扫描当前绑定职位的未读消息</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第8天</strong><br>2026-12-01</td>
      <td>IHF-23</td>
      <td>发送固定回复文案，并按幂等状态补做求简历、换电话、换微信</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-24</td>
      <td>识别附件简历、提交评分、回传达标导入状态和失败原因</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-25</td>
      <td>完善任务候选人和运行状态 UI：搜索、回复、附件、沟通、停止原因和失败重试</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td rowspan="4"><strong>第9天</strong><br>2026-12-02</td>
      <td>IHF-26</td>
      <td>实现正常/异常退出会话关闭、任务停止上报和通知触发</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-27</td>
      <td>隐藏迁移后的旧 i快招配置入口，增加旧配置只读兼容和回滚开关</td>
      <td align="right">5.5h</td>
    </tr>
    <tr>
      <td>IHF-28</td>
      <td>完成敏感日志脱敏、真机 E2E、弱网/断网/重启测试和交付说明</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>IHF-29</td>
      <td>改造现有职位画像编辑为招聘权威源：保存前调用招聘画像接口，成功后重新读取当前画像，失败不落本地新内容</td>
      <td align="right">3h</td>
    </tr>
  </tbody>
</table>
## 招聘后端（`ihr360-recruit`）

> 任务：26 个；9 日工时：192h；日均：21.3h

<table>
  <thead>
    <tr>
      <th>日期</th>
      <th>任务ID</th>
      <th>任务</th>
      <th align="right">工时</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="3"><strong>第1天</strong><br>2026-11-20</td>
      <td>RB-01</td>
      <td>完成 4 张招聘侧新表、唯一键、索引、查询模型、迁移和回退脚本</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-02</td>
      <td>实现职位 AI 配置仓储、版本递增和最后保存覆盖规则</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-03</td>
      <td>实现职位配置保存接口，写本地版本、同步 i快招并维护 <code>SYNCING/SYNCED/SYNC_FAILED</code></td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第2天</strong><br>2026-11-23</td>
      <td>RB-04</td>
      <td>实现单职位单渠道绑定新增/编辑接口和 <code>bindingVersion</code></td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-05</td>
      <td>建立 i快招内部 API 客户端、超时、熔断、重试策略和错误映射</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-06</td>
      <td>打通配置和绑定同步状态回写，并支持用户重试复用业务版本和请求 ID</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第3天</strong><br>2026-11-24</td>
      <td>RB-07</td>
      <td>实现 AI 寻聘助手批量职位查询、分页、筛选和职位权限过滤</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-08</td>
      <td>实现可绑定 BOSS 职位查询及 VIP/单独购买/UNKNOWN 权益来源展示数据</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-09</td>
      <td>实现单职位 AI 配置聚合接口，聚合配置、绑定、可绑定职位、会话、权益和任务摘要</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第4天</strong><br>2026-11-25</td>
      <td>RB-10</td>
      <td>实现桌面端发起的内部绑定更新接口，校验职位权限、账号、公司和职位</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-11</td>
      <td>实现招聘侧同步事件接收接口、内部认证、业务幂等和版本防乱序</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-12</td>
      <td>消费 <code>CHANNEL_ACCOUNT_SYNCED</code>，更新账号、公司、权益、来源和新鲜度投影</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第5天</strong><br>2026-11-26</td>
      <td>RB-13</td>
      <td>消费 <code>CLIENT_SESSION_CHANGED</code>，将客户端/账号当前会话合并到账号投影</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-14</td>
      <td>消费 <code>CHANNEL_JOB_LIST_SYNCED</code>，更新全量 BOSS 职位当前态和失效状态</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-15</td>
      <td>实现执行上下文回传，在配置、绑定或权益变化后同步调用 i快招</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第6天</strong><br>2026-11-27</td>
      <td>RB-16</td>
      <td>实现沟通额度分配：账号平均、单独购买覆盖、0/未知、余额随机分配和版本化</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-17</td>
      <td>实现招聘任务列表代理接口和短缓存</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-18</td>
      <td>实现招聘候选人结果代理接口并补充招聘职位名称和权限过滤</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第7天</strong><br>2026-11-30</td>
      <td>RB-19</td>
      <td>实现“今日已沟通”实时聚合查询及投影兜底、同步时间和新鲜度</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-20</td>
      <td>接入现有通知能力，发送客户端关闭/异常停止通知并保证幂等</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-21</td>
      <td>实现运营日报汇总接口和企业/使用总量统计</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第8天</strong><br>2026-12-01</td>
      <td>RB-22</td>
      <td>实现运营日报明细和自动/手动沟通拆分</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-23</td>
      <td>补齐招聘接口权限、数据脱敏、空值语义和错误码</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td>RB-24</td>
      <td>完成同步/查询链路日志、监控指标、告警阈值和排障手册</td>
      <td align="right">6h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第9天</strong><br>2026-12-02</td>
      <td>RB-25</td>
      <td>完成接口契约测试、跨服务联调、回归和灰度兼容</td>
      <td align="right">9h</td>
    </tr>
    <tr>
      <td>RB-26</td>
      <td>实现招聘职位当前画像查询、i快招修改回写和最新画像评分代理</td>
      <td align="right">9h</td>
    </tr>
  </tbody>
</table>

## 招聘前端（`ihr360-recruit-static`）

> 任务：20 个；9 日工时：188h；日均：20.9h

<table>
  <thead>
    <tr>
      <th>日期</th>
      <th>任务ID</th>
      <th>任务</th>
      <th align="right">工时</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td rowspan="3"><strong>第1天</strong><br>2026-11-20</td>
      <td>RF-01</td>
      <td>新增 <code>/recruit/client-launcher</code> 路由、页面骨架和灰度入口</td>
      <td align="right">4h</td>
    </tr>
    <tr>
      <td>RF-02</td>
      <td>抽取招聘启动上下文 builder，组装 <code>ssoConfig/sysConfig/companyConfig/positionIds/accessToken</code></td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td>RF-05</td>
      <td>删除 launcher iframe 依赖，并保留旧入口回滚开关</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第2天</strong><br>2026-11-23</td>
      <td>RF-03</td>
      <td>同源调用 <code>client/launch</code>，持久化 launcher payload 和 accessToken</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-04</td>
      <td>实现客户端探活、用户手势唤起、下载引导、协议失败和重试提示</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第3天</strong><br>2026-11-24</td>
      <td>RF-06</td>
      <td>建立 AI 寻聘 API 客户端、类型定义、状态枚举和统一错误提示</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-07</td>
      <td>实现 AI 寻聘助手批量职位列表、筛选、分页、客户端状态和绑定摘要</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第4天</strong><br>2026-11-25</td>
      <td>RF-08</td>
      <td>实现列表行内 BOSS 职位关联编辑和同步状态反馈</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-09</td>
      <td>实现职位详情 AI 寻聘配置表单和版本保存</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第5天</strong><br>2026-11-26</td>
      <td>RF-10</td>
      <td>实现可绑定 BOSS 职位选择、VIP/单独购买权益来源和剩余权益展示</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td>RF-11</td>
      <td>实现客户端登录态、最后同步时间、旧数据和“BOSS 未登录”提示</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第6天</strong><br>2026-11-27</td>
      <td>RF-13</td>
      <td>实现搜索任务列表、任务详情和候选人结果展示</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td>RF-14</td>
      <td>实现回复任务候选人和附件处理结果展示</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="3"><strong>第7天</strong><br>2026-11-30</td>
      <td>RF-15</td>
      <td>实现任务轮询、5 秒刷新、离开页面停止、失败退避和手动刷新</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-17</td>
      <td>完成国际化、<code>recruit/...</code> 路由、<code>.recruit-spa-wrap</code> 样式隔离和响应式适配</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-12</td>
      <td>实现职位沟通上限编辑、已沟通进度、权益不足提示和实时刷新</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第8天</strong><br>2026-12-01</td>
      <td>RF-16</td>
      <td>实现 AI 寻聘运营日报总览、明细和筛选页</td>
      <td align="right">12h</td>
    </tr>
    <tr>
      <td>RF-19</td>
      <td>完成前端埋点、错误上报和 deep link/token/SSE 脱敏检查</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td rowspan="2"><strong>第9天</strong><br>2026-12-02</td>
      <td>RF-18</td>
      <td>补齐职位权限、空数据、加载失败、无客户端、无 BOSS 账号等页面状态</td>
      <td align="right">8h</td>
    </tr>
    <tr>
      <td>RF-20</td>
      <td>完成 launcher、配置、搜索、手动搜索、回复和运营页 E2E 与灰度回归</td>
      <td align="right">12h</td>
    </tr>
  </tbody>
</table>
