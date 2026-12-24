import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Archive, CheckCircle2, Download, FolderOpen, LoaderCircle, RotateCw, Upload } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { errorDetail, show, tx, useMessages, type Text } from '../i18n'
import { useToast } from '../hooks/useToast'
import { exportLibraryFile, importLibraryFile, libraryAction, storageLabel } from '../lib/library'
import { savedClock } from '../lib/sessions'

/** Where the library lives, whether the last write worked, and the folder tools (L11). */
export function StorageChip() {
  const m = useMessages()
  const { libraryStorage, libraryFailed, libraryError, reloadLibrary, saveState, songs, playlists, favorites, sessions, isBuiltIn } = useStudio()
  const { notify } = useToast()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const state = saveState.pending ? 'saving' : saveState.error || libraryFailed ? 'error' : 'saved'
  const run = async (action: () => Promise<unknown>, success: Text) => {
    try { await action(); notify({ message: success, tone: 'info' }) } catch (error) { notify({ tone: 'error', message: tx((m) => m.storage.actionFailed), detail: errorDetail(error) }) }
  }
  return (
    <div className="storage-root" ref={root}>
      <button className={`storage-chip ${state}`} onClick={() => setOpen(!open)} aria-expanded={open} title={libraryStorage ?? m.storage.noService}>
        {state === 'saving' ? <LoaderCircle size={13} className="spin" /> : state === 'error' ? <AlertTriangle size={13} /> : <FolderOpen size={13} />}
        {libraryFailed ? m.storage.notRead : m.common.savedIn(storageLabel(libraryStorage, m))}
        <em>{state === 'saving' ? m.common.saving : libraryFailed ? m.storage.clickToRetry : state === 'error' ? m.common.saveFailed : saveState.lastSavedAt ? m.storage.savedAt(savedClock(saveState.lastSavedAt, m)) : ''}</em>
      </button>
      {open && (
        <div className="storage-popover" role="dialog" aria-label={m.storage.dialog}>
          <p className="storage-path">{libraryFailed ? m.storage.notReadDetail : libraryStorage ?? m.storage.noServiceDetail}</p>
          {libraryFailed && <p className="form-error">{show(m, libraryError)}</p>}
          {saveState.error && <p className="form-error">{show(m, saveState.error)}</p>}
          {state === 'saved' && saveState.lastSavedAt && <p className="settings-hint"><CheckCircle2 size={13} /> {m.storage.lastSaved(new Date(saveState.lastSavedAt).toLocaleString(m.locale))}</p>}
          <div className="storage-actions">
            {libraryFailed && <button className="primary-button" onClick={() => { setOpen(false); reloadLibrary() }}><RotateCw size={14} />{m.library.reload}</button>}
            {saveState.retry && <button className="primary-button" onClick={saveState.retry}><RotateCw size={14} />{m.storage.retrySave}</button>}
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void run(() => libraryAction('reveal'), tx((m) => m.storage.openedFinder))}><FolderOpen size={14} />{m.storage.openFinder}</button>
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void run(() => libraryAction('backup'), tx((m) => m.storage.backedUp))}><Archive size={14} />{m.storage.backup}</button>
            <button className="secondary-button" onClick={() => void exportLibraryFile(libraryStorage, { songs: songs.filter((song) => !isBuiltIn(song)), playlists, favorites, sessions })}><Download size={14} />{m.storage.exportJson}</button>
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => fileRef.current?.click()}><Upload size={14} />{m.storage.importJson}</button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void importLibraryFile(file).then((result) => notify({ message: tx((m) => m.storage.imported(result.songs, result.updated)), detail: tx((m) => m.storage.backedUpFirst), duration: 0, actions: [{ label: tx((m) => m.common.reloadPage), onClick: () => window.location.reload() }] }), (error: unknown) => notify({ tone: 'error', message: tx((m) => m.storage.importFailed), detail: errorDetail(error) }))
            }} />
          </div>
        </div>
      )}
    </div>
  )
}
