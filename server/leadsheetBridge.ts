import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, join, resolve } from 'node:path'
import { CodedError, errorBody, type ErrorBody } from '../src/lib/codedError.ts'

/*
 * Local bridge to the song-to-piano pipelines in ../leadsheet-local. Both write
 * a two-hand score (MusicXML / PDF / MIDI) and a JSON document MotifLab turns
 * into practice steps:
 *
 * - piano (default), piano_transcribe.py: Demucs -> ByteDance piano_transcription
 *   of the accompaniment, unfiltered, with the sung melody on top in the right hand
 * - simple ("简易版"), leadsheet.py: sung melody + detected chords, block left hand
 *
 *   GET  /api/leadsheet                 -> { ready, variants, items: summary[] }
 *   GET  /api/leadsheet/items/:id       -> full JSON document
 *   GET  /api/leadsheet/files/:id/:name -> generated PDF / MusicXML / MIDI / MP3
 *   POST /api/leadsheet                 -> upload audio (X-Variant: piano | simple), run pipeline, return document
 *   POST /api/leadsheet/jobs            -> same upload, returns { job } at once; the pipeline runs in the background
 *   GET  /api/leadsheet/jobs            -> jobs of this server session (stage, progress, result id or error)
 *   DELETE /api/leadsheet/jobs/:id      -> forget a finished job
 *   DELETE /api/leadsheet/items/:id     -> move a generated score's files to output/.trash
 */

export type JobStage = 'queued' | 'separating' | 'transcribing' | 'quantizing' | 'engraving' | 'done' | 'failed'
export type LeadsheetJob = {
  id: string
  variant: LeadsheetVariant
  title: string
  fileName: string
  stage: JobStage
  /** 0–1, from the pipeline's log lines */
  progress: number
  startedAt: string
  finishedAt?: string
  /** generated document id when done */
  documentId?: string
} & ErrorBody

/** Pipeline log line -> stage reached (both scripts print these milestones). */
export function stageFromLog(line: string): { stage: JobStage; progress: number } | null {
  if (/^\[demucs\]|reusing stems|separat/i.test(line)) return { stage: 'transcribing', progress: 0.35 }
  if (/^tracked .* BPM/.test(line)) return { stage: 'transcribing', progress: 0.4 }
  if (/piano_transcription:/.test(line)) return { stage: 'quantizing', progress: 0.7 }
  if (/^quantized:|^melody|^key:/.test(line)) return { stage: 'quantizing', progress: 0.78 }
  if (/chord changes|^bar phase|right hand/.test(line)) return { stage: 'engraving', progress: 0.88 }
  if (/^wrote/.test(line)) return { stage: 'engraving', progress: 0.96 }
  return null
}

const MAX_UPLOAD_BYTES = 150 * 1024 * 1024
const supportedExtensions = new Set(['.mp3', '.m4a', '.flac', '.wav', '.ogg', '.mp4', '.webm'])
const contentTypes: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.musicxml': 'application/vnd.recordare.musicxml+xml',
  '.mid': 'audio/midi',
  '.mp3': 'audio/mpeg',
}

export type LeadsheetVariant = 'piano' | 'simple'

export type LeadsheetDocument = {
  version: number
  kind?: LeadsheetVariant
  id: string
  title: string
  sourceFile: string
  key: { tonic: string; mode: 'major' | 'minor'; sharps: number }
  bpm: number
  meter: number
  totalBeats: number
  melody: { beat: number; duration: number; midi: number }[]
  chords: { beat: number; duration: number; symbol: string; leftHand: number[] }[]
  files: Record<string, Record<string, string>>
  notes?: { beat: number; duration: number; midi: number; hand: 'left' | 'right'; velocity?: number; melody?: boolean }[]
}

const mainFiles = (document: LeadsheetDocument) => document.files.piano ?? document.files.block ?? Object.values(document.files)[0] ?? {}

function run(command: string, args: string[], cwd: string, timeout: number) {
  return new Promise<string>((resolveOutput, reject) => {
    // dev servers started from GUI apps often lack Homebrew in PATH (ffmpeg, mscore)
    const path = ['/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].filter(Boolean).join(':')
    execFile(command, args, { cwd, env: { ...process.env, PATH: path }, encoding: 'utf8', timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error((stderr.trim() || error.message).slice(-1800)))
        return
      }
      resolveOutput(stdout.trim())
    })
  })
}

async function readUpload(request: IncomingMessage) {
  if (Number(request.headers['content-length'] ?? 0) > MAX_UPLOAD_BYTES) throw new CodedError('audioTooLarge')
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

/** Run a command and report each output line (stdout and stderr) as it arrives. */
function runStreaming(command: string, args: string[], cwd: string, timeout: number, onLine: (line: string) => void) {
  return new Promise<void>((resolveRun, reject) => {
    const path = ['/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].filter(Boolean).join(':')
    const child = spawn(command, args, { cwd, env: { ...process.env, PATH: path, PYTHONUNBUFFERED: '1' } })
    let tail = ''
    const timer = setTimeout(() => child.kill('SIGTERM'), timeout)
    const feed = (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      tail = (tail + text).slice(-1800)
      text.split(/\r?\n/).filter(Boolean).forEach(onLine)
    }
    child.stdout.on('data', feed)
    child.stderr.on('data', feed)
    child.on('error', (error) => { clearTimeout(timer); reject(error) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolveRun()
      else reject(tail.trim() ? new Error(tail.trim()) : new CodedError('pipelineExit', { code: String(code) }))
    })
  })
}

const safeFileName = (name: string) => Array.from(name)
  .filter((character) => character.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(character))
  .join('').slice(-120)

export function createLeadsheetMiddleware() {
  const pipelineDirectory = resolve(process.env.MOTIFLAB_LEADSHEET_DIR ?? '../leadsheet-local')
  const python = process.env.MOTIFLAB_LEADSHEET_PYTHON ?? join(pipelineDirectory, '.venv', 'bin', 'python')
  const scripts: Record<LeadsheetVariant, string> = {
    piano: join(pipelineDirectory, 'piano_transcribe.py'),
    simple: join(pipelineDirectory, 'leadsheet.py'),
  }
  const checkpoint = join(pipelineDirectory, 'models', 'note_F1=0.9677_pedal_F1=0.9186.pth')
  const outputDirectory = join(pipelineDirectory, 'output')
  const uploadDirectory = join(pipelineDirectory, 'uploads')

  const jobs = new Map<string, LeadsheetJob>()

  /** Store an upload and return the pipeline command for it. */
  const prepare = async (request: IncomingMessage, variant: LeadsheetVariant) => {
    const encodedName = request.headers['x-file-name']
    if (typeof encodedName !== 'string') throw new CodedError('audioNameMissing')
    const originalName = basename(decodeURIComponent(encodedName))
    if (!supportedExtensions.has(extname(originalName).toLowerCase())) {
      throw new CodedError('leadsheetFormats')
    }
    const encodedTitle = request.headers['x-title']
    const title = typeof encodedTitle === 'string' && encodedTitle
      ? decodeURIComponent(encodedTitle).slice(0, 80)
      : originalName.replace(/\.[^.]+$/, '')
    await mkdir(uploadDirectory, { recursive: true })
    const storedPath = join(uploadDirectory, `${randomUUID().slice(0, 8)}-${safeFileName(originalName)}`)
    await writeFile(storedPath, await readUpload(request), { flag: 'wx' })
    const stem = basename(storedPath, extname(storedPath))
    return variant === 'piano'
      ? { originalName, title, documentId: `${stem}_piano`, timeout: 30 * 60 * 1000, args: ['-W', 'ignore', scripts.piano, storedPath, '--title', title, '--name', `${stem}_piano`] }
      : { originalName, title, documentId: stem, timeout: 20 * 60 * 1000, args: ['-W', 'ignore', scripts.simple, storedPath, '--title', title, '--styles', 'block'] }
  }

  const readDocument = async (id: string) => {
    // ids are file stems inside the output directory; refuse anything path-like
    if (!id || id !== basename(id) || id.startsWith('.')) throw new CodedError('scoreIdInvalid')
    const path = join(outputDirectory, `${id}.json`)
    if (!existsSync(path)) throw new CodedError('scoreNotFound')
    return JSON.parse(await readFile(path, 'utf8')) as LeadsheetDocument
  }

  const listDocuments = async () => {
    if (!existsSync(outputDirectory)) return []
    const names = (await readdir(outputDirectory)).filter((name) => name.endsWith('.json'))
    const items = await Promise.all(names.map(async (name) => {
      try {
        const document = await readDocument(name.slice(0, -5))
        const { mtime } = await stat(join(outputDirectory, name))
        return {
          id: document.id, kind: document.kind ?? 'simple', title: document.title, key: document.key, bpm: document.bpm,
          bars: Math.ceil(document.totalBeats / (document.meter || 4)),
          chordCount: document.chords.length, noteCount: document.notes?.length ?? document.melody.length,
          pdf: mainFiles(document).pdf, createdAt: mtime.toISOString(),
        }
      } catch { return null }
    }))
    return items.filter((item) => item !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  return async (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname)
    const route = pathname.replace(/^\/motiflab/, '')
    if (route !== '/api/leadsheet' && !route.startsWith('/api/leadsheet/')) {
      next()
      return
    }
    const variants: Record<LeadsheetVariant, boolean> = {
      piano: existsSync(python) && existsSync(scripts.piano) && existsSync(checkpoint),
      simple: existsSync(python) && existsSync(scripts.simple),
    }
    const ready = variants.piano || variants.simple

    try {
      if (request.method === 'GET' && route === '/api/leadsheet') {
        sendJson(response, 200, { ready, variants, items: await listDocuments() })
        return
      }
      const item = /^\/api\/leadsheet\/items\/([^/]+)$/.exec(route)
      if (request.method === 'GET' && item) {
        sendJson(response, 200, await readDocument(item[1]))
        return
      }
      if (request.method === 'DELETE' && item) {
        const document = await readDocument(item[1])
        const trash = join(outputDirectory, '.trash')
        await mkdir(trash, { recursive: true })
        const names = [`${item[1]}.json`, ...Object.values(document.files).flatMap((entry) => Object.values(entry))]
        for (const name of Array.from(new Set(names))) {
          if (name === basename(name) && existsSync(join(outputDirectory, name))) await rename(join(outputDirectory, name), join(trash, name))
        }
        sendJson(response, 200, { ok: true })
        return
      }
      if (request.method === 'GET' && route === '/api/leadsheet/jobs') {
        sendJson(response, 200, { jobs: Array.from(jobs.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt)) })
        return
      }
      const jobRoute = /^\/api\/leadsheet\/jobs\/([^/]+)$/.exec(route)
      if (request.method === 'DELETE' && jobRoute) {
        const job = jobs.get(jobRoute[1])
        if (job && job.stage !== 'done' && job.stage !== 'failed') throw new CodedError('jobRunning')
        jobs.delete(jobRoute[1])
        sendJson(response, 200, { ok: true })
        return
      }
      if (request.method === 'POST' && route === '/api/leadsheet/jobs') {
        const variant: LeadsheetVariant = request.headers['x-variant'] === 'simple' ? 'simple' : 'piano'
        if (!variants[variant]) throw new CodedError('pipelineMissing')
        const plan = await prepare(request, variant)
        const job: LeadsheetJob = {
          id: randomUUID(), variant, title: plan.title, fileName: plan.originalName,
          stage: 'separating', progress: 0.05, startedAt: new Date().toISOString(),
        }
        jobs.set(job.id, job)
        // runs after the response: the page (or the whole tab) may close meanwhile
        void runStreaming(python, plan.args, pipelineDirectory, plan.timeout, (line) => {
          const reached = stageFromLog(line)
          if (reached && reached.progress > job.progress) Object.assign(job, reached)
        }).then(async () => {
          await readDocument(plan.documentId)
          Object.assign(job, { stage: 'done', progress: 1, documentId: plan.documentId, finishedAt: new Date().toISOString() })
        }).catch((error: unknown) => {
          const failure = errorBody(error, 'generateFailed')
          Object.assign(job, { stage: 'failed', ...failure, error: failure.error?.slice(-600), finishedAt: new Date().toISOString() })
        })
        sendJson(response, 202, { job })
        return
      }
      const file = /^\/api\/leadsheet\/files\/([^/]+)\/([^/]+)$/.exec(route)
      if (request.method === 'GET' && file) {
        const document = await readDocument(file[1])
        const allowed = Object.values(document.files).flatMap((entry) => Object.values(entry))
        if (!allowed.includes(file[2])) throw new CodedError('fileNotFound')
        response.statusCode = 200
        response.setHeader('Content-Type', contentTypes[extname(file[2])] ?? 'application/octet-stream')
        response.end(await readFile(join(outputDirectory, file[2])))
        return
      }
      if (request.method === 'POST' && route === '/api/leadsheet') {
        const variant: LeadsheetVariant = request.headers['x-variant'] === 'simple' ? 'simple' : 'piano'
        if (!variants[variant]) throw new CodedError('pipelineMissing')
        const encodedName = request.headers['x-file-name']
        if (typeof encodedName !== 'string') throw new CodedError('audioNameMissing')
        const originalName = basename(decodeURIComponent(encodedName))
        if (!supportedExtensions.has(extname(originalName).toLowerCase())) {
          throw new CodedError('leadsheetFormats')
        }
        const encodedTitle = request.headers['x-title']
        const title = typeof encodedTitle === 'string' && encodedTitle
          ? decodeURIComponent(encodedTitle).slice(0, 80)
          : originalName.replace(/\.[^.]+$/, '')
        await mkdir(uploadDirectory, { recursive: true })
        const storedPath = join(uploadDirectory, `${randomUUID().slice(0, 8)}-${safeFileName(originalName)}`)
        await writeFile(storedPath, await readUpload(request), { flag: 'wx' })
        const stem = basename(storedPath, extname(storedPath))
        if (variant === 'piano') {
          await run(python, ['-W', 'ignore', scripts.piano, storedPath, '--title', title, '--name', `${stem}_piano`],
            pipelineDirectory, 30 * 60 * 1000)
          sendJson(response, 200, await readDocument(`${stem}_piano`))
        } else {
          await run(python, ['-W', 'ignore', scripts.simple, storedPath, '--title', title, '--styles', 'block'],
            pipelineDirectory, 20 * 60 * 1000)
          sendJson(response, 200, await readDocument(stem))
        }
        return
      }
      sendJson(response, 405, errorBody(new CodedError('unsupportedRequest'), 'unsupportedRequest'))
    } catch (error) {
      sendJson(response, 500, errorBody(error, 'leadsheetFailed'))
    }
  }
}
