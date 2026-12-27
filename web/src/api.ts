import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Hours, Live, Park, Place, Point } from './types'

export class HttpError extends Error {
  constructor(public status: number, public body?: unknown) { super(`HTTP ${status}`) }
}
export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  // Au parc, le réseau peut rester muet très longtemps : mieux vaut renoncer et réessayer.
  const r = await fetch(`/api/v1${path}`, { signal: AbortSignal.timeout(10_000), ...init })
  const text = await r.text()
  let body: unknown
  try { body = text ? JSON.parse(text) : undefined } catch { body = undefined }
  if (!r.ok) throw new HttpError(r.status, body)
  return body as T
}
export const send = <T,>(method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  call<T>(path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } })

// Petit cache partagé entre les écrans : une adresse, une seule lecture à la fois.
interface Slot { data?: unknown; at: number; failed: boolean; busy?: Promise<unknown> }
const slots = new Map<string, Slot>()
const subs = new Set<() => void>()
let version = 0
const emit = () => { version++; subs.forEach((f) => f()) }

export async function load<T>(path: string, ttl = 60_000): Promise<T | undefined> {
  const s = slots.get(path) ?? { at: 0, failed: false }
  slots.set(path, s)
  if (s.busy) return s.busy as Promise<T | undefined>
  if (Date.now() - s.at < (s.failed ? Math.min(ttl, 30_000) : ttl)) return s.data as T | undefined
  s.busy = call<T>(path).then((d) => { s.data = d; s.failed = false }, () => { s.failed = true }).then(() => {
    s.at = Date.now(); s.busy = undefined; emit()
    return s.data
  })
  return s.busy as Promise<T | undefined>
}
export const peek = <T,>(path: string) => slots.get(path)?.data as T | undefined
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
/** Change à chaque réponse reçue. */
export const useVersion = () => useSyncExternalStore(subscribe, () => version)

/** Lit des adresses et les garde à jour tant que l'écran est visible. */
export function useResources(paths: string[], ttl = 60_000): void {
  const key = paths.join('\n')
  useEffect(() => {
    const run = () => { if (!document.hidden) for (const p of key.split('\n')) if (p) void load(p, ttl) }
    run()
    const timer = setInterval(run, Math.min(ttl, 60_000))
    document.addEventListener('visibilitychange', run)
    window.addEventListener('online', run)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', run); window.removeEventListener('online', run) }
  }, [key, ttl])
}
export function useResource<T>(path: string | null, ttl = 60_000): { data?: T; failed: boolean } {
  useResources(path ? [path] : [], ttl)
  useVersion()
  const s = path ? slots.get(path) : undefined
  return { data: s?.data as T | undefined, failed: !!s?.failed }
}

export interface ParkData { live?: Live; places?: Place[]; hours?: Hours[] }
/** Parcs suivis et leurs données, relues chaque minute quand l'écran est visible. */
export function useParks() {
  const parks = useResource<Park[]>('/parks', 3_600_000)
  const list = parks.data ?? []
  const at = (kind: string) => list.map((p) => `/parks/${p.slug}/${kind}`)
  useResources(at('live'), 55_000)
  useResources([...at('places'), ...at('hours')], 3_600_000)
  useVersion()
  const data: Record<string, ParkData> = Object.fromEntries(list.map((p) => [p.slug, {
    live: peek<Live>(`/parks/${p.slug}/live`), places: peek<Place[]>(`/parks/${p.slug}/places`), hours: peek<Hours[]>(`/parks/${p.slug}/hours`),
  }]))
  return { parks: list, data, failed: parks.failed || list.some((p) => slots.get(`/parks/${p.slug}/live`)?.failed) }
}

/** Courbe du jour d'une attraction. undefined : en cours ; null : indisponible. */
export function useHistory(park: string, entity: string | undefined): Point[] | null | undefined {
  const { data, failed } = useResource<{ points: Point[] }>(entity ? `/parks/${park}/history?entity=${encodeURIComponent(entity)}` : null, 300_000)
  return data?.points ?? (failed ? null : undefined)
}

/** Position GPS, demandée seulement quand on l'active. */
export function usePosition(on: boolean) {
  const [pos, setPos] = useState<{ lat: number; lon: number; acc: number } | null>(null)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (!on || !navigator.geolocation) { setPos(null); return }
    setRefused(false)
    const id = navigator.geolocation.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }),
      (e) => { if (e.code === e.PERMISSION_DENIED) setRefused(true) }, { enableHighAccuracy: true, maximumAge: 15_000 })
    return () => navigator.geolocation.clearWatch(id)
  }, [on])
  return { pos, refused }
}
