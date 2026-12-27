import type { Lang } from './types'

// Le texte français sert de clé : le code reste lisible et une traduction
// manquante s'affiche en français plutôt que de casser l'écran.
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'fr', label: 'Français' }, { id: 'en', label: 'English' }, { id: 'es', label: 'Español' }, { id: 'de', label: 'Deutsch' },
]
type Dict = Record<string, string>
const ui = import.meta.glob<{ default: Dict }>('./locales/ui.*.json')
const content = import.meta.glob<{ default: Dict }>('./locales/content.*.json')

let lang: Lang = 'fr'
let dict: Dict = {}
let texts: Dict = {}

export const getLang = () => lang
export function guessLang(): Lang {
  for (const l of navigator.languages ?? []) {
    const id = l.slice(0, 2)
    if (LANGS.some((x) => x.id === id)) return id as Lang
  }
  return 'fr'
}

export async function setLang(next: Lang): Promise<void> {
  const load = async (set: typeof ui, name: string) => (next === 'fr' ? {} : (await set[`./locales/${name}.${next}.json`]?.())?.default ?? {})
  const [a, b] = await Promise.all([load(ui, 'ui'), load(content, 'content')])
  lang = next; dict = a; texts = b
  document.documentElement.lang = next
}

const fill = (s: string, vars?: Record<string, string | number>) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : s)
/** Texte de l'interface. */
export const t = (fr: string, vars?: Record<string, string | number>) => fill(dict[fr] ?? fr, vars)
/** Singulier ou pluriel selon n, disponible sous {n}. */
export const tn = (n: number, one: string, many: string, vars?: Record<string, string | number>) => t((lang === 'fr' ? n < 2 : n === 1) ? one : many, { n, ...vars })
/** Texte du catalogue (résumés, cuisines, trésors). */
export const tc = (fr: string | undefined) => (fr ? texts[fr] ?? fr : '')

/** Un nom au milieu d'une phrase : sans majuscule, sauf en allemand. */
export const midNoun = (s: string) => (lang === 'de' ? s : s.toLowerCase())

const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const cache = new Map<string, Intl.DateTimeFormat>()
export function fmtDate(d: Date, o: Intl.DateTimeFormatOptions): string {
  const key = lang + JSON.stringify(o)
  let f = cache.get(key)
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(LOCALE[lang], o)))
  return f.format(d)
}
export const longDay = (d: Date) => cap(fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }))
export const shortDay = (d: Date) => cap(fmtDate(d, { weekday: 'short' }).replace('.', ''))
export const monthName = (d: Date) => cap(fmtDate(d, { month: 'long', year: 'numeric' }))
/** Heure depuis des minutes : 14h05 en français, 14:05 ailleurs. */
export function clock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${Math.floor(m / 60)}${lang === 'fr' ? 'h' : ':'}${String(m % 60).padStart(2, '0')}`
}
/** Une estimation à la minute près serait trompeuse. */
export const about = (min: number) => clock(Math.round(min / 5) * 5)
export const span = (min: number) => (min < 60 ? t('{n} min', { n: Math.round(min) }) : `${Math.floor(min / 60)} h${Math.round(min % 60) ? ` ${String(Math.round(min % 60)).padStart(2, '0')}` : ''}`)
export const dist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} km`)
