import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { basename, extname, join, resolve } from 'node:path'
import { CodedError, errorBody } from '../src/lib/codedError.ts'

/*
 * File-backed song library. Imported songs live in one JSON file inside a
 * folder of your choice (default: a Google Drive "MusicScore" folder synced by
 * Google Drive for desktop), and generated piano scores are copied next to it,
 * one folder per song, so they sync and can be opened outside MotifLab.
 *
 *   GET    /api/library                    -> { storage, songs, playlists, favorites, sessions }
 *   POST   /api/library/songs              -> upsert one song (JSON body), returns saved song
 *   DELETE /api/library/songs/:id[?files=1] -> remove a song entry; with files=1 its score folder
 *                                             is moved to <library>/.trash/ (unless another song uses it)
 *   GET    /api/library/songs/:id/files    -> [{ name, kind, url }] files attached to a song
 *   PUT    /api/library/collections        -> replace { playlists?, favorites? }
 *   PUT    /api/library/arrangements/:id   -> upsert one studio arrangement
 *   DELETE /api/library/arrangements/:id   -> remove one studio arrangement
 *   POST   /api/library/sessions           -> append one practice session
 *   GET    /api/library/files/:folder/:name -> a score file from the library folder
 *   POST   /api/library/reveal             -> open the library folder in Finder
 *   GET    /api/library/export             -> the whole library file, as a download
 *   POST   /api/library/backup             -> copy the library file into <library>/.backups/
 *   POST   /api/library/import             -> merge an exported library (backs up first)
 *
 * The file is { version, updatedAt, songs, playlists?, favorites?, sessions?, arrangements? }.
 * Files written by older versions (songs only) load unchanged, and keys this
 * version does not know are kept on save.
 */

const LIBRARY_FILE = 'motiflab-library.json'
const MAX_BODY_BYTES = 32 * 1024 * 1024
const MAX_SESSIONS = 5000
const TRASH = '.trash'
const contentTypes: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.musicxml': 'application/vnd.recordare.musicxml+xml',
  '.mid': 'audio/midi',
  '.mp3': 'audio/mpeg',
}
const fileKinds: Record<string, string> = { '.pdf': 'PDF', '.musicxml': 'MusicXML', '.mid': 'MIDI', '.mp3': 'MP3' }

type StoredSong = {
  id: string
  title: string
  source: string
  leadsheetId?: string
  scoreUrl?: string
  [field: string]: unknown
}

type LibraryDocument = {
  songs: StoredSong[]
  playlists: { id: string; name: string; songIds: string[]; [field: string]: unknown }[]
  favorites: string[]
  sessions: { id: string; songId: string; startedAt: string; [field: string]: unknown }[]
  arrangements: { id: string; [field: string]: unknown }[]
  /** keys written by other versions, kept as they are */
  rest: Record<string, unknown>
}

/** Read a stored document, tolerating files from older versions. */
export function parseLibraryDocument(text: string | null): LibraryDocument {
  const raw = text ? JSON.parse(text) as Record<string, unknown> : {}
  const { songs, playlists, favorites, sessions, arrangements, version: _version, updatedAt: _updatedAt, ...rest } = raw
  return {
    songs: Array.isArray(songs) ? songs as StoredSong[] : [],
    playlists: Array.isArray(playlists)
      ? (playlists as LibraryDocument['playlists']).filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && Array.isArray(item.songIds))
      : [],
    favorites: Array.isArray(favorites) ? (favorites as unknown[]).filter((id): id is string => typeof id === 'string') : [],
    sessions: Array.isArray(sessions) ? (sessions as LibraryDocument['sessions']).filter((item) => item && typeof item.id === 'string' && typeof item.songId === 'string') : [],
    arrangements: Array.isArray(arrangements) ? (arrangements as LibraryDocument['arrangements']).filter((item) => item && typeof item.id === 'string') : [],
    rest,
  }
}

export function serializeLibraryDocument(document: LibraryDocument, now = new Date()) {
  return JSON.stringify({
    ...document.rest,
    version: 1,
    updatedAt: now.toISOString(),
    songs: document.songs,
    playlists: document.playlists,
    favorites: document.favorites,
    sessions: document.sessions,
    arrangements: document.arrangements,
  }, null, 1)
}

/**
 * Merge an exported library into the current one: songs, playlists and
 * sessions by id (incoming wins), favourites as a union. Nothing is removed.
 */
export function mergeLibraryDocuments(current: LibraryDocument, incoming: LibraryDocument) {
  const byId = <T extends { id: string }>(base: T[], extra: T[]) => {
    const map = new Map(base.map((item) => [item.id, item]))
    extra.forEach((item) => map.set(item.id, item))
    return Array.from(map.values())
  }
  const songs = byId(current.songs, incoming.songs)
  const sessions = byId(current.sessions, incoming.sessions).sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
  return {
    document: {
      ...current,
      songs,
      playlists: byId(current.playlists, incoming.playlists),
      favorites: Array.from(new Set([...current.favorites, ...incoming.favorites])),
      sessions: sessions.slice(Math.max(0, sessions.length - MAX_SESSIONS)),
      arrangements: byId(current.arrangements, incoming.arrangements),
    },
    added: {
      songs: incoming.songs.filter((song) => !current.songs.some((item) => item.id === song.id)).length,
      updated: incoming.songs.filter((song) => current.songs.some((item) => item.id === song.id)).length,
      playlists: incoming.playlists.length,
      sessions: incoming.sessions.filter((session) => !current.sessions.some((item) => item.id === session.id)).length,
    },
  }
}

/** Folder of a song's copied score files, from its library scoreUrl. */
export function scoreFolderOf(song: { scoreUrl?: unknown }) {
  const match = typeof song.scoreUrl === 'string' ? /\/api\/library\/files\/([^/]+)\//.exec(song.scoreUrl) : null
  if (!match) return null
  const folder = decodeURIComponent(match[1])
  return folder === basename(folder) && !folder.startsWith('.') ? folder : null
}

/** Google Drive for desktop mounts drives under ~/Library/CloudStorage/GoogleDrive-<account>/<My Drive>. */
function findDriveFolder(folderName: string) {
  const cloud = join(homedir(), 'Library', 'CloudStorage')
  if (!existsSync(cloud)) return undefined
  for (const account of readdirSync(cloud).filter((name) => name.startsWith('GoogleDrive-'))) {
    for (const drive of ['My Drive', '我的云端硬盘']) {
      const candidate = join(cloud, account, drive, folderName)
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

const safeName = (name: string) => Array.from(name.trim())
  .filter((character) => character.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(character))
  .join('').replace(/^\.+/, '').slice(0, 80) || 'untitled'

function sendJson(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(data))
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk)
    if (size > MAX_BODY_BYTES) throw new CodedError('songTooLarge')
    chunks.push(Buffer.from(chunk))
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

/*
 * Google Drive for desktop (and iCloud) may evict the library file to a
 * "dataless" placeholder. Reading one makes the File Provider download it,
 * unless the reading process runs with macOS's "do not materialize dataless
 * files" I/O policy, which is inherited from whatever launched the dev server
 * (and by every child it spawns). Then the read fails with EDEADLK, which Node
 * reports as "Unknown system error -11", GET /api/library answered 500 and the
 * app showed only the built-in lessons.
 *
 * So: retry transient errors, then read through a helper process that turns
 * materialization back on for itself (setiopolicy_np) before reading.
 */
const TRANSIENT_READ_CODES = new Set(['EDEADLK', 'EAGAIN', 'EBUSY', 'ETIMEDOUT', 'EINTR', 'ECANCELED', 'EIO'])
export function isTransientReadError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const { code, errno } = error as { code?: unknown; errno?: unknown }
  return (typeof code === 'string' && (TRANSIENT_READ_CODES.has(code) || /^Unknown system error -(11|35)$/.test(code)))
    || errno === -11 || errno === -35
}

// JXA: IOPOL_TYPE_VFS_MATERIALIZE_DATALESS_FILES (3), IOPOL_SCOPE_PROCESS (0), IOPOL_MATERIALIZE_DATALESS_FILES_ON (2)
const MATERIALIZE_SCRIPT = `ObjC.import('Foundation')
ObjC.bindFunction('setiopolicy_np', ['int', ['int', 'int', 'int']])
function run(argv) {
  $.setiopolicy_np(3, 0, 2)
  const data = $.NSData.dataWithContentsOfFile(argv[0])
  if (data.isNil()) throw new Error('cannot read ' + argv[0])
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(data)
}`
/** EDEADLK: the process may not download dataless files (see above). */
export function isMaterializationDenied(error: unknown) {
  const { code, errno } = (error ?? {}) as { code?: unknown; errno?: unknown }
  return code === 'EDEADLK' || code === 'Unknown system error -11' || errno === -11
}

const helperRead = (path: string) => new Promise<Buffer>((resolvePromise, reject) => {
  const [command, args] = process.platform === 'darwin'
    ? ['/usr/bin/osascript', ['-l', 'JavaScript', '-e', MATERIALIZE_SCRIPT, path]]
    : ['/bin/cat', [path]]
  execFile(command, args, { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, timeout: 60_000 }, (error, stdout) => (error ? reject(error) : resolvePromise(stdout)))
})
const pause = (ms: number) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

type CloudReadOptions = { read?: (file: string) => Promise<Buffer>; fallback?: (file: string) => Promise<Buffer>; delays?: number[] }

/** Read a file that may be a cloud placeholder: retry transient errors, then read through helperRead. */
export async function readCloudFile(
  path: string,
  { read = (file: string) => readFile(file), fallback = helperRead, delays = [250, 750, 1500] }: CloudReadOptions = {},
): Promise<Buffer> {
  let lastError: unknown
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      return await read(path)
    } catch (error) {
      if (!isTransientReadError(error)) throw error
      lastError = error
      // materialization is off for this process: retrying cannot help, the helper can
      if (isMaterializationDenied(error)) break
      if (attempt < delays.length) await pause(delays[attempt])
    }
  }
  try {
    return await fallback(path)
  } catch {
    const detail = lastError instanceof Error ? lastError.message : String(lastError)
    throw new CodedError('cloudRead', { detail })
  }
}

export async function readCloudText(path: string, options?: CloudReadOptions) {
  return (await readCloudFile(path, options)).toString('utf8')
}

export function createLibraryMiddleware() {
  const directory = resolve(process.env.MOTIFLAB_LIBRARY_DIR
    ?? findDriveFolder(process.env.MOTIFLAB_LIBRARY_FOLDER ?? 'MusicScore')
    ?? 'library-data')
  const libraryPath = join(directory, LIBRARY_FILE)
  const backup = async () => {
    if (!existsSync(libraryPath)) return null
    const folder = join(directory, '.backups')
    await mkdir(folder, { recursive: true })
    const target = join(folder, `motiflab-library-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    await writeFile(target, await readCloudFile(libraryPath))
    return target
  }
  const leadsheetOutput = join(resolve(process.env.MOTIFLAB_LEADSHEET_DIR ?? '../leadsheet-local'), 'output')
  let queue: Promise<unknown> = Promise.resolve()

  const load = async (): Promise<LibraryDocument> => parseLibraryDocument(existsSync(libraryPath) ? await readCloudText(libraryPath) : null)
  const save = async (document: LibraryDocument) => {
    await mkdir(directory, { recursive: true })
    const temporary = `${libraryPath}.${process.pid}.tmp`
    await writeFile(temporary, serializeLibraryDocument(document))
    await rename(temporary, libraryPath)
  }
  // serialize read-modify-write cycles so concurrent requests never lose a song
  const mutate = <T>(change: (document: LibraryDocument) => Promise<{ document: LibraryDocument; result: T }>) => {
    const next = queue.then(async () => {
      const { document, result } = await change(await load())
      await save(document)
      return result
    })
    queue = next.catch(() => undefined)
    return next
  }

  /** Copy a generated leadsheet's PDF / MusicXML / MIDI (and MP3 for transcriptions) into <library>/<title>/ and point scoreUrl at it. */
  const attachScoreFiles = async (song: StoredSong, prefix: string) => {
    // already copied (e.g. a metadata edit or a duplicate): keep pointing at the same files
    if (scoreFolderOf(song)) return song
    if (song.source !== 'leadsheet' || !song.leadsheetId || song.leadsheetId !== basename(song.leadsheetId)) return song
    const documentPath = join(leadsheetOutput, `${song.leadsheetId}.json`)
    if (!existsSync(documentPath)) return song
    const document = JSON.parse(await readFile(documentPath, 'utf8')) as { files?: Record<string, Record<string, string>> }
    const files = document.files?.piano ?? document.files?.block ?? Object.values(document.files ?? {})[0] ?? {}
    const folder = safeName(song.title)
    await mkdir(join(directory, folder), { recursive: true })
    let pdf: string | undefined
    for (const [kind, name] of Object.entries(files)) {
      const source = join(leadsheetOutput, basename(name))
      if (!existsSync(source)) continue
      const target = `${folder}${extname(name)}`
      await copyFile(source, join(directory, folder, target))
      if (kind === 'pdf') pdf = target
    }
    return pdf
      ? { ...song, scoreUrl: `${prefix}/api/library/files/${encodeURIComponent(folder)}/${encodeURIComponent(pdf)}` }
      : song
  }

  return async (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname)
    const prefix = pathname.startsWith('/motiflab/') ? '/motiflab' : ''
    const route = pathname.slice(prefix.length)
    if (route !== '/api/library' && !route.startsWith('/api/library/')) {
      next()
      return
    }

    try {
      if (request.method === 'GET' && route === '/api/library') {
        const { songs, playlists, favorites, sessions, arrangements } = await load()
        sendJson(response, 200, { storage: directory, songs, playlists, favorites, sessions, arrangements })
        return
      }
      if (request.method === 'POST' && route === '/api/library/reveal') {
        await mkdir(directory, { recursive: true })
        const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
        await new Promise<void>((done, fail) => execFile(opener, [directory], (error) => (error && process.platform !== 'win32' ? fail(error) : done())))
        sendJson(response, 200, { ok: true, storage: directory })
        return
      }
      if (request.method === 'GET' && route === '/api/library/export') {
        const text = serializeLibraryDocument(await load())
        response.statusCode = 200
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Content-Disposition', `attachment; filename="motiflab-library-${new Date().toISOString().slice(0, 10)}.json"`)
        response.end(text)
        return
      }
      if (request.method === 'POST' && route === '/api/library/backup') {
        const target = await backup()
        sendJson(response, 200, { ok: true, backup: target })
        return
      }
      if (request.method === 'POST' && route === '/api/library/import') {
        const incoming = parseLibraryDocument(JSON.stringify(await readBody(request)))
        if (!incoming.songs.length && !incoming.playlists.length && !incoming.sessions.length) throw new CodedError('importEmpty')
        const saved = await backup()
        const added = await mutate(async (document) => {
          const merged = mergeLibraryDocuments(document, incoming)
          return { document: merged.document, result: merged.added }
        })
        sendJson(response, 200, { ok: true, backup: saved, ...added })
        return
      }
      const arrangement = /^\/api\/library\/arrangements\/([^/]+)$/.exec(route)
      if (arrangement && (request.method === 'PUT' || request.method === 'DELETE')) {
        const body = request.method === 'PUT' ? await readBody(request) as { id?: unknown } : null
        if (body && body.id !== arrangement[1]) throw new CodedError('arrangementIncomplete')
        await mutate(async (document) => {
          const others = document.arrangements.filter((item) => item.id !== arrangement[1])
          return { document: { ...document, arrangements: body ? [...others, body as LibraryDocument['arrangements'][number]] : others }, result: null }
        })
        sendJson(response, 200, { ok: true })
        return
      }
      if (request.method === 'PUT' && route === '/api/library/collections') {
        const body = await readBody(request) as { playlists?: unknown; favorites?: unknown }
        const parsed = parseLibraryDocument(JSON.stringify(body ?? {}))
        const saved = await mutate(async (document) => {
          const next = {
            ...document,
            ...(Array.isArray(body?.playlists) ? { playlists: parsed.playlists } : {}),
            ...(Array.isArray(body?.favorites) ? { favorites: Array.from(new Set(parsed.favorites)) } : {}),
          }
          return { document: next, result: { playlists: next.playlists, favorites: next.favorites } }
        })
        sendJson(response, 200, saved)
        return
      }
      if (request.method === 'POST' && route === '/api/library/sessions') {
        const body = await readBody(request) as LibraryDocument['sessions'][number]
        if (!body || typeof body.id !== 'string' || typeof body.songId !== 'string' || typeof body.startedAt !== 'string') {
          throw new CodedError('sessionIncomplete')
        }
        await mutate(async (document) => {
          const sessions = [...document.sessions.filter((item) => item.id !== body.id), body]
          return { document: { ...document, sessions: sessions.slice(Math.max(0, sessions.length - MAX_SESSIONS)) }, result: null }
        })
        sendJson(response, 200, body)
        return
      }
      const songFiles = /^\/api\/library\/songs\/([^/]+)\/files$/.exec(route)
      if (request.method === 'GET' && songFiles) {
        const song = (await load()).songs.find((item) => item.id === songFiles[1])
        const folder = song ? scoreFolderOf(song) : null
        const files = folder && existsSync(join(directory, folder))
          ? (await readdir(join(directory, folder))).filter((name) => fileKinds[extname(name)]).sort().map((name) => ({
            name,
            kind: fileKinds[extname(name)],
            url: `${prefix}/api/library/files/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`,
          }))
          : []
        sendJson(response, 200, { folder, files })
        return
      }
      if (request.method === 'POST' && route === '/api/library/songs') {
        const body = await readBody(request) as StoredSong
        if (!body || typeof body.id !== 'string' || typeof body.title !== 'string' || !Array.isArray(body.steps)) {
          throw new CodedError('songIncomplete')
        }
        const song = await attachScoreFiles(body, prefix)
        await mutate(async (document) => {
          const { songs } = document
          const index = songs.findIndex((item) => item.id === song.id)
          return { document: { ...document, songs: index >= 0 ? songs.map((item, i) => (i === index ? song : item)) : [...songs, song] }, result: null }
        })
        sendJson(response, 200, song)
        return
      }
      const remove = /^\/api\/library\/songs\/([^/]+)$/.exec(route)
      if (request.method === 'DELETE' && remove) {
        const withFiles = new URL(request.url ?? '/', 'http://127.0.0.1').searchParams.get('files') === '1'
        const trashed = await mutate(async (document) => {
          const song = document.songs.find((item) => item.id === remove[1])
          const songs = document.songs.filter((item) => item.id !== remove[1])
          let moved: string | null = null
          const folder = song ? scoreFolderOf(song) : null
          // never touch files another song still points at (duplicates share them)
          if (withFiles && folder && !songs.some((item) => scoreFolderOf(item) === folder) && existsSync(join(directory, folder))) {
            await mkdir(join(directory, TRASH), { recursive: true })
            moved = join(TRASH, `${folder}-${Date.now()}`)
            await rename(join(directory, folder), join(directory, moved))
          }
          return {
            document: {
              ...document,
              songs,
              playlists: document.playlists.map((playlist) => ({ ...playlist, songIds: playlist.songIds.filter((id) => id !== remove[1]) })),
              favorites: document.favorites.filter((id) => id !== remove[1]),
            },
            result: moved,
          }
        })
        sendJson(response, 200, { ok: true, trashed })
        return
      }
      const file = /^\/api\/library\/files\/([^/]+)\/([^/]+)$/.exec(route)
      if (request.method === 'GET' && file) {
        const [folder, name] = [file[1], file[2]]
        const path = join(directory, folder, name)
        if (folder !== basename(folder) || name !== basename(name) || folder.startsWith('.') || !contentTypes[extname(name)] || !existsSync(path)) {
          throw new CodedError('fileNotFound')
        }
        response.statusCode = 200
        response.setHeader('Content-Type', contentTypes[extname(name)])
        response.end(await readCloudFile(path))
        return
      }
      sendJson(response, 405, errorBody(new CodedError('unsupportedRequest'), 'unsupportedRequest'))
    } catch (error) {
      sendJson(response, 500, errorBody(error, 'libraryIo'))
    }
  }
}
