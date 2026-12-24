export interface ResumeDrag {
  tabId: string
  operationId: string
  x: number
  startY: number
  endY: number
  steps: number
  deadline: number
}

export interface ResumeDragResult {
  ok: boolean
  code?: string
  stage: string
  durationMs: number
  eventCount: number
  safe: boolean
}
