import { describe, expect, it } from 'vitest'
import { fetchLibrary, fetchLibraryWithRetry, LibraryUnavailableError } from './library'

/*
 * Regression: when the dev server could not read the Drive library file it
 * answered 500 (JSON), and the app treated that like "no library service",
 * silently showing only the built-in lessons (诗与娴 disappeared).
 */
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
const snapshot = { storage: '/Drive/MusicScore', songs: [{ id: 'leadsheet-shiyuxian_full', title: '诗与娴', source: 'leadsheet', steps: [] }], playlists: [] }
const sequence = (...responses: Response[]) => {
  let index = 0
  const calls: string[] = []
  const fetcher = (async (url: RequestInfo | URL) => { calls.push(String(url)); return responses[Math.min(index++, responses.length - 1)].clone() }) as typeof fetch
  return { fetcher, calls }
}

describe('fetchLibrary', () => {
  it('reads a snapshot', async () => {
    const { fetcher } = sequence(json(200, snapshot))
    const result = await fetchLibrary(fetcher)
    expect(result.songs.map((song) => song.title)).toEqual(['诗与娴'])
    expect(result.favorites).toEqual([])
  })

  it('treats a server error as a failed read, not as "no library"', async () => {
    const { fetcher } = sequence(json(500, { error: 'Unknown system error -11: Unknown system error -11, read' }))
    const error = await fetchLibrary(fetcher).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(LibraryUnavailableError)
    expect((error as Error).message).toContain('-11')
  })

  it('reports a missing service (static deploy answers HTML) as unavailable', async () => {
    const { fetcher } = sequence(new Response('<!doctype html>', { status: 404, headers: { 'Content-Type': 'text/html' } }))
    await expect(fetchLibrary(fetcher)).rejects.toBeInstanceOf(LibraryUnavailableError)
  })
})

describe('fetchLibraryWithRetry', () => {
  const noWait = async () => undefined

  it('retries server errors until the library answers', async () => {
    const { fetcher, calls } = sequence(json(500, { error: 'busy' }), json(500, { error: 'busy' }), json(200, snapshot))
    const result = await fetchLibraryWithRetry([1, 1, 1], fetcher, noWait)
    expect(result.songs).toHaveLength(1)
    expect(calls).toHaveLength(3)
  })

  it('gives up after the last retry with the server error', async () => {
    const { fetcher, calls } = sequence(json(500, { error: 'still busy' }))
    await expect(fetchLibraryWithRetry([1, 1], fetcher, noWait)).rejects.toThrow('still busy')
    expect(calls).toHaveLength(3)
  })

  it('does not retry when there is no library service', async () => {
    const { fetcher, calls } = sequence(new Response('nope', { status: 404, headers: { 'Content-Type': 'text/html' } }))
    await expect(fetchLibraryWithRetry([1, 1], fetcher, noWait)).rejects.toBeInstanceOf(LibraryUnavailableError)
    expect(calls).toHaveLength(1)
  })
})
