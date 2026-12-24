import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useMessages } from '../i18n'
import { jobErrorText, useJobs } from '../hooks/useJobs'
import { practicePath } from '../lib/progress'
import { STAGE_ORDER } from '../lib/reimport'

/** Top bar chip for background generation jobs: stage, progress, and where the result went. */
export function TaskChip() {
  const m = useMessages()
  const { jobs, dismiss } = useJobs()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  if (!jobs.length) return null
  const active = jobs.filter((job) => job.stage !== 'done' && job.stage !== 'failed')
  const lead = active[0] ?? jobs[0]
  return (
    <div className="task-chip-root" ref={root}>
      <button className={`task-chip ${active.length ? 'running' : lead.stage}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={m.jobs.chip(lead.title, m.jobs.stages[lead.stage])}>
        {active.length ? <LoaderCircle size={14} className="spin" /> : lead.stage === 'failed' ? <CircleAlert size={14} /> : <CheckCircle2 size={14} />}
        <span>{active.length ? `${m.jobs.stages[lead.stage]} ${Math.round(lead.progress * 100)}%` : lead.stage === 'failed' ? m.jobs.failed : m.jobs.ready}</span>
      </button>
      {open && (
        <div className="task-popover" role="dialog" aria-label={m.jobs.label}>
          {jobs.map((job) => (
            <div key={job.id} className="task-row">
              <div className="task-row-head"><strong>{job.title}</strong><small>{m.variants[job.variant].name}</small>
                {(job.stage === 'done' || job.stage === 'failed') && <button className="icon-mini" onClick={() => dismiss(job.id)} aria-label={m.jobs.dismiss}><X size={12} /></button>}
              </div>
              <ol className="task-stages" aria-label={m.jobs.stageList}>
                {STAGE_ORDER.map((stage) => {
                  const reached = job.stage === 'done' || STAGE_ORDER.indexOf(stage as never) <= STAGE_ORDER.indexOf(job.stage as never)
                  return <li key={stage} className={`${reached ? 'reached' : ''} ${job.stage === stage ? 'current' : ''}`}>{m.jobs.stages[stage]}</li>
                })}
              </ol>
              <div className="task-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress * 100)}><i style={{ width: `${job.progress * 100}%` }} /></div>
              {job.stage === 'failed' && <p className="form-error">{jobErrorText(m, job)}</p>}
              {job.songId && <button className="text-button" onClick={() => { setOpen(false); navigate(practicePath(job.songId)) }}>{m.common.practiceIt}</button>}
            </div>
          ))}
          <p className="settings-hint">{m.jobs.hint}</p>
        </div>
      )}
    </div>
  )
}
