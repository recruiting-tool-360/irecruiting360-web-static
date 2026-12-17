# 007 BOSS 职位分页 RPA

最后更新：2026-12-03

状态：已实现待真机联调

## 背景

BOSS 职位列表位于同源 iframe 内。底部分页器为 `bzl-pagination`，其 open shadow root 中包含：

- `button[part="prev"]`
- `button[part="next"]`
- `.page-content .total-num`，真实样本展示“共63个职位/每页20个”

当前页通过 `bzl-pagination[page]` 或 `.pagination__item--active` 暴露。按钮 class 包含 `pagination__arrow--disabled`，或具有原生 `disabled`、`aria-disabled="true"` 时不可点击。真实样本第 1 页共 4 页，上一页禁用、下一页可用。

此前调试阶段曾暂停翻页，只保留第一页本地快照。用户现已提供完整列表 DOM，要求恢复基于真实分页按钮的 RPA 采集，不再依赖滚动容器猜测。

## 目标

- 从 BOSS `tabId` 的同源 iframe 内定位 `bzl-pagination` open shadow root。
- 仅按 `part` token 识别下一页按钮，不根据按钮位置或图标名称猜测。
- 统一识别禁用态，避免点击不可用按钮。
- 每次点击前先订阅 `/wapi/zpjob/job/data/list`，再由真实 CDP 点击触发下一页请求。
- 合并所有页职位并按 `externalJobId` 去重，直到接口返回 `hasMore=false`，或累计职位数已达到 `totalSize`。
- 每页职位响应后先检查开放购买职位；首次命中时只触发一次“更多 → 剩余权益”，然后继续当前分页。
- 以 BOSS 返回的 `totalSize` 校验合并结果；一致后返回 `complete=true`，允许快照进入完整成功状态。
- 第一页已包含全部职位时直接结束，不探测分页器，也不点击下一页。
- 保留页数上限和取消、超时、错误诊断，避免外部页面异常时无限运行。

## 非目标

- 不恢复 BOSS 登录后的自动采集；`AUTO_BOSS_COLLECTION_ENABLED` 继续保持 `false`，由设置页手动触发。
- 不新增 BOSS 主动 `fetch`、`universalRequest` 或接口轮询。
- 不改变账号权益、购买职位权益和 `channel-state` 字段契约。
- 不实现跨域 iframe、递归任意深度 iframe 或非 BOSS 页签操作。
- 不修改分页排序、筛选条件或页面 UI。
- 不执行 build；Electron 主进程改动通过重启开发客户端加载。

## 实现方案

### 分页探针

`buildBossPaginationProbeScript` 递归扫描主文档和最多两层同源 iframe，查找 `bzl-pagination.shadowRoot` 中 `part` 包含 `next` 的按钮，并返回：

- `found/visible/disabled`
- 当前页 `page`
- `totalSize/pageSize`
- iframe 偏移后的点击坐标
- 本次采集唯一标记和深度选择器

探针选中按钮后写入 `data-ikz-boss-next-page` 标记，并返回：

```text
bzl-pagination >>> [data-ikz-boss-next-page="..."]
```

### CDP 点击

`electron/src/main/cdpInputDispatcher.ts` 的 `findElement` 支持通用 `>>>` shadow DOM 深度选择器。点击仍通过同一 BOSS `tabId` 的 `clickOnTab` / `Input.dispatchMouseEvent` 完成：

- 先点击探针标记的精确按钮。
- 标记因页面重渲染失效时，回退到 `bzl-pagination >>> button[part~="next"]`。
- 不操作 i快招主页或其它页签。

### 翻页循环

`collectBossJobs` 对首屏之后的每次翻页执行：

1. 注册 `/wapi/zpjob/job/data/list` 响应等待器。
2. 读取分页探针并确认下一页可用。
3. 通过 BOSS 页签 CDP 点击下一页。
4. 等待自然接口响应并归一化当前页。
5. 按职位 ID 去重合并，校验页码递增。
6. 每页合并后先检查当前页 `OPEN + PURCHASED` 职位；首次命中时在当前页采集购买权益，后续页不再重复触发。
7. 每页合并后同时检查 `hasMore` 与累计职位数：`hasMore=false` 或累计数达到 `totalSize` 时停止翻页。
8. 最终校验合并数与 `totalSize` 一致，再返回 `complete=true`。

最多采集 50 页。达到上限仍有更多数据时保留 `PARTIAL`，不伪装为完整快照。

购买权益成功关闭抽屉后直接继续当前分页，不再强制回到第一页或等待第二轮职位列表接口。

## 验收

- iframe open shadow root 中的 `part="next"` 按钮可被探针命中。
- `disabled`、`pagination__arrow--disabled`、`aria-disabled="true"` 任一存在时返回禁用。
- 真实样本可解析 `page=1`、`totalSize=63`、`pageSize=20`。
- 63 个职位、每页 20 个时预期执行 4 页采集，最终合并 63 条、`jobsComplete=true`。
- 最后一页为 `hasMore=false` 时不再尝试点击下一页。
- 第一页职位数已经等于 `totalSize` 时，即使接口异常返回 `hasMore=true`，也不读取分页器或点击下一页。
- 购买职位分布在不同页时，只对第一个命中的开放购买职位触发一次 `/paid/detail`，后续页不再触发。
- 购买权益成功后从当前页继续翻页，正常路径不存在采集结束后的第二次职位列表强制刷新。
- 页码不递增、页面无新增职位且仍 `hasMore=true`、或最终总数不一致时失败关闭。
- 所有探测和点击只使用 BOSS `tabId`；i快招页面不参与。
- 新增分页单测，根目录全量 Node 测试、lint、Electron typecheck 和差异检查通过。

## 验证

- `node --test src/util/bossJobActionTarget.test.js`：8/8 通过。
- `node --test src/util/*.test.js`：128/128 通过。
- `npm run lint`：通过。
- Electron `npm run typecheck`：通过。
- `npx eslint src/util/automation/bossSnapshotCollector.js src/util/bossJobActionTarget.test.js`：通过。
- Electron `npx eslint src/main/cdpInputDispatcher.ts`：通过。
- `git diff --check`：通过。
- 本轮按用户要求未执行 build。

以上为代码和 DOM 夹具验证，不等于真实 BOSS 页面长跑已经完成。

## 遗留

- 需在 Electron 开发客户端内手动触发采集，确认分页器可见、4 次接口响应、最终 63 条职位和购买职位权益入口。
- 分页请求总耗时仍受单接口 15 秒等待和整次采集 120 秒总超时约束；职位较多或 BOSS 响应较慢时需观察是否调整总超时。
- CDP 深度选择器当前扫描主 frame 和直接同源 iframe；分页探针支持两层同源 iframe，但真实点击链路只需覆盖当前 BOSS 职位列表的一层 iframe。

## 补充：分页器在 iframe 视口外时先原生滚动

2026-11-27 使用 VIP BOSS 账号手动采集时，第 1 页返回 `rows=20 / totalSize=40 / hasMore=true`，账号权益也成功返回 5 条；但职位阶段失败：

```text
JOB_NEXT_PAGE_NOT_VISIBLE
found=true, disabled=false, visible=false
x≈784, y≈2617
iframeSrc=/web/frame/job_v2/list
```

职位列表 iframe 的分页器存在且可用，但位于当前 iframe 滚动视口下方。原逻辑先要求分页器 `visible=true`，因此没有机会执行滚动和点击；职位阶段失败后本地职位列表为空，后续才会出现 `accountPool=0 / purchased=0`。这并不表示 VIP 账号的账号权益接口没有返回。

处理方案：

- 分页探针额外返回 iframe 内的可见滚动坐标 `scrollX/scrollY` 和顶层视口高度 `viewportHeight`。
- 分页器存在、未禁用但不可见时，先通过 BOSS `tabId` 的 `automation:mouseWheel` 向 iframe 可见区域发送原生滚轮；如果 iframe 没有响应，再在同一个 BOSS tab 内对当前 `part="next"` 元素执行浏览器原生 `scrollIntoView`，不使用 `scrollTop` 或合成点击事件。
- 每轮滚动后重新探测分页器，只有变为可见后才执行可信点击和下一页接口监听。
- 最多滚动 12 次，仍不可见才返回 `JOB_NEXT_PAGE_NOT_VISIBLE`，避免无限运行。
- 增加真实坐标夹具 `buttonY=2707 / viewportHeight=800`，验证会生成向下 `deltaY=1200` 的滚动动作。

补充验证：

- `node --test src/util/bossJobActionTarget.test.js`：9/9 通过。
- `node --test src/util/*.test.js`：130/130 通过。
- `npm run lint`：通过。
- 定向 ESLint、`node --check` 和 `git diff --check`：通过。
- 按用户要求未执行 build。

真实 VIP 账号仍需完整重启客户端后重新手动采集，确认滚轮能到达 iframe 底部分页器、采集 40 条职位，并恢复 `ACCOUNT_POOL` 职位与账号权益的目标关联。

## 补充：2026-11-27 二次复测失败后的滚动回退

用户重新手动采集后仍失败。复核现有路径后确认，`automation:mouseWheel` 返回 `ok` 只能说明输入事件已发送，不能证明 iframe 内部确实发生了滚动；此前代码没有校验滚动后的按钮位置，也没有在滚轮无效时继续兜底。因此增加以下处理：

- 每次原生滚轮后重新读取分页探针；只有按钮变为 `visible=true` 才进入点击。
- 若滚轮后按钮仍不可见，则在 BOSS tab 内通过 `>>>` 深度选择器定位分页按钮，执行 `scrollIntoView({ block: 'center', inline: 'nearest' })`。
- 回退路径仍只作用于 BOSS `tabId`，并继续使用 DOM 标记、重新探测和可信 CDP 点击，不操作 i快招页面，也不修改 `scrollTop`。
- 采集日志新增 `jobs pagination scroll wheel`、`jobs pagination scrollIntoView` 和 `jobs pagination scroll result`，可直接确认滚轮是否执行、DOM 回退前后的 `top` 以及最终 `visible/buttonY/disabled`。
- 新增 iframe + open shadow root 的 `scrollIntoView` 夹具，验证按钮从 `top=2617` 回到可视区。

本轮验证：`node --check` 通过；`node --test src/util/bossJobActionTarget.test.js` 10/10 通过；定向 ESLint 和 `git diff --check` 通过。真实 VIP 账号仍需重新手动采集确认第 1/2 页合并 40 条职位。

## 2026-12-17 职位翻页遮挡处理

BOSS 权益采集翻页前间隔 150ms 确认页码和按钮位置、尺寸稳定。点击被遮挡后每 500ms 重新定位，最多等待 5 秒。jobs.next_page_occluded 记录页码、遮挡 class 和白名单提示词。

## 2026-12-17 优先采集开放职位

权益采集优先选择「开放中」，按 type=5 和当前页码匹配职位响应。已选中时复用本轮导航后的响应，未找到标签时沿用全部职位流程。
