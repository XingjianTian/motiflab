import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, LoaderCircle, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useJobs } from '../hooks/useJobs'
import { practicePath } from '../lib/progress'
import { STAGE_ORDER, stageLabels } from '../lib/reimport'

/** Top bar chip for background generation jobs: stage, progress, and where the result went. */
export function TaskChip() {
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
      <button className={`task-chip ${active.length ? 'running' : lead.stage}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`后台任务：${lead.title} ${stageLabels[lead.stage]}`}>
        {active.length ? <LoaderCircle size={14} className="spin" /> : lead.stage === 'failed' ? <CircleAlert size={14} /> : <CheckCircle2 size={14} />}
        <span>{active.length ? `${stageLabels[lead.stage]} ${Math.round(lead.progress * 100)}%` : lead.stage === 'failed' ? '生成失败' : '已生成'}</span>
      </button>
      {open && (
        <div className="task-popover" role="dialog" aria-label="后台任务">
          {jobs.map((job) => (
            <div key={job.id} className="task-row">
              <div className="task-row-head"><strong>{job.title}</strong><small>{job.variant === 'piano' ? '钢琴扒谱' : '简易版'}</small>
                {(job.stage === 'done' || job.stage === 'failed') && <button className="icon-mini" onClick={() => dismiss(job.id)} aria-label="移除这条任务"><X size={12} /></button>}
              </div>
              <ol className="task-stages" aria-label="阶段">
                {STAGE_ORDER.map((stage) => {
                  const reached = job.stage === 'done' || STAGE_ORDER.indexOf(stage as never) <= STAGE_ORDER.indexOf(job.stage as never)
                  return <li key={stage} className={`${reached ? 'reached' : ''} ${job.stage === stage ? 'current' : ''}`}>{stageLabels[stage]}</li>
                })}
              </ol>
              <div className="task-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress * 100)}><i style={{ width: `${job.progress * 100}%` }} /></div>
              {job.stage === 'failed' && <p className="form-error">{job.error?.split('\n').at(-1)}</p>}
              {job.songId && <button className="text-button" onClick={() => { setOpen(false); navigate(practicePath(job.songId)) }}>去练习</button>}
            </div>
          ))}
          <p className="settings-hint">可以离开导入页，完成后会自动存入曲库。</p>
        </div>
      )}
    </div>
  )
}
