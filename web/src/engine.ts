import { atPark } from './time'
import { useEffect, useMemo, useState } from 'react'
import { load, peek, useResources, useVersion, type ParkData } from './api'
import { useApp } from './app-context'
import { item, itemOf } from './catalog'
import { loadBasemap, route, toXY, walkMinutes, type Basemap } from './geo'
import { dayDate, findEntity, isClosed, planned } from './plan'
import { schedule, type Ctx } from './schedule'
import type { Entry, Forecast, Hours, Item, Pace, Stop, Trip } from './types'

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes()
const forecastPath = (park: string, date: string) => `/parks/${park}/forecast?date=${date}`

/** Devant l'entrée de chaque parc : point de départ de la journée. */
const GATE: Record<string, { lat: number; lon: number }> = {
  'disneyland-park': { lat: 48.87062, lon: 2.77958 },
  'disney-adventure-world': { lat: 48.86842, lon: 2.78083 },
}
export type Maps = Record<string, Basemap>
export function useBasemap(): Maps | null {
  const [maps, setMaps] = useState<Maps | null>(null)
  useEffect(() => { let on = true; loadBasemap().then((m) => { if (on) setMaps(m) }, () => {}); return () => { on = false } }, [])
  return maps
}

const metres = new Map<string, number>()
type At = { lat: number; lon: number }
/** Distance à pied entre deux points d'un même parc, gardée en mémoire. */
function between(maps: Maps, park: string, a: At, b: At): number | undefined {
  const m = maps[park]
  if (!m) return undefined
  const key = `${park}:${a.lat.toFixed(5)},${a.lon.toFixed(5)}:${b.lat.toFixed(5)},${b.lon.toFixed(5)}`
  let d = metres.get(key)
  if (d === undefined) { d = route(m, toXY(m, a.lat, a.lon), toXY(m, b.lat, b.lon)).metres; metres.set(key, d) }
  return d
}
const placed = (i: Item | undefined): i is Item & At => i?.lat !== undefined && i.lon !== undefined

export function walkBetween(maps: Maps | null, from: Item | (At & { park: string }) | undefined, to: Item | undefined): number | undefined {
  if (!maps || !placed(to)) return undefined
  const a = from ?? (GATE[to.park] ? { ...GATE[to.park]!, park: to.park } : undefined)
  if (!a || a.lat === undefined || a.lon === undefined) return undefined
  // D'un parc à l'autre : on ressort, puis on rentre.
  if (a.park !== to.park) {
    const g1 = GATE[a.park], g2 = GATE[to.park]
    if (!g1 || !g2) return undefined
    return (between(maps, a.park, a as At, g1) ?? 0) + 450 + (between(maps, to.park, g2, to) ?? 0)
  }
  return between(maps, to.park, a as At, to)
}

export function forecastAt(f: Forecast | undefined, id: string | undefined, at: number): number | undefined {
  const hours = id ? f?.entities[id]?.hours : undefined
  if (!hours?.length) return undefined
  const x = at / 60 - 0.5
  const b = hours.find((h) => h.h >= x), a = [...hours].reverse().find((h) => h.h <= x)
  if (!a) return hours[0]!.wait
  if (!b || a.h === b.h) return a.wait
  // À 5 minutes près : une prévision n'est pas plus précise que ça.
  return Math.round((a.wait + ((b.wait - a.wait) * (x - a.h)) / (b.h - a.h)) / 5) * 5
}

export function parkHours(hours: Hours[] | undefined, date: string, early = false): { open: number; close: number; known: boolean } {
  const h = hours?.find((x) => x.date === date && x.type === 'OPERATING')
  if (!h) return { open: 9 * 60 + 30, close: 21 * 60, known: false }
  const extra = early ? hours?.find((x) => x.date === date && x.type === 'EXTRA_HOURS') : undefined
  const close = minutes(atPark(h.close))
  return { open: minutes(atPark((extra ?? h).open)), close: close < 6 * 60 ? close + 1440 : close, known: true }
}

export interface Around { data: Record<string, ParkData>; maps: Maps | null; now: Date; position?: At | null; pace: Pace; early?: boolean }
/** Rassemble attentes, distances et séances pour estimer une journée. */
export function makeCtx(park: string, date: string, a: Around): Ctx {
  const today = date === iso(a.now)
  const { open, close } = parkHours(a.data[park]?.hours, date, a.early)
  const at = minutes(a.now)
  const live = (s: Stop): Entry | undefined => findEntity(s, a.data[s.park ?? park]?.live?.entries)
  return {
    open, close, now: today ? at : undefined,
    wait: (s, m) => {
      const id = itemOf(s)?.id ?? s.entityId
      const e = today ? live(s) : undefined
      const guess = forecastAt(peek<Forecast>(forecastPath(s.park ?? park, date)), id, m)
      if (e && !isClosed(e) && e.wait !== undefined && m - at < 45) return e.wait
      return guess
    },
    walk: (x, y) => {
      const from = x ? itemOf(x) : a.position && today ? { ...a.position, park: y.park ?? park } : undefined
      if (x && !from) return undefined
      const d = walkBetween(a.maps, from, itemOf(y))
      return d === undefined ? undefined : walkMinutes(d, a.pace)
    },
    // Les séances des autres jours ne sont pas publiées : celles du jour servent de repère.
    shows: (s) => (live(s)?.showtimes ?? []).map((x) => minutes(atPark(x.start))).sort((p, q) => p - q),
  }
}

export function useDay(trip: Trip | null, index: number) {
  const app = useApp()
  const maps = useBasemap()
  const day = trip?.days[index]
  const date = trip ? iso(dayDate(trip, index)) : ''
  const slugs = day ? [...new Set([day.park, ...day.stops.flatMap((s) => (s.park ? [s.park] : []))])] : []
  useResources(slugs.map((s) => forecastPath(s, date)), 600_000)
  const version = useVersion()
  return useMemo(() => {
    if (!trip || !day) return null
    const ctx = makeCtx(day.park, date, { data: app.data, maps, now: app.now, position: app.position, pace: trip.family?.pace ?? 'normal', early: trip.family?.hotel })
    return { ctx, maps, date, today: date === iso(app.now), timed: schedule(planned(day), ctx), forecast: peek<Forecast>(forecastPath(day.park, date)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` suit app.data et les prévisions
  }, [trip, day, date, maps, version, app.now, app.position])
}

export const loadForecasts = (days: { park: string; date: string }[]) => Promise.all(days.map((d) => load<Forecast>(forecastPath(d.park, d.date), 600_000)))
export const useForecast = (park: string | undefined, date: string) => {
  useResources(park ? [forecastPath(park, date)] : [], 600_000)
  useVersion()
  return park ? peek<Forecast>(forecastPath(park, date)) : undefined
}
export const near = (maps: Maps | null) => (id: string, list: Item[]): Item | undefined => {
  const from = item(id)
  let best: Item | undefined, low = Infinity
  for (const i of list) { const d = walkBetween(maps, from, i); if (d !== undefined && d < low) { low = d; best = i } }
  return best ?? list[0]
}
