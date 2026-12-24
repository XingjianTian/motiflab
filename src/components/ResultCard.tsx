import { useEffect, useRef } from 'react'
import { FastForward, Repeat, RotateCcw, SkipForward, X } from 'lucide-react'
import { useMessages } from '../i18n'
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
  const m = useMessages()
  const againRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { againRef.current?.focus() }, [])
  const improved = result.accuracy !== null && result.previousBest !== null && result.accuracy > result.previousBest
  return (
    <div className="result-layer" onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <section className="result-card" role="dialog" aria-modal="false" aria-labelledby="result-title">
        <header>
          <div>
            <p className="eyebrow">{result.completed ? m.result.completed : m.result.stopped}</p>
            <h2 id="result-title">{m.result.accuracy(formatAccuracy(result.accuracy))}</h2>
            <p className="result-sub">
              {formatDuration(result.durationSec, m)} · {result.bpm} BPM
              {result.previousBest !== null && <> · {improved ? m.result.newRecord : ''}{m.result.previousBest(formatAccuracy(result.previousBest))}</>}
            </p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label={m.result.close}><X size={16} /></button>
        </header>
        <dl className="result-stats">
          <div><dt>{m.result.correct}</dt><dd>{result.hit}</dd></div>
          <div><dt>{m.result.missed}</dt><dd>{result.miss}</dd></div>
          <div><dt>{m.result.wrong}</dt><dd>{result.wrong}</dd></div>
          <div><dt>{m.result.bestStreak}</dt><dd>{result.bestStreak}</dd></div>
          <div><dt>{m.result.offset}</dt><dd>{result.avgOffsetMs === undefined ? '—' : `${result.avgOffsetMs > 0 ? '+' : ''}${result.avgOffsetMs} ms`}</dd></div>
        </dl>
        {result.hardest.length > 0 ? (
          <div className="result-hard">
            <p>{m.result.hardest}</p>
            {result.hardest.map(({ bar, errors }) => (
              <button key={bar} className="secondary-button" onClick={() => onLoopBar(bar)} title={m.result.loopBar(bar + 1)}>
                <Repeat size={14} />{m.result.bar(bar + 1)} <small>{m.result.errors(errors)}</small>
              </button>
            ))}
          </div>
        ) : <p className="result-clean">{m.result.clean}</p>}
        <footer>
          <button className="secondary-button" ref={againRef} onClick={onAgain}><RotateCcw size={15} />{m.result.again}</button>
          <button className="secondary-button" onClick={onFaster}><FastForward size={15} />{m.result.faster}</button>
          {next && <button className="primary-button" onClick={next.onNext}><SkipForward size={15} />{m.result.next(next.title)}</button>}
        </footer>
      </section>
    </div>
  )
}
