import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, join, parse, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { normalizeBtcLabel } from '../src/lib/chords.ts'
import { CodedError, errorBody } from '../src/lib/codedError.ts'

const MAX_UPLOAD_BYTES = 150 * 1024 * 1024
const supportedExtensions = new Set(['.mp3', '.mp4', '.webm'])
const dockerCommand = process.env.MOTIFLAB_DOCKER
  ?? ['/usr/local/bin/docker', '/opt/homebrew/bin/docker'].find((path) => existsSync(path))
  ?? 'docker'

function run(command: string, args: string[], timeout = 20_000) {
  return new Promise<string>((resolveOutput, reject) => {
    execFile(command, args, { encoding: 'utf8', timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const detail = stderr.trim() || error.message
        reject(new Error(detail.slice(-1800)))
        return
      }
      resolveOutput(stdout.trim())
    })
  })
}

async function ensureDocker() {
  try {
    await run(dockerCommand, ['info', '--format', '{{.ServerVersion}}'], 10_000)
    return
  } catch {
    if (process.platform !== 'darwin') throw new CodedError('dockerStopped')
    await run('open', ['-a', 'Docker'])
  }
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await wait(2000)
    try {
      await run(dockerCommand, ['info', '--format', '{{.ServerVersion}}'], 5000)
      return
    } catch { /* Docker Desktop is still starting. */ }
  }
  throw new CodedError('dockerTimeout')
}

async function ensureContainer(container: string) {
  await ensureDocker()
  let running: string
  try {
    running = await run(dockerCommand, ['inspect', container, '--format', '{{.State.Running}}'])
  } catch {
    throw new CodedError('containerMissing', { container })
  }
  if (running !== 'true') await run(dockerCommand, ['start', container])
}

async function readUpload(request: IncomingMessage) {
  const declaredSize = Number(request.headers['content-length'] ?? 0)
  if (declaredSize > MAX_UPLOAD_BYTES) throw new CodedError('audioTooLarge')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += Buffer.byteLength(chunk)
    if (size > MAX_UPLOAD_BYTES) throw new CodedError('audioTooLarge')
    chunks.push(Buffer.from(chunk))
  }
  if (!size) throw new CodedError('audioEmpty')
  return Buffer.concat(chunks)
}

function sendJson(response: ServerResponse, status: number, data: unknown) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(data))
}

export function createChordFlaskMiddleware() {
  const mediaDirectory = resolve(process.env.MOTIFLAB_CHORDFLASK_MEDIA ?? '../chordflask-local/media')
  const container = process.env.MOTIFLAB_CHORDFLASK_CONTAINER ?? 'chordflask-tempo16'
  const btcRuntime = resolve(process.env.MOTIFLAB_BTC_RUNTIME ?? '../../envs/chordflask-btc')

  return async (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    if (!['/api/audio-analysis', '/motiflab/api/audio-analysis'].includes(pathname)) {
      next()
      return
    }
    if (request.method === 'GET') {
      sendJson(response, 200, { ready: true, engine: 'ChordFlask' })
      return
    }
    if (request.method !== 'POST') {
      sendJson(response, 405, errorBody(new CodedError('methodNotAllowed'), 'methodNotAllowed'))
      return
    }

    try {
      const encodedName = request.headers['x-file-name']
      if (typeof encodedName !== 'string') throw new CodedError('audioNameMissing')
      const originalName = basename(decodeURIComponent(encodedName))
      const extension = extname(originalName).toLowerCase()
      if (!supportedExtensions.has(extension)) throw new CodedError('chordflaskFormats')
      const safeName = Array.from(originalName)
        .filter((character) => character.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(character))
        .join('').slice(-140)
      const storedName = `${randomUUID()}-${safeName}`

      await mkdir(mediaDirectory, { recursive: true })
      const mediaPath = join(mediaDirectory, storedName)
      await writeFile(mediaPath, await readUpload(request), { flag: 'wx' })
      await ensureContainer(container)
      await run(dockerCommand, [
        'exec', container, '/opt/chordflask/chordflask-analyze', `/music/${storedName}`,
      ], 15 * 60 * 1000)

      const analysisPath = join(mediaDirectory, '.chordflask', `${parse(storedName).name}.json`)
      const document = JSON.parse(await readFile(analysisPath, 'utf8'))
      let chordTrack = document.chord_tracks?.chordino ?? Object.values(document.chord_tracks ?? {})[0]
      const rhythmTrack = document.rhythm_tracks?.qm_barbeattracker ?? Object.values(document.rhythm_tracks ?? {})[0]
      const analyzer = request.headers['x-chord-analyzer'] === 'btc' ? 'btc' : 'chordino'
      if (analyzer === 'btc') {
        const python = process.env.MOTIFLAB_BTC_PYTHON ?? join(btcRuntime, 'bin', 'python')
        const predictor = join(btcRuntime, 'share', 'chordflask-btc', 'predict_raw.py')
        if (!existsSync(python) || !existsSync(predictor)) {
          throw new CodedError('btcMissing')
        }
        const rawEvents = JSON.parse(await run(python, [predictor, mediaPath, '--device', 'cpu'], 15 * 60 * 1000))
        if (!Array.isArray(rawEvents)) throw new CodedError('btcInvalid')
        chordTrack = {
          chords: rawEvents.map((entry) => ({
            timestamp: Number(entry.timestamp),
            chord: normalizeBtcLabel(String(entry.chord)),
          })),
        }
      }
      if (!chordTrack?.chords?.length) throw new CodedError('analysisEmpty')

      sendJson(response, 200, {
        fileName: originalName,
        engine: analyzer === 'btc' ? 'ChordFlask / BTC' : 'ChordFlask / Chordino',
        bpm: rhythmTrack?.bpm ?? null,
        meter: rhythmTrack?.meter_signature ?? 4,
        chords: chordTrack.chords,
        beatTimes: rhythmTrack?.beat_times ?? [],
        beatNumbers: rhythmTrack?.beat_numbers ?? [],
      })
    } catch (error) {
      sendJson(response, 500, errorBody(error, 'analysisFailed'))
    }
  }
}
