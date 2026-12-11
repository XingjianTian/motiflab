import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { leadsheetApiUrl } from '../hooks/useLeadsheetBridge'
import { JobsContext, type ClientJob } from '../hooks/useJobs'
import { useToast } from '../hooks/useToast'
import { leadsheetToSong, type LeadsheetDocument } from '../lib/leadsheet'
import { storageLabel } from '../lib/library'
import { practicePath } from '../lib/progress'
import { useStudio } from './StudioContext'

const HANDLED_KEY = 'motiflab-handled-jobs'
const readHandled = () => { try { return new Set<string>(JSON.parse(localStorage.getItem(HANDLED_KEY) ?? '[]') as string[]) } catch { return new Set<string>() } }

/**
 * Song-to-piano generation runs as a server job: the import page can be left,
 * the top bar shows the stage, and the finished score is saved to the library
 * from whichever page is open.
 */
export function JobsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<ClientJob[]>([])
  const { saveSong, libraryStorage, findSong } = useStudio()
  const { notify } = useToast()
  const navigate = useNavigate()
  const handled = useRef(readHandled())
  const titles = useRef(new Map<string, string>())
  const context = useRef({ saveSong, libraryStorage, notify, navigate, findSong })
  useEffect(() => { context.current = { saveSong, libraryStorage, notify, navigate, findSong } })

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${leadsheetApiUrl}jobs`, { cache: 'no-store' })
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return
      const { jobs: list } = await response.json() as { jobs: ClientJob[] }
      setJobs((current) => list.map((job) => ({ ...job, songId: current.find((item) => item.id === job.id)?.songId })))
    } catch { /* bridge offline: keep what we know */ }
  }, [])

  // poll while anything runs (and once on load, to pick up jobs started before a reload)
  const running = jobs.some((job) => job.stage !== 'done' && job.stage !== 'failed')
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [refresh])
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => void refresh(), 1500)
    return () => window.clearInterval(timer)
  }, [running, refresh])

  // finished jobs: save once, then tell the user where it went
  useEffect(() => {
    jobs.forEach((job) => {
      if (handled.current.has(job.id) || (job.stage !== 'done' && job.stage !== 'failed')) return
      handled.current.add(job.id)
      try { localStorage.setItem(HANDLED_KEY, JSON.stringify(Array.from(handled.current).slice(-100))) } catch { /* storage blocked */ }
      const { saveSong: save, libraryStorage: storage, notify: toast, navigate: go, findSong: find } = context.current
      if (job.stage === 'failed') {
        const last = job.error?.trim().split('\n').at(-1) ?? ''
        toast({ tone: 'error', message: `生成失败：${job.title}`, detail: /IndexError|out of bounds|no beats/i.test(last) ? '没能从这段音频里识别出节拍或旋律，换一段完整的歌曲再试。' : last, duration: 15000 })
        return
      }
      // already in the library (saved by another tab or an earlier visit): nothing to do
      if (job.documentId && find(`leadsheet-${job.documentId}`)) return
      void (async () => {
        try {
          const response = await fetch(`${leadsheetApiUrl}items/${encodeURIComponent(job.documentId!)}`)
          const document = await response.json() as LeadsheetDocument & { error?: string }
          if (!response.ok) throw new Error(document.error || '读取谱子失败。')
          const saved = await save(leadsheetToSong(document, leadsheetApiUrl, titles.current.get(job.id) ?? job.title))
          setJobs((current) => current.map((item) => (item.id === job.id ? { ...item, songId: saved.id } : item)))
          toast({
            message: `钢琴谱已生成并存入曲库：${saved.title}`,
            detail: `保存在 ${storageLabel(storage)}`,
            duration: 15000,
            actions: [
              { label: '去练习', onClick: () => go(practicePath(saved.id)) },
              { label: '在曲库中查看', onClick: () => go(`/library?song=${encodeURIComponent(saved.id)}`) },
            ],
          })
        } catch (error) {
          toast({ tone: 'error', message: '保存生成的谱子失败', detail: error instanceof Error ? error.message : undefined })
        }
      })()
    })
  }, [jobs])

  const start = useCallback(async (file: File, variant: 'piano' | 'simple', title: string) => {
    const response = await fetch(`${leadsheetApiUrl}jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
        'X-Title': encodeURIComponent(title.trim()),
        'X-Variant': variant,
      },
      body: file,
    })
    const result = await response.json() as { job?: ClientJob; error?: string }
    if (!response.ok || !result.job) throw new Error(result.error || '无法开始生成。')
    titles.current.set(result.job.id, title.trim() || result.job.title)
    setJobs((current) => [result.job!, ...current])
    return result.job.id
  }, [])

  const dismiss = useCallback((id: string) => {
    setJobs((current) => current.filter((job) => job.id !== id))
    void fetch(`${leadsheetApiUrl}jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined)
  }, [])

  const value = useMemo(() => ({ jobs, start, dismiss }), [jobs, start, dismiss])
  return <JobsContext.Provider value={value}>{children}</JobsContext.Provider>
}
