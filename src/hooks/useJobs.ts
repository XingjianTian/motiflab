import { createContext, useContext } from 'react'
import { errorText, type Messages } from '../i18n'
import type { ErrorParams } from '../i18n/errors.zh.ts'
import { errorFromBody } from '../lib/codedError.ts'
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
  /** error code and parameters, when the service named one */
  code?: string
  params?: ErrorParams
  /** library song id once saved */
  songId?: string
}

/** Why a job failed, in one line: by error code, else the last line of the tool's output. */
export function jobErrorText(m: Messages, job: ClientJob) {
  const error = job.code ? errorFromBody(job, 'generateFailed') : new Error(job.error?.trim().split('\n').at(-1) ?? '')
  return error.message ? errorText(m, error, 'generateFailed') : ''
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
