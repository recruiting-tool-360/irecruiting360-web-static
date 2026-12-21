# 由 i快招后端签发职位快照版本

状态：已实现，本地验证通过，待联调

跨设备本地时钟可能导致新快照被判旧。Web 只维护 channelStateVersion 与采集时间，不再生成或提交 jobSnapshotVersion 和 channelJobSnapshotId，使用后端正式响应。保留任务执行上下文 ID 的消费、旧会话隔离和错误重试，不改 Electron 或招聘接口。先发布兼容新旧请求的后端，再发布 Web。验收完整和空列表请求均不提交客户端快照标识，非快照请求保持原协议。
