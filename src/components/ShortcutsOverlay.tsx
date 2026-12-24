import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useMessages } from '../i18n'
import { shortcuts } from '../lib/shortcuts'

export function ShortcutList() {
  const m = useMessages()
  return (
    <div className="shortcut-list">
      {shortcuts(m).map((group) => (
        <section key={group.group}>
          <h3>{group.group}</h3>
          <dl>{group.items.map(([keys, action]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{action}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  )
}

/** Press ? anywhere (outside text fields) to see every shortcut. */
export function ShortcutsOverlay() {
  const m = useMessages()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      if (event.key === '?') { event.preventDefault(); setOpen((value) => !value) }
      else if (event.key === 'Escape') setOpen(false)
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('motiflab:shortcuts', onOpen)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('motiflab:shortcuts', onOpen) }
  }, [])
  if (!open) return null
  return createPortal(
    <div className="modal-layer" onPointerDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
      <div className="shortcuts-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <header><h2 id="shortcuts-title">{m.shortcuts.title}</h2><button className="icon-button" onClick={() => setOpen(false)} aria-label={m.shortcuts.close}><X size={16} /></button></header>
        <ShortcutList />
      </div>
    </div>,
    document.body,
  )
}
