import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  AudioLines, BookOpen, ChevronDown, ChevronRight, Disc3, Expand, Keyboard,
  KeyboardMusic, LayoutGrid, LibraryBig, Menu, Music2, PanelLeftClose,
  PanelLeftOpen, Piano, Plus, Settings, SlidersHorizontal, X,
} from 'lucide-react'
import { useMessages } from '../i18n'
import { songTitle } from '../i18n/display'
import { useStudio } from '../context/StudioContext'
import { useSettings } from '../hooks/useSettings'
import { practicePath } from '../lib/progress'
import { weekSummary } from '../lib/sessions'
import { MidiConnect } from './MidiConnect'
import { ShortcutsOverlay } from './ShortcutsOverlay'
import { TaskChip } from './TaskChip'

/** Core pages; learn, theory and studio stay in the lab until they have real content. */
const navigation = [
  { to: '/', id: 'home', icon: Disc3 },
  { to: '/library', id: 'library', icon: LibraryBig },
  { to: '/practice', id: 'practice', icon: KeyboardMusic },
] as const
/** Learning and making music; these are full pages now, so no preview badge */
const labs = [
  { to: '/learn', id: 'learn', icon: BookOpen },
  { to: '/theory', id: 'theory', icon: Music2 },
  { to: '/studio', id: 'studio', icon: AudioLines },
] as const

export function AppShell() {
  const m = useMessages()
  const {
    device, setDevice, volume, setVolume, sidebarCollapsed, setSidebarCollapsed,
    immersive, setImmersive, sessions, lastSong, findSong, keyboardOctave,
  } = useStudio()
  const { settings } = useSettings()
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  // the start page setting applies once, when the app opens on the home route
  const startChecked = useRef(false)
  useEffect(() => {
    if (startChecked.current) return
    startChecked.current = true
    if (location.pathname === '/' && settings.startPage !== '/') navigate(settings.startPage, { replace: true })
  }, [location.pathname, settings.startPage, navigate])
  const section = location.pathname.split('/')[1] ?? ''
  const pageTitles: Record<string, string> = {
    '': m.nav.home, library: m.nav.library, practice: m.nav.practice, import: m.nav.import, learn: m.nav.learn,
    theory: m.nav.theory, studio: m.nav.studio, devices: m.nav.devices, settings: m.nav.settings,
  }
  const practiceSong = section === 'practice' ? findSong(decodeURIComponent(location.pathname.split('/')[2] ?? '')) : undefined
  const [now] = useState(() => new Date())
  const week = weekSummary(sessions, now)
  const todayIndex = (now.getDay() + 6) % 7

  // back/forward or a typed URL must not leave the mobile drawer and its scrim on top
  const [routeKey, setRouteKey] = useState(location.key)
  if (routeKey !== location.key) {
    setRouteKey(location.key)
    setMobileOpen(false)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setImmersive(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setImmersive])

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-is-collapsed' : ''} ${immersive ? 'is-immersive' : ''}`}>
      {mobileOpen && <button className="nav-scrim" aria-label={m.nav.close} onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label={m.nav.main}>
        <div className="brand-row">
          <NavLink to="/" className="brand" aria-label={m.nav.brandHome}>
            <span className="brand-glyph" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="brand-word">Motif<span>Lab</span></span>
          </NavLink>
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label={m.nav.close}><X size={19} /></button>
        </div>

        <button className="import-button" onClick={() => navigate('/import')} aria-label={m.nav.importSong} title={m.nav.importSong}>
          <Plus size={17} /><span>{m.nav.importSong}</span>
        </button>

        <nav className="primary-nav">
          <p className="nav-label">{m.nav.workspace}</p>
          {navigation.map(({ to, id, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} title={m.nav[id]} onClick={() => setMobileOpen(false)}>
              <Icon size={19} strokeWidth={1.7} /><span>{m.nav[id]}</span>
            </NavLink>
          ))}
          <p className="nav-label secondary-label">{m.nav.learnAndCreate}</p>
          {labs.map(({ to, id, icon: Icon }) => (
            <NavLink key={to} to={to} title={m.nav[id]} onClick={() => setMobileOpen(false)}>
              <Icon size={19} strokeWidth={1.7} /><span>{m.nav[id]}</span>
            </NavLink>
          ))}
          <p className="nav-label secondary-label">{m.nav.setup}</p>
          <NavLink to="/devices" title={m.nav.devices} onClick={() => setMobileOpen(false)}><SlidersHorizontal size={19} strokeWidth={1.7} /><span>{m.nav.devices}</span></NavLink>
          <NavLink to="/settings" title={m.nav.settings} onClick={() => setMobileOpen(false)}><Settings size={19} strokeWidth={1.7} /><span>{m.nav.settings}</span></NavLink>
        </nav>

        <div className="sidebar-foot">
          <div className="weekly-line">
            <span>{m.nav.week}</span>
            {!week.count ? <small className="weekly-empty">{m.nav.weekEmpty}</small>
              : week.seconds < 60 ? <strong>{week.seconds} <small>{m.time.secondUnit(week.seconds)}</small></strong>
                : <strong>{week.minutes} <small>{m.time.minuteUnit(week.minutes)}</small></strong>}
          </div>
          <div className="week-dots" aria-label={week.activeDays ? m.nav.weekDays(week.activeDays) : m.nav.weekNone}>
            {m.time.weekdays.map((day, index) => <span key={index} className={`${week.days[index] ? 'done' : ''} ${index === todayIndex ? 'today' : ''}`}>{day}</span>)}
          </div>
          <button className="collapse-button" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? m.nav.expand : m.nav.collapse}>
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span>{m.nav.collapse}</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label={m.nav.open}><Menu size={20} /></button>
            <nav className="topbar-context" aria-label={m.nav.location}>
              <span>{pageTitles[section] ?? 'MotifLab'}</span>
              {section === 'practice' && <>
                <ChevronRight size={13} aria-hidden="true" />
                <button className="topbar-song" onClick={() => window.dispatchEvent(new Event('motiflab:open-picker'))} title={m.nav.switchSong}>
                  {practiceSong ? songTitle(m, practiceSong) : m.common.freePlay}<ChevronDown size={13} />
                </button>
              </>}
            </nav>
            {settings.computerKeyboard && <span className="keyboard-chip" title={m.nav.keyboardOn}><Keyboard size={14} />C{keyboardOctave}</span>}
          </div>
          <div className="topbar-actions">
            <div className="device-switch" aria-label={m.nav.deviceInUse}>
              {device === 'piano' ? <Piano size={17} /> : <LayoutGrid size={17} />}
              <select value={device} onChange={(event) => setDevice(event.target.value as 'piano' | 'c16')} aria-label={m.nav.chooseDevice}>
                <option value="piano">{m.common.piano}</option>
                <option value="c16">TempoPAD C16</option>
              </select>
              <ChevronDown size={14} className="select-chevron" />
            </div>
            <TaskChip />
            <MidiConnect />
            <div className="volume-control">
              <AudioLines size={17} />
              <input type="range" min="0" max="100" value={Math.round(Math.min(1, volume) * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} aria-label={m.nav.volume} />
              <output>{Math.round(Math.min(1, volume) * 100)}%</output>
            </div>
            <button className="icon-button focus-button" onClick={() => { if (!location.pathname.startsWith('/practice')) navigate(practicePath(lastSong?.id)); setImmersive(true) }} aria-label={m.nav.enterFocus} title={m.nav.focus}><Expand size={18} /></button>
            <button className="avatar-button" aria-label={m.nav.settings} title={m.nav.settings} onClick={() => navigate('/settings')}><Settings size={20} /></button>
          </div>
        </header>
        {immersive && (
          <div className="immersive-bar">
            <span><span className="live-dot" />{m.nav.focus} · {device === 'piano' ? m.common.piano : 'TempoPAD C16'}</span>
            <button onClick={() => setImmersive(false)}><X size={16} />{m.nav.exitFocus} <kbd>Esc</kbd></button>
          </div>
        )}
        <main className="page-content"><Outlet /></main>
        <ShortcutsOverlay />
      </div>
    </div>
  )
}
