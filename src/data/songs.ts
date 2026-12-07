import type { Song } from '../types'

const step = (id: string, notes: number[], label: string, numeral: string, hand: 'left' | 'right' | 'both' = 'right') => ({
  id,
  notes,
  label,
  numeral,
  hand,
})

export const builtInSongs: Song[] = [
  {
    id: 'morning-motif',
    title: '晨光动机',
    artist: 'MotifLab 原创练习',
    key: 'C 大调',
    bpm: 76,
    level: '入门',
    source: 'builtin',
    lastPlayed: '今天',
    steps: [
      step('m1', [60], 'C', '1'),
      step('m2', [62], 'D', '2'),
      step('m3', [64], 'E', '3'),
      step('m4', [65], 'F', '4'),
      step('m5', [67], 'G', '5'),
      step('m6', [65], 'F', '4'),
      step('m7', [64], 'E', '3'),
      step('m8', [62], 'D', '2'),
      step('m9', [60, 64, 67], 'C', '1 · 3 · 5', 'both'),
      step('m10', [65, 69, 72], 'F', '4 · 6 · 1', 'both'),
      step('m11', [67, 71, 74], 'G', '5 · 7 · 2', 'both'),
      step('m12', [60, 64, 67], 'C', '1 · 3 · 5', 'both'),
    ],
  },
  {
    id: 'evening-air',
    title: '晚风四小节',
    artist: 'MotifLab 原创练习',
    key: 'C 大调',
    bpm: 88,
    level: '和弦入门',
    source: 'builtin',
    steps: [
      step('e1', [60, 64, 67], 'C', 'I', 'both'),
      step('e2', [67, 71, 74], 'G', 'V', 'both'),
      step('e3', [69, 72, 76], 'Am', 'vi', 'both'),
      step('e4', [65, 69, 72], 'F', 'IV', 'both'),
    ],
  },
  {
    id: 'first-scale',
    title: '第一条 C 大调',
    artist: '识谱与垫位',
    key: 'C 大调',
    bpm: 64,
    level: '零基础',
    source: 'builtin',
    steps: [
      step('s1', [60], 'C', '1'), step('s2', [62], 'D', '2'),
      step('s3', [64], 'E', '3'), step('s4', [65], 'F', '4'),
      step('s5', [67], 'G', '5'), step('s6', [69], 'A', '6'),
      step('s7', [71], 'B', '7'), step('s8', [72], 'C', '1'),
    ],
  },
]
