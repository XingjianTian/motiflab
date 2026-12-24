import type { Song } from '../types'
import { versionTitle } from '../data/stored'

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
  return { ...fresh, id: `${fresh.id}-v${version}`, title: versionTitle(fresh.title, version) }
}

/** Stages of a generation job; their names are in the interface texts (`jobs.stages`). */
export const STAGE_ORDER = ['separating', 'transcribing', 'quantizing', 'engraving'] as const
