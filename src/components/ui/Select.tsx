import { ChevronDown } from 'lucide-react'
import type { ReactNode, SelectHTMLAttributes } from 'react'

/** The app's dropdown: a native select (keyboard and screen-reader friendly) in the shared style. */
export function Select({ label, icon, children, className = '', hideLabel = false, ...props }: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  icon?: ReactNode
  hideLabel?: boolean
  children: ReactNode
}) {
  return (
    <label className={`select-field ${className}`}>
      <span className={hideLabel ? 'visually-hidden' : 'select-label'}>{label}</span>
      <span className="select-box">
        {icon}
        <select {...props}>{children}</select>
        <ChevronDown size={14} className="select-chevron-icon" aria-hidden="true" />
      </span>
    </label>
  )
}
