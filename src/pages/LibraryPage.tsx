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
import { useSettings } from '../hooks/useSettings'
import { barCount } from '../lib/loop'
import { scoreEnd, scoreOf, stepBeats } from '../lib/score'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { SongDrawer } from '../components/SongDrawer'
import { useToast } from '../hooks/useToast'
import { UNDO_DELETE_MS, useStudio } from '../context/StudioContext'
import { usePreview } from '../hooks/usePreview'
import { storageLabel } from '../lib/library'
import { allTags, groupVersions, matchesQuery, sortLabels, sortSongs, sourceKind, sourceLabels, versionLabel, type SortKey, type SourceKind } from '../lib/libraryQuery'
import { addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, removeFromPlaylist, renamePlaylist, uniqueName } from '../lib/playlists'
import { practicePath } from '../lib/progress'
import { formatAccuracy, masteredBars, recentSongIds, relativeTime, songStats } from '../lib/sessions'
import { attachedFolder, duplicateSong } from '../lib/songMeta'
import type { Song } from '../types'

type ListKey = 'all' | 'favorites' | 'recent' | string
const SOURCE_ORDER: SourceKind[] = ['builtin', 'midi', 'audio', 'piano', 'simple']

export function LibraryPage() {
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
    const matching = base.filter((song) => matchesQuery(song, query) && (source === 'all' || kindOf(song) === source) && (!tag || song.tags?.includes(tag)))
    return effectiveSort === 'order' ? matching : sortSongs(matching, effectiveSort, sessions)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, query, source, tag, effectiveSort, sessions, builtIn])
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
      notify({ message: `已复制为「${copy.title}」`, detail: `存在 ${storageLabel(libraryStorage)}`, actions: [{ label: '打开', onClick: () => openDrawer(copy) }] })
    } catch (error) {
      notify({ tone: 'error', message: '复制失败', detail: error instanceof Error ? error.message : undefined })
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
    const name = doomed.length === 1 ? `「${doomed[0].title}」` : `${doomed.length} 首曲目`
    notify({
      message: `已删除${name}`,
      detail: withFiles ? '附带文件会移到曲库的 .trash 文件夹' : '附带文件保留在曲库文件夹',
      tone: 'info',
      duration: UNDO_DELETE_MS,
      actions: [{ label: '撤销', onClick: () => { undo(); notify({ message: `已恢复${name}`, tone: 'info' }) } }],
    })
  }
  const batchAddToPlaylist = (playlistId: string) => {
    if (!playlistId) return
    if (playlistId === '__new') {
      const id = crypto.randomUUID()
      const name = uniqueName(playlists, '新歌单')
      setPlaylists((current) => addToPlaylist(createPlaylist(current, name, id), id, selectedSongs.map((song) => song.id)))
      notify({ message: `已新建歌单「${name}」并加入 ${selectedSongs.length} 首`, tone: 'info', actions: [{ label: '去看看', onClick: () => setParam('list', id) }] })
    } else {
      setPlaylists((current) => addToPlaylist(current, playlistId, selectedSongs.map((song) => song.id)))
      notify({ message: `已把 ${selectedSongs.length} 首加入「${playlists.find((item) => item.id === playlistId)?.name}」`, tone: 'info' })
    }
    setBatchPlaylist('')
  }
  const batchFavorite = (on: boolean) => {
    selectedSongs.forEach((song) => { if (favorites.includes(song.id) !== on) toggleFavorite(song.id) })
  }

  const addSongToPlaylist = (song: Song, playlistId: string) => {
    setMenuFor(null)
    setPlaylists((current) => addToPlaylist(current, playlistId, [song.id]))
    const name = playlists.find((item) => item.id === playlistId)?.name
    notify({ message: `已加入歌单「${name}」`, tone: 'info' })
  }
  const createAndAdd = (song: Song) => {
    const id = crypto.randomUUID()
    const name = uniqueName(playlists, '新歌单')
    setMenuFor(null)
    setPlaylists((current) => addToPlaylist(createPlaylist(current, name, id), id, [song.id]))
    notify({ message: `已新建歌单「${name}」并加入`, tone: 'info', actions: [{ label: '去看看', onClick: () => setParam('list', id) }] })
  }
  const submitNewPlaylist = () => {
    if (newPlaylist === null) return
    const id = crypto.randomUUID()
    setPlaylists((current) => createPlaylist(current, newPlaylist || uniqueName(current, '新歌单'), id))
    setNewPlaylist(null)
    setParam('list', id)
  }
  const removePlaylist = () => {
    if (!playlist) return
    const snapshot = playlists
    setPlaylists((current) => deletePlaylist(current, playlist.id))
    setParam('list', null)
    notify({ message: `已删除歌单「${playlist.name}」`, detail: '曲目本身还在曲库里', tone: 'info', duration: UNDO_DELETE_MS, actions: [{ label: '撤销', onClick: () => setPlaylists(() => snapshot) }] })
  }
  const move = (from: number, to: number) => { if (playlist) setPlaylists((current) => moveInPlaylist(current, playlist.id, from, to)) }
  const onDrop = (event: DragEvent, to: number) => {
    event.preventDefault()
    if (dragIndex !== null) move(dragIndex, to)
    setDragIndex(null)
  }

  const listTitle = playlist ? playlist.name : list === 'favorites' ? '收藏' : list === 'recent' ? '最近练习' : '全部曲目'

  return (
    <div className="library-page page-enter">
      <header className="page-title-row">
        <div>
          <h1>曲库</h1>
          <div className="page-subtitle">
            <StorageChip />
            {libraryError && !libraryFailed && <span className="form-error" role="alert">{libraryError}</span>}
          </div>
        </div>
        <button className="primary-button" onClick={() => navigate('/import')}><Import size={17} />导入曲子</button>
      </header>

      {libraryFailed && (
        <div className="library-alert" role="alert">
          <span><strong>导入的曲目暂时没显示</strong>{libraryError}</span>
          <button className="secondary-button" onClick={reloadLibrary}><RotateCw size={14} />重新读取曲库</button>
        </div>
      )}

      <div className="library-layout">
        <nav className="collection-nav" aria-label="曲目分组">
          <button className={list === 'all' ? 'active' : ''} onClick={() => setParam('list', null)}><Music2 size={16} />全部曲目<span>{songs.length}</span></button>
          <button className={list === 'favorites' ? 'active' : ''} onClick={() => setParam('list', 'favorites')}><Star size={16} />收藏<span>{favorites.filter((id) => findSong(id)).length}</span></button>
          <button className={list === 'recent' ? 'active' : ''} onClick={() => setParam('list', 'recent')}><Clock3 size={16} />最近练习<span>{recentIds.filter((id) => findSong(id)).length}</span></button>
          <p className="collection-label">歌单</p>
          {playlists.map((item) => (
            <button key={item.id} className={list === item.id ? 'active' : ''} onClick={() => setParam('list', item.id)}><ListMusic size={16} /><span className="collection-name">{item.name}</span><span>{item.songIds.filter((id) => findSong(id)).length}</span></button>
          ))}
          {newPlaylist === null
            ? <button className="collection-new" onClick={() => setNewPlaylist('')}><Plus size={16} />新建歌单</button>
            : (
              <form className="collection-form" onSubmit={(event) => { event.preventDefault(); submitNewPlaylist() }}>
                <input autoFocus value={newPlaylist} placeholder="歌单名，如：本周练习" aria-label="新歌单名称" onChange={(event) => setNewPlaylist(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') setNewPlaylist(null) }} />
                <button className="icon-button" type="submit" aria-label="创建歌单"><Plus size={15} /></button>
              </form>
            )}
        </nav>

        <section className="library-main">
          <div className="list-heading">
            {playlist && renamingPlaylist !== null ? (
              <form onSubmit={(event) => { event.preventDefault(); setPlaylists((current) => renamePlaylist(current, playlist.id, renamingPlaylist)); setRenamingPlaylist(null) }}>
                <input autoFocus className="playlist-title-input" value={renamingPlaylist} aria-label="歌单名称" onChange={(event) => setRenamingPlaylist(event.target.value)} onBlur={() => { setPlaylists((current) => renamePlaylist(current, playlist.id, renamingPlaylist)); setRenamingPlaylist(null) }} onKeyDown={(event) => { if (event.key === 'Escape') setRenamingPlaylist(null) }} />
              </form>
            ) : <h2>{listTitle}</h2>}
            {playlist && (
              <div className="list-actions">
                <button className="primary-button" disabled={!filtered.length} onClick={() => filtered[0] && navigate(practicePath(filtered[0].id, { playlist: playlist.id }))}><Play size={15} fill="currentColor" />按顺序练习</button>
                <button className="secondary-button" disabled={!filtered.length} onClick={() => filtered[0] && navigate(practicePath(filtered[0].id, { playlist: playlist.id, autoplay: 'listen' }))}><Headphones size={15} />连续试听</button>
                <button className="icon-button" onClick={() => setRenamingPlaylist(playlist.name)} aria-label="重命名歌单" title="重命名歌单"><Pencil size={15} /></button>
                <button className="icon-button" onClick={removePlaylist} aria-label="删除歌单" title="删除歌单"><Trash2 size={15} /></button>
              </div>
            )}
          </div>

          <div className="library-tools">
            <label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索曲名、艺术家、标签或调性" aria-label="搜索曲库" /></label>
            <Select className="sort-field" label="排序" value={effectiveSort} onChange={(event) => setSort(event.target.value as SortKey | 'order')}>
              {(playlist || list === 'recent') ? <option value="order">{playlist ? '歌单顺序' : '最近练习'}</option> : <option value="order">曲库顺序</option>}
              {(Object.keys(sortLabels) as SortKey[]).map((key) => <option key={key} value={key}>{sortLabels[key]}</option>)}
            </Select>
          </div>
          <div className="filter-row">
            <Segmented<SourceKind | 'all'> label="曲库来源筛选" size="sm" className="filter-tabs" value={source} onChange={setSource}
              options={[{ value: 'all', label: <>全部 <span>{counts.all}</span></> }, ...SOURCE_ORDER.filter((kind) => counts[kind]).map((kind) => ({ value: kind, label: <>{sourceLabels[kind]} <span>{counts[kind]}</span></> }))]} />
            {tags.length > 0 && (
              <div className="tag-chips" aria-label="按标签筛选">
                {tags.map((item) => <button key={item} className={`tag-chip ${tag === item ? 'active' : ''}`} aria-pressed={tag === item} onClick={() => setTag(tag === item ? null : item)}>#{item}</button>)}
              </div>
            )}
            {filtersActive && (
              <span className="active-filters" aria-live="polite">
                显示 {filtered.length} / {base.length} 首
                <button className="text-button" onClick={clearFilters}><X size={13} />清除筛选</button>
              </span>
            )}
          </div>

          {selectedSongs.length > 0 && (
            <div className="batch-bar" role="toolbar" aria-label="批量操作">
              <strong>已选 {selectedSongs.length} 首</strong>
              <Select label="加入歌单" hideLabel value={batchPlaylist} onChange={(event) => batchAddToPlaylist(event.target.value)}>
                <option value="">加入歌单…</option>
                {playlists.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                <option value="__new">＋ 新建歌单</option>
              </Select>
              <button className="secondary-button" onClick={() => batchFavorite(true)}><Star size={14} />收藏</button>
              <button className="secondary-button" onClick={() => batchFavorite(false)}>取消收藏</button>
              {playlist && <button className="secondary-button" onClick={() => { selectedSongs.forEach((song) => setPlaylists((current) => removeFromPlaylist(current, playlist.id, song.id))); setSelected(new Set()) }}><X size={14} />从歌单移除</button>}
              <button className="secondary-button danger-text" disabled={!selectedSongs.some((song) => !isBuiltIn(song))} onClick={() => setConfirm({ songs: selectedSongs.filter((song) => !isBuiltIn(song)), withFiles: false })}><Trash2 size={14} />删除</button>
              <button className="text-button" onClick={() => setSelected(new Set())}>清除选择</button>
            </div>
          )}
          <table className={`song-table density-${settings.density}`}>
            <caption className="visually-hidden">{listTitle}：单击查看详情，双击或回车开始练习</caption>
            <thead>
              <tr><th scope="col" className="select-cell"><input type="checkbox" checked={allSelected} aria-label="全选" onChange={() => setSelected(allSelected ? new Set() : new Set(visibleSongs.map((song) => song.id)))} /></th><th scope="col"><span className="visually-hidden">收藏</span></th><th scope="col">曲目</th><th scope="col">调性 / 速度</th><th scope="col">练习</th><th scope="col">来源</th><th scope="col"><span className="visually-hidden">操作</span></th></tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const song = activeOf(row)
                const stats = songStats(sessions, song.id)
                const progress = progressOf(song)
                const favorite = favorites.includes(song.id)
                const kind = kindOf(song)
                const builtin = isBuiltIn(song)
                return (
                  <tr
                    key={row.key}
                    className={`song-row ${drawerId === song.id ? 'selected' : ''} ${selected.has(song.id) ? 'checked' : ''} ${dragIndex === index ? 'dragging' : ''}`}
                    tabIndex={0}
                    aria-label={`${song.title}，${song.artist}`}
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
                    <td className="select-cell"><input type="checkbox" checked={selected.has(song.id)} aria-label={`选择 ${song.title}`} onChange={() => undefined} onClick={(event) => toggleSelect(index, event.shiftKey)} /></td>
                    <td className="star-cell">
                      {reorderable && <GripVertical size={14} className="drag-grip" aria-hidden="true" />}
                      <button className={`star-button ${favorite ? 'on' : ''}`} onClick={() => toggleFavorite(song.id)} aria-pressed={favorite} aria-label={favorite ? `取消收藏 ${song.title}` : `收藏 ${song.title}`}><Star size={16} fill={favorite ? 'currentColor' : 'none'} /></button>
                    </td>
                    <td className="song-title-cell">
                      <SongCover song={song} kind={kind} size={settings.density === 'compact' ? 32 : 40} />
                      <span>
                        <strong>{song.title}</strong>
                        <small>{song.artist}</small>
                        {row.members.length > 1 && (
                          <span className="version-chips" role="radiogroup" aria-label="版本">
                            {row.members.map((member) => (
                              <button key={member.id} role="radio" aria-checked={member.id === song.id} className={member.id === song.id ? 'active' : ''}
                                onClick={() => setVersionChoice((current) => ({ ...current, [row.key]: member.id }))}>{versionLabel(member, row.members, kindOf)}</button>
                            ))}
                          </span>
                        )}
                        <span className="row-meta">
                          <em className="mobile-only">{sourceLabels[kind]}</em>
                          {song.difficulty ? <em>{'★'.repeat(song.difficulty)}</em> : null}
                          {song.tags?.map((item) => <em key={item}>#{item}</em>)}
                        </span>
                      </span>
                    </td>
                    <td><strong>{song.key}</strong><small>{song.meter ?? 4}/4 · {song.bpm} BPM</small></td>
                    <td className="progress-cell">
                      {stats.count ? <><strong>最好 {formatAccuracy(stats.best)}</strong><small>{relativeTime(stats.last!.startedAt)} · {stats.count} 次</small></> : <><strong className="muted">未练习</strong><small>{progress.total} 小节</small></>}
                      <span className="mastery" role="meter" aria-label="已弹熟小节" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.mastered} title={`无错弹过 ${progress.mastered} / ${progress.total} 小节`}><i style={{ width: `${(progress.mastered / progress.total) * 100}%` }} /></span>
                    </td>
                    <td className="source-label">{sourceLabels[kind]}</td>
                    <td className="row-actions">
                      <button className="icon-button" onClick={() => preview.toggle(song)} aria-label={preview.playingId === song.id ? '停止试听' : `试听 ${song.title} 前 8 小节`} title="试听前 8 小节">
                        {preview.playingId === song.id ? <Square size={13} fill="currentColor" /> : <Headphones size={15} />}
                      </button>
                      <button className="icon-button" onClick={() => practice(song)} aria-label={`练习 ${song.title}`} title="开始练习"><Play size={15} fill="currentColor" /></button>
                      <button className="icon-button row-menu-button" onClick={() => setMenuFor(menuFor === song.id ? null : song.id)} aria-haspopup="menu" aria-expanded={menuFor === song.id} aria-label={`${song.title} 的更多操作`}><MoreHorizontal size={16} /></button>
                      {menuFor === song.id && (
                        <div className="row-menu" role="menu">
                          <button role="menuitem" onClick={() => openDrawer(song)}><Pencil size={14} />详情与编辑</button>
                          {!builtin && <button role="menuitem" onClick={() => openDrawer(song, true)}><Pencil size={14} />重命名</button>}
                          <button role="menuitem" onClick={() => void duplicate(song)}><Copy size={14} />复制一份</button>
                          <p className="menu-label">加入歌单</p>
                          {playlists.map((item) => (
                            <button role="menuitem" key={item.id} disabled={item.songIds.includes(song.id)} onClick={() => addSongToPlaylist(song, item.id)}><ListMusic size={14} />{item.name}{item.songIds.includes(song.id) ? ' ✓' : ''}</button>
                          ))}
                          <button role="menuitem" onClick={() => createAndAdd(song)}><Plus size={14} />新建歌单并加入</button>
                          {playlist && <>
                            <p className="menu-label">本歌单</p>
                            <button role="menuitem" disabled={!reorderable || index === 0} onClick={() => { move(index, index - 1); setMenuFor(null) }}><ArrowUp size={14} />上移</button>
                            <button role="menuitem" disabled={!reorderable || index === filtered.length - 1} onClick={() => { move(index, index + 1); setMenuFor(null) }}><ArrowDown size={14} />下移</button>
                            <button role="menuitem" onClick={() => { setPlaylists((current) => removeFromPlaylist(current, playlist.id, song.id)); setMenuFor(null) }}><X size={14} />从歌单移除</button>
                          </>}
                          {!builtin && <button role="menuitem" className="danger" onClick={() => askDelete(song)}><Trash2 size={14} />删除…</button>}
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
              {playlist && !base.length ? <><h2>这个歌单还是空的</h2><p>在曲目的「⋯」菜单里选择「加入歌单」。</p></>
                : list === 'favorites' && !base.length ? <><h2>还没有收藏</h2><p>点曲目前面的星标收藏。</p></>
                  : list === 'recent' && !base.length ? <><h2>还没有练习记录</h2><p>完成或暂停一次跟弹后会出现在这里。</p></>
                    : <><h2>没有找到这首曲子</h2><p>换一个关键词或筛选，或导入新的曲子。</p></>}
              {filtersActive && <button className="secondary-button" onClick={clearFilters}><X size={14} />清除筛选</button>}
              {list !== 'all' && <button className="text-button" onClick={() => setParam('list', null)}>查看全部曲目</button>}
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
            <h2 id="confirm-title">删除{confirm.songs.length === 1 ? `「${confirm.songs[0].title}」` : ` ${confirm.songs.length} 首曲目`}？</h2>
            <p>曲目会从曲库和所有歌单中移除，练习记录保留。删除后 10 秒内可以撤销。</p>
            {confirm.songs.some((song) => attachedFolder(song)) ? (
              <label className="check-row">
                <input type="checkbox" checked={confirm.withFiles} onChange={(event) => setConfirm({ ...confirm, withFiles: event.target.checked })} />
                同时删除附带的 PDF、MusicXML、MIDI 文件
                <small>{confirm.songs.map(attachedFolder).filter(Boolean).map((folder) => `「${folder}」`).join('、')} 会移到曲库的 .trash 文件夹，不会立即抹掉</small>
              </label>
            ) : <p className="drawer-muted">{confirm.songs.length === 1 ? '这首曲目' : '这些曲目'}没有附带文件。</p>}
            <div className="confirm-actions">
              <button className="secondary-button" autoFocus onClick={() => setConfirm(null)}>取消</button>
              <button className="primary-button danger" onClick={confirmDelete}><Trash2 size={15} />删除</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
