import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  AudioLines, BookOpen, ChevronDown, ChevronRight, Disc3, Expand, Keyboard,
  KeyboardMusic, LayoutGrid, LibraryBig, Menu, Music2, PanelLeftClose,
  PanelLeftOpen, Piano, Plus, Settings, SlidersHorizontal, X,
} from 'lucide-react'
import { useStudio } from '../context/StudioContext'
import { useSettings } from '../hooks/useSettings'
import { practicePath } from '../lib/progress'
import { weekSummary } from '../lib/sessions'
import { MidiConnect } from './MidiConnect'
import { ShortcutsOverlay } from './ShortcutsOverlay'
import { TaskChip } from './TaskChip'

/** Core pages; learn, theory and studio stay in the lab until they have real content. */
const navigation = [
  { to: '/', label: '首页', icon: Disc3 },
  { to: '/library', label: '曲库', icon: LibraryBig },
  { to: '/practice', label: '练习', icon: KeyboardMusic },
]
/** Learning and making music; these are full pages now, so no preview badge */
const labs = [
  { to: '/learn', label: '学习地图', icon: BookOpen },
  { to: '/theory', label: '乐理', icon: Music2 },
  { to: '/studio', label: '创作', icon: AudioLines },
]
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
const PAGE_TITLES: Record<string, string> = {
  '': '首页', library: '曲库', practice: '练习', import: '导入', learn: '学习地图', theory: '乐理', studio: '创作', devices: '设备', settings: '设置',
}

export function AppShell() {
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
      {mobileOpen && <button className="nav-scrim" aria-label="关闭导航" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="主导航">
        <div className="brand-row">
          <NavLink to="/" className="brand" aria-label="MotifLab 首页">
            <span className="brand-glyph" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="brand-word">Motif<span>Lab</span></span>
          </NavLink>
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="关闭导航"><X size={19} /></button>
        </div>

        <button className="import-button" onClick={() => navigate('/import')} aria-label="导入一首曲子" title="导入一首曲子">
          <Plus size={17} /><span>导入一首曲子</span>
        </button>

        <nav className="primary-nav">
          <p className="nav-label">工作台</p>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} title={label} onClick={() => setMobileOpen(false)}>
              <Icon size={19} strokeWidth={1.7} /><span>{label}</span>
            </NavLink>
          ))}
          <p className="nav-label secondary-label">学习与创作</p>
          {labs.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} title={label} onClick={() => setMobileOpen(false)}>
              <Icon size={19} strokeWidth={1.7} /><span>{label}</span>
            </NavLink>
          ))}
          <p className="nav-label secondary-label">设备与偏好</p>
          <NavLink to="/devices" title="设备" onClick={() => setMobileOpen(false)}><SlidersHorizontal size={19} strokeWidth={1.7} /><span>设备</span></NavLink>
          <NavLink to="/settings" title="设置" onClick={() => setMobileOpen(false)}><Settings size={19} strokeWidth={1.7} /><span>设置</span></NavLink>
        </nav>

        <div className="sidebar-foot">
          <div className="weekly-line">
            <span>本周练习</span>
            {!week.count ? <small className="weekly-empty">还没有记录</small>
              : week.seconds < 60 ? <strong>{week.seconds} <small>秒</small></strong>
                : <strong>{week.minutes} <small>分钟</small></strong>}
          </div>
          <div className="week-dots" aria-label={week.activeDays ? `本周练习了 ${week.activeDays} 天` : '本周还没有练习记录'}>
            {WEEKDAYS.map((day, index) => <span key={day} className={`${week.days[index] ? 'done' : ''} ${index === todayIndex ? 'today' : ''}`}>{day}</span>)}
          </div>
          <button className="collapse-button" onClick={() => setSidebarCollapsed(!sidebarCollapsed)} aria-label={sidebarCollapsed ? '展开导航' : '折叠导航'}>
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span>折叠导航</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="打开导航"><Menu size={20} /></button>
            <nav className="topbar-context" aria-label="当前位置">
              <span>{PAGE_TITLES[section] ?? 'MotifLab'}</span>
              {section === 'practice' && <>
                <ChevronRight size={13} aria-hidden="true" />
                <button className="topbar-song" onClick={() => window.dispatchEvent(new Event('motiflab:open-picker'))} title="切换曲目（⌘K）">
                  {practiceSong?.title ?? '自由弹奏'}<ChevronDown size={13} />
                </button>
              </>}
            </nav>
            {settings.computerKeyboard && <span className="keyboard-chip" title="电脑键盘弹琴已打开（Z / X 换八度）"><Keyboard size={14} />C{keyboardOctave}</span>}
          </div>
          <div className="topbar-actions">
            <div className="device-switch" aria-label="当前演奏设备">
              {device === 'piano' ? <Piano size={17} /> : <LayoutGrid size={17} />}
              <select value={device} onChange={(event) => setDevice(event.target.value as 'piano' | 'c16')} aria-label="选择当前演奏设备">
                <option value="piano">电钢琴</option>
                <option value="c16">TempoPAD C16</option>
              </select>
              <ChevronDown size={14} className="select-chevron" />
            </div>
            <TaskChip />
            <MidiConnect />
            <div className="volume-control">
              <AudioLines size={17} />
              <input type="range" min="0" max="100" value={Math.round(Math.min(1, volume) * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} aria-label="网页总音量" />
              <output>{Math.round(Math.min(1, volume) * 100)}%</output>
            </div>
            <button className="icon-button focus-button" onClick={() => { if (!location.pathname.startsWith('/practice')) navigate(practicePath(lastSong?.id)); setImmersive(true) }} aria-label="进入沉浸练习" title="沉浸练习"><Expand size={18} /></button>
            <button className="avatar-button" aria-label="设置" title="设置" onClick={() => navigate('/settings')}><Settings size={20} /></button>
          </div>
        </header>
        {immersive && (
          <div className="immersive-bar">
            <span><span className="live-dot" />沉浸练习 · {device === 'piano' ? '电钢琴' : 'TempoPAD C16'}</span>
            <button onClick={() => setImmersive(false)}><X size={16} />退出专注 <kbd>Esc</kbd></button>
          </div>
        )}
        <main className="page-content"><Outlet /></main>
        <ShortcutsOverlay />
      </div>
    </div>
  )
}
