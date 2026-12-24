/**
 * Which language the interface uses. Order: `?lang=` in the address, then the
 * saved choice, then the browser's language (Chinese browsers get Chinese,
 * everything else English).
 *
 * The choice has its own storage key, so the settings object keeps its format.
 */
export type Lang = 'zh' | 'en'
export type LanguageChoice = 'system' | Lang

/** Each language's own name, the same in every interface language */
export const LANGUAGE_NAMES = { zh: '中文', en: 'English' } as const
export const LANGUAGE_KEY = 'motiflab-language'

/** Only the exact values "zh" and "en" count (any case); anything else is ignored. */
export function parseLang(value: string | null | undefined): Lang | null {
  const text = value?.trim().toLowerCase()
  return text === 'zh' || text === 'en' ? text : null
}

export function parseChoice(value: string | null | undefined): LanguageChoice {
  return parseLang(value) ?? 'system'
}

export const systemLang = (browserLanguage: string | undefined): Lang => (/^zh\b/i.test(browserLanguage ?? '') ? 'zh' : 'en')

const hashQuery = (hash: string) => (hash.includes('?') ? hash.slice(hash.indexOf('?')) : '')

/** `?lang=` before the hash (`/motiflab/?lang=en#/library`) or inside the route (`#/library?lang=en`, which wins). */
export function langFromUrl(search: string, hash: string): Lang | null {
  return parseLang(new URLSearchParams(hashQuery(hash)).get('lang')) ?? parseLang(new URLSearchParams(search).get('lang'))
}

/** The same address without any `lang` parameter. */
export function withoutLang(pathname: string, search: string, hash: string) {
  const strip = (query: string) => {
    const params = new URLSearchParams(query)
    if (!params.has('lang')) return query
    params.delete('lang')
    const text = params.toString()
    return text ? `?${text}` : ''
  }
  const query = hashQuery(hash)
  return `${pathname}${strip(search)}${query ? hash.slice(0, -query.length) + strip(query) : hash}`
}

export function resolveLang({ url, choice, browser }: { url: Lang | null; choice: LanguageChoice; browser: string | undefined }): Lang {
  return url ?? (choice === 'system' ? systemLang(browser) : choice)
}
