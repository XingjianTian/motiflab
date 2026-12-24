import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createLibraryMiddleware, isTransientReadError, parseLibraryDocument, readCloudText, scoreFolderOf } from './libraryBridge'

/* Runs the real middleware against a throwaway library folder — never the owner's library. */
let directory = ''
let server: Server
let base = ''

const oldDocument = {
  version: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  futureKey: { kept: true },
  songs: [
    { id: 'old', title: '旧曲', source: 'leadsheet', steps: [], scoreUrl: '/motiflab/api/library/files/%E6%97%A7%E6%9B%B2/%E6%97%A7%E6%9B%B2.pdf' },
    { id: 'plain', title: '没有附件', source: 'midi', steps: [] },
  ],
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'motiflab-library-test-'))
  await mkdir(join(directory, '旧曲'))
  await writeFile(join(directory, '旧曲', '旧曲.pdf'), 'pdf')
  await writeFile(join(directory, '旧曲', '旧曲.musicxml'), '<xml/>')
  await writeFile(join(directory, 'motiflab-library.json'), JSON.stringify(oldDocument))
  process.env.MOTIFLAB_LIBRARY_DIR = directory
  const middleware = createLibraryMiddleware()
  server = createServer((request, response) => { void middleware(request, response, () => { response.statusCode = 404; response.end() }) })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/motiflab/api/library`
})

afterAll(async () => {
  delete process.env.MOTIFLAB_LIBRARY_DIR
  await new Promise((resolve) => server.close(resolve))
  await rm(directory, { recursive: true, force: true })
})

const json = (method: string, body?: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
const stored = async () => JSON.parse(await readFile(join(directory, 'motiflab-library.json'), 'utf8'))

describe('library bridge', () => {
  it('parses old documents (songs only) with empty collections', () => {
    expect(parseLibraryDocument(JSON.stringify({ songs: [] }))).toMatchObject({ songs: [], playlists: [], favorites: [], sessions: [] })
    expect(parseLibraryDocument(null).songs).toEqual([])
    expect(scoreFolderOf({ scoreUrl: '/api/library/files/..%2F/x.pdf' })).toBeNull()
  })

  it('loads an old library file and returns empty playlists, favorites and sessions', async () => {
    const snapshot = await (await fetch(base)).json()
    expect(snapshot.songs.map((song: { id: string }) => song.id)).toEqual(['old', 'plain'])
    expect([snapshot.playlists, snapshot.favorites, snapshot.sessions]).toEqual([[], [], []])
  })

  it('reads Chinese default names, keys and tags exactly as saved', () => {
    const songs = [{ id: 'c', title: '自由弹奏 12/1 20:15', artist: '自由弹奏录音', key: 'G 大调', level: '我的录音', tags: ['录音'], source: 'midi', steps: [] }]
    const playlists = [{ id: 'p', name: '新歌单 2', songIds: ['c'], createdAt: 'T' }]
    const sessions = [{ id: 's', songId: 'morning-motif', songTitle: '晨光动机', startedAt: '2026-12-10T10:00:00Z' }]
    const document = parseLibraryDocument(JSON.stringify({ songs, playlists, favorites: ['c'], sessions }))
    expect([document.songs, document.playlists, document.favorites, document.sessions]).toEqual([songs, playlists, ['c'], sessions])
  })

  it('answers errors with a code next to the text', async () => {
    const response = await fetch(`${base}/sessions`, json('POST', { songId: 'x' }))
    expect(await response.json()).toMatchObject({ error: '练习记录不完整。', code: 'sessionIncomplete' })
  })

  it('saves collections and sessions and keeps unknown keys and songs', async () => {
    const playlists = [{ id: 'p', name: '本周', songIds: ['old', 'plain'], createdAt: 'T' }]
    expect((await fetch(`${base}/collections`, json('PUT', { playlists, favorites: ['old', 'old'] }))).ok).toBe(true)
    expect((await fetch(`${base}/sessions`, json('POST', { id: 's1', songId: 'old', startedAt: '2026-12-10T10:00:00Z', durationSec: 60 }))).ok).toBe(true)
    expect((await fetch(`${base}/sessions`, json('POST', { songId: 'x' }))).status).toBe(500)
    const document = await stored()
    expect(document.futureKey).toEqual({ kept: true })
    expect(document.favorites).toEqual(['old'])
    expect(document.playlists[0].songIds).toEqual(['old', 'plain'])
    expect(document.sessions.map((session: { id: string }) => session.id)).toEqual(['s1'])
    expect(document.songs).toHaveLength(2)
  })

  it('keeps the copied score folder when a song is edited (no re-copy, no new folder)', async () => {
    const edited = { ...oldDocument.songs[0], title: '改过的名字', tags: ['流行'] }
    const saved = await (await fetch(`${base}/songs`, json('POST', edited))).json()
    expect(saved.scoreUrl).toBe(oldDocument.songs[0].scoreUrl)
    expect(existsSync(join(directory, '改过的名字'))).toBe(false)
  })

  it('lists files attached to a song', async () => {
    const { files } = await (await fetch(`${base}/songs/old/files`)).json()
    expect(files.map((file: { kind: string }) => file.kind)).toEqual(['MusicXML', 'PDF'])
    expect((await (await fetch(`${base}/songs/plain/files`)).json()).files).toEqual([])
  })

  it('deletes a song, keeping files unless asked, and drops it from playlists and favorites', async () => {
    const copy = { ...oldDocument.songs[0], id: 'copy', title: '副本' }
    await fetch(`${base}/songs`, json('POST', copy))
    // another song still uses the folder: files stay even with files=1
    let result = await (await fetch(`${base}/songs/copy?files=1`, { method: 'DELETE' })).json()
    expect(result.trashed).toBeNull()
    expect(existsSync(join(directory, '旧曲', '旧曲.pdf'))).toBe(true)
    result = await (await fetch(`${base}/songs/old?files=1`, { method: 'DELETE' })).json()
    expect(result.trashed).toMatch(/^\.trash\/旧曲-\d+$/)
    expect(existsSync(join(directory, '旧曲'))).toBe(false)
    expect(existsSync(join(directory, result.trashed, '旧曲.pdf'))).toBe(true)
    const document = await stored()
    expect(document.songs.map((song: { id: string }) => song.id)).toEqual(['plain'])
    expect(document.playlists[0].songIds).toEqual(['plain'])
    expect(document.favorites).toEqual([])
    expect(document.sessions).toHaveLength(1)
  })
})

describe('library bridge, phase 2', () => {
  it('stores arrangements, exports, backs up and merges an import', async () => {
    const arrangement = { id: 'arr-1', name: '编配', chords: ['C'], sections: [], tracks: [] }
    expect((await fetch(`${base}/arrangements/arr-1`, json('PUT', arrangement))).ok).toBe(true)
    expect((await fetch(`${base}/arrangements/other`, json('PUT', arrangement))).status).toBe(500)
    expect((await (await fetch(base)).json()).arrangements.map((item: { id: string }) => item.id)).toEqual(['arr-1'])
    const exported = await (await fetch(`${base}/export`)).json()
    expect(exported.arrangements).toHaveLength(1)
    const backup = await (await fetch(`${base}/backup`, { method: 'POST' })).json()
    expect(existsSync(backup.backup)).toBe(true)
    const merged = await (await fetch(`${base}/import`, json('POST', { songs: [{ id: 'new', title: '新', source: 'midi', steps: [] }, { id: 'plain', title: '改了', source: 'midi', steps: [] }], favorites: ['new'] }))).json()
    expect([merged.songs, merged.updated]).toEqual([1, 1])
    const document = await stored()
    expect(document.songs.map((song: { id: string; title: string }) => `${song.id}:${song.title}`)).toEqual(['plain:改了', 'new:新'])
    expect(document.favorites).toContain('new')
    expect(document.arrangements).toHaveLength(1)
    expect((await fetch(`${base}/import`, json('POST', {}))).status).toBe(500)
    expect((await fetch(`${base}/arrangements/arr-1`, { method: 'DELETE' })).ok).toBe(true)
    expect((await stored()).arrangements).toEqual([])
  })
})

/* Regression: a Google Drive file evicted to a placeholder failed to read with "Unknown system error -11". */
describe('readCloudText', () => {
  const driveError = () => Object.assign(new Error('Unknown system error -11: Unknown system error -11, read'), { errno: -11, code: 'Unknown system error -11' })

  it('recognises transient cloud read errors', () => {
    expect(isTransientReadError(driveError())).toBe(true)
    expect(isTransientReadError(Object.assign(new Error('x'), { code: 'EDEADLK' }))).toBe(true)
    expect(isTransientReadError(Object.assign(new Error('x'), { code: 'ENOENT' }))).toBe(false)
  })

  it('retries a busy placeholder until it downloads', async () => {
    let calls = 0
    const read = async () => { calls += 1; if (calls < 3) throw Object.assign(new Error('busy'), { code: 'EAGAIN' }); return Buffer.from('{"songs":[]}') }
    await expect(readCloudText('/x', { read, fallback: async () => Buffer.from('fallback'), delays: [1, 1, 1] })).resolves.toBe('{"songs":[]}')
    expect(calls).toBe(3)
  })

  it('reads through the helper at once when this process may not download placeholders (-11)', async () => {
    let calls = 0
    const read = async () => { calls += 1; throw driveError() }
    await expect(readCloudText('/x', { read, fallback: async () => Buffer.from('via helper'), delays: [1, 1, 1] })).resolves.toBe('via helper')
    expect(calls).toBe(1)
    await expect(readCloudText('/x', { read, fallback: async () => { throw new Error('helper failed') }, delays: [1] })).rejects.toThrow('曲库文件暂时读不出来')
  })

  it('falls back to the helper after retries, then reports a clear error', async () => {
    const read = async () => { throw Object.assign(new Error('busy'), { code: 'EAGAIN' }) }
    await expect(readCloudText('/x', { read, fallback: async () => Buffer.from('via cat'), delays: [1] })).resolves.toBe('via cat')
    await expect(readCloudText('/x', { read, fallback: async () => { throw new Error('cat failed') }, delays: [1] })).rejects.toThrow('曲库文件暂时读不出来')
  })

  it.runIf(process.platform === 'darwin')('reads a file through the real macOS helper', async () => {
    const path = join(directory, 'helper-read.json')
    await writeFile(path, '{"title":"诗与娴"}')
    const read = async () => { throw driveError() }
    await expect(readCloudText(path, { read })).resolves.toBe('{"title":"诗与娴"}')
  })

  it('does not hide real errors', async () => {
    const read = async () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }) }
    await expect(readCloudText('/x', { read, fallback: async () => Buffer.from('nope'), delays: [1] })).rejects.toThrow('missing')
  })
})
