import {
  BOSS_SNAPSHOT_ADAPTER_VERSION,
  BOSS_SNAPSHOT_SCHEMA_VERSION,
} from "src/util/automation/bossSnapshotNormalizer";

/**
 * BossData
 *
 * 保存 BOSS 本地快照：账号/公司、标准化职位列表、账号权益和购买职位权益。
 * 数据来自 Electron 中对 BOSS 页面自然请求的被动监听，由
 * `src/util/automation/bossSnapshotCollector.js` 采集并归一化。
 *
 * 触发方式：
 *   - BOSS 登录态有效且 AI 寻聘客户端会话可用后，由渠道同步流程自动触发；
 *   - 登录态监听只维护登录状态，采集编排由 `aiRecruitChannelSync.js` 负责。
 *
 * 持久化：由 `src/store/index.js` 白名单控制。只持久化归一化字段，不保存完整
 * `/chat/config` 响应、`viewRightsUrl`、Cookie、Token 或其他敏感原始数据。
 */
export default {
  state: () => ({
    /** 标准化职位列表；同时保留旧页面读取所需的兼容字段。 */
    jobList: [],
    /** 是否成功获取到与 totalSize 一致的完整职位列表。 */
    jobsComplete: false,
    /** 最近一次职位列表响应的 totalSize。 */
    totalSize: 0,
    /** 最近一次成功职位列表采集时间（ms）。 */
    lastFetchedAt: 0,
    /** 兼容旧 UI 的抓取中状态。 */
    fetching: false,

    /** 当前是否正在执行完整快照采集。 */
    collecting: false,
    /** 当前/最近一次完整快照采集的开始时间（ms）。 */
    collectionStartedAt: 0,
    /** starting/account/jobs/accountPrivileges/purchasedJobPrivileges/finishing/idle */
    collectionStage: "idle",
    /** 分阶段状态：{ [stage]: { status, capturedAt, error } } */
    stageStatus: {},
    /** 白名单账号与公司上下文。 */
    account: null,
    /** countType=1/2/4/7 归一化后的账号权益。 */
    accountPrivileges: null,
    /** 单独购买职位权益首屏。 */
    purchasedJobPrivileges: [],
    /** IDLE/SUCCESS/PARTIAL/FAILED */
    snapshotStatus: "IDLE",
    snapshotVersion: 1,
    adapterVersion: BOSS_SNAPSHOT_ADAPTER_VERSION,
    extSchemaVersion: BOSS_SNAPSHOT_SCHEMA_VERSION,
    /** 只有完整 SUCCESS 才更新。 */
    lastCollectedAt: 0,
    /** 最近一次采集错误；不持久化。 */
    lastError: null
  }),

  mutations: {
    /** 兼容旧职位抓取路径；新采集器使用 setBossSnapshotJobs。 */
    setBossJobList(state, { data, totalSize, fetchedAt }) {
      state.jobList = Array.isArray(data) ? data : []
      state.totalSize = Number(totalSize) || state.jobList.length
      state.lastFetchedAt = fetchedAt || Date.now()
      state.jobsComplete = false
      state.lastError = null
    },
    setBossJobListFetching(state, val) {
      state.fetching = !!val
      state.collecting = !!val
    },
    setBossJobListError(state, err) {
      state.lastError = err
        ? { code: String(err.code || "UNKNOWN"), message: String(err.message || "") }
        : null
    },

    beginBossSnapshotCollection(state, { startedAt } = {}) {
      state.collecting = true
      state.fetching = true
      state.collectionStage = "starting"
      state.stageStatus = {}
      state.snapshotStatus = "IDLE"
      state.lastError = null
      state.lastCollectedAt = Number(state.lastCollectedAt) || 0
      state.collectionStartedAt = Number(startedAt) || Date.now()
    },
    setBossSnapshotStage(state, { stage, status, capturedAt, error } = {}) {
      if (!stage) return
      state.collectionStage = stage
      state.stageStatus = {
        ...state.stageStatus,
        [stage]: {
          status: String(status || "UNKNOWN"),
          capturedAt: Number(capturedAt) || 0,
          error: error ? String(error) : ""
        }
      }
    },
    setBossSnapshotAccount(state, account) {
      if (!account) return
      state.account = account
    },
    setBossSnapshotJobs(state, { data, totalSize, fetchedAt, complete } = {}) {
      state.jobList = Array.isArray(data) ? data : []
      state.totalSize = Number(totalSize) || state.jobList.length
      state.lastFetchedAt = Number(fetchedAt) || Date.now()
      state.jobsComplete = complete === true
      state.lastError = null
    },
    setBossSnapshotAccountPrivileges(state, privileges) {
      if (!privileges) return
      state.accountPrivileges = privileges
    },
    setBossSnapshotPurchasedJobPrivileges(state, privileges) {
      state.purchasedJobPrivileges = Array.isArray(privileges) ? privileges : []
    },
    resetBossSnapshotContext(state) {
      state.jobList = []
      state.jobsComplete = false
      state.totalSize = 0
      state.lastFetchedAt = 0
      state.accountPrivileges = null
      state.purchasedJobPrivileges = []
      state.lastCollectedAt = 0
    },
    finishBossSnapshotCollection(
      state,
      { status, collectedAt, stageStatus, error, purchasedJobPrivileges } = {}
    ) {
      state.collecting = false
      state.fetching = false
      state.collectionStage = "idle"
      state.snapshotStatus = String(status || "PARTIAL")
      if (stageStatus && typeof stageStatus === "object") state.stageStatus = stageStatus
      if (Array.isArray(purchasedJobPrivileges)) {
        state.purchasedJobPrivileges = purchasedJobPrivileges
      }
      state.lastError = error
        ? { code: String(error.code || "UNKNOWN"), message: String(error.message || "") }
        : null
      if (state.snapshotStatus === "SUCCESS") {
        state.lastCollectedAt = Number(collectedAt) || Date.now()
      }
    },
    failBossSnapshotCollection(state, error) {
      state.collecting = false
      state.fetching = false
      state.collectionStage = "idle"
      state.snapshotStatus = "FAILED"
      state.lastError = error
        ? { code: String(error.code || "UNKNOWN"), message: String(error.message || "") }
        : null
    },
    /** 清空（用户退出登录 / 切账号时调）。 */
    clearBossJobList(state) {
      state.jobList = []
      state.jobsComplete = false
      state.totalSize = 0
      state.lastFetchedAt = 0
      state.fetching = false
      state.collecting = false
      state.collectionStartedAt = 0
      state.collectionStage = "idle"
      state.stageStatus = {}
      state.account = null
      state.accountPrivileges = null
      state.purchasedJobPrivileges = []
      state.snapshotStatus = "IDLE"
      state.lastCollectedAt = 0
      state.lastError = null
    }
  },

  getters: {
    getBossJobList(state) {
      return state.jobList
    },
    getBossJobListMeta(state) {
      return {
        totalSize: state.totalSize,
        lastFetchedAt: state.lastFetchedAt,
        fetching: state.fetching,
        collecting: state.collecting,
        collectionStartedAt: state.collectionStartedAt,
        jobsComplete: state.jobsComplete,
        snapshotStatus: state.snapshotStatus,
        lastCollectedAt: state.lastCollectedAt,
        lastError: state.lastError
      }
    },
    getBossAccount(state) {
      return state.account
    },
    getBossAccountPrivileges(state) {
      return state.accountPrivileges
    },
    getBossPurchasedJobPrivileges(state) {
      return state.purchasedJobPrivileges
    },
    getBossSnapshot(state) {
      return {
        account: state.account,
        jobs: state.jobList,
        accountPrivileges: state.accountPrivileges,
        purchasedJobPrivileges: state.purchasedJobPrivileges,
        jobsComplete: state.jobsComplete,
        totalSize: state.totalSize,
        snapshotStatus: state.snapshotStatus,
        stageStatus: state.stageStatus,
        collectionStartedAt: state.collectionStartedAt,
        lastFetchedAt: state.lastFetchedAt,
        lastCollectedAt: state.lastCollectedAt,
        snapshotVersion: state.snapshotVersion,
        adapterVersion: state.adapterVersion,
        extSchemaVersion: state.extSchemaVersion
      }
    }
  }
}
