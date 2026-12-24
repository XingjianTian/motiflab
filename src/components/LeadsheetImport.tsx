import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, ExternalLink, FileText, LibraryBig, LoaderCircle, Piano, Save, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'
import { errorTx, show, useMessages, type Text } from '../i18n'
import { keyText, songTitle } from '../i18n/display'
import { jobErrorText, useJobs } from '../hooks/useJobs'
import { leadsheetApiUrl as apiUrl, type LeadsheetBridge, type LeadsheetVariant } from '../hooks/useLeadsheetBridge'
import { keyDisplay, leadsheetToSong, type LeadsheetDocument } from '../lib/leadsheet'
import { errorFromBody, type ErrorBody } from '../lib/codedError.ts'
import { asNewVersion, overwriteKeepingMetadata, STAGE_ORDER } from '../lib/reimport'
import type { Song } from '../types'

/** Start generating a piano score from the chosen audio file; it runs as a background job (I2). */
export function LeadsheetGenerate({ file, variant, ready, offline, onRetry }: {
  file: File
  variant: LeadsheetVariant
  ready: boolean
  offline: boolean
  onRetry: () => void
}) {
  const m = useMessages()
  const { jobs, start } = useJobs()
  const [title, setTitle] = useState(file.name.replace(/\.[^.]+$/, ''))
  const [starting, setStarting] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const [error, setError] = useState<Text>('')
  const info = m.variants[variant]
  const job = jobs.find((item) => item.id === jobId)

  const generate = async () => {
    setStarting(true)
    setError('')
    try {
      setJobId(await start(file, variant, title))
    } catch (cause) {
      setError(errorTx(cause, 'leadsheetOffline'))
      onRetry()
    } finally { setStarting(false) }
  }

  return (
    <div className="output-panel">
      {(offline || !ready) && (
        <div className="integration-status">
          <span className="status-dot" />
          <div>
            <strong>{offline ? m.leadsheet.offline : m.leadsheet.notInstalled(info.name)}</strong>
            <small>{offline ? m.audio.offlineHint : m.leadsheet.otherOutput}</small>
          </div>
          {offline && <button className="text-button" onClick={onRetry}>{m.common.reconnect}</button>}
        </div>
      )}
      <label className="audio-title-field">{m.leadsheet.songTitle}<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      {error && <p className="form-error" role="alert">{show(m, error)}</p>}
      {job ? (
        <div className="job-card" aria-live="polite">
          <div className="task-row-head"><strong>{job.title}</strong><small>{info.name} · {m.jobs.stages[job.stage]}</small></div>
          <ol className="task-stages">
            {STAGE_ORDER.map((stage) => {
              const reached = job.stage === 'done' || STAGE_ORDER.indexOf(stage as never) <= STAGE_ORDER.indexOf(job.stage as never)
              return <li key={stage} className={`${reached ? 'reached' : ''} ${job.stage === stage ? 'current' : ''}`}>{m.jobs.stages[stage]}</li>
            })}
          </ol>
          <div className="task-progress"><i style={{ width: `${job.progress * 100}%` }} /></div>
          <p className="analysis-note">{job.stage === 'done' ? m.leadsheet.done : job.stage === 'failed' ? jobErrorText(m, job) : m.leadsheet.background(info.time)}</p>
          {job.songId && <Link className="text-button" to={`/library?song=${encodeURIComponent(job.songId)}`}><ExternalLink size={14} />{m.common.openInLibrary}</Link>}
        </div>
      ) : (
        <button className="primary-button audio-analyze-button" disabled={starting || !ready} onClick={() => void generate()}>
          {starting ? <LoaderCircle className="spin" size={18} /> : <Piano size={18} />}
          {starting ? m.leadsheet.uploading : m.leadsheet.generate(info.name)}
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
  const m = useMessages()
  const { songs, findSong } = useStudio()
  const [importingId, setImportingId] = useState('')
  const [error, setError] = useState<Text>('')
  const [pending, setPending] = useState<{ fresh: Song; existing: Song } | null>(null)
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null)
  if (!bridge?.items.length) return null
  const imported = new Set(songs.map((song) => song.id))

  const importExisting = async (id: string) => {
    setImportingId(id)
    setError('')
    try {
      const response = await fetch(`${apiUrl}items/${encodeURIComponent(id)}`)
      const result = await response.json() as LeadsheetDocument & ErrorBody
      if (!response.ok) throw errorFromBody(result, 'scoreRead')
      const fresh = leadsheetToSong(result, apiUrl)
      const existing = findSong(fresh.id)
      if (existing) setPending({ fresh, existing })
      else await onSave(fresh)
    } catch (cause) {
      setError(errorTx(cause, 'scoreRead'))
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
      if (!response.ok) throw errorFromBody(await response.json() as ErrorBody, 'deleteFailed')
      onChanged()
    } catch (cause) { setError(errorTx(cause, 'deleteFailed')) }
  }

  return (
    <details className="leadsheet-list">
      <summary className="leadsheet-list-heading"><LibraryBig size={18} /><h2>{m.leadsheet.generated}</h2><small>{m.leadsheet.count(bridge.items.length)}</small><ChevronDown size={16} className="summary-chevron" /></summary>
      {error && <p className="form-error" role="alert">{show(m, error)}</p>}
      {bridge.items.map((item) => {
        const songId = `leadsheet-${item.id}`
        const inLibrary = imported.has(songId)
        return (
          <div className="leadsheet-item" key={item.id}>
            <span className="song-artwork"><Piano size={20} /></span>
            <div>
              <strong>{item.title}</strong>
              <small>{item.kind === 'piano' ? m.leadsheet.pianoItem(item.noteCount ?? 0) : m.variants.simple.name} · {m.leadsheet.itemFacts(keyText(m, keyDisplay(item.key)), item.bpm, item.bars, item.chordCount)}</small>
            </div>
            <span className="leadsheet-actions">
              {item.pdf && <a className="text-button" href={`${apiUrl}files/${encodeURIComponent(item.id)}/${encodeURIComponent(item.pdf)}`} target="_blank" rel="noreferrer"><FileText size={15} />{m.leadsheet.score}</a>}
              {inLibrary && <Link className="text-button" to={`/library?song=${encodeURIComponent(songId)}`}><ExternalLink size={15} />{m.common.openInLibrary}</Link>}
              <button className="icon-button" title={m.leadsheet.deleteFiles} aria-label={m.leadsheet.deleteFilesOf(item.title)} onClick={() => setDeleting({ id: item.id, title: item.title })}><Trash2 size={15} /></button>
              <button className={inLibrary ? 'secondary-button' : 'primary-button'} disabled={importingId === item.id} onClick={() => void importExisting(item.id)}>
                {importingId === item.id ? <LoaderCircle className="spin" size={16} /> : inLibrary ? <><Check size={16} />{m.leadsheet.reimport}</> : <><Save size={16} />{m.leadsheet.importToLibrary}</>}
              </button>
            </span>
          </div>
        )
      })}
      {pending && createPortal(
        <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setPending(null) }}>
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reimport-title">
            <h2 id="reimport-title">{m.leadsheet.exists(songTitle(m, pending.existing))}</h2>
            <p>{m.leadsheet.existsBody}</p>
            <div className="confirm-actions">
              <button className="text-button" onClick={() => setPending(null)}>{m.common.cancel}</button>
              <button className="secondary-button" onClick={() => void resolve('version')}>{m.leadsheet.saveAsVersion}</button>
              <button className="primary-button" autoFocus onClick={() => void resolve('overwrite')}>{m.leadsheet.overwrite}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {deleting && createPortal(
        <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setDeleting(null) }}>
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-output-title">
            <h2 id="delete-output-title">{m.leadsheet.confirmDelete(deleting.title)}</h2>
            <p>{m.leadsheet.confirmDeleteBody}</p>
            <div className="confirm-actions">
              <button className="secondary-button" autoFocus onClick={() => setDeleting(null)}>{m.common.cancel}</button>
              <button className="primary-button danger" onClick={() => void removeOutputs()}><Trash2 size={15} />{m.common.delete}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </details>
  )
}
