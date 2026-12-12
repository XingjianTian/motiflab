import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Archive, CheckCircle2, Download, FolderOpen, LoaderCircle, RotateCw, Upload } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { useToast } from '../hooks/useToast'
import { exportLibraryFile, importLibraryFile, libraryAction, storageLabel } from '../lib/library'

/** Where the library lives, whether the last write worked, and the folder tools (L11). */
export function StorageChip() {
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
  const run = async (action: () => Promise<unknown>, success: string) => {
    try { await action(); notify({ message: success, tone: 'info' }) } catch (error) { notify({ tone: 'error', message: '操作失败', detail: error instanceof Error ? error.message : undefined }) }
  }
  return (
    <div className="storage-root" ref={root}>
      <button className={`storage-chip ${state}`} onClick={() => setOpen(!open)} aria-expanded={open} title={libraryStorage ?? '没有连接本地曲库服务，曲目只保存在这个浏览器'}>
        {state === 'saving' ? <LoaderCircle size={13} className="spin" /> : state === 'error' ? <AlertTriangle size={13} /> : <FolderOpen size={13} />}
        {libraryFailed ? '曲库没读出来' : <>保存在 {storageLabel(libraryStorage)}</>}
        <em>{state === 'saving' ? '保存中…' : libraryFailed ? '点此重试' : state === 'error' ? '保存失败' : saveState.lastSavedAt ? `已保存 ${new Date(saveState.lastSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : ''}</em>
      </button>
      {open && (
        <div className="storage-popover" role="dialog" aria-label="曲库位置">
          <p className="storage-path">{libraryFailed ? '曲库服务在，但这次没读出曲库文件。' : libraryStorage ?? '没有连接本地曲库服务：曲目只保存在这个浏览器里。'}</p>
          {libraryFailed && <p className="form-error">{libraryError}</p>}
          {saveState.error && <p className="form-error">{saveState.error}</p>}
          {state === 'saved' && saveState.lastSavedAt && <p className="settings-hint"><CheckCircle2 size={13} /> 最后保存于 {new Date(saveState.lastSavedAt).toLocaleString('zh-CN')}</p>}
          <div className="storage-actions">
            {libraryFailed && <button className="primary-button" onClick={() => { setOpen(false); reloadLibrary() }}><RotateCw size={14} />重新读取曲库</button>}
            {saveState.retry && <button className="primary-button" onClick={saveState.retry}><RotateCw size={14} />重试保存</button>}
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void run(() => libraryAction('reveal'), '已在 Finder 中打开')}><FolderOpen size={14} />在 Finder 中打开</button>
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void run(() => libraryAction('backup'), '已备份到曲库的 .backups 文件夹')}><Archive size={14} />备份</button>
            <button className="secondary-button" onClick={() => void exportLibraryFile(libraryStorage, { songs: songs.filter((song) => !isBuiltIn(song)), playlists, favorites, sessions })}><Download size={14} />导出 JSON</button>
            <button className="secondary-button" disabled={libraryStorage === null} onClick={() => fileRef.current?.click()}><Upload size={14} />导入 JSON</button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void importLibraryFile(file).then((result) => notify({ message: `已导入：新增 ${result.songs} 首，更新 ${result.updated} 首`, detail: '导入前已自动备份', duration: 0, actions: [{ label: '刷新页面', onClick: () => window.location.reload() }] }), (error: unknown) => notify({ tone: 'error', message: '导入失败', detail: error instanceof Error ? error.message : undefined }))
            }} />
          </div>
        </div>
      )}
    </div>
  )
}
