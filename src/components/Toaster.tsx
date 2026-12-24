import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { show, useMessages } from '../i18n'
import { ToastContext, type ToastInput } from '../hooks/useToast'

type Toast = ToastInput & { id: number }

/** Small bottom-right notices: "Added to your library · Practice", "Deleted · Undo". */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const m = useMessages()
  const nextId = useRef(1)
  const timers = useRef(new Map<number, number>())

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
    const timer = timers.current.get(id)
    if (timer) window.clearTimeout(timer)
    timers.current.delete(id)
  }, [])

  const notify = useCallback((toast: ToastInput) => {
    const id = nextId.current++
    setToasts((current) => [...current.slice(-3), { ...toast, id }])
    const duration = toast.duration ?? (toast.tone === 'error' ? 9000 : 6000)
    if (duration > 0) timers.current.set(id, window.setTimeout(() => dismiss(id), duration))
    return id
  }, [dismiss])

  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss])
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toaster" role="region" aria-label={m.toast.region}>
        {toasts.map((toast) => {
          const Icon = toast.tone === 'error' ? CircleAlert : toast.tone === 'info' ? Info : CheckCircle2
          return (
            <div className={`toast ${toast.tone ?? 'success'}`} key={toast.id} role={toast.tone === 'error' ? 'alert' : 'status'}>
              <Icon size={18} aria-hidden="true" />
              <div className="toast-copy"><strong>{show(m, toast.message)}</strong>{toast.detail && <small>{show(m, toast.detail)}</small>}</div>
              {toast.actions?.map((action, index) => (
                <button key={index} className="toast-action" onClick={() => { action.onClick(); dismiss(toast.id) }}>{show(m, action.label)}</button>
              ))}
              <button className="toast-close" aria-label={m.toast.close} onClick={() => dismiss(toast.id)}><X size={15} /></button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
