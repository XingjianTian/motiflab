import { useCallback, useEffect, useState } from 'react'
import type { LeadsheetSummary } from '../lib/leadsheet'

export const leadsheetApiUrl = `${import.meta.env.BASE_URL}api/leadsheet/`
const apiUrl = leadsheetApiUrl

export type LeadsheetVariant = 'piano' | 'simple'
export type LeadsheetBridge = { ready: boolean; variants?: Record<LeadsheetVariant, boolean>; items: LeadsheetSummary[] }

export const variantInfo: Record<LeadsheetVariant, { name: string; summary: string; progress: string; wait: string; time: string }> = {
  piano: {
    name: '钢琴扒谱',
    summary: '分离人声与伴奏，逐音扒出伴奏的双手弹奏，人声旋律写在右手最上方，并识别和弦。',
    progress: '正在分离人声、逐音扒谱…',
    wait: '整首歌大约需要 2–3 分钟，请保持此页面打开。音频不会离开这台电脑。',
    time: '约 2–3 分钟',
  },
  simple: {
    name: '简易版',
    summary: '人声主旋律作右手，识别出的和弦配成左手柱式和弦，适合初学或只想弹旋律加和弦。',
    progress: '正在分离人声、扒旋律、识别和弦…',
    wait: '整首歌大约需要 1 分钟，请保持此页面打开。音频不会离开这台电脑。',
    time: '约 1 分钟',
  },
}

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

