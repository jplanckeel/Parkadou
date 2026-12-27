import { useState } from 'react'
import { useHistory, type ParkData } from '../api'
import { findEntity, hm, isClosed, level } from '../plan'
import type { Day, Entry, Park, Point } from '../types'
import { Wait } from '../ui'

const COLOR = { calme: 'bg-calme', moyen: 'bg-moyen', long: 'bg-long' }

/** Moyenne par heure des relevés du jour. */
export function hourly(pts: Point[]): { h: number; w: number }[] {
  const by = new Map<number, number[]>()
  for (const p of pts) if (p.wait !== null && p.status === 'OPERATING') {
    const h = new Date(p.at).getHours()
    by.set(h, [...(by.get(h) ?? []), p.wait])
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([h, w]) => ({ h, w: Math.round(w.reduce((a, b) => a + b, 0) / w.length) }))
}

function Curve({ park, entity }: { park: string; entity: Entry }) {
  const pts = useHistory(park, entity.id)
  if (pts === undefined) return <p className="py-2 text-sm text-doux">Chargement…</p>
  if (pts === null) return <p className="py-2 text-sm text-doux">Courbe indisponible sans réseau.</p>
  const bars = hourly(pts)
  if (!bars.length) return <p className="py-2 text-sm text-doux">Pas encore de relevé aujourd’hui.</p>
  const max = Math.max(...bars.map((b) => b.w), 1)
  return (
    <figure className="py-2">
      <div className="flex h-28 items-end gap-1 text-xs">
        {bars.map((b) => (
          <div key={b.h} className="flex max-w-12 flex-1 flex-col items-center gap-0.5">
            <span className="font-semibold">{b.w}</span>
            <span className={`w-full rounded ${COLOR[level(b.w)]}`} style={{ height: Math.max(4, (b.w / max) * 70) }} />
            <span>{b.h}h</span>
          </div>
        ))}
      </div>
      <figcaption className="text-sm text-doux">Minutes d’attente aujourd’hui, par heure</figcaption>
    </figure>
  )
}

export function WaitView({ day, parks, data, onDay }: { day: Day; parks: Park[]; data: Record<string, ParkData>; onDay: (d: Day, text?: string) => void }) {
  const [park, setPark] = useState(day.park)
  const [open, setOpen] = useState<string | null>(null)
  const live = data[park]?.live
  const rides = (live?.entries ?? []).filter((e) => e.kind === 'attraction')
    .sort((a, b) => Number(isClosed(a)) - Number(isClosed(b)) || (a.wait ?? 999) - (b.wait ?? 999) || a.name.localeCompare(b.name, 'fr'))
  const mine = new Map(day.stops.filter((s) => s.park === park).map((s) => [findEntity(s, live?.entries)?.id, s]))

  const toggle = (e: Entry) => {
    const s = mine.get(e.id)
    if (s) return onDay({ ...day, stops: day.stops.map((x) => (x.id === s.id ? { ...x, bonus: !s.bonus } : x)) }, s.bonus ? `Ajouté : ${s.name}` : `En bonus : ${s.name}`)
    onDay({ ...day, stops: [...day.stops, { id: `u${Date.now()}`, kind: 'ride', name: e.name.replace(/^"|"$/g, ''), moment: 'aprem', park, entityId: e.id }] }, 'Ajouté à l’après-midi')
  }
  return (
    <div>
      {parks.length > 1 && (
        <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Choisir un parc">
          {parks.map((p) => <button key={p.slug} type="button" aria-pressed={p.slug === park} onClick={() => setPark(p.slug)} className={`min-h-12 rounded-2xl border-2 border-nuit px-2 text-[15px] font-semibold ${p.slug === park ? 'bg-nuit text-white' : ''}`}>{p.name}</button>)}
        </div>
      )}
      {live && <p className="text-sm text-doux">Relevé de {hm(new Date(live.at))}. Touchez une attraction pour voir sa journée.</p>}
      <ul>
        {rides.map((e) => {
          const s = mine.get(e.id)
          const on = !!s && !s.bonus
          return (
            <li key={e.id} className="border-b border-trait">
              <div className="flex items-center gap-2">
                <button type="button" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)} className="min-h-14 min-w-0 flex-1 py-2 text-left font-semibold">{e.name.replace(/^"|"$/g, '')}</button>
                <Wait minutes={e.wait} closed={isClosed(e)} />
                <button type="button" aria-pressed={on} aria-label={`${on ? 'Retirer' : 'Ajouter'} ${e.name}`} onClick={() => toggle(e)} className={`min-h-11 w-20 shrink-0 rounded-2xl text-sm font-semibold ${on ? 'bg-or' : 'bg-lilas'}`}>{on ? 'Prévu' : 'Ajouter'}</button>
              </div>
              {open === e.id && <Curve park={park} entity={e} />}
            </li>
          )
        })}
      </ul>
      {live && !rides.length && <p className="py-6 text-doux">Aucune attraction dans ce relevé.</p>}
    </div>
  )
}
