import { ArrowRight, Check, Circle, Play } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

const stages = [
  { number: '01', title: '听见音高', subtitle: '音阶 · 简谱 · 单音旋律', status: 'current', lessons: ['第一条 C 大调', '听音找位置', '两小节旋律'] },
  { number: '02', title: '让音一起发生', subtitle: '音程 · 三和弦 · 转位', status: 'next', lessons: ['三和弦的色彩', 'C–G–Am–F', '为旋律配和弦'] },
  { number: '03', title: '把时间弹出形状', subtitle: '节拍 · 鼓组 · 轻重', status: 'next', lessons: ['认识十六步', '底鼓与军鼓', '四小节加花'] },
  { number: '04', title: '完成自己的作品', subtitle: '音色 · 伴奏 · 编曲', status: 'next', lessons: ['织体与层次', '段落与动态', '导出第一首作品'] },
]

export function LearnPage() {
  const navigate = useNavigate()
  return (
    <div className="learn-page page-enter">
      <header className="page-heading split-heading">
        <div><p className="eyebrow">学习地图</p><h1>从一个音，到一首作品。</h1></div>
        <p>乐理会在需要的地方出现。<br />每个阶段都用一段真实演奏来验收。</p>
      </header>
      <div className="learning-path">
        {stages.map((stage, index) => (
          <section className={`path-stage ${stage.status}`} key={stage.number}>
            <div className="path-marker"><span>{stage.number}</span><i />{index === 0 ? <Check size={17} /> : <Circle size={13} />}</div>
            <div className="path-title"><h2>{stage.title}</h2><p>{stage.subtitle}</p></div>
            <div className="path-lessons">
              {stage.lessons.map((lesson, lessonIndex) => <span key={lesson}>{lessonIndex + 1}. {lesson}</span>)}
            </div>
            <button className={index === 0 ? 'primary-button' : 'secondary-button'} onClick={() => navigate('/practice')}>
              {index === 0 ? <Play size={16} fill="currentColor" /> : <ArrowRight size={16} />}{index === 0 ? '继续这一阶段' : '查看课程'}
            </button>
          </section>
        ))}
      </div>
    </div>
  )
}
