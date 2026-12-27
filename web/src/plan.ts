import { atPark } from './time'
import type { Day, Entry, Moment, Point, Stop, Trip } from './types'

export const MOMENTS: { id: Moment; label: string }[] = [
  { id: 'matin', label: 'Le matin' },
  { id: 'midi', label: 'Déjeuner' },
  { id: 'sieste', label: 'Pause' },
  { id: 'aprem', label: 'L’après-midi' },
  { id: 'soir', label: 'Dîner' },
]
const rank = (m: Moment) => MOMENTS.findIndex((x) => x.id === m)

export const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Retrouve une étape dans les données d'un parc. */
export function findEntity<T extends { id: string; name: string }>(stop: Stop, list: T[] | undefined): T | undefined {
  if (!list) return undefined
  if (stop.entityId) return list.find((e) => e.id === stop.entityId)
  const m = stop.match
  return m ? list.find((e) => norm(e.name).includes(m)) : undefined
}

/** Étapes prévues, dans l'ordre de la journée. */
export const planned = (day: Day) =>
  day.stops.filter((s) => !s.bonus).sort((a, b) => rank(a.moment) - rank(b.moment))

export const isActivity = (s: Stop) => s.kind === 'ride' || s.kind === 'show'

// Dates : toujours en heure locale, jamais via toISOString.
export function parseDate(d: string): Date {
  const [y = 0, m = 1, j = 1] = d.split('-').map(Number)
  return new Date(y, m - 1, j)
}
export function dayDate(trip: Trip, i: number): Date {
  const d = parseDate(trip.start)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)
}
export function todayIndex(trip: Trip, now = atPark()): number {
  return trip.days.findIndex((_, i) => dayDate(trip, i).toDateString() === now.toDateString())
}

export const updateStop = (day: Day, id: string, patch: Partial<Stop>): Day => ({
  ...day, stops: day.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
})

/** Échange une étape avec sa voisine du même moment. */
export function shift(day: Day, id: string, dir: -1 | 1): Day {
  const stop = day.stops.find((s) => s.id === id)
  if (!stop) return day
  const peers = day.stops.filter((s) => !s.bonus && s.moment === stop.moment)
  const other = peers[peers.indexOf(stop) + dir]
  if (!other) return day
  return { ...day, stops: day.stops.map((s) => (s === stop ? other : s === other ? stop : s)) }
}

/** Prochain jour où l'on retourne dans le parc de l'étape, pour éviter un aller-retour. */
export function nextVisit(trip: Trip, from: number, stop: Stop): number | null {
  for (let i = from + 1; i < trip.days.length; i++) {
    const d = trip.days[i]!
    if (stop.park && (d.park === stop.park || d.stops.some((s) => isActivity(s) && s.park === stop.park))) return i
  }
  return null
}

export function postpone(trip: Trip, from: number, id: string): Trip {
  const stop = trip.days[from]?.stops.find((s) => s.id === id)
  const to = stop ? nextVisit(trip, from, stop) : null
  if (!stop || to === null) return trip
  const peers = trip.days[to]!.stops.filter((s) => isActivity(s) && s.park === stop.park)
  const moment = peers.some((s) => s.moment === stop.moment) ? stop.moment : (peers[0]?.moment ?? stop.moment)
  const moved: Stop = { ...stop, moment, bonus: false, done: false, time: undefined }
  return {
    ...trip,
    days: trip.days.map((d, i) =>
      i === from ? { ...d, stops: d.stops.filter((s) => s.id !== id) } : i === to ? { ...d, stops: [...d.stops, moved] } : d),
  }
}

export type Reason = 'fatigue' | 'pluie' | 'panne' | 'ordre'

/**
 * « On change tout » : réorganise ce qui reste de la journée. Rien n'est perdu,
 * les étapes retirées passent en bonus. Ce qui est fait ne bouge pas.
 */
export function replan(day: Day, reason: Reason, closed: ReadonlySet<string> = new Set()): Day {
  const left = planned(day).filter((s) => isActivity(s) && !s.done)
  const drop = new Set<string>()
  const add = new Set<string>()

  if (reason === 'panne') for (const s of left) if (closed.has(s.id)) drop.add(s.id)
  if (reason === 'pluie') {
    for (const s of left) if (!s.indoor) drop.add(s.id)
    // Une activité à l'abri par demi-journée vidée.
    for (const m of ['matin', 'aprem'] as const) {
      const had = left.filter((s) => s.moment === m)
      if (had.length === 0 || had.some((s) => !drop.has(s.id))) continue
      const spare = day.stops.find((s) => s.bonus && !s.done && s.indoor && s.moment === m && !closed.has(s.id))
      if (spare) add.add(spare.id)
    }
  }
  if (reason === 'fatigue') {
    // On garde une seule activité par demi-journée.
    for (const m of ['matin', 'aprem', 'soir'] as const) for (const s of left.filter((x) => x.moment === m).slice(1)) drop.add(s.id)
  }
  if (drop.size === 0 && add.size === 0) return day
  return { ...day, stops: day.stops.map((s) => (drop.has(s.id) ? { ...s, bonus: true } : add.has(s.id) ? { ...s, bonus: false } : s)) }
}

export type Level = 'calme' | 'moyen' | 'long'
export const level = (w: number): Level => (w < 20 ? 'calme' : w < 45 ? 'moyen' : 'long')

export const isClosed = (e: Entry | undefined) => !!e && e.status !== 'OPERATING'

/** Une séance à venir aujourd'hui, sinon rien. */
export function nextShow(e: Entry | undefined, now = atPark()): Date | null {
  const next = (e?.showtimes ?? []).map((s) => atPark(s.start)).filter((d) => d > now).sort((a, b) => +a - +b)[0]
  return next ?? null
}
export const hm = (d: Date) => `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`

/** Moyenne par heure des relevés du jour. */
export function hourly(pts: Point[]): { h: number; w: number }[] {
  const by = new Map<number, number[]>()
  for (const p of pts) if (p.wait !== null && p.status === 'OPERATING') {
    const h = atPark(p.at).getHours()
    by.set(h, [...(by.get(h) ?? []), p.wait])
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([h, w]) => ({ h, w: Math.round(w.reduce((a, b) => a + b, 0) / w.length) }))
}
