import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, FileText, Headphones, Play, Square, Star, Trash2, X } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { usePreview } from '../hooks/usePreview'
import { fetchSongFiles, storageLabel, type SongFile } from '../lib/library'
import { allTags, parseTags, sourceKind, sourceLabels } from '../lib/libraryQuery'
import { formatAccuracy, formatDuration, relativeTime, songStats } from '../lib/sessions'
import { applySongEdit, keyOptions, parseKey, renumberSteps, doPitchClass, jianpuLabel, type SongEdit } from '../lib/songMeta'
import type { Song } from '../types'
import { useToast } from '../hooks/useToast'

type Props = {
  song: Song
  onClose: () => void
  onPractice: (song: Song) => void
  onDuplicate: (song: Song) => void
  onDelete: (song: Song) => void
  /** Focus the title field when opened (the row menu's 重命名) */
  focusTitle?: boolean
}

type Draft = { title: string; artist: string; key: string; meter: number; bpm: number; difficulty: number; tags: string; notes: string }
const draftOf = (song: Song): Draft => ({
  title: song.title, artist: song.artist, key: song.key, meter: song.meter ?? 4, bpm: song.bpm,
  difficulty: song.difficulty ?? 0, tags: (song.tags ?? []).join('，'), notes: song.notes ?? '',
})

/** Right-hand drawer of the library: preview, files, metadata editing, history, start practice. */
export function SongDrawer({ song, onClose, onPractice, onDuplicate, onDelete, focusTitle }: Props) {
  const { isBuiltIn, saveSong, favorites, toggleFavorite, playlists, setPlaylists, sessions, songs, libraryStorage } = useStudio()
  const { notify } = useToast()
  const preview = usePreview()
  const readOnly = isBuiltIn(song)
  const [draft, setDraft] = useState<Draft>(() => draftOf(song))
  const [files, setFiles] = useState<SongFile[]>([])
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const stats = songStats(sessions, song.id)
  const history = useMemo(() => sessions.filter((item) => item.songId === song.id).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 5), [sessions, song.id])
  const knownTags = useMemo(() => allTags(songs), [songs])

  useEffect(() => {
    let active = true
    if (!readOnly && libraryStorage !== null) fetchSongFiles(song.id).then((list) => { if (active) setFiles(list) }).catch(() => undefined)
    return () => { active = false }
  }, [song.id, readOnly, libraryStorage])
  useEffect(() => {
    if (focusTitle) window.setTimeout(() => { titleRef.current?.focus(); titleRef.current?.select() }, 50)
  }, [focusTitle, song.id])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !(event.target instanceof HTMLTextAreaElement)) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const edit: SongEdit = {
    title: draft.title, artist: draft.artist, key: draft.key, meter: draft.meter, bpm: draft.bpm,
    difficulty: draft.difficulty || undefined, tags: parseTags(draft.tags), notes: draft.notes.trim() || undefined,
  }
  const original = draftOf(song)
  const dirty = (Object.keys(original) as (keyof Draft)[]).some((field) => String(original[field]) !== String(draft[field]))
  const parsedKey = parseKey(draft.key)
  const jianpuPreview = useMemo(() => {
    const key = parseKey(draft.key)
    const steps = key ? renumberSteps(song.steps.slice(0, 10), doPitchClass(key)) : song.steps.slice(0, 10)
    return steps.map((step) => step.numeral).join('  ')
  }, [draft.key, song.steps])

  const save = async () => {
    setSaving(true)
    try {
      await saveSong(applySongEdit(song, edit))
      notify({ message: '已保存修改', detail: `存在 ${storageLabel(libraryStorage)}` })
    } catch (error) {
      notify({ tone: 'error', message: '保存失败', detail: error instanceof Error ? error.message : undefined })
    } finally { setSaving(false) }
  }

  const memberOf = (playlistId: string) => playlists.find((item) => item.id === playlistId)?.songIds.includes(song.id) ?? false
  const toggleMembership = (playlistId: string) => setPlaylists((current) => current.map((playlist) => playlist.id !== playlistId ? playlist
    : { ...playlist, updatedAt: new Date().toISOString(), songIds: playlist.songIds.includes(song.id) ? playlist.songIds.filter((id) => id !== song.id) : [...playlist.songIds, song.id] }))

  const field = <K extends keyof Draft>(name: K, value: Draft[K]) => setDraft((current) => ({ ...current, [name]: value }))
  const favorite = favorites.includes(song.id)
  const pdf = files.find((file) => file.kind === 'PDF')?.url ?? song.scoreUrl

  // portal: the page's entry animation leaves a transform that would trap a fixed overlay
  return createPortal(
    <div className="drawer-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <aside className="song-drawer" role="dialog" aria-modal="false" aria-label={`曲目详情：${song.title}`}>
        <header className="drawer-head">
          <div>
            <p className="eyebrow">{readOnly ? sourceLabels.builtin : sourceLabels[sourceKind(song, new Set())]}</p>
            {readOnly ? <h2>{song.title}</h2> : (
              <input ref={titleRef} className="drawer-title-input" value={draft.title} aria-label="曲名" onChange={(event) => field('title', event.target.value)}
                onKeyDown={(event) => { if (event.key === 'Enter' && dirty) void save() }} />
            )}
          </div>
          <button className={`icon-button star-button ${favorite ? 'on' : ''}`} onClick={() => toggleFavorite(song.id)} aria-pressed={favorite} aria-label={favorite ? '取消收藏' : '收藏'} title={favorite ? '取消收藏' : '收藏'}>
            <Star size={17} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-button" onClick={onClose} aria-label="关闭详情"><X size={17} /></button>
        </header>

        <div className="drawer-actions">
          <button className="primary-button" onClick={() => onPractice(song)}><Play size={15} fill="currentColor" />开始练习</button>
          <button className="secondary-button" onClick={() => preview.toggle(song)} aria-pressed={preview.playingId === song.id}>
            {preview.playingId === song.id ? <><Square size={13} fill="currentColor" />停止</> : <><Headphones size={15} />试听前 8 小节</>}
          </button>
        </div>

        {(pdf || files.length > 0) && (
          <div className="drawer-files">
            {pdf && <a className="file-chip" href={pdf} target="_blank" rel="noreferrer"><FileText size={14} />五线谱 PDF</a>}
            {files.filter((file) => file.kind !== 'PDF').map((file, _, list) => (
              <a key={file.name} className="file-chip" href={file.url} download={file.name} title={file.name}>
                <Download size={14} />{list.filter((item) => item.kind === file.kind).length > 1 ? file.name : file.kind}
              </a>
            ))}
          </div>
        )}

        <section className="drawer-section">
          <h3>信息{readOnly && <small>内置课程不能修改，可以复制一份再改</small>}</h3>
          <div className="drawer-form">
            <label>艺术家<input value={draft.artist} disabled={readOnly} onChange={(event) => field('artist', event.target.value)} /></label>
            <label>调性
              <select value={parsedKey?.label ?? draft.key} disabled={readOnly} onChange={(event) => field('key', event.target.value)}>
                {!parsedKey && <option value={draft.key}>{draft.key}（请选择）</option>}
                {keyOptions.map((option) => <option key={option.label} value={option.label}>{option.label}</option>)}
              </select>
            </label>
            <p className="jianpu-preview" aria-live="polite"><strong>{parsedKey ? jianpuLabel(parsedKey) : '1 = ?'}</strong><span>{jianpuPreview}</span></p>
            <label>拍号
              <select value={draft.meter} disabled={readOnly} onChange={(event) => field('meter', Number(event.target.value))}>
                {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}
              </select>
            </label>
            <label>速度 BPM<input type="number" min={20} max={300} value={draft.bpm} disabled={readOnly} onChange={(event) => field('bpm', Number(event.target.value))} /></label>
            <div className="difficulty-field" role="radiogroup" aria-label="难度">
              <span>难度</span>
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} role="radio" aria-checked={draft.difficulty === value} disabled={readOnly}
                  className={draft.difficulty >= value ? 'on' : ''} onClick={() => field('difficulty', draft.difficulty === value ? 0 : value)} aria-label={`难度 ${value}`}>
                  <Star size={14} fill={draft.difficulty >= value ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            <label className="wide">标签<input value={draft.tags} disabled={readOnly} placeholder="用逗号分开，如：流行，婚礼" list="known-tags" onChange={(event) => field('tags', event.target.value)} />
              <datalist id="known-tags">{knownTags.map((tag) => <option key={tag} value={tag} />)}</datalist>
            </label>
            <label className="wide">备注<textarea rows={2} value={draft.notes} disabled={readOnly} onChange={(event) => field('notes', event.target.value)} /></label>
          </div>
          {!readOnly && (
            <div className="drawer-save">
              <span>{dirty ? '有未保存的修改' : `保存在 ${storageLabel(libraryStorage)}`}</span>
              <button className="text-button" disabled={!dirty || saving} onClick={() => setDraft(draftOf(song))}>还原</button>
              <button className="primary-button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? '保存中…' : '保存'}</button>
            </div>
          )}
        </section>

        <section className="drawer-section">
          <h3>歌单</h3>
          {playlists.length ? (
            <div className="drawer-playlists">
              {playlists.map((playlist) => (
                <label key={playlist.id} className="check-row"><input type="checkbox" checked={memberOf(playlist.id)} onChange={() => toggleMembership(playlist.id)} />{playlist.name}<small>{playlist.songIds.length} 首</small></label>
              ))}
            </div>
          ) : <p className="drawer-muted">还没有歌单。在曲库左侧新建一个。</p>}
        </section>

        <section className="drawer-section">
          <h3>练习记录</h3>
          {stats.count ? (
            <>
              <p className="drawer-muted">练过 {stats.count} 次 · 共 {formatDuration(stats.totalSeconds)} · 最好 {formatAccuracy(stats.best)}</p>
              <ul className="drawer-history">
                {history.map((item) => <li key={item.id}><span>{relativeTime(item.startedAt)}</span><span>{formatDuration(item.durationSec)}</span><strong>{formatAccuracy(item.accuracy)}</strong></li>)}
              </ul>
            </>
          ) : <p className="drawer-muted">还没有练习记录。完成或暂停一次跟弹后会出现在这里。</p>}
        </section>

        <footer className="drawer-foot">
          <button className="text-button" onClick={() => onDuplicate(song)}><Copy size={15} />复制一份</button>
          {!readOnly && <button className="text-button danger" onClick={() => onDelete(song)}><Trash2 size={15} />删除</button>}
        </footer>
      </aside>
    </div>,
    document.body,
  )
}
