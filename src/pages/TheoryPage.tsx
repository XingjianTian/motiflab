import { useState } from 'react'
import { Play } from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { noteName } from '../types'

const chords = [
  { name: 'C', quality: '大三和弦', notes: [60, 64, 67], numeral: '1 · 3 · 5' },
  { name: 'Am', quality: '小三和弦', notes: [69, 72, 76], numeral: '6 · 1 · 3' },
  { name: 'F', quality: '大三和弦', notes: [65, 69, 72], numeral: '4 · 6 · 1' },
  { name: 'G', quality: '大三和弦', notes: [67, 71, 74], numeral: '5 · 7 · 2' },
]

export function TheoryPage() {
  const [selected, setSelected] = useState(chords[0])
  const { playNote } = useStudio()
  return (
    <div className="theory-page page-enter">
      <header className="page-heading"><p className="eyebrow">能听见的乐理</p><h1>先听见差别，再记住名字。</h1><p>选择一个和弦，听它拆开和同时响起的样子。</p></header>
      <section className="chord-lab">
        <div className="chord-list">{chords.map((chord) => <button className={selected.name === chord.name ? 'active' : ''} key={chord.name} onClick={() => setSelected(chord)}><strong>{chord.name}</strong><small>{chord.quality}</small></button>)}</div>
        <div className="chord-detail">
          <div className="chord-orbit" aria-hidden="true">{selected.notes.map((note, index) => <span key={note} style={{ '--note-index': index } as React.CSSProperties}>{noteName(note)}</span>)}<strong>{selected.name}</strong></div>
          <div><p className="eyebrow">{selected.quality}</p><h2>{selected.notes.map(noteName).join(' · ')}</h2><p>简谱音级 {selected.numeral}</p><button className="primary-button" onClick={() => selected.notes.forEach((note, index) => window.setTimeout(() => playNote(note, 1.1), index * 350))}><Play size={16} />先分解，再合奏</button></div>
        </div>
      </section>
    </div>
  )
}
