import { useMemo, useState } from 'react'
import { ArrowRight, Import, Music2, Play, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStudio } from '../context/StudioContext'

export function LibraryPage() {
  const { songs, selectSong } = useStudio()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'builtin' | 'custom'>('all')
  const navigate = useNavigate()
  const filtered = useMemo(() => songs.filter((song) => {
    const matchesQuery = `${song.title}${song.artist}`.toLowerCase().includes(query.toLowerCase())
    const matchesFilter = filter === 'all' || (filter === 'builtin' ? song.source === 'builtin' : song.source !== 'builtin')
    return matchesQuery && matchesFilter
  }), [songs, query, filter])

  const practice = (song: (typeof songs)[number]) => { selectSong(song); navigate('/practice') }

  return (
    <div className="library-page page-enter">
      <header className="page-heading library-heading">
        <div><p className="eyebrow">我的曲库</p><h1>每一首，都可以继续生长。</h1></div>
        <button className="primary-button" onClick={() => navigate('/import')}><Import size={17} />导入曲子</button>
      </header>
      <div className="library-tools">
        <label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索歌曲或练习" /></label>
        <div className="filter-tabs" aria-label="曲库来源筛选"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>全部 <span>{songs.length}</span></button><button className={filter === 'builtin' ? 'active' : ''} onClick={() => setFilter('builtin')}>内置课程</button><button className={filter === 'custom' ? 'active' : ''} onClick={() => setFilter('custom')}>我的导入</button></div>
      </div>
      <div className="song-table" role="table" aria-label="我的歌曲">
        <div className="song-table-head" role="row"><span>曲目</span><span>调性 / 速度</span><span>当前练习</span><span>来源</span><span /></div>
        {filtered.map((song, index) => (
          <button className="song-row" role="row" key={song.id} onClick={() => practice(song)}>
            <span className="song-title-cell"><i>{String(index + 1).padStart(2, '0')}</i><span className="song-artwork"><Music2 size={22} /></span><span><strong>{song.title}</strong><small>{song.artist}</small></span></span>
            <span><strong>{song.key}</strong><small>{song.bpm} BPM</small></span>
            <span><strong>{song.level}</strong><small>{song.steps.length} 个练习位置</small></span>
            <span className="source-label">{song.source === 'midi' ? '我的 MIDI' : song.source === 'audio' ? '音频分析' : '内置课程'}</span>
            <span className="row-action"><Play size={16} fill="currentColor" /><ArrowRight size={17} /></span>
          </button>
        ))}
      </div>
      {filtered.length === 0 && <div className="empty-state"><Music2 size={30} /><h2>没有找到这首曲子</h2><p>换一个关键词，或导入新的 MIDI。</p></div>}
    </div>
  )
}
