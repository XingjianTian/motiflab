import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Download, FileText, Headphones, Play, Square, Star, Trash2, X } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { errorDetail, tx, useMessages } from '../i18n'
import { keyText, playlistName, songArtist, songTitle, storedTag, storedText, tagText } from '../i18n/display'
import { usePreview } from '../hooks/usePreview'
import { fetchSongFiles, storageLabel, type SongFile } from '../lib/library'
import { allTags, parseTags, sourceKind } from '../lib/libraryQuery'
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
  /** Focus the title field when opened (the row menu's rename) */
  focusTitle?: boolean
}

/** The draft holds stored values; default names are translated only where they are shown. */
type Draft = { title: string; artist: string; key: string; meter: number; bpm: number; difficulty: number; tags: string; notes: string }
const draftOf = (song: Song): Draft => ({
  title: song.title, artist: song.artist, key: song.key, meter: song.meter ?? 4, bpm: song.bpm,
  difficulty: song.difficulty ?? 0, tags: (song.tags ?? []).join('，'), notes: song.notes ?? '',
})

/** Right-hand drawer of the library: preview, files, metadata editing, history, start practice. */
export function SongDrawer({ song, onClose, onPractice, onDuplicate, onDelete, focusTitle }: Props) {
  const m = useMessages()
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
    difficulty: draft.difficulty || undefined, tags: parseTags(draft.tags).map((tag) => storedTag(m, tag)), notes: draft.notes.trim() || undefined,
  }
  const original = draftOf(song)
  const dirty = (Object.keys(original) as (keyof Draft)[]).some((field) => String(original[field]) !== String(draft[field]))
  const shownTitle = (title: string) => (title === song.title ? songTitle(m, song) : title)
  const shownArtist = (artist: string) => (artist === song.artist ? songArtist(m, song) : artist)
  const shownTags = (tags: string) => (tags === original.tags ? (song.tags ?? []).map((tag) => tagText(m, tag)).join(m.drawer.tagJoiner) : tags)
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
      notify({ message: tx((m) => m.drawer.saved), detail: tx((m) => m.common.storedIn(storageLabel(libraryStorage, m))) })
    } catch (error) {
      notify({ tone: 'error', message: tx((m) => m.common.saveFailed), detail: errorDetail(error) })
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
      <aside className="song-drawer" role="dialog" aria-modal="false" aria-label={m.drawer.label(songTitle(m, song))}>
        <header className="drawer-head">
          <div>
            <p className="eyebrow">{readOnly ? m.sources.builtin : m.sources[sourceKind(song, new Set())]}</p>
            {readOnly ? <h2>{songTitle(m, song)}</h2> : (
              <input ref={titleRef} className="drawer-title-input" value={shownTitle(draft.title)} aria-label={m.drawer.title} onChange={(event) => field('title', storedText(event.target.value, song.title, shownTitle))}
                onKeyDown={(event) => { if (event.key === 'Enter' && dirty) void save() }} />
            )}
          </div>
          <button className={`icon-button star-button ${favorite ? 'on' : ''}`} onClick={() => toggleFavorite(song.id)} aria-pressed={favorite} aria-label={favorite ? m.common.unfavorite : m.common.favorite} title={favorite ? m.common.unfavorite : m.common.favorite}>
            <Star size={17} fill={favorite ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-button" onClick={onClose} aria-label={m.drawer.close}><X size={17} /></button>
        </header>

        <div className="drawer-actions">
          <button className="primary-button" onClick={() => onPractice(song)}><Play size={15} fill="currentColor" />{m.drawer.startPractice}</button>
          <button className="secondary-button" onClick={() => preview.toggle(song)} aria-pressed={preview.playingId === song.id}>
            {preview.playingId === song.id ? <><Square size={13} fill="currentColor" />{m.common.stop}</> : <><Headphones size={15} />{m.drawer.preview}</>}
          </button>
        </div>

        {(pdf || files.length > 0) && (
          <div className="drawer-files">
            {pdf && <a className="file-chip" href={pdf} target="_blank" rel="noreferrer"><FileText size={14} />{m.common.scorePdf}</a>}
            {files.filter((file) => file.kind !== 'PDF').map((file, _, list) => (
              <a key={file.name} className="file-chip" href={file.url} download={file.name} title={file.name}>
                <Download size={14} />{list.filter((item) => item.kind === file.kind).length > 1 ? file.name : file.kind}
              </a>
            ))}
          </div>
        )}

        <section className="drawer-section">
          <h3>{m.drawer.info}{readOnly && <small>{m.drawer.readOnly}</small>}</h3>
          <div className="drawer-form">
            <label>{m.drawer.artist}<input value={shownArtist(draft.artist)} disabled={readOnly} onChange={(event) => field('artist', storedText(event.target.value, song.artist, shownArtist))} /></label>
            <label>{m.drawer.key}
              <select value={parsedKey?.label ?? draft.key} disabled={readOnly} onChange={(event) => field('key', event.target.value)}>
                {!parsedKey && <option value={draft.key}>{m.drawer.keyPlease(keyText(m, draft.key))}</option>}
                {keyOptions.map((option) => <option key={option.label} value={option.label}>{keyText(m, option.label)}</option>)}
              </select>
            </label>
            <p className="jianpu-preview" aria-live="polite"><strong>{parsedKey ? jianpuLabel(parsedKey) : '1 = ?'}</strong><span>{jianpuPreview}</span></p>
            <label>{m.common.meter}
              <select value={draft.meter} disabled={readOnly} onChange={(event) => field('meter', Number(event.target.value))}>
                {[2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}/4</option>)}
              </select>
            </label>
            <label>{m.drawer.bpm}<input type="number" min={20} max={300} value={draft.bpm} disabled={readOnly} onChange={(event) => field('bpm', Number(event.target.value))} /></label>
            <div className="difficulty-field" role="radiogroup" aria-label={m.drawer.difficulty}>
              <span>{m.drawer.difficulty}</span>
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} role="radio" aria-checked={draft.difficulty === value} disabled={readOnly}
                  className={draft.difficulty >= value ? 'on' : ''} onClick={() => field('difficulty', draft.difficulty === value ? 0 : value)} aria-label={m.drawer.difficultyLevel(value)}>
                  <Star size={14} fill={draft.difficulty >= value ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
            <label className="wide">{m.drawer.tags}<input value={shownTags(draft.tags)} disabled={readOnly} placeholder={m.drawer.tagsPlaceholder} list="known-tags" onChange={(event) => field('tags', storedText(event.target.value, original.tags, shownTags))} />
              <datalist id="known-tags">{knownTags.map((tag) => <option key={tag} value={tagText(m, tag)} />)}</datalist>
            </label>
            <label className="wide">{m.drawer.notes}<textarea rows={2} value={draft.notes} disabled={readOnly} onChange={(event) => field('notes', event.target.value)} /></label>
          </div>
          {!readOnly && (
            <div className="drawer-save">
              <span>{dirty ? m.drawer.unsaved : m.common.savedIn(storageLabel(libraryStorage, m))}</span>
              <button className="text-button" disabled={!dirty || saving} onClick={() => setDraft(draftOf(song))}>{m.drawer.revert}</button>
              <button className="primary-button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? m.common.saving : m.drawer.save}</button>
            </div>
          )}
        </section>

        <section className="drawer-section">
          <h3>{m.drawer.playlists}</h3>
          {playlists.length ? (
            <div className="drawer-playlists">
              {playlists.map((playlist) => (
                <label key={playlist.id} className="check-row"><input type="checkbox" checked={memberOf(playlist.id)} onChange={() => toggleMembership(playlist.id)} />{playlistName(m, playlist.name)}<small>{m.common.songs(playlist.songIds.length)}</small></label>
              ))}
            </div>
          ) : <p className="drawer-muted">{m.drawer.noPlaylists}</p>}
        </section>

        <section className="drawer-section">
          <h3>{m.drawer.history}</h3>
          {stats.count ? (
            <>
              <p className="drawer-muted">{m.drawer.stats(stats.count, formatDuration(stats.totalSeconds, m), formatAccuracy(stats.best))}</p>
              <ul className="drawer-history">
                {history.map((item) => <li key={item.id}><span>{relativeTime(item.startedAt, undefined, m)}</span><span>{formatDuration(item.durationSec, m)}</span><strong>{formatAccuracy(item.accuracy)}</strong></li>)}
              </ul>
            </>
          ) : <p className="drawer-muted">{m.drawer.noHistory}</p>}
        </section>

        <footer className="drawer-foot">
          <button className="text-button" onClick={() => onDuplicate(song)}><Copy size={15} />{m.drawer.duplicate}</button>
          {!readOnly && <button className="text-button danger" onClick={() => onDelete(song)}><Trash2 size={15} />{m.common.delete}</button>}
        </footer>
      </aside>
    </div>,
    document.body,
  )
}
