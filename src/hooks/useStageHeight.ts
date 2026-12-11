import { useEffect, useState } from 'react'

export const STAGE_MIN = 160
export const STAGE_MAX = 720
export const STAGE_DEFAULT = 280
const STORAGE_KEY = 'motiflab-stage-height'

const clamp = (value: number) => Math.round(Math.min(STAGE_MAX, Math.max(STAGE_MIN, value)))

/** Stored height, or null for "fill the rest of the window" (the default). */
function readStored(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === null || raw === 'auto') return null
    const stored = Number(raw)
    return Number.isFinite(stored) && stored > 0 ? clamp(stored) : null
  } catch {
    return null
  }
}

/**
 * Height of the instrument area. By default it fills what is left of the
 * viewport (`fit`, measured by the page); dragging the handle stores a fixed
 * height, and `reset` goes back to filling.
 */
export function useStageHeight(fit: number | null) {
  const [stored, setStored] = useState(readStored)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, stored === null ? 'auto' : String(stored))
    } catch {
      // storage can be unavailable (private mode, blocked site data); the height still works for this visit
    }
  }, [stored])
  const height = stored ?? clamp(fit ?? STAGE_DEFAULT)
  return {
    height,
    auto: stored === null,
    setHeight: (next: number) => setStored(clamp(next)),
    reset: () => setStored(null),
  }
}
