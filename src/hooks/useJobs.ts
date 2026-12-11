import { createContext, useContext } from 'react'
import type { LeadsheetVariant } from './useLeadsheetBridge'

export type ClientJob = {
  id: string
  variant: LeadsheetVariant
  title: string
  fileName: string
  stage: 'queued' | 'separating' | 'transcribing' | 'quantizing' | 'engraving' | 'done' | 'failed'
  progress: number
  startedAt: string
  finishedAt?: string
  documentId?: string
  error?: string
  /** library song id once saved */
  songId?: string
}

export type JobsContextValue = {
  jobs: ClientJob[]
  start: (file: File, variant: LeadsheetVariant, title: string) => Promise<string>
  dismiss: (id: string) => void
}

export const JobsContext = createContext<JobsContextValue | null>(null)

export function useJobs() {
  const context = useContext(JobsContext)
  if (!context) throw new Error('useJobs must be used inside JobsProvider')
  return context
}
