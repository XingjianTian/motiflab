import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Archive, Download, FolderOpen, Keyboard, Moon, RotateCw, Timer, Upload, Volume2 } from 'lucide-react'
import { ShortcutList } from '../components/ShortcutsOverlay'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { Switch } from '../components/ui/Switch'
import { useStudio } from '../context/StudioContext'
import { errorDetail, setLanguageChoice, show, tx, useLanguage, useMessages } from '../i18n'
import { LANGUAGE_NAMES } from '../i18n/language'
import { Rich } from '../i18n/Rich'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../hooks/useToast'
import { playClick } from '../lib/audio'
import { exportLibraryFile, importLibraryFile, libraryAction, storageLabel } from '../lib/library'
import { ADVANCE_CHOICES } from '../lib/ribbonLayout'

const sections = ['general', 'sound', 'library', 'appearance', 'shortcuts'] as const

export function SettingsPage() {
  const m = useMessages()
  const location = useLocation()
  useEffect(() => {
    const id = location.hash.replace('#', '')
    if (id) document.getElementById(`settings-${id}`)?.scrollIntoView({ block: 'start' })
  }, [location.hash])

  return (
    <div className="settings-page page-enter">
      <header className="page-title-row"><div><h1>{m.settings.title}</h1><p className="page-subtitle">{m.settings.subtitle}</p></div></header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={m.settings.groups}>
          {sections.map((id) => <a key={id} href={`#/settings#${id}`} onClick={(event) => { event.preventDefault(); document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{m.settings.sections[id]}</a>)}
        </nav>
        <div className="settings-sections">
          <GeneralSection />
          <SoundSection />
          <LibrarySection />
          <AppearanceSection />
          <section className="settings-section" id="settings-shortcuts"><h2>{m.settings.sections.shortcuts}</h2><p className="settings-hint"><Rich text={m.settings.shortcutsHint} /></p><ShortcutList /></section>
        </div>
      </div>
    </div>
  )
}

function GeneralSection() {
  const m = useMessages()
  const language = useLanguage()
  const { settings, updateSettings } = useSettings()
  return (
    <section className="settings-section" id="settings-general">
      <h2>{m.settings.sections.general}</h2>
      <div className="settings-grid">
        <div className="settings-field"><span className="select-label">{m.settings.language}</span>
          <Segmented label={m.settings.language} value={language.url ?? language.choice} onChange={setLanguageChoice}
            options={[{ value: 'system', label: m.settings.languageSystem }, { value: 'zh', label: LANGUAGE_NAMES.zh }, { value: 'en', label: LANGUAGE_NAMES.en }]} />
          {language.url && <p className="settings-hint">{m.settings.languageFromLink}</p>}
        </div>
        <Select label={m.settings.startPage} value={settings.startPage} onChange={(event) => updateSettings({ startPage: event.target.value as typeof settings.startPage })}>
          <option value="/">{m.nav.home}</option><option value="/practice">{m.settings.startPractice}</option><option value="/library">{m.nav.library}</option>
        </Select>
        <div className="settings-field"><span className="select-label">{m.settings.defaultRhythm}</span>
          <Segmented label={m.settings.defaultRhythm} value={settings.defaultRhythm} onChange={(value) => updateSettings({ defaultRhythm: value })}
            options={[{ value: 'wait', label: m.common.waitForMe }, { value: 'rhythm', label: m.common.inTime }, { value: 'step', label: m.common.stepByStep }]} />
        </div>
        <div className="settings-field"><span className="select-label">{m.common.scoreAdvance}</span>
          <Segmented label={m.common.scoreAdvance} value={settings.scoreAdvance} onChange={(value) => updateSettings({ scoreAdvance: value })}
            options={ADVANCE_CHOICES.map((value) => ({ value, label: m.ribbon.advance[value], title: m.ribbon.advanceTitle[value] }))} />
          <p className="settings-hint">{m.settings.advanceHint}</p>
        </div>
        <div className="settings-field"><span className="select-label">{m.settings.countIn}</span>
          <Segmented label={m.common.countIn} value={settings.countInBars} onChange={(value) => updateSettings({ countInBars: value })}
            options={[{ value: 0, label: m.settings.noCountIn }, { value: 1, label: m.common.bars(1) }, { value: 2, label: m.common.bars(2) }]} />
        </div>
        <Switch checked={settings.computerKeyboard} onChange={(value) => updateSettings({ computerKeyboard: value })} icon={<Keyboard size={16} />}
          label={m.settings.computerKeyboard} />
      </div>
    </section>
  )
}

function SoundSection() {
  const m = useMessages()
  const { settings, updateSettings } = useSettings()
  const { volume, setVolume, device } = useStudio()
  return (
    <section className="settings-section" id="settings-sound">
      <h2>{m.settings.sections.sound}</h2>
      <div className="settings-grid">
        <label className="range-field"><span className="select-label"><Volume2 size={15} />{m.settings.volume}</span>
          <input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} /><output>{Math.round(volume * 100)}%</output></label>
        <Switch checked={settings.metronome} onChange={(value) => updateSettings({ metronome: value })} icon={<Timer size={16} />} label={m.settings.metronomeOn} />
        <label className="range-field"><span className="select-label">{m.common.metronomeVolume}</span>
          <input type="range" min={0} max={100} value={Math.round(settings.metronomeVolume * 100)} onChange={(event) => updateSettings({ metronomeVolume: Number(event.target.value) / 100 })} />
          <output>{Math.round(settings.metronomeVolume * 100)}%</output>
          <button className="text-button" onClick={() => playClick(true)}>{m.settings.tryIt}</button>
        </label>
        <p className="settings-hint">{m.settings.latency(device === 'piano' ? m.common.piano : 'TempoPAD C16', settings.devices[device].latencyMs)}</p>
      </div>
    </section>
  )
}

function LibrarySection() {
  const m = useMessages()
  const { libraryStorage, saveState, songs, playlists, sessions, favorites } = useStudio()
  const { notify } = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const act = async (action: 'reveal' | 'backup') => {
    try {
      const result = await libraryAction(action)
      notify(action === 'reveal' ? { message: tx((m) => m.settings.revealed), tone: 'info' } : { message: tx((m) => m.settings.backedUp), detail: result.backup ?? undefined })
    } catch (error) { notify({ tone: 'error', message: tx((m) => (action === 'reveal' ? m.settings.revealFailed : m.settings.backupFailed)), detail: errorDetail(error) }) }
  }
  const importFile = async (file?: File) => {
    if (!file) return
    try {
      const result = await importLibraryFile(file)
      notify({ message: tx((m) => m.settings.imported(result.songs, result.updated, result.sessions)), detail: result.backup ? tx((m) => m.settings.backedUpTo(result.backup!)) : undefined, duration: 0, actions: [{ label: tx((m) => m.common.reloadPage), onClick: () => window.location.reload() }] })
    } catch (error) { notify({ tone: 'error', message: tx((m) => m.storage.importFailed), detail: errorDetail(error) }) }
  }
  return (
    <section className="settings-section" id="settings-library">
      <h2>{m.settings.sections.library}</h2>
      <dl className="settings-facts">
        <div><dt>{m.settings.location}</dt><dd title={libraryStorage ?? undefined}>{storageLabel(libraryStorage, m)}</dd></div>
        <div><dt>{m.settings.status}</dt><dd>{saveState.pending ? m.common.saving : saveState.error ? <span className="form-error">{m.settings.saveFailed(show(m, saveState.error))}</span> : saveState.lastSavedAt ? m.settings.savedAt(new Date(saveState.lastSavedAt).toLocaleTimeString(m.locale)) : m.settings.nothingUnsaved}</dd></div>
        <div><dt>{m.settings.contents}</dt><dd>{m.settings.counts(songs.length, playlists.length, favorites.length, sessions.length)}</dd></div>
      </dl>
      <p className="settings-hint">{m.settings.folderBefore}<code>MOTIFLAB_LIBRARY_DIR</code>{m.settings.folderAfter}</p>
      <div className="settings-actions">
        {saveState.error && saveState.retry && <button className="primary-button" onClick={saveState.retry}><RotateCw size={15} />{m.storage.retrySave}</button>}
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void act('reveal')}><FolderOpen size={15} />{m.storage.openFinder}</button>
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void act('backup')}><Archive size={15} />{m.settings.backupNow}</button>
        <button className="secondary-button" onClick={() => void exportLibraryFile(libraryStorage, { songs: songs.filter((song) => song.source !== 'builtin'), playlists, favorites, sessions })}><Download size={15} />{m.settings.exportLibrary}</button>
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => fileRef.current?.click()}><Upload size={15} />{m.settings.importLibrary}</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(event) => { void importFile(event.target.files?.[0]); event.target.value = '' }} />
      </div>
      <p className="settings-hint">{m.settings.importHint}</p>
    </section>
  )
}

function AppearanceSection() {
  const m = useMessages()
  const { settings, updateSettings } = useSettings()
  return (
    <section className="settings-section" id="settings-appearance">
      <h2>{m.settings.sections.appearance}</h2>
      <div className="settings-grid">
        <div className="settings-field"><span className="select-label"><Moon size={15} />{m.settings.theme}</span>
          <Segmented label={m.settings.theme} value={settings.theme} onChange={(value) => updateSettings({ theme: value })}
            options={[{ value: 'system', label: m.settings.themeSystem }, { value: 'light', label: m.settings.themeLight }, { value: 'dark', label: m.settings.themeDark }]} />
        </div>
        <div className="settings-field"><span className="select-label">{m.settings.density}</span>
          <Segmented label={m.settings.density} value={settings.density} onChange={(value) => updateSettings({ density: value })}
            options={[{ value: 'comfortable', label: m.settings.comfortable }, { value: 'compact', label: m.settings.compact }]} />
        </div>
        <Switch checked={settings.groupVersions} onChange={(value) => updateSettings({ groupVersions: value })} label={m.settings.groupVersions} />
      </div>
    </section>
  )
}
