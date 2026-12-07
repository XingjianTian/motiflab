import type { PracticeStep } from '../types'

type Props = {
  steps: PracticeStep[]
  currentIndex: number
  onSelect?: (index: number) => void
  compact?: boolean
}

export function ScoreRibbon({ steps, currentIndex, onSelect, compact = false }: Props) {
  return (
    <div className={`score-ribbon ${compact ? 'compact' : ''}`} aria-label="练习曲谱">
      <div className="score-key"><span>1 = C</span><span>4/4</span></div>
      <div className="score-steps">
        {steps.map((step, index) => (
          <button
            type="button"
            key={step.id}
            className={`score-step ${index === currentIndex ? 'current' : ''} ${index < currentIndex ? 'passed' : ''}`}
            onClick={() => onSelect?.(index)}
            aria-label={`第 ${index + 1} 个练习位置，${step.label}`}
          >
            <span className="bar-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="note-head" aria-hidden="true" />
            <strong>{step.numeral}</strong>
            <small>{step.label}</small>
          </button>
        ))}
      </div>
      <div className="playhead" style={{ left: `calc(58px + ${currentIndex} * (100% - 58px) / ${Math.max(steps.length, 1)})` }} />
    </div>
  )
}
