<template>
  <!-- 添加一个隐藏的div作为根元素 -->
  <div style="display: none;"></div>
</template>

<script setup>
import { runtimeEvent } from "src/util/runtimeLog";
import { onMounted, onUnmounted, watch, computed } from 'vue'
import { useStore } from 'vuex'
import notify from 'src/util/notify'
import sseClient from 'src/api/sse'
import { getUserInfo, userlogout } from "src/api/user/UserApi"
import Cookies from 'js-cookie'
import { redirectToLogin } from "src/util/redirectToLogin"
import { teardownAiRecruitClientForLogout } from "src/util/aiRecruitLogoutCleanup"
import { getAiRecruitTaskSseContext } from "src/util/aiRecruitTaskSse"
import {
  maskLogIdentifier,
  summarizeErrorForLog
} from "src/util/logRedaction"

const store = useStore();
const userInfo = computed(() => store.getters.getUserInfo);
const allChannel = computed(() => store.getters.getChannelConf);
const aiRecruitClient = computed(() => store.state.AiRecruitClient);
const aiRecruitTaskSseContext = computed(() =>
  getAiRecruitTaskSseContext(aiRecruitClient.value)
);
let sseListenersBound = false;

// 处理认证错误 - 自动退出登录
async function handleAuthError(data) {
  // console.error('SSE认证错误，准备退出登录:', data)

  // 显示错误消息
  let errorMsg = '您的登录信息已失效，请重新登录'
  try {
    if (typeof data === 'string') {
      const parsedData = JSON.parse(data)
      errorMsg = parsedData.message || errorMsg
    } else if (data && data.message) {
      errorMsg = data.message
    }
  } catch (e) {
    console.warn('解析认证错误消息失败:', summarizeErrorForLog(e))
  }

  notify.error(errorMsg, {
    timeout: 5000,
    closeBtn: true
  })

  // 执行退出登录流程
  await logout()
}

//更新ai分数
//
// SSE 推过来的"score 已更新"消息可能针对**搜索通道**的 resumeBlindId（在 ChannelConfig.ALL.data）
// 或**推荐通道**的 resumeBlindId（在 BossRecommendData.byJobId[jobId].geekList）。
// 老版本不分通道全部塞给 JobInfo (ALL.cardInfoRef)，推荐的 ID 找不到 → 报"未找到ID为 XXX 的简历"
// 噪音刷屏，且 UI 上推荐的分数不会被这条 SSE 路径写回（虽然 polling 兜底了）。
//
// 新策略：
//   1) 先检查这条 resumeBlindId 是否在 BossRecommendData 某个 bucket 里
//      → 是的话 commit patchBossRecommendGeek，**不再骚扰 JobInfo**
//   2) 否则才走 JobInfo（搜索通道）
const updateChannelScore = (msg) => {
  const resumeId = msg?.resumeId
  if (!resumeId) return

  // 推荐通道：扫描所有 BossRecommendData bucket 找这个 blindId
  let isRecommendId = false
  let recommendJobId = null
  try {
    const byJobId = store.state?.BossRecommendData?.byJobId || {}
    for (const jId of Object.keys(byJobId)) {
      const bucket = byJobId[jId]
      const geekList = Array.isArray(bucket?.geekList) ? bucket.geekList : []
      if (geekList.some((g) => String(g?.resumeBlindId) === String(resumeId))) {
        isRecommendId = true
        recommendJobId = jId
        break
      }
    }
  } catch (_e) { /* ignore */ }

  if (isRecommendId && recommendJobId) {
    store.commit('patchBossRecommendGeek', {
      jobId: recommendJobId,
      resumeBlindId: String(resumeId),
      patch: {
        score: typeof msg?.score === 'number' ? msg.score : null,
        scoreStatus: msg?.scoreStatus || 'SUCCESS'
      }
    })
    return
  }

  // 搜索通道：找 JobInfo (ALL.cardInfoRef)，没挂载就 silent skip（推荐 tab 切换走时也算这条路径）
  const allChannelRef = allChannel.value?.['ALL']?.cardInfoRef
  if (!allChannelRef || typeof allChannelRef.updateResumeScoreFN !== 'function') {
    return
  }
  allChannelRef.updateResumeScoreFN({ id: resumeId, score: msg.score })
}

const countOrZero = (value) => {
  const count = Number(value)
  return Number.isFinite(count) ? count : 0
}

// 退出登录函数 - 从Header.vue复制过来的逻辑
async function logout() {
  await teardownAiRecruitClientForLogout('USER_LOGOUT_SSE_AUTH_ERROR');
  try {
    await userlogout();
  } catch (e) {
    console.warn('[SseManager] 注销接口失败:', summarizeErrorForLog(e))
  }
  Cookies.remove('satoken', {path: '/'});
  store.commit('changeUserInfo', null);
  store.commit('clearSearchConditionId');
  store.commit('clearAiRecruitClientSession');
  // 客户端模式拦截跳转 → 弹 IhrAuthModal；浏览器模式照旧跳 /login
  redirectToLogin({ reason: 'sse_auth_error_logout' });
}

// 初始化用户信息
async function userInfoInit() {
  try {
    let { data, success } = await getUserInfo()
    if (success && success === 'success') {
      store.commit('changeUserInfo', data)
      // 用户信息获取成功后连接SSE
      connectSse()
    } else {
      store.commit('changeUserInfo', null)
      notify.error('用户信息异常，请联系管理员')
      redirectToLogin({ reason: 'user_info_failed_business' });
    }
  } catch (ex) {
    store.commit('changeUserInfo', null)
    console.warn('[SseManager] 获取用户信息失败:', summarizeErrorForLog(ex))
    // ★ 网络层失败（超时 / 断网 / 请求被取消）不是登录态问题 → 只提示连接异常，**不弹登录授权框**。
    //   判定：axios 这类失败没有 HTTP 响应（ex.response 为空）。真正的 token 失效是 200 响应里
    //   success!=='success' 且含 'token'，已由 request.js 拦截并弹 IhrAuthModal；带 401/403 响应的
    //   才在这里走 redirectToLogin。
    if (!ex?.response) {
      notify.error('网络连接异常，请检查网络后重试');
      return;
    }
    notify.error('用户信息异常，请联系管理员')
    redirectToLogin({ reason: 'user_info_failed_exception' });
  }
}

// 添加连接失败处理
function handleConnectionFailed() {
  notify.error('与服务器的连接已断开', {
    timeout: 5000,
    closeBtn: true
  })

  // 30秒后自动尝试恢复连接
  setTimeout(() => {
    if (sseClient.isConnectionFailed) {
      console.log('尝试恢复SSE连接...')
      sseClient.reconnect()
    }
  }, 30000)
}

// 连接SSE服务
function connectSse() {
  if (!userInfo.value || !userInfo.value.id) return

  // 断开可能的已有连接
  sseClient.disconnect()

  // 使用用户ID连接SSE
  const userId = userInfo.value.id
  if (!sseListenersBound) {
    sseClient.on('connect', handleSseConnect)
    sseClient.on('broadcast', handleSseBroadcast)
    sseClient.on('message', handleSseMessage)
    sseClient.on('error', handleSseError)
    sseClient.on('connectionFailed', handleConnectionFailed)
    sseClient.on('authError', handleAuthError)
    sseListenersBound = true
  }
  sseClient.connect(userId)
}

// SSE事件处理函数
function handleSseConnect(data) {
  try {
    // 解析连接消息
    const message = typeof data === 'string' ? JSON.parse(data) : data;
    // console.log('SSE连接成功:', message);

    // 如果是新格式消息，取出场景和数据
    if (message.scenario && message.data) {
      // 根据场景处理不同的连接消息
      if (message.scenario === 'connect') {
        console.log('[SseManager] SSE connect 场景已建立')
      }
    }
  } catch (e) {
    console.warn('解析连接消息失败:', summarizeErrorForLog(e));
  }
}

//收到SSE广播
async function handleSseBroadcast(data) {
  try {
    // 解析广播消息
    const message = typeof data === 'string' ? JSON.parse(data) : data;
    // console.log('收到SSE广播:', message);

    // 如果是新格式消息，取出场景和数据
    if (message.scenario && message.data !== undefined) {
      // 根据场景处理不同的广播消息
      switch (message.scenario) {
        case 'notification':
          notify.info(message.data.content || String(message.data), {
            timeout: 5000
          });
          break;
        case 'system':
          // 处理系统通知
          console.log('[SseManager] 收到 system 广播')
          break;
        default:
          console.log(`[SseManager] 未知广播场景 scenario=${message.scenario}`)
      }
    } else {
      console.log('[SseManager] 收到旧格式广播')
    }
  } catch (e) {
    console.warn('处理广播消息出错:', summarizeErrorForLog(e));
  }
}

//收到SSE消息 个人
function handleSseMessage(data) {
  try {
    // 解析个人消息
    const message = typeof data === 'string' ? JSON.parse(data) : data;
    // console.log('收到SSE消息:', message);

    // 如果是新格式消息，取出场景和数据
    if (message.scenario && message.data !== undefined) {
      // 根据场景处理不同的个人消息
      switch (message.scenario) {
        case 'chat':
          // 处理聊天消息（小写：保留向后兼容）
          console.log('[SseManager] 收到 chat 消息')
          break;
        case 'CHAT': {
          // 服务端主动推聊天消息（如任务完成卡片 TASK_COMPLETION_CARD），content 是 HTML 富文本
          // 形态：{ chatId, message: { id, role, content, timestamp, messageType } }
          const payload = message.data || {};
          const chatId = payload.chatId;
          const msgObj = payload.message;
          if (!chatId || !msgObj) {
            console.warn(
              '[SseManager] CHAT 消息缺 chatId 或 message',
              `chatId=${maskLogIdentifier(chatId) || '-'}`
            );
            break;
          }
          console.log(
            `[SseManager] CHAT push chatId=${maskLogIdentifier(chatId)}` +
              ` type=${msgObj.messageType || '-'} id=${maskLogIdentifier(msgObj.id) || '-'}`
          );
          // 通过 store 派发，ChatCard watch serverPushedMessage 触发渲染
          store.commit('SET_SERVER_PUSHED_MESSAGE', { chatId, message: msgObj });
          break;
        }
        case 'notification':
          // 处理个人通知
          notify.info(message.data.content || String(message.data), {
            timeout: 5000
          });
          break;
        case 'RESUME_SCORE':
          // 处理系统通知
          updateChannelScore(message.data);
          break;
        case 'RESUME_SCORE_BATCH_COMPLETED': {
          const d = message.data || {};
          const taskId = d.taskId == null ? '' : String(d.taskId)
          if (!taskId) {
            console.warn('[任务流程] [SseManager] RESUME_SCORE_BATCH_COMPLETED 缺少 taskId:', d)
            break
          }
          store.commit('SearchTasks/patchTask', {
            taskId,
            patch: {
              scoreTotalCount: countOrZero(d.totalCount),
              scoreCompletedCount: countOrZero(d.completedCount),
              passedCount: countOrZero(d.passedCount),
              failedCount: countOrZero(d.failedCount),
              filteredCount: countOrZero(d.filteredCount)
            }
          })
          console.log(
            `[任务流程] [SseManager] 评分批次完成 taskId=${d.taskId ?? '-'} scoreBatchNo=${
              d.scoreBatchNo ?? '-'
            } passedCount=${d.passedCount ?? '-'} shouldContinue=${d.shouldContinue ?? '-'}`
          );
          break;
        }
        case 'AI_RECRUIT_PREFILTER_BATCH_COMPLETED': {
          const d = message.data || {};
          runtimeEvent("search", "prefilter.batch", "CALLBACK", { ...d, batchNo: d.prefilterBatchNo });
          console.log(
            `[任务流程] [SseManager] 列表预筛批次完成 taskId=${d.taskId ?? '-'} taskChannelId=${
              d.taskChannelId ?? '-'
            } prefilterBatchNo=${d.prefilterBatchNo ?? '-'} results=${d.results?.length ?? 0}`
          );
          break;
        }
        case 'AI_RECRUIT_DAY_PLAN':
          void store.dispatch('handleAiRecruitDayPlanEvent', message.data || {});
          break;
        case 'AI_TASK':
          store.commit('setAiRecruitTaskEvent', message.data || {});
          void store.dispatch('handleAiRecruitTaskEvent', message.data || {});
          break;
        default:
          console.log(
            `[任务流程] 未知消息场景 scenario=${message.scenario || '-'}`
          );
      }
    } else {
      console.log('[任务流程] 收到旧格式个人消息');
    }
  } catch (e) {
    console.warn('[任务流程] 处理个人消息出错:', summarizeErrorForLog(e));
  }
}

function handleSseError(error) {
  console.error('[任务流程] SSE连接错误:', summarizeErrorForLog(error))
}

// 监听用户信息变化
watch(() => userInfo.value, (newVal, oldVal) => {
  if (newVal && newVal.id) {
    if (!oldVal || newVal.id !== oldVal.id) {
      // 用户变化时重新连接
      connectSse()
    }
  } else {
    // 用户登出时断开连接
    sseClient.disconnect()
  }
})

// session/open 通常发生在 SSO 页，MainLayout 的 SSE 可能先于会话建立。会话进入
// READY/RUNNING 后才重新建连并携带 clientSessionId/sessionEpoch，避免未授权会话接收任务。
watch(
  () => [
    aiRecruitTaskSseContext.value?.clientSessionId || "",
    aiRecruitTaskSseContext.value?.sessionEpoch || 0,
    aiRecruitTaskSseContext.value ? "READY" : "INACTIVE"
  ],
  ([clientSessionId, sessionEpoch], [oldClientSessionId, oldSessionEpoch]) => {
    if (
      !userInfo.value?.id ||
      (clientSessionId === oldClientSessionId && sessionEpoch === oldSessionEpoch)
    ) return;
    connectSse()
  }
)

onMounted(async () => {
  // 初始化用户信息
  await userInfoInit()
})

onUnmounted(() => {
  // 组件卸载时断开连接
  sseClient.disconnect()

  // 移除事件监听
  sseClient.off('connect')
  sseClient.off('broadcast')
  sseClient.off('message')
  sseClient.off('error')
  sseClient.off('connectionFailed')
  sseClient.off('authError') // 移除认证错误监听
  sseListenersBound = false
})

// 导出函数以便其他组件调用
defineExpose({
  refreshUserInfo: userInfoInit
})
</script>
