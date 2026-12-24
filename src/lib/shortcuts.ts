import type { Messages } from '../i18n'

/** Keyboard shortcuts, listed in the ? overlay and the settings page. */
export function shortcuts(m: Messages): { group: string; items: [keys: string, action: string][] }[] {
  const t = m.shortcuts
  return [
    { group: t.global, items: [['?', t.showTable], ['Esc', t.escape], ['⌘K / Ctrl K', t.pickSong]] },
    { group: t.practice, items: [
      [t.space, t.listen], ['Enter', t.follow], ['← →', t.steps], ['Shift ← →', t.bars],
      ['[ ]', t.tempo], ['H', t.hints], ['L', t.loop], ['M', t.metronome], ['F', t.focus],
    ] },
    { group: t.keyboard, items: [['A S D F G H J K L ;', t.whiteKeys], ['W E T Y U O P', t.blackKeys], ['Z / X', t.octaves], [t.shiftLetter, t.shiftHint]] },
  ]
}
