import { createContext, useContext } from 'react'

export type ToastAction = { label: string; onClick: () => void }
export type ToastInput = {
  message: string
  detail?: string
  tone?: 'success' | 'error' | 'info'
  actions?: ToastAction[]
  /** milliseconds; 0 keeps it until closed */
  duration?: number
}

export const ToastContext = createContext<{ notify: (toast: ToastInput) => number; dismiss: (id: number) => void } | null>(null)

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
