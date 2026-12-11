import { createContext, useContext } from 'react'
import type { Settings } from '../lib/settings'

export type SettingsContextValue = {
  settings: Settings
  updateSettings: (change: Partial<Settings>) => void
  updateDevice: (kind: 'piano' | 'c16', change: Partial<Settings['devices']['piano']>) => void
  /** the theme in effect after resolving "follow the system" */
  dark: boolean
}

export const SettingsContext = createContext<SettingsContextValue | null>(null)

export function useSettings() {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside SettingsProvider')
  return context
}
