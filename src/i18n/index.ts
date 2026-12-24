import { useSyncExternalStore } from 'react'
import { CodedError } from '../lib/codedError.ts'
import { en } from './en'
import type { ErrorCode } from './errors.zh.ts'
import { LANGUAGE_KEY, langFromUrl, parseChoice, resolveLang, withoutLang, type Lang, type LanguageChoice } from './language'
import { zh, type Messages } from './zh'

export type { Messages } from './zh'
export type { Lang, LanguageChoice } from './language'

const dictionaries: Record<Lang, Messages> = { zh, en }

type LanguageState = {
  /** language on screen */
  lang: Lang
  /** saved choice */
  choice: LanguageChoice
  /** language named by the address, until the user picks one in the settings */
  url: Lang | null
}

const inBrowser = typeof window !== 'undefined'
const browserLanguage = () => (inBrowser ? navigator.language : 'zh-CN')

function readChoice(): LanguageChoice {
  try { return parseChoice(localStorage.getItem(LANGUAGE_KEY)) } catch { return 'system' }
}
function build(choice: LanguageChoice, url: Lang | null): LanguageState {
  return { choice, url, lang: resolveLang({ url, choice, browser: browserLanguage() }) }
}

let state: LanguageState = inBrowser
  ? build(readChoice(), langFromUrl(window.location.search, window.location.hash))
  : { choice: 'system', url: null, lang: 'zh' }
const listeners = new Set<() => void>()

/** The document's own language, title and description follow the interface. */
function applyToDocument() {
  if (!inBrowser) return
  const m = dictionaries[state.lang]
  document.documentElement.lang = m.locale
  document.title = m.meta.title
  document.querySelector('meta[name="description"]')?.setAttribute('content', m.meta.description)
}

function update(next: LanguageState) {
  if (next.lang === state.lang && next.choice === state.choice && next.url === state.url) return
  state = next
  applyToDocument()
  listeners.forEach((listener) => listener())
}

if (inBrowser) {
  applyToDocument()
  // editing `lang` inside the route changes the language in place; routes without it keep the current one
  window.addEventListener('hashchange', () => {
    const named = langFromUrl('', window.location.hash)
    if (named) update(build(state.choice, named))
  })
  window.addEventListener('languagechange', () => update(build(state.choice, state.url)))
}

/** Pick a language in the settings: saved, and it ends any language named by the address. */
export function setLanguageChoice(choice: LanguageChoice) {
  try { localStorage.setItem(LANGUAGE_KEY, choice) } catch { /* storage blocked: lasts for this visit */ }
  if (inBrowser && langFromUrl(window.location.search, window.location.hash)) {
    const { pathname, search, hash } = window.location
    window.history.replaceState(window.history.state, '', withoutLang(pathname, search, hash))
  }
  update(build(choice, null))
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const snapshot = () => state

export const useLanguage = () => useSyncExternalStore(subscribe, snapshot, snapshot)
/** Interface text in the current language; the component re-renders when it changes. */
export const useMessages = (): Messages => dictionaries[useLanguage().lang]
/** Current interface text outside components. */
export const messages = (): Messages => dictionaries[state.lang]

/**
 * Text kept in state (feedback line, notices, errors). It is written out when
 * shown, so what is already on screen changes language too.
 */
export type Text = string | { readonly write: (m: Messages) => string }
export const tx = (write: (m: Messages) => string): Text => ({ write })
export const show = (m: Messages, text: Text) => (typeof text === 'string' ? text : text.write(m))

const chinese = /\p{Script=Han}/u

/** An error in the interface language. Text that came without a code (tool output) is shown as it is. */
export function errorText(m: Messages, error: unknown, fallback: ErrorCode = 'serviceError'): string {
  if (error instanceof CodedError) {
    const detail = error.params.detail === undefined ? (error.cause ? errorText(m, error.cause) : '') : String(error.params.detail)
    return m.errors[error.code](error.params, detail)
  }
  if (error instanceof Error && error.message && !(m.lang === 'en' && chinese.test(error.message))) return error.message
  return m.errors[fallback]({}, '')
}
export const errorTx = (error: unknown, fallback?: ErrorCode): Text => tx((m) => errorText(m, error, fallback))
/** Second line of a notice: the error's own text, when there is an error object. */
export const errorDetail = (error: unknown): Text | undefined => (error instanceof Error ? errorTx(error) : undefined)
