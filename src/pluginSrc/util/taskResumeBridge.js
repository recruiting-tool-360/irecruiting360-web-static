/**
 * 任务化"伴生调用"桥接工具
 *
 * 业务侧（CannelManager / 各 JobInfoManager）在调老接口时需要"配对"地调任务级接口：
 *   - saveSearchPlus       → /search/taskChannel/{tcId}/results
 *   - saveResumeDetailPlus → /resume/task/{taskResumeId}/detail
 *
 * 直接在业务模块里 `import { useStore } from 'vuex'` 拿 store 会有问题：
 *   - 这些模块运行在 Vue 组件外，没有 setup 上下文
 *   - 早期模块加载时 store 可能还没就绪 → 容易循环依赖
 *
 * 本桥接工具用 **lazy dynamic import**：第一次调用时才 import store / api，缓存复用。
 * 业务方零侵入：只 import 本工具，await 调一下；任务化未启动时静默跳过，不影响业务流程。
 *
 * 详细设计见 docs/11-task-channel-execute-and-detail.md §4.3。
 */

import {
  maskLogIdentifier,
  summarizeErrorForLog
} from "src/util/logRedaction";
import { buildAiRecruitSearchExecutionContext } from "src/util/aiRecruitTaskContext";
import { assertAiRecruitApiSuccess } from "src/util/aiRecruitApiError";
import { resolveTaskResultSearchCondition } from "src/util/taskResultCondition";

let _depsCache = null;

function createTaskResultsError(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  return error;
}

/**
 * lazy 加载 store 和 searchTaskApi 模块，缓存复用。
 * 加载失败时返回 { store: null, taskApi: null }，让调用方静默跳过。
 */
async function loadDeps() {
  if (_depsCache) return _depsCache;
  try {
    const [storeMod, apiMod] = await Promise.all([
      import("src/store"),
      import("src/api/searchTaskApi")
    ]);
    _depsCache = {
      store: storeMod.default || storeMod,
      taskApi: apiMod.default || apiMod
    };
    return _depsCache;
  } catch (e) {
    console.warn(
      "[任务流程] [taskResumeBridge] lazy import 失败:",
      summarizeErrorForLog(e)
    );
    return { store: null, taskApi: null };
  }
}

/**
 * （已撤销）「推荐通道」工作经历回填到 geekCard.workList。
 *
 * 背景：BOSS 推荐接口的 work 没有起止日期（startDate8/endDate8=0）也没有职位码，回填出来的
 *   workList 项 dateRange/code 只能是 null/""。但后端 BossResumeRequestVO 转换 workList 时对
 *   dateRange/code 做了非空解析（搜索的 workList dateRange 形如 "2018-2023"、code 形如 "170625"），
 *   null/"" 都会让整条 resume 转换抛错 → SYSTEM_005「no valid resultItems converted」，
 *   推荐 results 直接保存失败。
 *
 * 结论：前端无法为推荐伪造合法的 dateRange/code，故**不再回填**——保持 geekCard.workList 为空
 *   （后端能正常保存，只是 workExp 为空）。推荐的工作经历需要后端支持：
 *     方案A 转换 workList 时兼容 dateRange/code 为空；
 *     方案B 直接读顶层 works（works[].company.value / position.value，无日期）。
 */
function backfillRecommendWorkList(r) {
  // no-op：见上方注释。保留函数占位，避免调用方改动；后端支持后再启用回填。
  return r;
}

/**
 * 业务侧 saveSearchPlus 之后调，把同一批 resumeList 落库到任务侧。
 *
 * 行为：
 *   1. 按 chatId + channelDesc 反查活跃 taskChannel（通过 store getter）
 *   2. 没找到 taskChannel → 静默跳过（任务化未启动场景）
 *   3. 调 /search/taskChannel/{tcId}/results 落库
 *   4. 响应 data.taskResumes 批量 commit 到 store.taskResumeIdMap
 *      → 后续 saveResumeDetailPlus 配对调 /detail 时按 resumeBlindId 反查
 *
 * 失败处理：仅 console.warn，不抛错（不阻塞业务流程）
 *
 * @param {object} args
 * @param {string} args.chatId            职位会话 ID
 * @param {string} args.channelDesc       渠道中文 desc（"boss直聘" / "智联招聘" 等）
 * @param {string} [args.businessChannel='SEARCH']  'SEARCH' | 'RECOMMEND'，默认 SEARCH
 * @param {Array}  args.resumeList        本批简历对象数组
 * @param {string} args.searchConditionId 搜索条件 ID
 * @param {boolean} [args.filterByRead]   是否过滤已读
 * @param {number}  [args.scoreBatchNo]   画像评分批次号（1 开始）；新版 /results 使用
 * @param {boolean} [args.scoreBatchComplete] 本批是否封批（空 resultItems 的那次调用传 true）
 * @param {boolean} [args.finished]       旧协议字段，仅保留兼容；画像评分链路不再使用
 */
export async function postBatchResultsToTaskChannel(args) {
  const { store, taskApi } = await loadDeps();
  if (!store || !taskApi) {
    throw createTaskResultsError(
      "TASK_RESULTS_DEPS_NOT_READY",
      "搜索结果保存依赖未就绪"
    );
  }

  const chatId = args?.chatId;
  const channelDesc = args?.channelDesc;
  const businessChannel = args?.businessChannel || "SEARCH";
  if (!chatId || !channelDesc) {
    throw createTaskResultsError(
      "TASK_RESULTS_CONTEXT_MISSING",
      "搜索结果保存缺少 chatId 或渠道标识",
      { chatId: maskLogIdentifier(chatId), channelDesc }
    );
  }

  // 通过 getter 找活跃 taskChannel（getter 内做 desc → channelSubType 反查 + 按 businessChannel 过滤）
  //
  // 时序场景：handleAggregateSearch 里 dispatchTaskStore（创建任务）和 runRealAggregateSearch
  // （触发各渠道搜索）并行跑。第一批 saveSearchPlus 可能比 SearchTasks/create 更快到达
  // —— 此时 store 里还没任务，getActiveTaskChannelByDesc 返回 null。
  //
  // 解决方案：dispatchTaskStore 启动时在 store 里 set 了 pendingCreate[chatId]=true，
  // 这里看到该标记就**短轮询**等任务出现（一般几百 ms 回包，超时 10s）。
  // 没标记则说明任务化未启动，立刻短路 return 不浪费时间。
  let channel = store.getters["SearchTasks/getActiveTaskChannelByDesc"](
    chatId,
    channelDesc,
    businessChannel
  );
  const isPendingCreate = store.getters["SearchTasks/isPendingCreate"];
  const hasPending = typeof isPendingCreate === "function" && isPendingCreate(chatId);
  if ((!channel || !channel.taskChannelId) && hasPending) {
    const WAIT_TASK_MS = 10 * 1000;
    const POLL_INTERVAL = 200;
    const startWait = Date.now();
    console.log(
      `[任务流程] [taskResumeBridge] postSearchResults: pendingCreate=true，等任务创建 (chatId=${maskLogIdentifier(chatId)} ${channelDesc}, 上限 ${WAIT_TASK_MS}ms)`
    );
    while (Date.now() - startWait < WAIT_TASK_MS) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL));
      channel = store.getters["SearchTasks/getActiveTaskChannelByDesc"](
        chatId,
        channelDesc,
        businessChannel
      );
      if (channel && channel.taskChannelId) {
        console.log(
          `[任务流程] [taskResumeBridge] postSearchResults: 任务就绪 ✓ 等了 ${
            Date.now() - startWait
          }ms (${channelDesc} → ${channel.channelSubType}#${maskLogIdentifier(channel.taskChannelId)})`
        );
        break;
      }
      // pendingCreate 中途清掉了（说明 create 已结束）→ 立刻 break，不再死等
      if (typeof isPendingCreate === "function" && !isPendingCreate(chatId)) {
        channel = store.getters["SearchTasks/getActiveTaskChannelByDesc"](
          chatId,
          channelDesc,
          businessChannel
        );
        break;
      }
    }
  }
  if (!channel || !channel.taskChannelId) {
    // 任务化未启动 / 该渠道未启用 / create 失败 → 静默跳过
    // 仅打 debug 级 log，避免业务侧噪音
    const t = store.getters["SearchTasks/getLatestTaskByChat"](chatId);
    const channelsBrief = t?.channels
      ? t.channels.map((c) => `${c.channelSubType}/${c.businessChannel}#${c.taskChannelId}`)
      : null;
    console.log(
      "[任务流程]", `[taskResumeBridge] postSearchResults SKIP: 无活跃 taskChannel` +
        ` | chatId=${maskLogIdentifier(chatId)} channelDesc=${channelDesc}` +
        ` | hasPending=${hasPending}` +
        ` | latestTask=${t ? `taskId=${maskLogIdentifier(t.taskId)} status=${t.taskStatus}` : "(null)"}` +
        ` | channelCount=${channelsBrief ? channelsBrief.length : 0}`
    );
    return [];
  }

  const task = store.getters["SearchTasks/getLatestTaskByChat"](chatId);
  const aiRecruitContext = buildAiRecruitSearchExecutionContext(
    task || {},
    channel || {},
    store.state?.AiRecruitClient || {}
  );
  const conditionResolution = resolveTaskResultSearchCondition({
    channelSearchConditionId: channel.searchConditionId,
    requestSearchConditionId: args.searchConditionId,
    allowServerFallback: aiRecruitContext.aiRecruit === true
  });
  const canResolveConditionServerSide =
    conditionResolution.source === "SERVER_CONVERSATION";
  // ⚠️ searchConditionId 必须取 channel 自身绑定的值，不能用 store 里"当前最新的"
  // searchConditionId（args.searchConditionId）。
  //
  // 后端 taskChannel 创建时跟一个固定的 searchConditionId 强绑定。如果业务侧期间又跑了
  // 一次 saveCondition（比如分页 / 加载更多触发），store 里 getSearchConditionId 会被更
  // 新成新 ID，跟 channel 创建时绑的旧 ID 错位 → 后端拒：
  //   SYSTEM_005 "searchConditionId does not match taskChannel"
  //
  // 任务侧 /results 接口的契约就是配对调用（taskChannelId ↔ 它绑定的 searchConditionId），
  // 这里硬以 channel.searchConditionId 为准；args.searchConditionId 仅作为 channel 没绑
  // 的极端 fallback。
  const payload = {
    chatId,
    taskId: task?.taskId || "",
    searchConditionId: conditionResolution.searchConditionId,
    businessChannel: channel.businessChannel,
    channelSubType: channel.channelSubType,
    // ⚠️ serializeChannel 是"旧 ihire 反序列化通道名"，按业务侧旧命名是中文 desc
    // （"boss直聘" / "智联招聘" / "前程无忧" / "猎聘"），**不是** channelSubType（"BOSS" 等）。
    // 之前写 channel.channelSubType 后端拒 SYSTEM_005 "Invalid serializeChannel: BOSS"。
    serializeChannel: channelDesc,
    filterByRead: !!args.filterByRead,
    resultItems: (args.resumeList || []).map((r) => ({
      rawResume: backfillRecommendWorkList(r)
    })),
    channelCode: channel.channelSubType,
    channelAccountId: aiRecruitContext.channelAccountId,
    externalCompanyId: aiRecruitContext.externalCompanyId,
    externalJobId: aiRecruitContext.externalJobId,
    channelJobSnapshotId: aiRecruitContext.channelJobSnapshotId,
    executionAttemptId: aiRecruitContext.executionAttemptId,
    taskLeaseEpoch: aiRecruitContext.taskLeaseEpoch,
    headcountId: aiRecruitContext.headcountId,
    configVersion: aiRecruitContext.configVersion,
    bindingVersion: aiRecruitContext.bindingVersion,
    clientSessionId:
      aiRecruitContext.clientSessionId ||
      store.state?.AiRecruitClient?.clientSessionId ||
      null,
    sessionEpoch:
      aiRecruitContext.sessionEpoch ||
      Number(store.state?.AiRecruitClient?.sessionEpoch) ||
      0
  };

  // 新版画像评分批次协议：开批和封批都带同一个 scoreBatchNo。开批显式传 false，
  // 封批由 sealScoreBatch 传空 resultItems + true。旧链路显式传 finished=true 时仍保留兼容。
  const batchNo = Number(args?.scoreBatchNo);
  if (Number.isFinite(batchNo) && batchNo > 0) {
    payload.scoreBatchNo = batchNo;
  }
  if (typeof args?.scoreBatchComplete === "boolean") {
    payload.scoreBatchComplete = args.scoreBatchComplete;
  }
  if (args?.finished === true && !payload.scoreBatchNo) {
    payload.finished = true;
  }

  // 诊断：如果 args.searchConditionId 跟 channel.searchConditionId 不一致，提示用户业务侧
  // 跑了第二次 saveCondition（比如分页/加载更多/编辑筛选条件）。这种情况后端会以 channel
  // 绑定的为准，避免 SYSTEM_005。
  if (
    args.searchConditionId &&
    channel.searchConditionId &&
    String(args.searchConditionId) !== String(channel.searchConditionId)
  ) {
    console.warn(
      "[任务流程]", `[taskResumeBridge] searchConditionId 不一致：argsCondId=${maskLogIdentifier(args.searchConditionId)} channelCondId=${maskLogIdentifier(channel.searchConditionId)}` +
        ` | 取 channel 绑定值（任务侧契约）`
    );
  }

  // ===== 预校验：必填字段缺失立刻 abort（避免发残缺 payload 给后端，后端拒掉后还要排查）=====
  // 对照 docs/05-api-contract.md §5.3.5：chatId / taskId / searchConditionId /
  // businessChannel / channelSubType / serializeChannel 都是必填
  const missingFields = [
    ["chatId", payload.chatId],
    ["taskId", payload.taskId],
    ["businessChannel", payload.businessChannel],
    ["channelSubType", payload.channelSubType],
    ["serializeChannel", payload.serializeChannel]
  ]
    .filter(([_k, v]) => !v)
    .map(([k]) => k);
  if (!payload.searchConditionId && !canResolveConditionServerSide) {
    missingFields.push("searchConditionId");
  }
  if (missingFields.length > 0) {
    const message = `搜索结果保存缺少必填字段: ${missingFields.join(", ")}`;
    console.warn(`[任务流程] [taskResumeBridge] ${message}`, {
      chatId: maskLogIdentifier(chatId),
      channelDesc,
      channelId: maskLogIdentifier(channel.taskChannelId),
      taskId: maskLogIdentifier(task?.taskId)
    });
    throw createTaskResultsError(
      "TASK_RESULTS_REQUIRED_FIELD_MISSING",
      message,
      { missingFields }
    );
  }

  try {
    // 打出顶级字段全集（不展开 resultItems 内部，避免 console 被几十条简历内容刷屏）
    console.log(
      `[任务流程] [taskResumeBridge] >>> POST /search/taskChannel/${maskLogIdentifier(channel.taskChannelId)}/results | 顶级字段:`,
      {
        chatId: maskLogIdentifier(payload.chatId),
        taskId: maskLogIdentifier(payload.taskId),
        searchConditionId: maskLogIdentifier(payload.searchConditionId),
        businessChannel: payload.businessChannel,
        channelSubType: payload.channelSubType,
        serializeChannel: payload.serializeChannel,
        filterByRead: payload.filterByRead,
        scoreBatchNo: payload.scoreBatchNo,
        scoreBatchComplete: payload.scoreBatchComplete,
        finished: payload.finished,
        "resultItems.length": payload.resultItems.length,
        resultItems: (payload.resultItems || []).map((item, idx) => {
          const raw = item?.rawResume || {};
          return {
            idx,
            uniqSign: maskLogIdentifier(raw.uniqSign),
            geekId: maskLogIdentifier(raw.geekId),
            encryptGeekId: maskLogIdentifier(raw.encryptGeekId),
            resumeBlindId: maskLogIdentifier(raw.resumeBlindId || raw.id)
          };
        })
      }
    );
    const resultsStartedAt = Date.now();
    const resp = await taskApi.postSearchResults(channel.taskChannelId, payload);

    // request.js 对业务失败会返回原 envelope，不 reject；这里必须显式校验 success。
    const respData = assertAiRecruitApiSuccess(resp, {
      fallbackCode: "SEARCH_RESULTS_WRITE_FAILED",
      fallbackMessage: "搜索结果保存失败"
    });
    const taskResumes = Array.isArray(respData?.taskResumes) ? respData.taskResumes : null;
    console.log(
      "[任务流程]", `[taskResumeBridge] <<< /results ok ${Date.now() - resultsStartedAt}ms (${channelDesc} → ${
        channel.channelSubType
      }) accepted=${respData?.accepted ?? "-"} taskResumes=${taskResumes ? taskResumes.length : "(none)"}` +
        ` scoreBatchNo=${payload.scoreBatchNo ?? "-"} scoreBatchComplete=${payload.scoreBatchComplete === true}`,
      (taskResumes || []).slice(0, 10).map((tr) => ({
        taskResumeId: maskLogIdentifier(tr?.taskResumeId),
        resumeBlindId: maskLogIdentifier(tr?.resumeBlindId ?? tr?.resume?.resumeBlindId ?? tr?.resume?.id),
        outId: maskLogIdentifier(tr?.outId ?? tr?.channelResumeId),
        duplicateFlag: tr?.duplicateFlag,
        visibleInResultSet: tr?.visibleInResultSet
      }))
    );
    if (taskResumes && taskResumes.length > 0) {
      // commit taskResumeId 映射
      store.commit("SearchTasks/patchTaskResumeIds", taskResumes);
      const fullMapGetter = store.getters["SearchTasks/getTaskResumeIdMap"];
      const mapSize =
        typeof fullMapGetter === "function" ? Object.keys(fullMapGetter()).length : -1;

      // ===== 组装 jobList（供 channelDataSavePlus 返回给 BossJobInfo.vue 等业务方）=====
      //
      // 后端 /results 响应的 taskResumes[i] 不仅含 ID 映射，还内嵌了 resume（ResumeBlindVO 投影）。
      // 老 saveSearchPlus 返回的 jobList 元素是 ResumeBlindVO 平摊结构，前端 UI / AsyncTaskQueue
      // / ResumeCard 都依赖这个形态。
      //
      // 这里把 taskResumes[i].resume 平摊出来 + 注入 taskResumeId / resumeBlindId / channel /
      // searchId 等上层字段，让业务方拿到的 jobList 跟 saveSearchPlus 时代完全兼容。
      const jobList = taskResumes.map((tr) => {
        const r = tr?.resume || {};
        const resumeBlindId =
          tr?.resumeBlindId ?? r?.resumeBlindId ?? r?.id ?? undefined;
        const outId =
          tr?.outId ?? tr?.channelResumeId ?? r?.outId ?? r?.uniqSign ?? undefined;
        return {
          ...r, // ResumeBlindVO 投影所有字段
          id: r.id || resumeBlindId, // 兜底 id = resumeBlindId
          resumeBlindId,
          taskResumeId: tr.taskResumeId,
          // 保留 /results 顶层的 outId：推荐通道用它跟 geek 的 uniqSign 配对，
          // 避免 taskResumes 顺序变化时把详情写到错误的任务简历上。
          outId,
          channelResumeId: outId,
          channel: channelDesc, // 渠道中文 desc（业务方按这个 group）
          channelSubType: tr.channelSubType,
          duplicateFlag: tr.duplicateFlag,
          visibleInResultSet: tr.visibleInResultSet,
          searchId: payload.searchConditionId // 兼容老字段
        };
      });
      console.log(
        `[任务流程] [taskResumeBridge] /results ok ✓ 组装 jobList ${jobList.length} 条 (${channelDesc} → ${channel.channelSubType}) | mapSize 现 ${mapSize}`
      );
      return jobList;
    } else {
      console.warn(
        `[任务流程] [taskResumeBridge] /results ok 但 taskResumes 为空/缺失 (${channelDesc})`,
        { responseFields: respData ? Object.keys(respData) : [] }
      );
      if (payload.resultItems.length > 0) {
        throw createTaskResultsError(
          "TASK_RESULTS_EMPTY_MAPPING",
          "搜索结果保存成功响应未返回候选人任务映射",
          { taskChannelId: channel.taskChannelId }
        );
      }
      return [];
    }
  } catch (e) {
    console.warn(
      `[任务流程] [taskResumeBridge] /results failed (${channelDesc}):`,
      summarizeErrorForLog(e)
    );
    if (e && e.code) throw e;
    throw createTaskResultsError(
      "TASK_RESULTS_WRITE_FAILED",
      e?.message || "搜索结果保存失败"
    );
  }
}

/**
 * 业务侧 saveResumeDetailPlus 之后调，配对发送任务侧 /resume/task/{taskResumeId}/detail。
 *
 * 时序前提：channelDataSavePlus（搜索渠道入口）已经 await 调过 /results(finished=true)，
 * 后端返回的 taskResumes 已经 commit 到 store.SearchTasks.taskResumeIdMap。所以这里
 * 按 resumeBlindId 反查 taskResumeId 一定能拿到。
 *
 * 失败处理：仅 console.warn，不抛错（业务详情已通过 saveResumeDetailPlus 落到业务库）
 *
 * @param {object} args
 * @param {object} args.data           跟 saveResumeDetailPlus 入参一致：含 data.content /
 *                                      data.resume.id (resumeBlindId) / data.resume.outId
 * @param {string} args.channelSubType 'BOSS' | 'ZHILIAN' | 'JOB51' | 'LIEPIN'
 * @param {string} [args.serializeChannel] 默认 == channelSubType
 */
export async function postDetailToTaskResume(args) {
  const { store, taskApi } = await loadDeps();
  if (!store || !taskApi) return;

  const data = args?.data;
  if (!data) return;

  const resumeBlindId =
    data?.resume?.id || data?.resume?.resumeBlindId || data?.resume?.blindId || null;
  if (!resumeBlindId) {
    console.warn(
      "[任务流程] [taskResumeBridge] postDetail: data.resume.{id|resumeBlindId|blindId} 都缺失。data.resume 字段=",
      data?.resume ? Object.keys(data.resume) : []
    );
    return;
  }

  const taskResumeId = store.getters["SearchTasks/getTaskResumeId"](resumeBlindId);
  if (!taskResumeId) {
    // 任务化未启动 / /results 还没回包 / blindId 不一致
    const fullMapGetter = store.getters["SearchTasks/getTaskResumeIdMap"];
    const fullMap = typeof fullMapGetter === "function" ? fullMapGetter() : {};
    const mapKeys = Object.keys(fullMap || {});
    console.warn(
      "[任务流程]", `[taskResumeBridge] postDetail SKIP: 没找到 taskResumeId` +
        ` | blindId=${maskLogIdentifier(resumeBlindId)} (type=${typeof resumeBlindId})` +
        ` | map size=${mapKeys.length}` +
        ` | map 前 5 key=[${mapKeys.slice(0, 5).map(maskLogIdentifier).join(", ")}]`
    );
    return;
  }

  const channelSubType = args.channelSubType;
  // ⚠️ serializeChannel 是"旧 ihire 反序列化通道名"（中文 desc："boss直聘" / "智联招聘" 等），
  // **不是** channelSubType（"BOSS" 等）。后端拒 SYSTEM_005 "Invalid serializeChannel: BOSS"
  // 就是因为前端误传了 channelSubType。
  // 优先用 args.serializeChannel（调用方明确指定）；fallback：从 ChannelConfig 反查中文 desc
  const channelConfMap = store.state?.ChannelConfig?.channelConf || {};
  const fallbackDesc = channelConfMap[channelSubType]?.desc;
  const serializeChannel = args.serializeChannel || fallbackDesc || channelSubType;
  const task = store.getters["SearchTasks/getLatestTaskByChat"](
    args.chatId || store.getters.getLatestChatId
  );
  const channel =
    task?.channels?.find(
      (item) =>
        String(item.taskChannelId) === String(args.taskChannelId) ||
        (item.channelSubType === channelSubType &&
          (!args.businessChannel || item.businessChannel === args.businessChannel))
    ) || null;
  const executionContext = buildAiRecruitSearchExecutionContext(
    task || {},
    channel || {},
    store.state?.AiRecruitClient || {}
  );

  const payload = {
    serializeChannel,
    channelSubType,
    content: data?.content,
    resume: {
      id: String(resumeBlindId),
      outId: data?.resume?.outId
    },
    channelCode: executionContext.channelCode || channelSubType,
    channelAccountId: executionContext.channelAccountId || null,
    externalCompanyId: executionContext.externalCompanyId || null,
    externalJobId: executionContext.externalJobId || null,
    channelJobSnapshotId: executionContext.channelJobSnapshotId || null,
    executionAttemptId: executionContext.executionAttemptId || null,
    taskLeaseEpoch: executionContext.taskLeaseEpoch,
    headcountId: executionContext.headcountId || null,
    configVersion: executionContext.configVersion,
    bindingVersion: executionContext.bindingVersion,
    clientSessionId:
      executionContext.clientSessionId ||
      store.state?.AiRecruitClient?.clientSessionId ||
      null,
    sessionEpoch:
      executionContext.sessionEpoch ||
      Number(store.state?.AiRecruitClient?.sessionEpoch) ||
      0
  };

  try {
    await taskApi.postTaskResumeDetail(taskResumeId, payload);
    console.log(
      `[任务流程] [taskResumeBridge] postDetail ok (taskResumeId=${maskLogIdentifier(taskResumeId)}, blindId=${maskLogIdentifier(resumeBlindId)}, serializeChannel=${serializeChannel})`
    );
  } catch (e) {
    console.warn(
      `[任务流程] [taskResumeBridge] postDetail failed (taskResumeId=${maskLogIdentifier(taskResumeId)}):`,
      summarizeErrorForLog(e)
    );
  }
}
