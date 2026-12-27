import { useEffect, useRef } from 'react'
import { call, HttpError, send } from './api'
import { t } from './i18n'
import type { Trip } from './types'

export interface Remote { trip: Trip; rev: number; updated_at: string }
/** Ce qui part sur le serveur : jamais la famille, ni la clé de modification. */
export const publicTrip = (x: Trip): Trip => ({ v: 1, start: x.start, days: x.days, ...(x.title ? { title: x.title } : {}) })
const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

export const createShare = (x: Trip) => send<{ id: string; token: string; rev: number }>('POST', '/shares', { trip: publicTrip(x) })
export const readShare = (id: string) => call<Remote>(`/shares/${encodeURIComponent(id)}`)
export const deleteShare = (id: string, token: string) => call<void>(`/shares/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth(token) })
export const shareLink = (id: string, token?: string) => `${location.origin}/#/trip?share=${id}${token ? `&key=${token}` : ''}`

const print = (x: Trip) => JSON.stringify(publicTrip(x))
/** Empreinte courte : inutile de garder deux copies du séjour sur le téléphone. */
export function stamp(x: Trip): string {
  const s = print(x)
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return `${s.length}-${h.toString(36)}`
}
const MOMENTS = ['matin', 'midi', 'sieste', 'aprem', 'soir'], KINDS = ['ride', 'show', 'meal', 'nap', 'other']
/** Un séjour reçu vient d'ailleurs : on vérifie sa forme avant de l'enregistrer. */
export function goodShare(x: Trip | undefined): x is Trip {
  const text = (v: unknown) => v === undefined || typeof v === 'string'
  return !!x && typeof x === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(x.start) && text(x.title) && Array.isArray(x.days) && x.days.length > 0 && x.days.length <= 30
    && x.days.every((d) => !!d && typeof d.id === 'string' && typeof d.park === 'string' && Number.isInteger(d.scene) && d.scene >= 0 && Array.isArray(d.stops)
      && d.stops.every((s) => !!s && typeof s.id === 'string' && typeof s.name === 'string' && MOMENTS.includes(s.moment) && KINDS.includes(s.kind)
        && text(s.note) && text(s.park) && text(s.entityId) && text(s.match) && (s.time === undefined || /^\d{2}:\d{2}$/.test(s.time)) && (s.minutes === undefined || Number.isFinite(s.minutes))))
}

/** Garde un séjour partagé à jour dans les deux sens, même après une coupure ou un redémarrage. */
export function useShareSync(trip: Trip | null, put: (x: Trip) => void, inform: (text: string, undo?: Trip) => void) {
  const ref = useRef({ trip, put, inform })
  ref.current = { trip, put, inform }
  const busy = useRef(false)
  const id = trip?.share?.id
  const waiting = !!trip?.share?.token && trip.share.sent !== stamp(trip)

  useEffect(() => {
    if (!id) return
    const mineNow = () => { const x = ref.current.trip; return x?.share?.id === id ? x : null }
    const adopt = (r: Remote, mine: Trip, lost: boolean) => {
      if (!goodShare(r.trip)) return
      const next: Trip = { ...mine, start: r.trip.start, days: r.trip.days, title: r.trip.title }
      next.share = { ...mine.share!, rev: r.rev, sent: stamp(next) }
      if (stamp(next) === stamp(mine)) return ref.current.put(next)
      ref.current.put(next)
      ref.current.inform(t('Séjour mis à jour depuis un autre téléphone'), lost ? { ...mine, share: next.share } : undefined)
    }
    // Un seul échange à la fois : sinon le téléphone entrerait en conflit avec lui-même.
    const run = async () => {
      const mine = mineNow()
      if (busy.current || document.hidden || !mine?.share) return
      busy.current = true
      try {
        const { token, rev, sent } = mine.share
        if (token && sent !== stamp(mine)) {
          const out = await send<{ rev: number }>('PUT', `/shares/${id}`, { trip: publicTrip(mine), rev }, auth(token))
          const latest = mineNow()
          if (latest) ref.current.put({ ...latest, share: { ...latest.share!, rev: out.rev, sent: stamp(mine) } })
        } else {
          const r = await readShare(id)
          const latest = mineNow()
          if (latest && r.rev > latest.share!.rev && (!latest.share!.token || latest.share!.sent === stamp(latest))) adopt(r, latest, false)
        }
      } catch (e) {
        const latest = mineNow()
        if (e instanceof HttpError && e.status === 409 && latest) adopt(e.body as Remote, latest, true)
        // Sans réseau, on réessaie au prochain passage : rien n'est oublié.
      } finally {
        busy.current = false
      }
    }
    const first = setTimeout(run, waiting ? 1200 : 0)
    const timer = setInterval(run, waiting ? 5_000 : 45_000)
    document.addEventListener('visibilitychange', run)
    window.addEventListener('online', run)
    return () => { clearTimeout(first); clearInterval(timer); document.removeEventListener('visibilitychange', run); window.removeEventListener('online', run) }
  }, [id, waiting])
}
