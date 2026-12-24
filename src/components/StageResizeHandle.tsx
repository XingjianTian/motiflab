import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useMessages } from '../i18n'
import { STAGE_DEFAULT, STAGE_MAX, STAGE_MIN } from '../hooks/useStageHeight'

/** Drag (or arrow keys) to make the instrument area taller or shorter. Double-click resets. */
export function StageResizeHandle({ height, onChange }: { height: number; onChange: (height: number) => void }) {
  const m = useMessages()
  const drag = useRef<{ y: number; height: number } | null>(null)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { y: event.clientY, height }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    onChange(drag.current.height + event.clientY - drag.current.y)
  }
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 80 : 20
    const next = {
      ArrowUp: height - step, ArrowDown: height + step, PageUp: height - 80, PageDown: height + 80,
      Home: STAGE_MIN, End: STAGE_MAX, Enter: STAGE_DEFAULT,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(next)
  }

  return (
    <div
      className="stage-resize-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-label={m.stage.resize}
      aria-valuemin={STAGE_MIN}
      aria-valuemax={STAGE_MAX}
      aria-valuenow={height}
      aria-valuetext={m.stage.resizeValue(height)}
      title={m.stage.resizeTitle}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => onChange(STAGE_DEFAULT)}
      onKeyDown={onKeyDown}
    >
      <span aria-hidden="true" />
    </div>
  )
}
