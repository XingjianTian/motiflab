import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDown, ArrowUp, Clock3, Copy, GripVertical, Headphones, Import, ListMusic, MoreHorizontal, Music2,
  Pencil, Play, Plus, RotateCw, Search, Square, Star, Trash2, X,
} from 'lucide-react'
import { StorageChip } from '../components/StorageChip'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { SongCover } from '../components/ui/SongCover'
import { NEW_PLAYLIST } from '../data/stored'
import { useSettings } from '../hooks/useSettings'
import { errorDetail, show, tx, useMessages } from '../i18n'
import { keyText, playlistName, songArtist, songTitle, storedText, tagText } from '../i18n/display'
import { barCount } from '../lib/loop'
import { scoreEnd, scoreOf, stepBeats } from '../lib/score'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { SongDrawer } from '../components/SongDrawer'
import { useToast } from '../hooks/useToast'
import { UNDO_DELETE_MS, useStudio } from '../context/StudioContext'
import { usePreview } from '../hooks/usePreview'
import { storageLabel } from '../lib/library'
import { allTags, groupVersions, matchesQuery, sortSongs, sourceKind, versionLabel, type SortKey, type SourceKind } from '../lib/libraryQuery'
import { addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, removeFromPlaylist, renamePlaylist, uniqueName } from '../lib/playlists'
import { practicePath } from '../lib/progress'
import { formatAccuracy, masteredBars, recentSongIds, relativeTime, songStats } from '../lib/sessions'
import { attachedFolder, duplicateSong } from '../lib/songMeta'
import type { Song } from '../types'

type ListKey = 'all' | 'favorites' | 'recent' | string
const SORT_KEYS: SortKey[] = ['added', 'practiced', 'title', 'bpm', 'difficulty']
const SOURCE_ORDER: SourceKind[] = ['builtin', 'midi', 'audio', 'piano', 'simple']

export function LibraryPage() {
  const m = useMessages()
  const {
    songs, libraryStorage, libraryError, libraryFailed, reloadLibrary, favorites, toggleFavorite, playlists, setPlaylists, sessions, progress,
    isBuiltIn, saveSong, deleteSongs, findSong,
  } = useStudio()
  const { settings } = useSettings()
  const { notify } = useToast()
  const navigate = useNavigate()
  const preview = usePreview()
  const [params, setParams] = useSearchParams()
  const list: ListKey = params.get('list') ?? 'all'
  const drawerId = params.get('song')
  const [query, setQuery] = useState('')
  const [sourceChoice, setSource] = useState<SourceKind | 'all'>('all')
  const [tag, setTag] = useState<string | null>(null)
  const [sort, setSort] = useState<SortKey | 'order'>('order')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [renameTitle, setRenameTitle] = useState(false)
  const [confirm, setConfirm] = useState<{ songs: Song[]; withFiles: boolean } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [lastChecked, setLastChecked] = useState<number | null>(null)
  const [versionChoice, setVersionChoice] = useState<Record<string, string>>({})
  const [batchPlaylist, setBatchPlaylist] = useState('')
  const [newPlaylist, setNewPlaylist] = useState<string | null>(null)
  const [renamingPlaylist, setRenamingPlaylist] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  const playlist = playlists.find((item) => item.id === list)
  const builtIn = useMemo(() => new Set(songs.filter(isBuiltIn).map((song) => song.id)), [songs, isBuiltIn])
  const kindOf = (song: Song) => sourceKind(song, builtIn)
  const tags = useMemo(() => allTags(songs), [songs])
  const recentIds = useMemo(() => Array.from(new Set([progress.lastSongId, ...recentSongIds(sessions, 20)].filter((id): id is string => Boolean(id)))), [sessions, progress.lastSongId])

  const base = useMemo(() => {
    if (playlist) return playlist.songIds.map((id) => findSong(id)).filter((song): song is Song => Boolean(song))
    if (list === 'favorites') return songs.filter((song) => favorites.includes(song.id))
    if (list === 'recent') return recentIds.map((id) => findSong(id)).filter((song): song is Song => Boolean(song))
    return songs
  }, [playlist, list, songs, favorites, recentIds, findSong])

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: base.length }
    base.forEach((song) => { const kind = kindOf(song); result[kind] = (result[kind] ?? 0) + 1 })
    return result
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, builtIn])
  // a source filter whose songs are gone (e.g. deleted) would otherwise hide every row with no tab left to click
  const source: SourceKind | 'all' = sourceChoice !== 'all' && !counts[sourceChoice] ? 'all' : sourceChoice
  const effectiveSort: SortKey | 'order' = sort === 'order' && !playlist && list !== 'recent' ? 'order' : sort
  const filtered = useMemo(() => {
    const matching = base.filter((song) => matchesQuery(song, query, m) && (source === 'all' || kindOf(song) === source) && (!tag || song.tags?.includes(tag)))
    return effectiveSort === 'order' ? matching : sortSongs(matching, effectiveSort, sessions, m)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, query, source, tag, effectiveSort, sessions, builtIn, m])
  const filtersActive = Boolean(query.trim()) || source !== 'all' || Boolean(tag)
  const clearFilters = () => { setQuery(''); setSource('all'); setTag(null) }
  const reorderable = Boolean(playlist) && effectiveSort === 'order' && !query && source === 'all' && !tag
  // versions of one song share a row (not inside playlists, where each entry is its own item)
  const grouping = settings.groupVersions && !playlist
  const rows = useMemo(() => (grouping ? groupVersions(filtered) : filtered.map((song) => ({ key: song.id, members: [song] }))), [filtered, grouping])
  const activeOf = (row: { key: string; members: Song[] }) => {
    const chosen = row.members.find((member) => member.id === versionChoice[row.key])
    if (chosen) return chosen
    // default: the version practised last, else the first
    const recent = recentIds.find((id) => row.members.some((member) => member.id === id))
    return row.members.find((member) => member.id === recent) ?? row.members[0]
  }
  const visibleSongs = rows.map(activeOf)
  const selectedSongs = visibleSongs.filter((song) => selected.has(song.id))
  const toggleSelect = (index: number, shift: boolean) => {
    const song = visibleSongs[index]
    setSelected((current) => {
      const next = new Set(current)
      const on = !current.has(song.id)
      const [from, to] = shift && lastChecked !== null ? [Math.min(lastChecked, index), Math.max(lastChecked, index)] : [index, index]
      visibleSongs.slice(from, to + 1).forEach((item) => { if (on) next.add(item.id); else next.delete(item.id) })
      return next
    })
    setLastChecked(index)
  }
  const allSelected = visibleSongs.length > 0 && visibleSongs.every((song) => selected.has(song.id))
  const progressOf = (song: Song) => {
    const total = Math.max(1, barCount(stepBeats(song.steps), song.meter ?? 4, scoreEnd(scoreOf(song))))
    return { mastered: Math.min(total, masteredBars(sessions, song.id).size), total }
  }

  const drawerSong = findSong(drawerId)
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: key === 'song' })
  }
  const openDrawer = (song: Song, rename = false) => { setRenameTitle(rename); setMenuFor(null); setParam('song', song.id) }
  const closeDrawer = () => setParam('song', null)
  const practice = (song: Song) => navigate(practicePath(song.id, playlist ? { playlist: playlist.id } : undefined))

  useEffect(() => {
    if (!menuFor) return
    const close = (event: PointerEvent) => { if (!(event.target as HTMLElement).closest('.row-menu, .row-menu-button')) setMenuFor(null) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuFor(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', onKey) }
  }, [menuFor])

  const duplicate = async (song: Song) => {
    setMenuFor(null)
    const copy = duplicateSong(song, `copy-${crypto.randomUUID()}`, songs.map((item) => item.title))
    try {
      await saveSong(copy)
      notify({ message: tx((m) => m.library.duplicated(songTitle(m, copy))), detail: tx((m) => m.common.storedIn(storageLabel(libraryStorage, m))), actions: [{ label: tx((m) => m.library.open), onClick: () => openDrawer(copy) }] })
    } catch (error) {
      notify({ tone: 'error', message: tx((m) => m.library.duplicateFailed), detail: errorDetail(error) })
    }
  }

  const askDelete = (song: Song) => { setMenuFor(null); setConfirm({ songs: [song], withFiles: false }) }
  const confirmDelete = () => {
    if (!confirm) return
    const { songs: doomed, withFiles } = confirm
    setConfirm(null)
    if (doomed.some((song) => song.id === drawerId)) closeDrawer()
    const undo = deleteSongs(doomed, withFiles)
    setSelected(new Set())
    notify({
      message: tx((m) => (doomed.length === 1 ? m.library.deleted(songTitle(m, doomed[0])) : m.library.deletedMany(doomed.length))),
      detail: tx((m) => (withFiles ? m.library.filesTrashed : m.library.filesKept)),
      tone: 'info',
      duration: UNDO_DELETE_MS,
      actions: [{ label: tx((m) => m.common.undo), onClick: () => { undo(); notify({ message: tx((m) => (doomed.length === 1 ? m.library.restored(songTitle(m, doomed[0])) : m.library.restoredMany(doomed.length))), tone: 'info' }) } }],
    })
  }
  const batchAddToPlaylist = (playlistId: string) => {
    if (!playlistId) return
    if (playlistId === '__new') {
      const id = crypto.randomUUID()
      const name = uniqueName(playlists, NEW_PLAYLIST)
      setPlaylists((current) => addToPlaylist(createPlaylist(current, name, id), id, selectedSongs.map((song) => song.id)))
      notify({ message: tx((m) => m.library.playlistCreatedWith(playlistName(m, name), selectedSongs.length)), tone: 'info', actions: [{ label: tx((m) => m.library.takeALook), onClick: () => setParam('list', id) }] })
    } else {
      setPlaylists((current) => addToPlaylist(current, playlistId, selectedSongs.map((song) => song.id)))
      const name = playlists.find((item) => item.id === playlistId)?.name ?? ''
      notify({ message: tx((m) => m.library.addedMany(selectedSongs.length, playlistName(m, name))), tone: 'info' })
    }
    setBatchPlaylist('')
  }
  const batchFavorite = (on: boolean) => {
    selectedSongs.forEach((song) => { if (favorites.includes(song.id) !== on) toggleFavorite(song.id) })
  }

  const addSongToPlaylist = (song: Song, playlistId: string) => {
    setMenuFor(null)
    setPlaylists((current) => addToPlaylist(current, playlistId, [song.id]))
    const name = playlists.find((item) => item.id === playlistId)?.name ?? ''
    notify({ message: tx((m) => m.library.addedToPlaylist(playlistName(m, name))), tone: 'info' })
  }
  const createAndAdd = (song: Song) => {
    const id = crypto.randomUUID()
    const name = uniqueName(playlists, NEW_PLAYLIST)
    setMenuFor(null)
    setPlaylists((current) => addToPlaylist(createPlaylist(current, name, id), id, [song.id]))
    notify({ message: tx((m) => m.library.playlistCreatedAdded(playlistName(m, name))), tone: 'info', actions: [{ label: tx((m) => m.library.takeALook), onClick: () => setParam('list', id) }] })
  }
  const submitNewPlaylist = () => {
    if (newPlaylist === null) return
    const id = crypto.randomUUID()
    setPlaylists((current) => createPlaylist(current, newPlaylist || uniqueName(current, NEW_PLAYLIST), id))
    setNewPlaylist(null)
    setParam('list', id)
  }
  const removePlaylist = () => {
    if (!playlist) return
    const snapshot = playlists
    setPlaylists((current) => deletePlaylist(current, playlist.id))
    setParam('list', null)
    notify({ message: tx((m) => m.library.playlistDeleted(playlistName(m, playlist.name))), detail: tx((m) => m.library.playlistDeletedHint), tone: 'info', duration: UNDO_DELETE_MS, actions: [{ label: tx((m) => m.common.undo), onClick: () => setPlaylists(() => snapshot) }] })
  }
  const move = (from: number, to: number) => { if (playlist) setPlaylists((current) => moveInPlaylist(current, playlist.id, from, to)) }
  const onDrop = (event: DragEvent, to: number) => {
    event.preventDefault()
    if (dragIndex !== null) move(dragIndex, to)
    setDragIndex(null)
  }

  /** the name being edited: default names are shown translated until they are changed */
  const shownPlaylist = (name: string) => (name === playlist?.name ? playlistName(m, name) : name)
  const listTitle = playlist ? playlistName(m, playlist.name) : list === 'favorites' ? m.library.favorites : list === 'recent' ? m.library.recent : m.library.all

  return (
    <div className="library-page page-enter">
      <header className="page-title-row">
        <div>
          <h1>{m.library.title}</h1>
          <div className="page-subtitle">
            <StorageChip />
            {libraryError && !libraryFailed && <span className="form-error" role="alert">{show(m, libraryError)}</span>}
          </div>
        </div>
        <button className="primary-button" onClick={() => navigate('/import')}><Import size={17} />{m.library.importSong}</button>
      </header>

      {libraryFailed && (
        <div className="library-alert" role="alert">
          <span><strong>{m.library.hiddenTitle}</strong>{show(m, libraryError)}</span>
          <button className="secondary-button" onClick={reloadLibrary}><RotateCw size={14} />{m.library.reload}</button>
        </div>
      )}

      <div className="library-layout">
        <nav className="collection-nav" aria-label={m.library.groups}>
          <button className={list === 'all' ? 'active' : ''} onClick={() => setParam('list', null)}><Music2 size={16} />{m.library.all}<span>{songs.length}</span></button>
          <button className={list === 'favorites' ? 'active' : ''} onClick={() => setParam('list', 'favorites')}><Star size={16} />{m.library.favorites}<span>{favorites.filter((id) => findSong(id)).length}</span></button>
          <button className={list === 'recent' ? 'active' : ''} onClick={() => setParam('list', 'recent')}><Clock3 size={16} />{m.library.recent}<span>{recentIds.filter((id) => findSong(id)).length}</span></button>
          <p className="collection-label">{m.library.playlists}</p>
          {playlists.map((item) => (
            <button key={item.id} className={list === item.id ? 'active' : ''} onClick={() => setParam('list', item.id)}><ListMusic size={16} /><span className="collection-name">{playlistName(m, item.name)}</span><span>{item.songIds.filter((id) => findSong(id)).length}</span></button>
          ))}
          {newPlaylist === null
            ? <button className="collection-new" onClick={() => setNewPlaylist('')}><Plus size={16} />{m.library.newPlaylist}</button>
            : (
              <form className="collection-form" onSubmit={(event) => { event.preventDefault(); submitNewPlaylist() }}>
                <input autoFocus value={newPlaylist} placeholder={m.library.newPlaylistPlaceholder} aria-label={m.library.newPlaylistName} onChange={(event) => setNewPlaylist(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setNewPlaylist(null) }} />
                <button className="icon-button" type="submit" aria-label={m.library.createPlaylist}><Plus size={15} /></button>
              </form>
            )}
        </nav>

        <section className="library-main">
          <div className="list-heading">
            {playlist && renamingPlaylist !== null ? (
              <form onSubmit={(event) => { event.preventDefault(); setPlaylists((current) => renamePlaylist(current, playlist.id, renamingPlaylist)); setRenamingPlaylist(null) }}>
                <input autoFocus className="playlist-title-input" value={shownPlaylist(renamingPlaylist)} aria-label={m.library.playlistName} onChange={(event) => setRenamingPlaylist(storedText(event.target.value, playlist.name, shownPlaylist))} onBlur={() => { setPlaylists((current) => renamePlaylist(current, playlist.id, renamingPlaylist)); setRenamingPlaylist(null) }} onKeyDown={(event) => { if (event.key === 'Escape') setRenamingPlaylist(null) }} />
              </form>
            ) : <h2>{listTitle}</h2>}
            {playlist && (
              <div className="list-actions">
                <button className="primary-button" disabled={!filtered.length} onClick={() => filtered[0] && navigate(practicePath(filtered[0].id, { playlist: playlist.id }))}><Play size={15} fill="currentColor" />{m.library.practiceInOrder}</button>
                <button className="secondary-button" disabled={!filtered.length} onClick={() => filtered[0] && navigate(practicePath(filtered[0].id, { playlist: playlist.id, autoplay: 'listen' }))}><Headphones size={15} />{m.library.listenThrough}</button>
                <button className="icon-button" onClick={() => setRenamingPlaylist(playlist.name)} aria-label={m.library.renamePlaylist} title={m.library.renamePlaylist}><Pencil size={15} /></button>
                <button className="icon-button" onClick={removePlaylist} aria-label={m.library.deletePlaylist} title={m.library.deletePlaylist}><Trash2 size={15} /></button>
              </div>
            )}
          </div>

          <div className="library-tools">
            <label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={m.library.searchPlaceholder} aria-label={m.library.search} /></label>
            <Select className="sort-field" label={m.library.sort} value={effectiveSort} onChange={(event) => setSort(event.target.value as SortKey | 'order')}>
              {(playlist || list === 'recent') ? <option value="order">{playlist ? m.library.sortPlaylist : m.library.sortRecent}</option> : <option value="order">{m.library.sortLibrary}</option>}
              {SORT_KEYS.map((key) => <option key={key} value={key}>{m.library.sortBy[key]}</option>)}
            </Select>
          </div>
          <div className="filter-row">
            <Segmented<SourceKind | 'all'> label={m.library.sourceFilter} size="sm" className="filter-tabs" value={source} onChange={setSource}
              options={[{ value: 'all', label: <>{m.library.allSources} <span>{counts.all}</span></> }, ...SOURCE_ORDER.filter((kind) => counts[kind]).map((kind) => ({ value: kind, label: <>{m.sources[kind]} <span>{counts[kind]}</span></> }))]} />
            {tags.length > 0 && (
              <div className="tag-chips" aria-label={m.library.tagFilter}>
                {tags.map((item) => <button key={item} className={`tag-chip ${tag === item ? 'active' : ''}`} aria-pressed={tag === item} onClick={() => setTag(tag === item ? null : item)}>#{tagText(m, item)}</button>)}
              </div>
            )}
            {filtersActive && (
              <span className="active-filters" aria-live="polite">
                {m.library.showing(filtered.length, base.length)}
                <button className="text-button" onClick={clearFilters}><X size={13} />{m.library.clearFilters}</button>
              </span>
            )}
          </div>

          {selectedSongs.length > 0 && (
            <div className="batch-bar" role="toolbar" aria-label={m.library.batch}>
              <strong>{m.library.selected(selectedSongs.length)}</strong>
              <Select label={m.library.addToPlaylist} hideLabel value={batchPlaylist} onChange={(event) => batchAddToPlaylist(event.target.value)}>
                <option value="">{m.library.addToPlaylistOption}</option>
                {playlists.map((item) => <option key={item.id} value={item.id}>{playlistName(m, item.name)}</option>)}
                <option value="__new">{m.library.newPlaylistOption}</option>
              </Select>
              <button className="secondary-button" onClick={() => batchFavorite(true)}><Star size={14} />{m.common.favorite}</button>
              <button className="secondary-button" onClick={() => batchFavorite(false)}>{m.common.unfavorite}</button>
              {playlist && <button className="secondary-button" onClick={() => { selectedSongs.forEach((song) => setPlaylists((current) => removeFromPlaylist(current, playlist.id, song.id))); setSelected(new Set()) }}><X size={14} />{m.library.removeFromPlaylist}</button>}
              <button className="secondary-button danger-text" disabled={!selectedSongs.some((song) => !isBuiltIn(song))} onClick={() => setConfirm({ songs: selectedSongs.filter((song) => !isBuiltIn(song)), withFiles: false })}><Trash2 size={14} />{m.common.delete}</button>
              <button className="text-button" onClick={() => setSelected(new Set())}>{m.library.clearSelection}</button>
            </div>
          )}
          <table className={`song-table density-${settings.density}`}>
            <caption className="visually-hidden">{m.library.caption(listTitle)}</caption>
            <thead>
              <tr><th scope="col" className="select-cell"><input type="checkbox" checked={allSelected} aria-label={m.library.selectAll} onChange={() => setSelected(allSelected ? new Set() : new Set(visibleSongs.map((song) => song.id)))} /></th><th scope="col"><span className="visually-hidden">{m.library.favorites}</span></th><th scope="col">{m.library.columns.song}</th><th scope="col">{m.library.columns.key}</th><th scope="col">{m.library.columns.practice}</th><th scope="col">{m.library.columns.source}</th><th scope="col"><span className="visually-hidden">{m.library.columns.actions}</span></th></tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const song = activeOf(row)
                const stats = songStats(sessions, song.id)
                const progress = progressOf(song)
                const favorite = favorites.includes(song.id)
                const kind = kindOf(song)
                const builtin = isBuiltIn(song)
                const title = songTitle(m, song)
                return (
                  <tr
                    key={row.key}
                    className={`song-row ${drawerId === song.id ? 'selected' : ''} ${selected.has(song.id) ? 'checked' : ''} ${dragIndex === index ? 'dragging' : ''}`}
                    tabIndex={0}
                    aria-label={m.library.row(title, songArtist(m, song))}
                    onClick={(event) => { if (!(event.target as HTMLElement).closest('button, a, input')) openDrawer(song) }}
                    onDoubleClick={(event) => { if (!(event.target as HTMLElement).closest('button, a, input')) practice(song) }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter') { event.preventDefault(); practice(song) }
                      else if (event.key === ' ') { event.preventDefault(); openDrawer(song) }
                    }}
                    draggable={reorderable}
                    onDragStart={() => setDragIndex(index)}
                    onDragOver={(event) => { if (reorderable) event.preventDefault() }}
                    onDrop={(event) => onDrop(event, index)}
                    onDragEnd={() => setDragIndex(null)}
                  >
                    <td className="select-cell"><input type="checkbox" checked={selected.has(song.id)} aria-label={m.library.select(title)} onChange={() => undefined} onClick={(event) => toggleSelect(index, event.shiftKey)} /></td>
                    <td className="star-cell">
                      {reorderable && <GripVertical size={14} className="drag-grip" aria-hidden="true" />}
                      <button className={`star-button ${favorite ? 'on' : ''}`} onClick={() => toggleFavorite(song.id)} aria-pressed={favorite} aria-label={favorite ? m.library.unfavoriteSong(title) : m.library.favoriteSong(title)}><Star size={16} fill={favorite ? 'currentColor' : 'none'} /></button>
                    </td>
                    <td className="song-title-cell">
                      <SongCover song={song} kind={kind} size={settings.density === 'compact' ? 32 : 40} />
                      <span>
                        <strong>{title}</strong>
                        <small>{songArtist(m, song)}</small>
                        {row.members.length > 1 && (
                          <span className="version-chips" role="radiogroup" aria-label={m.library.versions}>
                            {row.members.map((member) => (
                              <button key={member.id} role="radio" aria-checked={member.id === song.id} className={member.id === song.id ? 'active' : ''}
                                onClick={() => setVersionChoice((current) => ({ ...current, [row.key]: member.id }))}>{versionLabel(member, row.members, kindOf, m)}</button>
                            ))}
                          </span>
                        )}
                        <span className="row-meta">
                          <em className="mobile-only">{m.sources[kind]}</em>
                          {song.difficulty ? <em>{'★'.repeat(song.difficulty)}</em> : null}
                          {song.tags?.map((item) => <em key={item}>#{tagText(m, item)}</em>)}
                        </span>
                      </span>
                    </td>
                    <td><strong>{keyText(m, song.key)}</strong><small>{song.meter ?? 4}/4 · {song.bpm} BPM</small></td>
                    <td className="progress-cell">
                      {stats.count ? <><strong>{m.library.best(formatAccuracy(stats.best))}</strong><small>{m.library.runs(relativeTime(stats.last!.startedAt, undefined, m), stats.count)}</small></> : <><strong className="muted">{m.library.notPracticed}</strong><small>{m.common.bars(progress.total)}</small></>}
                      <span className="mastery" role="meter" aria-label={m.library.mastered} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.mastered} title={m.library.masteredTitle(progress.mastered, progress.total)}><i style={{ width: `${(progress.mastered / progress.total) * 100}%` }} /></span>
                    </td>
                    <td className="source-label">{m.sources[kind]}</td>
                    <td className="row-actions">
                      <button className="icon-button" onClick={() => preview.toggle(song)} aria-label={preview.playingId === song.id ? m.library.stopPreview : m.library.previewSong(title)} title={m.library.previewTitle}>
                        {preview.playingId === song.id ? <Square size={13} fill="currentColor" /> : <Headphones size={15} />}
                      </button>
                      <button className="icon-button" onClick={() => practice(song)} aria-label={m.library.practiceSong(title)} title={m.library.startPractice}><Play size={15} fill="currentColor" /></button>
                      <button className="icon-button row-menu-button" onClick={() => setMenuFor(menuFor === song.id ? null : song.id)} aria-haspopup="menu" aria-expanded={menuFor === song.id} aria-label={m.library.moreActions(title)}><MoreHorizontal size={16} /></button>
                      {menuFor === song.id && (
                        <div className="row-menu" role="menu">
                          <button role="menuitem" onClick={() => openDrawer(song)}><Pencil size={14} />{m.library.details}</button>
                          {!builtin && <button role="menuitem" onClick={() => openDrawer(song, true)}><Pencil size={14} />{m.library.rename}</button>}
                          <button role="menuitem" onClick={() => void duplicate(song)}><Copy size={14} />{m.library.duplicate}</button>
                          <p className="menu-label">{m.library.addToPlaylist}</p>
                          {playlists.map((item) => (
                            <button role="menuitem" key={item.id} disabled={item.songIds.includes(song.id)} onClick={() => addSongToPlaylist(song, item.id)}><ListMusic size={14} />{playlistName(m, item.name)}{item.songIds.includes(song.id) ? ' ✓' : ''}</button>
                          ))}
                          <button role="menuitem" onClick={() => createAndAdd(song)}><Plus size={14} />{m.library.newPlaylistAndAdd}</button>
                          {playlist && <>
                            <p className="menu-label">{m.library.thisPlaylist}</p>
                            <button role="menuitem" disabled={!reorderable || index === 0} onClick={() => { move(index, index - 1); setMenuFor(null) }}><ArrowUp size={14} />{m.library.moveUp}</button>
                            <button role="menuitem" disabled={!reorderable || index === filtered.length - 1} onClick={() => { move(index, index + 1); setMenuFor(null) }}><ArrowDown size={14} />{m.library.moveDown}</button>
                            <button role="menuitem" onClick={() => { setPlaylists((current) => removeFromPlaylist(current, playlist.id, song.id)); setMenuFor(null) }}><X size={14} />{m.library.removeFromPlaylist}</button>
                          </>}
                          {!builtin && <button role="menuitem" className="danger" onClick={() => askDelete(song)}><Trash2 size={14} />{m.library.deleteOption}</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="empty-state">
              <Music2 size={30} />
              {playlist && !base.length ? <><h2>{m.library.emptyPlaylist}</h2><p>{m.library.emptyPlaylistHint}</p></>
                : list === 'favorites' && !base.length ? <><h2>{m.library.emptyFavorites}</h2><p>{m.library.emptyFavoritesHint}</p></>
                  : list === 'recent' && !base.length ? <><h2>{m.library.emptyRecent}</h2><p>{m.library.emptyRecentHint}</p></>
                    : <><h2>{m.library.noMatch}</h2><p>{m.library.noMatchHint}</p></>}
              {filtersActive && <button className="secondary-button" onClick={clearFilters}><X size={14} />{m.library.clearFilters}</button>}
              {list !== 'all' && <button className="text-button" onClick={() => setParam('list', null)}>{m.library.viewAll}</button>}
            </div>
          )}
        </section>
      </div>

      {drawerSong && (
        <SongDrawer
          key={drawerSong.id}
          song={drawerSong}
          focusTitle={renameTitle}
          onClose={closeDrawer}
          onPractice={practice}
          onDuplicate={(song) => void duplicate(song)}
          onDelete={askDelete}
        />
      )}

      {confirm && createPortal(
        <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setConfirm(null) }}>
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onKeyDown={(event) => { if (event.key === 'Escape') setConfirm(null) }}>
            <h2 id="confirm-title">{confirm.songs.length === 1 ? m.library.confirmDelete(songTitle(m, confirm.songs[0])) : m.library.confirmDeleteMany(confirm.songs.length)}</h2>
            <p>{m.library.confirmBody}</p>
            {confirm.songs.some((song) => attachedFolder(song)) ? (
              <label className="check-row">
                <input type="checkbox" checked={confirm.withFiles} onChange={(event) => setConfirm({ ...confirm, withFiles: event.target.checked })} />
                {m.library.alsoFiles}
                <small>{m.library.alsoFilesHint(confirm.songs.map(attachedFolder).filter((folder): folder is string => Boolean(folder)).map(m.common.quote).join(m.common.separator))}</small>
              </label>
            ) : <p className="drawer-muted">{m.library.noFiles(confirm.songs.length)}</p>}
            <div className="confirm-actions">
              <button className="secondary-button" autoFocus onClick={() => setConfirm(null)}>{m.common.cancel}</button>
              <button className="primary-button danger" onClick={confirmDelete}><Trash2 size={15} />{m.common.delete}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
