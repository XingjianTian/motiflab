import { ArrowRight, ArrowUpRight, Check, Clock3, Headphones, Play, RotateCcw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ScoreRibbon } from '../components/ScoreRibbon'
import { useStudio } from '../context/StudioContext'

export function DashboardPage() {
  const navigate = useNavigate()
  const { selectedSong, selectSong, songs, device } = useStudio()
  const song = selectedSong ?? songs[0]

  const start = () => {
    selectSong(song)
    navigate('/practice')
  }

  return (
    <div className="dashboard-page page-enter">
      <section className="today-heading">
        <div>
          <p className="eyebrow">12 月 7 日 · 星期一</p>
          <h1>今天，弹好一句。</h1>
        </div>
        <p>从听觉到指尖，再到自己的作品。<br />本次练习约 15 分钟。</p>
      </section>

      <section className="continue-section">
        <div className="section-topline"><span>继续练习</span><span>{song.key} · {song.bpm} BPM</span></div>
        <div className="continue-grid">
          <div className="piece-copy">
            <p className="piece-index">正在学习 / {song.level}</p>
            <h2>{song.title}</h2>
            <p className="piece-artist">{song.artist}</p>
            <div className="piece-actions">
              <button className="primary-button" onClick={start}><Play size={17} fill="currentColor" />开始练习</button>
              <button className="text-button" onClick={() => navigate('/library')}>打开曲库<ArrowUpRight size={16} /></button>
            </div>
          </div>
          <div className="motif-visual" aria-hidden="true">
            <div className="staff-lines">{Array.from({ length: 5 }, (_, index) => <i key={index} />)}</div>
            <span className="visual-note note-one" />
            <span className="visual-note note-two" />
            <span className="visual-note note-three" />
            <span className="visual-note note-four" />
            <span className="motif-word">motif</span>
            <span className="motif-caption">一个动机，慢慢成为音乐。</span>
          </div>
        </div>
        <ScoreRibbon steps={song.steps.slice(0, 8)} currentIndex={2} compact />
      </section>

      <section className="today-plan">
        <div className="plan-heading"><h2>今日练习</h2><span>3 个步骤 · 15 分钟</span></div>
        <div className="plan-list">
          <button onClick={start}>
            <span className="plan-number">01</span><span className="plan-icon"><Headphones size={20} /></span>
            <span className="plan-copy"><strong>先听，再弹</strong><small>听一遍示范，唱出旋律方向</small></span>
            <span className="plan-time">3 分钟</span><ArrowRight size={18} />
          </button>
          <button onClick={start}>
            <span className="plan-number">02</span><span className="plan-icon"><RotateCcw size={20} /></span>
            <span className="plan-copy"><strong>两小节循环</strong><small>{device === 'piano' ? '在电钢琴上找准音高与指法' : '在 C16 上找准垫位与组合'}</small></span>
            <span className="plan-time">8 分钟</span><ArrowRight size={18} />
          </button>
          <button onClick={start}>
            <span className="plan-number">03</span><span className="plan-icon"><Check size={20} /></span>
            <span className="plan-copy"><strong>关掉提示，完整一遍</strong><small>保存一次属于自己的演奏</small></span>
            <span className="plan-time">4 分钟</span><ArrowRight size={18} />
          </button>
        </div>
      </section>

      <footer className="dashboard-footer">
        <span><Clock3 size={16} />本周已练习 3 天</span>
        <span>下一个小目标 <strong>不看垫位弹完四小节</strong></span>
      </footer>
    </div>
  )
}
