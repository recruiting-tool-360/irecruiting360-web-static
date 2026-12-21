export type TaskContext = Readonly<{ taskId?: string; taskChannelId?: string }>
export const domTags: ReadonlySet<string>
export function sanitizeEvent(input: Record<string, unknown>, dev?: boolean): Record<string, unknown> | null
export function createTaskContext(): {
  capture(taskId?: unknown, taskChannelId?: unknown): TaskContext
  update(row: Record<string, unknown>): void
  clear(): void
}
export function attachmentLayoutChanges(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown[]>

export interface RuntimeLogFilter {
  start: number
  end: number
  taskId: string
  jobBatch?: {
    collectionId: string
    capturedAt: number
    complete?: boolean
    pages?: Array<{
      page: number
      type: string | null
      normalizedCount: number | null
      bodyJson: object
    }>
    rows: Array<{
      normalizedJobStatus?: 'OPEN'
      position: number
      raw: Record<string, unknown>
      reason: string
      rightsSource: string
      rawRightsSource: string
      rightsPagePath: string
    }>
  }
}
export function jobExportLines(filter: RuntimeLogFilter, version: string): string[]
