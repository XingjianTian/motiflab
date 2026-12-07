import { useState } from 'react'
import { Download, Play, Plus, WandSparkles } from 'lucide-react'
import { useStudio } from '../context/StudioContext'

const sections = ['前奏', '主题 A', '主题 B', '收束']
const initialTracks = [
  { name: '旋律', type: '钢琴', cells: [false, true, true, true] },
  { name: '和弦', type: '分解和弦', cells: [true, true, true, true] },
  { name: '鼓组', type: '基础反拍', cells: [false, true, true, false] },
  { name: '铺底', type: '柔和合成器', cells: [true, false, true, true] },
]

export function StudioPage() {
  const [tracks, setTracks] = useState(initialTracks)
  const { selectedSong, playNote } = useStudio()
  const toggle = (track: number, cell: number) => setTracks((current) => current.map((item, index) => index === track ? { ...item, cells: item.cells.map((value, cellIndex) => cellIndex === cell ? !value : value) } : item))

  const exportArrangementSketch = () => {
    const content = ['MOTIFLAB ARRANGEMENT SKETCH', selectedSong.title, ...tracks.map((track) => `${track.name}: ${track.cells.map((cell, index) => cell ? sections[index] : '').filter(Boolean).join(', ')}`)].join('\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${selectedSong.title}-编曲草稿.txt`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="studio-page page-enter">
      <header className="page-heading split-heading">
        <div><p className="eyebrow">创作工作台</p><h1>让同一个动机，有更多可能。</h1></div>
        <div className="heading-actions"><button className="secondary-button" onClick={() => selectedSong.steps[0]?.notes.forEach((note) => playNote(note, 1))}><Play size={16} />试听动机</button><button className="primary-button" onClick={exportArrangementSketch}><Download size={16} />导出草稿</button></div>
      </header>
      <div className="studio-project-line"><span>项目 / {selectedSong.title} · 编配 01</span><span>{selectedSong.key} · {selectedSong.bpm} BPM</span></div>
      <section className="arrangement-grid" aria-label="段落编配">
        <div className="arrangement-header"><span>轨道</span>{sections.map((section, index) => <span key={section}><small>0{index + 1}</small>{section}</span>)}</div>
        {tracks.map((track, trackIndex) => (
          <div className="arrangement-row" key={track.name}>
            <div><strong>{track.name}</strong><small>{track.type}</small></div>
            {track.cells.map((active, cellIndex) => <button key={cellIndex} className={active ? 'active' : ''} onClick={() => toggle(trackIndex, cellIndex)} aria-label={`${track.name}在${sections[cellIndex]}${active ? '播放' : '休止'}`}><span>{active ? track.type : '休止'}</span><i /></button>)}
          </div>
        ))}
      </section>
      <section className="studio-assistant">
        <div><WandSparkles size={25} /><span><strong>从当前练习继续</strong><small>把已经弹熟的和弦改成另一种伴奏织体。</small></span></div>
        <button className="secondary-button" onClick={() => setTracks((current) => [...current, { name: `伴奏 ${current.length - 2}`, type: '分解和弦', cells: [false, false, false, false] }])}><Plus size={16} />添加一条伴奏轨</button>
      </section>
    </div>
  )
}
