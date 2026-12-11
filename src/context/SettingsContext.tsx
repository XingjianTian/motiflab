import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setClickVolume } from '../lib/audio'
import { parseSettings, type Settings } from '../lib/settings'
import { SettingsContext } from '../hooks/useSettings'

const STORAGE_KEY = 'motiflab-settings'

function readStored() {
  try { return parseSettings(localStorage.getItem(STORAGE_KEY)) } catch { return parseSettings(null) }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(readStored)
  const [systemDark, setSystemDark] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches)

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)) } catch { /* storage blocked */ }
  }, [settings])
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const query = matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
  useEffect(() => {
    const root = document.documentElement
    if (settings.theme === 'system') delete root.dataset.theme
    else root.dataset.theme = settings.theme
    root.style.colorScheme = dark ? 'dark' : 'light'
  }, [settings.theme, dark])
  useEffect(() => { setClickVolume(settings.metronomeVolume) }, [settings.metronomeVolume])

  const updateSettings = useCallback((change: Partial<Settings>) => setSettings((current) => ({ ...current, ...change })), [])
  const updateDevice = useCallback((kind: 'piano' | 'c16', change: Partial<Settings['devices']['piano']>) =>
    setSettings((current) => ({ ...current, devices: { ...current.devices, [kind]: { ...current.devices[kind], ...change } } })), [])

  const value = useMemo(() => ({ settings, updateSettings, updateDevice, dark }), [settings, updateSettings, updateDevice, dark])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
