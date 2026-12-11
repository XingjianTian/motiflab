import type { ReactNode } from 'react'

/** On/off control with switch semantics (replaces native checkboxes in settings and toolbars). */
export function Switch({ checked, onChange, label, hint, disabled = false, icon }: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  hint?: string
  disabled?: boolean
  icon?: ReactNode
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} className={`switch ${checked ? 'on' : ''}`} title={hint} onClick={() => onChange(!checked)}>
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
      {icon}
      <span className="switch-label">{label}</span>
    </button>
  )
}
