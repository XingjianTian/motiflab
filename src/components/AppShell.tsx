import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  AudioLines, BookOpen, ChevronLeft, CircleUserRound, Disc3, Expand,
  KeyboardMusic, LibraryBig, Menu, Music2, PanelLeftClose,
  PanelLeftOpen, Piano, Plus, SlidersHorizontal, X,
} from 'lucide-react'
import { useStudio } from '../context/StudioContext'

const navigation = [
  { to: '/', label: '今日', icon: Disc3 },
  { to: '/learn', label: '学习', icon: BookOpen },
  { to: '/library', label: '曲库', icon: LibraryBig },
  { to: '/practice', label: '练习', icon: KeyboardMusic },
  { to: '/studio', label: '创作', icon: AudioLines },
]

export function AppShell() {
  const {
    device, setDevice, volume, setVolume, sidebarCollapsed, setSidebarCollapsed,
    immersive, setImmersive,
  } = useStudio()
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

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
          <p className="nav-label secondary-label">资料</p>
          <NavLink to="/theory" title="乐理" onClick={() => setMobileOpen(false)}><Music2 size={19} strokeWidth={1.7} /><span>乐理</span></NavLink>
          <NavLink to="/devices" title="设备" onClick={() => setMobileOpen(false)}><SlidersHorizontal size={19} strokeWidth={1.7} /><span>设备</span></NavLink>
        </nav>

        <div className="sidebar-foot">
          <div className="weekly-line"><span>本周练习</span><strong>68 <small>分钟</small></strong></div>
          <div className="week-dots" aria-label="本周已练习三天">
            {['一', '二', '三', '四', '五', '六', '日'].map((day, index) => <span key={day} className={index < 3 ? 'done' : ''}>{day}</span>)}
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
            <span className="topbar-context">个人音乐工作台</span>
          </div>
          <div className="topbar-actions">
            <div className="device-switch" aria-label="当前演奏设备">
              <Piano size={17} />
              <select value={device} onChange={(event) => setDevice(event.target.value as 'piano' | 'c16')} aria-label="选择当前演奏设备">
                <option value="piano">电钢琴</option>
                <option value="c16">TempoPAD C16</option>
              </select>
              <ChevronLeft size={14} className="select-chevron" />
            </div>
            <div className="volume-control">
              <AudioLines size={17} />
              <input type="range" min="0" max="200" value={Math.round(volume * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} aria-label="网页总音量" />
              <output>{Math.round(volume * 100)}%</output>
            </div>
            <button className="icon-button focus-button" onClick={() => { navigate('/practice'); setImmersive(true) }} aria-label="进入沉浸练习" title="沉浸练习"><Expand size={18} /></button>
            <button className="avatar-button" aria-label="个人设置" onClick={() => navigate('/devices')}><CircleUserRound size={21} /></button>
          </div>
        </header>
        {immersive && (
          <div className="immersive-bar">
            <span><span className="live-dot" />沉浸练习 · {device === 'piano' ? '电钢琴' : 'TempoPAD C16'}</span>
            <button onClick={() => setImmersive(false)}><X size={16} />退出专注 <kbd>Esc</kbd></button>
          </div>
        )}
        <main className="page-content"><Outlet /></main>
      </div>
    </div>
  )
}
