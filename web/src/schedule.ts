import { itemOf } from './catalog'
import type { Moment, Stop } from './types'

/** Ce qu'il faut savoir pour estimer les heures d'une journée. Minutes depuis minuit. */
export interface Ctx {
  /** Heure actuelle, seulement si la journée est en cours. */
  now?: number
  open: number
  close: number
  /** Attente attendue à une heure donnée. */
  wait: (s: Stop, at: number) => number | undefined
  /** Minutes de marche entre deux étapes, ou undefined si une position manque. */
  walk: (a: Stop | undefined, b: Stop) => number | undefined
  /** Séances connues, en minutes. */
  shows: (s: Stop) => number[]
}

export interface Timed {
  stop: Stop
  start: number
  end: number
  walk?: number
  wait?: number
  /** L'heure vient d'une séance ou d'une réservation. */
  fixed?: boolean
  /** On arriverait après l'heure prévue. */
  late?: number
  /** Temps libre avant l'étape. */
  free?: number
}

export const toMin = (hhmm: string) => { const [h = 0, m = 0] = hhmm.split(':').map(Number); return h * 60 + m }
export const toTime = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`
/** Aucune étape d'un moment ne commence plus tôt. */
const FLOOR: Record<Moment, number> = { matin: 0, midi: 11 * 60 + 30, sieste: 12 * 60 + 45, aprem: 13 * 60 + 30, soir: 18 * 60 + 15 }
export const momentAt = (min: number): Moment => (min < 11 * 60 + 30 ? 'matin' : min < 14 * 60 ? 'midi' : min < 18 * 60 ? 'aprem' : 'soir')

export function duration(s: Stop): number {
  if (s.minutes) return s.minutes
  const i = itemOf(s)
  if (s.kind === 'meal') return i?.service === 'table' || i?.service === 'buffet' ? 70 : 45
  if (s.kind === 'nap') return 75
  if (i?.duration) return i.duration + (s.kind === 'ride' ? 4 : 0)
  return s.kind === 'show' ? 25 : s.kind === 'ride' ? 10 : 20
}

/** Estime l'heure de chaque étape, dans l'ordre donné. */
export function schedule(stops: Stop[], ctx: Ctx): Timed[] {
  let at = Math.max(ctx.open, ctx.now ?? 0)
  let prev: Stop | undefined
  const out: Timed[] = []
  for (const s of stops) {
    if (s.done) { if (itemOf(s)) prev = s; continue }
    const walk = ctx.walk(prev, s)
    const ready = at + (walk ?? 0)
    let start = Math.max(ready, FLOOR[s.moment])
    let fixed: number | undefined
    if (s.time) fixed = toMin(s.time)
    else if (s.kind === 'show') fixed = ctx.shows(s).find((x) => x >= start - 2)
    let late: number | undefined
    if (fixed !== undefined) {
      if (ready > fixed + 5) late = ready - fixed
      start = Math.max(fixed, late ? ready : fixed)
    }
    const wait = s.kind === 'ride' ? ctx.wait(s, start) : undefined
    const end = start + (wait ?? 0) + duration(s)
    const free = start - ready
    out.push({ stop: s, start, end, walk, wait, fixed: fixed !== undefined, late, free: free >= 15 ? free : undefined })
    at = end
    if (itemOf(s)) prev = s
  }
  return out
}

export const totals = (ts: Timed[]) => ({
  wait: ts.reduce((n, x) => n + (x.wait ?? 0), 0),
  walk: ts.reduce((n, x) => n + (x.walk ?? 0), 0),
})
