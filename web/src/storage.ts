import type { Alert, Family, Lang, Trip } from './types'

const OLD = 'parkadou-sejour'
const KEY = 'parkadou'

export interface Root {
  v: 2
  trips: Trip[]
  current: string | null
  favorites: string[]
  alerts: Alert[]
  /** Nos notes, de 1 à 5. */
  ratings: Record<string, number>
  voter: string
  lang?: Lang
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)
export const FAMILY: Family = { kids: [], rhythm: 'equilibre', pace: 'normal', aim: 'files', nap: false, hotel: false, avoid: [] }
export const emptyRoot = (): Root => ({ v: 2, trips: [], current: null, favorites: [], alerts: [], ratings: {}, voter: newId() })

const goodTrip = (t: Trip | null | undefined): t is Trip => !!t && t.v === 1 && /^\d{4}-\d{2}-\d{2}$/.test(t.start) && Array.isArray(t.days) && t.days.length > 0 && t.days.every((d) => Array.isArray(d.stops))

export function loadRoot(): Root {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Root | null
    if (r && r.v === 2 && Array.isArray(r.trips)) {
      const trips = r.trips.filter(goodTrip)
      return { ...emptyRoot(), ...r, trips, current: trips.some((t) => t.id === r.current) ? r.current : trips[0]?.id ?? null }
    }
    // Première version : un seul séjour, sans identifiant.
    const old = JSON.parse(localStorage.getItem(OLD) ?? 'null') as Trip | null
    if (goodTrip(old)) {
      const id = newId()
      return { ...emptyRoot(), trips: [{ ...old, id }], current: id }
    }
  } catch { /* données illisibles : on repart de zéro */ }
  return emptyRoot()
}

/** Renvoie false si le téléphone refuse d'enregistrer (mémoire pleine, navigation privée). */
export function saveRoot(r: Root): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(r))
    localStorage.removeItem(OLD)
    return true
  } catch {
    return false
  }
}
