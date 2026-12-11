import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ExternalLink, FileText, LibraryBig, LoaderCircle, Piano, Save, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'
import { useJobs } from '../hooks/useJobs'
import { leadsheetApiUrl as apiUrl, variantInfo, type LeadsheetBridge, type LeadsheetVariant } from '../hooks/useLeadsheetBridge'
import { keyDisplay, leadsheetToSong, type LeadsheetDocument } from '../lib/leadsheet'
import { asNewVersion, overwriteKeepingMetadata, STAGE_ORDER, stageLabels } from '../lib/reimport'
import type { Song } from '../types'

/** Start generating a piano score from the chosen audio file; it runs as a background job (I2). */
export function LeadsheetGenerate({ file, variant, ready, offline, onRetry }: {
  file: File
  variant: LeadsheetVariant
  ready: boolean
  offline: boolean
  onRetry: () => void
}) {
  const { jobs, start } = useJobs()
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ''))
  const [starting, setStarting] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const info = variantInfo[variant]
  const job = jobs.find((item) => item.id === jobId)

  const generate = async () => {
    setStarting(true)
    setError('')
    try {
      setJobId(await start(file, variant, title))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法连接本地钢琴谱服务。')
      onRetry()
    } finally { setStarting(false) }
  }

  return (
    <div className="output-panel">
      {(offline || !ready) && (
        <div className="integration-status">
          <span className="status-dot" />
          <div>
            <strong>{offline ? '本地钢琴谱服务未连接' : `${info.name}生成环境未安装`}</strong>
            <small>{offline ? '请通过 npm run dev 启动本地系统，再重新连接。' : '可以先选别的产出方式。'}</small>
          </div>
          {offline && <button className="text-button" onClick={onRetry}>重新连接</button>}
        </div>
      )}
      <label className="audio-title-field">曲名<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {job ? (
        <div className="job-card" aria-live="polite">
          <div className="task-row-head"><strong>{job.title}</strong><small>{info.name} · {stageLabels[job.stage]}</small></div>
          <ol className="task-stages">
            {STAGE_ORDER.map((stage) => {
              const reached = job.stage === 'done' || STAGE_ORDER.indexOf(stage as never) <= STAGE_ORDER.indexOf(job.stage as never)
              return <li key={stage} className={`${reached ? 'reached' : ''} ${job.stage === stage ? 'current' : ''}`}>{stageLabels[stage]}</li>
            })}
          </ol>
          <div className="task-progress"><i style={{ width: `${job.progress * 100}%` }} /></div>
          <p className="analysis-note">{job.stage === 'done' ? '完成，已存入曲库。' : job.stage === 'failed' ? job.error?.split('\n').at(-1) : `${info.time}。可以离开这一页，进度在顶栏，完成后自动存入曲库。`}</p>
          {job.songId && <Link className="text-button" to={`/library?song=${encodeURIComponent(job.songId)}`}><ExternalLink size={14} />在曲库中打开</Link>}
        </div>
      ) : (
        <button className="primary-button audio-analyze-button" disabled={starting || !ready} onClick={() => void generate()}>
          {starting ? <LoaderCircle className="spin" size={18} /> : <Piano size={18} />}
          {starting ? '正在上传…' : `生成${info.name}并存入曲库`}
        </button>
      )}
    </div>
  )
}

/**
 * Scores the service already generated: save to the library (asking before
 * overwriting one that is already there), open it, or delete the outputs (I3).
 */
export function GeneratedLeadsheets({ bridge, onSave, onChanged }: { bridge: LeadsheetBridge | null; onSave: (song: Song) => Promise<void>; onChanged: () => void }) {
  const { songs, findSong } = useStudio()
  const [importingId, setImportingId] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState<{ fresh: Song; existing: Song } | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null)
  if (!bridge?.items.length) return null
  const imported = new Set(songs.map((song) => song.id))

  const importExisting = async (id: string) => {
    setImportingId(id)
    setError('')
    try {
      const response = await fetch(`${apiUrl}items/${encodeURIComponent(id)}`)
      const result = await response.json() as LeadsheetDocument & { error?: string }
      if (!response.ok) throw new Error(result.error || '读取谱子失败。')
      const fresh = leadsheetToSong(result, apiUrl)
      const existing = findSong(fresh.id)
      if (existing) setPending({ fresh, existing })
      else await onSave(fresh)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取谱子失败。')
    } finally { setImportingId('') }
  }
  const resolve = async (choice: 'overwrite' | 'version') => {
    if (!pending) return
    const { fresh, existing } = pending
    setPending(null)
    await onSave(choice === 'overwrite' ? overwriteKeepingMetadata(existing, fresh) : asNewVersion(fresh, songs.map((song) => song.id))).catch(() => undefined)
  }
  const removeOutputs = async () => {
    if (!deleting) return
    const { id } = deleting
    setDeleting(null)
    try {
      const response = await fetch(`${apiUrl}items/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error || '删除失败。')
      onChanged()
    } catch (cause) { setError(cause instanceof Error ? cause.message : '删除失败。') }
  }

  return (
    <details className="leadsheet-list">
      <summary className="leadsheet-list-heading"><LibraryBig size={18} /><h2>已生成的钢琴谱</h2><small>{bridge.items.length} 份</small><ChevronDown size={16} className="summary-chevron" /></summary>
      {error && <p className="form-error" role="alert">{error}</p>}
      {bridge.items.map((item) => {
        const songId = `leadsheet-${item.id}`
        const inLibrary = imported.has(songId)
        return (
          <div className="leadsheet-item" key={item.id}>
            <span className="song-artwork"><Piano size={20} /></span>
            <div>
              <strong>{item.title}</strong>
              <small>{item.kind === 'piano' ? `钢琴扒谱 · ${item.noteCount} 个音` : '简易版'} · {keyDisplay(item.key)} · {item.bpm} BPM · {item.bars} 小节 · {item.chordCount} 次换和弦</small>
            </div>
            <span className="leadsheet-actions">
              {item.pdf && <a className="text-button" href={`${apiUrl}files/${encodeURIComponent(item.id)}/${encodeURIComponent(item.pdf)}`} target="_blank" rel="noreferrer"><FileText size={15} />五线谱</a>}
              {inLibrary && <Link className="text-button" to={`/library?song=${encodeURIComponent(songId)}`}><ExternalLink size={15} />在曲库中打开</Link>}
              <button className="icon-button" title="删除生成的文件" aria-label={`删除 ${item.title} 生成的文件`} onClick={() => setDeleting({ id: item.id, title: item.title })}><Trash2 size={15} /></button>
              <button className={inLibrary ? 'secondary-button' : 'primary-button'} disabled={importingId === item.id} onClick={() => void importExisting(item.id)}>
                {importingId === item.id ? <LoaderCircle className="spin" size={16} /> : inLibrary ? <><Check size={16} />重新导入…</> : <><Save size={16} />导入曲库</>}
              </button>
            </span>
          </div>
        )
      })}
      {pending && createPortal(
        <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setPending(null) }}>
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reimport-title">
            <h2 id="reimport-title">「{pending.existing.title}」已经在曲库里</h2>
            <p>覆盖会换成最新生成的谱子，但保留你改过的曲名、艺术家、标签、难度和备注。也可以另存为一个新版本，两份都留着。</p>
            <div className="confirm-actions">
              <button className="text-button" onClick={() => setPending(null)}>取消</button>
              <button className="secondary-button" onClick={() => void resolve('version')}>另存为新版本</button>
              <button className="primary-button" autoFocus onClick={() => void resolve('overwrite')}>覆盖</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {deleting && createPortal(
        <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setDeleting(null) }}>
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-output-title">
            <h2 id="delete-output-title">删除「{deleting.title}」生成的文件？</h2>
            <p>PDF、MusicXML、MIDI 和 JSON 会移到 leadsheet-local/output/.trash，不会立即抹掉。曲库里已经导入的曲目不受影响。</p>
            <div className="confirm-actions">
              <button className="secondary-button" autoFocus onClick={() => setDeleting(null)}>取消</button>
              <button className="primary-button danger" onClick={() => void removeOutputs()}><Trash2 size={15} />删除</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </details>
  )
}
