import { useSyncExternalStore } from 'react'

export type Tab = 'plan' | 'explore' | 'map' | 'trip'
/** L'adresse porte l'écran ouvert : le bouton retour du téléphone ferme les panneaux. */
export interface Route {
  tab: Tab
  /** Fiche d'un lieu. */ f?: string
  /** Étape en cours de modification. */ s?: string
  /** Page ou panneau. */ p?: string
  /** Séjour partagé reçu, et sa clé de modification. */ share?: string; key?: string
}
const TABS: Tab[] = ['plan', 'explore', 'map', 'trip']
const KEYS = ['f', 's', 'p', 'share', 'key'] as const

function read(): Route {
  const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?')
  const q = new URLSearchParams(query)
  const r: Route = { tab: TABS.includes(path as Tab) ? (path as Tab) : 'plan' }
  for (const k of KEYS) { const v = q.get(k); if (v) r[k] = v }
  return r
}
const write = (r: Route) => {
  const q = new URLSearchParams()
  for (const k of KEYS) if (r[k]) q.set(k, r[k])
  return `#/${r.tab}${q.size ? `?${q}` : ''}`
}
let current = read()
const subs = new Set<() => void>()
const emit = () => { current = read(); subs.forEach((f) => f()) }
window.addEventListener('popstate', emit)
window.addEventListener('hashchange', emit)

const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0
export function go(patch: Partial<Route>, replace = false) {
  const next = { ...current, ...patch }
  if (write(next) === write(current)) return
  if (replace) history.replaceState({ depth: depth() }, '', write(next))
  else history.pushState({ depth: depth() + 1 }, '', write(next))
  emit()
}
/** Change de rubrique et referme tout. */
export const goTab = (tab: Tab, patch: Partial<Route> = {}) => { go({ tab, f: undefined, s: undefined, p: undefined, share: undefined, key: undefined, ...patch }); window.scrollTo(0, 0) }
/** Referme tout l'historique ouvert dans l'application, puis montre une rubrique : « retour » ne rouvre pas un formulaire terminé. */
export function restart(tab: Tab) {
  const land = () => { go({ tab, f: undefined, s: undefined, p: undefined, share: undefined, key: undefined }, true)
    // Après le navigateur, qui rétablit de lui-même l'ancien défilement.
    setTimeout(() => window.scrollTo(0, 0), 60)
  }
  if (!depth()) return land()
  window.addEventListener('popstate', land, { once: true })
  history.go(-depth())
}
export function close(...keys: (typeof KEYS)[number][]) {
  if (depth() > 0) history.back()
  else go(Object.fromEntries(keys.map((k) => [k, undefined])), true)
}
export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => current)
