import { useEffect, useRef } from 'react'
import { FastForward, Repeat, RotateCcw, SkipForward, X } from 'lucide-react'
import { formatAccuracy, formatDuration } from '../lib/sessions'

export type RunResult = {
  accuracy: number | null
  hit: number
  miss: number
  wrong: number
  durationSec: number
  avgOffsetMs?: number
  bestStreak: number
  completed: boolean
  /** worst bars, 0-based */
  hardest: { bar: number; errors: number }[]
  bpm: number
  /** previous best accuracy of this song, for comparison */
  previousBest: number | null
}

type Props = {
  result: RunResult
  onClose: () => void
  onAgain: () => void
  onFaster: () => void
  onLoopBar: (bar: number) => void
  next?: { title: string; onNext: () => void }
}

/** Shown when a follow-along run ends: how it went and what to do next. */
export function ResultCard({ result, onClose, onAgain, onFaster, onLoopBar, next }: Props) {
  const againRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { againRef.current?.focus() }, [])
  const improved = result.accuracy !== null && result.previousBest !== null && result.accuracy > result.previousBest
  return (
    <div className="result-layer" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <section className="result-card" role="dialog" aria-modal="false" aria-labelledby="result-title">
        <header>
          <div>
            <p className="eyebrow">{result.completed ? '这一遍完成了' : '已停止 · 记录了这一段'}</p>
            <h2 id="result-title">准确率 {formatAccuracy(result.accuracy)}</h2>
            <p className="result-sub">
              {formatDuration(result.durationSec)} · {result.bpm} BPM
              {result.previousBest !== null && <> · {improved ? '新纪录，' : ''}之前最好 {formatAccuracy(result.previousBest)}</>}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭结果"><X size={16} /></button>
        </header>
        <dl className="result-stats">
          <div><dt>弹准</dt><dd>{result.hit}</dd></div>
          <div><dt>漏掉</dt><dd>{result.miss}</dd></div>
          <div><dt>弹错</dt><dd>{result.wrong}</dd></div>
          <div><dt>最长连对</dt><dd>{result.bestStreak}</dd></div>
          <div><dt>平均偏差</dt><dd>{result.avgOffsetMs === undefined ? '—' : `${result.avgOffsetMs > 0 ? '+' : ''}${result.avgOffsetMs} ms`}</dd></div>
        </dl>
        {result.hardest.length > 0 ? (
          <div className="result-hard">
            <p>最难的小节</p>
            {result.hardest.map(({ bar, errors }) => (
              <button key={bar} className="secondary-button" onClick={() => onLoopBar(bar)} title={`循环第 ${bar + 1} 小节`}>
                <Repeat size={14} />第 {bar + 1} 小节 <small>{errors} 处</small>
              </button>
            ))}
          </div>
        ) : <p className="result-clean">没有出错的小节。</p>}
        <footer>
          <button className="secondary-button" ref={againRef} onClick={onAgain}><RotateCcw size={15} />再来一遍</button>
          <button className="secondary-button" onClick={onFaster}><FastForward size={15} />提速 5% 再来</button>
          {next && <button className="primary-button" onClick={next.onNext}><SkipForward size={15} />下一首：{next.title}</button>}
        </footer>
      </section>
    </div>
  )
}
