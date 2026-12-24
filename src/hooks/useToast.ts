import { createContext, useContext } from 'react'
import type { Text } from '../i18n'

export type ToastAction = { label: Text; onClick: () => void }
export type ToastInput = {
  message: Text
  detail?: Text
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
