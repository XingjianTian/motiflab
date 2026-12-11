import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export type SegmentedOption<T extends string | number> = { value: T; label: ReactNode; title?: string; disabled?: boolean }

/** One choice out of a few: a radiogroup with arrow-key navigation (roving tab stop). */
export function Segmented<T extends string | number>({ label, options, value, onChange, size = 'md', className = '', disabled = false }: {
  label: string
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  className?: string
  disabled?: boolean
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const enabled = options.map((option, index) => (option.disabled || disabled ? -1 : index)).filter((index) => index >= 0)
  const move = (event: KeyboardEvent, from: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!step || !enabled.length) return
    event.preventDefault()
    const position = enabled.indexOf(from)
    const next = enabled[(position + step + enabled.length) % enabled.length]
    refs.current[next]?.focus()
    onChange(options[next].value)
  }
  return (
    <div className={`segmented ${size} ${className}`} role="radiogroup" aria-label={label}>
      {options.map((option, index) => {
        const checked = option.value === value
        return (
          <button
            key={String(option.value)}
            ref={(element) => { refs.current[index] = element }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            title={option.title}
            disabled={option.disabled || disabled}
            className={checked ? 'active' : ''}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => move(event, index)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
