import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Archive, Download, FolderOpen, Keyboard, Moon, RotateCw, Timer, Upload, Volume2 } from 'lucide-react'
import { ShortcutList } from '../components/ShortcutsOverlay'
import { Segmented } from '../components/ui/Segmented'
import { Select } from '../components/ui/Select'
import { Switch } from '../components/ui/Switch'
import { useStudio } from '../context/StudioContext'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../hooks/useToast'
import { playClick } from '../lib/audio'
import { exportLibraryFile, importLibraryFile, libraryAction, storageLabel } from '../lib/library'
import { ADVANCE_CHOICES, ADVANCE_LABELS, ADVANCE_TITLES } from '../lib/ribbonLayout'

const sections = [
  { id: 'general', label: '通用' },
  { id: 'sound', label: '声音' },
  { id: 'library', label: '曲库' },
  { id: 'appearance', label: '外观' },
  { id: 'shortcuts', label: '快捷键' },
]

export function SettingsPage() {
  const location = useLocation()
  useEffect(() => {
    const id = location.hash.replace('#', '')
    if (id) document.getElementById(`settings-${id}`)?.scrollIntoView({ block: 'start' })
  }, [location.hash])

  return (
    <div className="settings-page page-enter">
      <header className="page-title-row"><div><h1>设置</h1><p className="page-subtitle">偏好保存在这个浏览器里；曲库数据保存在曲库文件夹。MIDI 和乐器配置在「设备」页。</p></div></header>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分组">
          {sections.map((section) => <a key={section.id} href={`#/settings#${section.id}`} onClick={(event) => { event.preventDefault(); document.getElementById(`settings-${section.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{section.label}</a>)}
        </nav>
        <div className="settings-sections">
          <GeneralSection />
          <SoundSection />
          <LibrarySection />
          <AppearanceSection />
          <section className="settings-section" id="settings-shortcuts"><h2>快捷键</h2><p className="settings-hint">任何页面按 <kbd>?</kbd> 都能看到这张表。</p><ShortcutList /></section>
        </div>
      </div>
    </div>
  )
}

function GeneralSection() {
  const { settings, updateSettings } = useSettings()
  return (
    <section className="settings-section" id="settings-general">
      <h2>通用</h2>
      <div className="settings-grid">
        <Select label="打开应用时进入" value={settings.startPage} onChange={(event) => updateSettings({ startPage: event.target.value as typeof settings.startPage })}>
          <option value="/">首页</option><option value="/practice">练习（自由弹奏）</option><option value="/library">曲库</option>
        </Select>
        <div className="settings-field"><span className="select-label">新曲目默认节奏</span>
          <Segmented label="新曲目默认节奏" value={settings.defaultRhythm} onChange={(value) => updateSettings({ defaultRhythm: value })}
            options={[{ value: 'wait', label: '等我弹' }, { value: 'rhythm', label: '跟节拍' }, { value: 'step', label: '一步一步' }]} />
        </div>
        <div className="settings-field"><span className="select-label">谱面推进</span>
          <Segmented label="谱面推进" value={settings.scoreAdvance} onChange={(value) => updateSettings({ scoreAdvance: value })}
            options={ADVANCE_CHOICES.map((value) => ({ value, label: ADVANCE_LABELS[value], title: ADVANCE_TITLES[value] }))} />
          <p className="settings-hint">自动：等我弹、一步一步时翻页，听示范、跟节拍时匀速滚动。两行模式会从键盘区借一些高度。</p>
        </div>
        <div className="settings-field"><span className="select-label">跟节拍前的预备拍</span>
          <Segmented label="预备拍" value={settings.countInBars} onChange={(value) => updateSettings({ countInBars: value })}
            options={[{ value: 0, label: '不要' }, { value: 1, label: '1 小节' }, { value: 2, label: '2 小节' }]} />
        </div>
        <Switch checked={settings.computerKeyboard} onChange={(value) => updateSettings({ computerKeyboard: value })} icon={<Keyboard size={16} />}
          label="用电脑键盘弹琴（A–; 白键，W E T Y U O P 黑键，Z / X 换八度）" />
      </div>
    </section>
  )
}

function SoundSection() {
  const { settings, updateSettings } = useSettings()
  const { volume, setVolume, device } = useStudio()
  return (
    <section className="settings-section" id="settings-sound">
      <h2>声音</h2>
      <div className="settings-grid">
        <label className="range-field"><span className="select-label"><Volume2 size={15} />网页总音量</span>
          <input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} /><output>{Math.round(volume * 100)}%</output></label>
        <Switch checked={settings.metronome} onChange={(value) => updateSettings({ metronome: value })} icon={<Timer size={16} />} label="跟节拍时打开节拍器" />
        <label className="range-field"><span className="select-label">节拍器音量</span>
          <input type="range" min={0} max={100} value={Math.round(settings.metronomeVolume * 100)} onChange={(event) => updateSettings({ metronomeVolume: Number(event.target.value) / 100 })} />
          <output>{Math.round(settings.metronomeVolume * 100)}%</output>
          <button className="text-button" onClick={() => playClick(true)}>试听</button>
        </label>
        <p className="settings-hint">延迟补偿在「设备」页按设备测量（当前设备：{device === 'piano' ? '电钢琴' : 'TempoPAD C16'}，{settings.devices[device].latencyMs} 毫秒）。</p>
      </div>
    </section>
  )
}

function LibrarySection() {
  const { libraryStorage, saveState, songs, playlists, sessions, favorites } = useStudio()
  const { notify } = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const act = async (action: 'reveal' | 'backup') => {
    try {
      const result = await libraryAction(action)
      notify(action === 'reveal' ? { message: '已在 Finder 中打开曲库文件夹', tone: 'info' } : { message: '已备份曲库', detail: result.backup ?? undefined })
    } catch (error) { notify({ tone: 'error', message: action === 'reveal' ? '打不开文件夹' : '备份失败', detail: error instanceof Error ? error.message : undefined }) }
  }
  const importFile = async (file?: File) => {
    if (!file) return
    try {
      const result = await importLibraryFile(file)
      notify({ message: `已导入：新增 ${result.songs} 首，更新 ${result.updated} 首，${result.sessions} 条练习记录`, detail: result.backup ? `导入前的曲库已备份到 ${result.backup}` : undefined, duration: 0, actions: [{ label: '刷新页面', onClick: () => window.location.reload() }] })
    } catch (error) { notify({ tone: 'error', message: '导入失败', detail: error instanceof Error ? error.message : undefined }) }
  }
  return (
    <section className="settings-section" id="settings-library">
      <h2>曲库</h2>
      <dl className="settings-facts">
        <div><dt>位置</dt><dd title={libraryStorage ?? undefined}>{storageLabel(libraryStorage)}</dd></div>
        <div><dt>状态</dt><dd>{saveState.pending ? '保存中…' : saveState.error ? <span className="form-error">保存失败：{saveState.error}</span> : saveState.lastSavedAt ? `已保存 · ${new Date(saveState.lastSavedAt).toLocaleTimeString('zh-CN')}` : '没有未保存的改动'}</dd></div>
        <div><dt>内容</dt><dd>{songs.length} 首曲目 · {playlists.length} 个歌单 · {favorites.length} 个收藏 · {sessions.length} 条练习记录</dd></div>
      </dl>
      <p className="settings-hint">换文件夹：用环境变量 <code>MOTIFLAB_LIBRARY_DIR</code> 启动本地服务（默认是 Google Drive 里的 MusicScore）。</p>
      <div className="settings-actions">
        {saveState.error && saveState.retry && <button className="primary-button" onClick={saveState.retry}><RotateCw size={15} />重试保存</button>}
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void act('reveal')}><FolderOpen size={15} />在 Finder 中打开</button>
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => void act('backup')}><Archive size={15} />立即备份</button>
        <button className="secondary-button" onClick={() => void exportLibraryFile(libraryStorage, { songs: songs.filter((song) => song.source !== 'builtin'), playlists, favorites, sessions })}><Download size={15} />导出曲库 JSON</button>
        <button className="secondary-button" disabled={libraryStorage === null} onClick={() => fileRef.current?.click()}><Upload size={15} />导入曲库 JSON</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(event) => { void importFile(event.target.files?.[0]); event.target.value = '' }} />
      </div>
      <p className="settings-hint">导入会合并：同一首曲目以导入的为准，不会删除现有曲目；导入前自动备份到曲库的 .backups 文件夹。</p>
    </section>
  )
}

function AppearanceSection() {
  const { settings, updateSettings } = useSettings()
  return (
    <section className="settings-section" id="settings-appearance">
      <h2>外观</h2>
      <div className="settings-grid">
        <div className="settings-field"><span className="select-label"><Moon size={15} />主题</span>
          <Segmented label="主题" value={settings.theme} onChange={(value) => updateSettings({ theme: value })}
            options={[{ value: 'system', label: '跟随系统' }, { value: 'light', label: '浅色' }, { value: 'dark', label: '深色' }]} />
        </div>
        <div className="settings-field"><span className="select-label">曲库行距</span>
          <Segmented label="曲库行距" value={settings.density} onChange={(value) => updateSettings({ density: value })}
            options={[{ value: 'comfortable', label: '舒适' }, { value: 'compact', label: '紧凑' }]} />
        </div>
        <Switch checked={settings.groupVersions} onChange={(value) => updateSettings({ groupVersions: value })} label="曲库里把同一首歌的不同版本合并成一行" />
      </div>
    </section>
  )
}
