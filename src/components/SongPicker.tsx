import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Clock3, KeyboardMusic, ListMusic, Music2, Play, Search, Star, X } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { useMessages } from '../i18n'
import { keyText, playlistName, songArtist, songTitle } from '../i18n/display'
import { Rich } from '../i18n/Rich'
import { matchesQuery, sourceKind } from '../lib/libraryQuery'
import { recentSongIds } from '../lib/sessions'
import type { Song } from '../types'

type Item =
  | { kind: 'free'; key: string }
  | { kind: 'song'; key: string; song: Song; playlistId?: string }
  | { kind: 'playlist'; key: string; playlistId: string; name: string; firstSongId: string }

type Props = {
  open: boolean
  currentSongId?: string
  onClose: () => void
  /** Pick a song (optionally as part of a playlist), or null for free play */
  onPick: (songId: string | null, playlistId?: string) => void
}

/** Song switcher of the practice page (⌘K): search, recent, favourites and playlists. */
export function SongPicker(props: Props) {
  // mounted fresh on every open, so the search starts empty
  // portal: the page's entry animation leaves a transform that would trap a fixed overlay
  return props.open ? createPortal(<PickerDialog {...props} />, document.body) : null
}

function PickerDialog({ currentSongId, onClose, onPick }: Props) {
  const m = useMessages()
  const { songs, sessions, progress, favorites, playlists, findSong, isBuiltIn } = useStudio()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const groups = useMemo(() => {
    const result: { title: string; icon: ReactNode; items: Item[] }[] = []
    if (query.trim()) {
      const found = songs.filter((song) => matchesQuery(song, query, m))
      result.push({ title: found.length ? m.picker.found(found.length) : m.picker.none, icon: <Search size={13} />, items: found.map((song) => ({ kind: 'song', key: `q-${song.id}`, song })) })
      return result
    }
    if (currentSongId) result.push({ title: m.picker.noSong, icon: <KeyboardMusic size={13} />, items: [{ kind: 'free', key: 'free' }] })
    const recentIds = Array.from(new Set([progress.lastSongId, ...recentSongIds(sessions, 6)].filter((id): id is string => Boolean(id))))
    const recent = recentIds.map((id) => findSong(id)).filter((song): song is Song => Boolean(song)).slice(0, 5)
    if (recent.length) result.push({ title: m.picker.recent, icon: <Clock3 size={13} />, items: recent.map((song) => ({ kind: 'song', key: `r-${song.id}`, song })) })
    const favored = favorites.map((id) => findSong(id)).filter((song): song is Song => Boolean(song))
    if (favored.length) result.push({ title: m.picker.favorites, icon: <Star size={13} />, items: favored.map((song) => ({ kind: 'song', key: `f-${song.id}`, song })) })
    playlists.forEach((playlist) => {
      const members = playlist.songIds.map((id) => findSong(id)).filter((song): song is Song => Boolean(song))
      if (!members.length) return
      result.push({
        title: playlistName(m, playlist.name),
        icon: <ListMusic size={13} />,
        items: [
          { kind: 'playlist', key: `p-${playlist.id}`, playlistId: playlist.id, name: playlistName(m, playlist.name), firstSongId: members[0].id },
          ...members.map((song): Item => ({ kind: 'song', key: `p-${playlist.id}-${song.id}`, song, playlistId: playlist.id })),
        ],
      })
    })
    result.push({ title: m.picker.all, icon: <Music2 size={13} />, items: songs.map((song) => ({ kind: 'song', key: `a-${song.id}`, song })) })
    return result
  }, [query, songs, sessions, progress.lastSongId, favorites, playlists, findSong, currentSongId, m])

  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-item="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const choose = (item: Item | undefined) => {
    if (!item) return
    if (item.kind === 'free') onPick(null)
    else if (item.kind === 'playlist') onPick(item.firstSongId, item.playlistId)
    else onPick(item.song.id, item.playlistId)
  }

  const offsets = groups.map((_, groupIndex) => groups.slice(0, groupIndex).reduce((sum, group) => sum + group.items.length, 0))
  return (
    <div className="picker-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="song-picker" role="dialog" aria-modal="true" aria-label={m.picker.label}>
        <div className="picker-search">
          <Search size={17} />
          <input
            ref={inputRef}
            value={query}
            placeholder={m.picker.placeholder}
            aria-label={m.picker.search}
            aria-controls="song-picker-list"
            onChange={(event) => { setQuery(event.target.value); setActive(0) }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') { event.preventDefault(); setActive((index) => Math.min(flat.length - 1, index + 1)) }
              else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((index) => Math.max(0, index - 1)) }
              else if (event.key === 'Enter') { event.preventDefault(); choose(flat[active]) }
              else if (event.key === 'Escape') { event.preventDefault(); onClose() }
            }}
          />
          <button className="icon-button" onClick={onClose} aria-label={m.picker.close}><X size={16} /></button>
        </div>
        <div className="picker-list" id="song-picker-list" ref={listRef} role="listbox" aria-label={m.picker.list}>
          {groups.map((group, groupIndex) => (
            <div className="picker-group" key={`${groupIndex}-${group.title}`} role="group" aria-label={group.title}>
              <p className="picker-group-title">{group.icon}{group.title}</p>
              {group.items.map((item, itemIndex) => {
                const index = offsets[groupIndex] + itemIndex
                const selected = index === active
                const common = {
                  'data-item': index,
                  role: 'option' as const,
                  'aria-selected': selected,
                  className: `picker-item ${selected ? 'active' : ''}`,
                  onMouseEnter: () => setActive(index),
                  onClick: () => choose(item),
                }
                if (item.kind === 'free') {
                  return <button key={item.key} {...common}><KeyboardMusic size={16} /><span><strong>{m.common.freePlay}</strong><small>{m.picker.freeHint}</small></span></button>
                }
                if (item.kind === 'playlist') {
                  return <button key={item.key} {...common}><Play size={15} fill="currentColor" /><span><strong>{m.picker.wholePlaylist}</strong><small>{m.picker.fromFirst(item.name)}</small></span></button>
                }
                const { song } = item
                return (
                  <button key={item.key} {...common} aria-current={song.id === currentSongId ? 'true' : undefined}>
                    <Music2 size={16} />
                    <span><strong>{songTitle(m, song)}</strong><small>{songArtist(m, song)} · {keyText(m, song.key)} · {song.bpm} BPM</small></span>
                    <em>{isBuiltIn(song) ? m.sources.builtin : m.sources[sourceKind(song, new Set())]}</em>
                    {song.id === currentSongId && <i>{m.common.current}</i>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <p className="picker-foot"><Rich text={m.picker.foot} /></p>
      </div>
    </div>
  )
}
