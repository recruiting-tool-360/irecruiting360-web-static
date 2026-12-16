export type TaskContext = Readonly<{ taskId?: string; taskChannelId?: string }>
export const domTags: ReadonlySet<string>
export function sanitizeEvent(input: Record<string, unknown>, dev?: boolean): Record<string, unknown> | null
export function createTaskContext(): {
  capture(taskId?: unknown, taskChannelId?: unknown): TaskContext
  update(row: Record<string, unknown>): void
  clear(): void
}
export function attachmentLayoutChanges(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown[]>
