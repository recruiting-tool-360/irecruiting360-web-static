/** 仅在指定文档复核回复目标，文案与会话标识不写入点击诊断。 */
export interface ReplyClickGuard {
  /** 缺省或 -1 表示主文档，非负数为一级 iframe 的顺序。 */
  frameIndex?: number
  label?: '未读' | '求简历' | '换电话' | '换微信'
  dataId?: string
}
