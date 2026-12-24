import { useCallback, useEffect, useState } from 'react'
import type { LeadsheetSummary } from '../lib/leadsheet'

export const leadsheetApiUrl = `${import.meta.env.BASE_URL}api/leadsheet/`
const apiUrl = leadsheetApiUrl

/** Names and descriptions are in the interface texts (`variants`). */
export type LeadsheetVariant = 'piano' | 'simple'
export type LeadsheetBridge = { ready: boolean; variants?: Record<LeadsheetVariant, boolean>; items: LeadsheetSummary[] }

/** Status of the local song-to-piano service and the scores it already made. */
export function useLeadsheetBridge() {
  const [bridge, setBridge] = useState<LeadsheetBridge | null>(null)
  const [offline, setOffline] = useState(false)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(apiUrl.slice(0, -1))
      if (!response.ok) throw new Error()
      setBridge(await response.json() as LeadsheetBridge)
      setOffline(false)
    } catch { setOffline(true) }
  }, [])
  useEffect(() => {
    let active = true
    fetch(apiUrl.slice(0, -1)).then(async (response) => {
      if (!response.ok) throw new Error()
      const result = await response.json() as LeadsheetBridge
      if (active) setBridge(result)
    }).catch(() => { if (active) setOffline(true) })
    return () => { active = false }
  }, [])
  // older bridges report only `ready`; they can run the simple lead sheet
  const variantReady = (choice: LeadsheetVariant) => bridge?.variants ? bridge.variants[choice] : bridge?.ready === true && choice === 'simple'
  return { bridge, offline, refresh, variantReady }
}

