import { describe, expect, it } from 'vitest'
import { stageFromLog } from './leadsheetBridge'

describe('generation job stages', () => {
  it('reads milestones from the pipeline log', () => {
    expect(stageFromLog('[demucs] 41.2 s')).toMatchObject({ stage: 'transcribing' })
    expect(stageFromLog('piano_transcription: 2210 notes on the accompaniment')).toMatchObject({ stage: 'quantizing' })
    expect(stageFromLog('41 chord changes: 0:C ...')).toMatchObject({ stage: 'engraving' })
    expect(stageFromLog("wrote ['a.pdf']")?.progress).toBeGreaterThan(0.9)
    expect(stageFromLog('something else')).toBeNull()
  })
})
