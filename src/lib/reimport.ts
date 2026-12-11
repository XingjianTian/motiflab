import type { Song } from '../types'

/** Fields the owner may have edited in the library; a re-import keeps them. */
const OWNER_FIELDS = ['title', 'artist', 'tags', 'difficulty', 'notes', 'addedAt'] as const

/** Overwrite with a freshly generated score but keep the owner's metadata. */
export function overwriteKeepingMetadata(existing: Song, fresh: Song): Song {
  const kept: Partial<Song> = {}
  OWNER_FIELDS.forEach((field) => {
    if (existing[field] !== undefined) (kept as Record<string, unknown>)[field] = existing[field]
  })
  return { ...fresh, ...kept, id: existing.id }
}

/** Save a regenerated score next to the old one: "-v2", "-v3"… ids and a 版本 suffix. */
export function asNewVersion(fresh: Song, existingIds: string[]): Song {
  let version = 2
  while (existingIds.includes(`${fresh.id}-v${version}`)) version += 1
  return { ...fresh, id: `${fresh.id}-v${version}`, title: `${fresh.title}（版本 ${version}）` }
}

/** Display name of the stages of a generation job. */
export const stageLabels: Record<string, string> = {
  queued: '排队中',
  separating: '分离人声',
  transcribing: '扒谱',
  quantizing: '量化',
  engraving: '排版',
  done: '完成',
  failed: '失败',
}
export const STAGE_ORDER = ['separating', 'transcribing', 'quantizing', 'engraving'] as const
