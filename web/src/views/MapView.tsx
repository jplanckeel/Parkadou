import { atPark } from '../time'
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { liveEntry, useApp } from '../app-context'
import { GEMS, item, itemOf, ITEMS } from '../catalog'
import { useBasemap, useDay } from '../engine'
import { locate, OSM_ATTRIBUTION, route as walkRoute, toXY, walkMinutes, type Basemap, type Point } from '../geo'
import { about, clock, dist, t, tc } from '../i18n'
import { go, useRoute } from '../nav'
import { isClosed, level, planned } from '../plan'
import { Chip, FILL, I, Icon, Scroller, small, Wait } from '../ui'
import { DayTabs } from './DayTabs'
import { ParkSwitch } from './ExploreView'

type Layer = 'plan' | 'attraction' | 'show' | 'restaurant' | 'gem'
const LAYERS: { id: Layer; label: string }[] = [{ id: 'plan', label: 'Notre journée' }, { id: 'attraction', label: 'Attentes' }, { id: 'show', label: 'Spectacles' }, { id: 'restaurant', label: 'Repas' }, { id: 'gem', label: 'Trésors' }]
interface Pin { id: string; name: string; xy: Point; label: string; tone: string; rank: number; n?: number; aria: string }
interface View { x: number; y: number; k: number }

const poly = (p: Point[]) => `M${p.map((q) => q.join(' ')).join('L')}`
const Ground = memo(function Ground({ map }: { map: Basemap }) {
  const d = useMemo(() => ({
    green: map.green.map((p) => `${poly(p)}Z`).join(''), water: map.water.map((p) => `${poly(p)}Z`).join(''), plaza: map.plaza.map((p) => `${poly(p)}Z`).join(''),
    buildings: map.buildings.map((p) => `${poly(p)}Z`).join(''), paths: map.paths.map(poly).join(''), rails: map.rails.map(poly).join(''),
  }), [map])
  return (
    <>
      <path d={d.green} fill="#cfe6cf" fillRule="evenodd" /><path d={d.water} fill="#a9cdf0" fillRule="evenodd" /><path d={d.plaza} fill="#fff" />
      <path d={d.paths} fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d.rails} fill="none" stroke="#a79fca" strokeWidth="1.6" strokeDasharray="4 2.500" /><path d={d.buildings} fill="#cdc6ea" />
    </>
  )
})
const LANDS: Record<string, { name: string; lat: number; lon: number }[]> = {}
for (const i of ITEMS) if (i.land && i.lat !== undefined && i.kind === 'attraction') (LANDS[`${i.park}/${i.land}`] ??= []).push({ name: i.land, lat: i.lat, lon: i.lon! })

/** `mini` : l'aperçu du jour, à côté du programme sur grand écran. */
export function MapView({ mini }: { mini?: boolean }) {
  const app = useApp()
  const { trip, index, data, position, locating, setLocating, refused } = app
  const at = useRoute()
  const maps = useBasemap()
  const day = trip!.days[index]!
  const info = useDay(trip, index)!
  // « s » désigne une étape du jour, ou un lieu : lieu:<id>.
  const wanted = at.s?.startsWith('lieu:') ? at.s.slice(5) : at.s ? itemOf(day.stops.find((s) => s.id === at.s) ?? day.stops[0]!)?.id : undefined
  const spot = wanted ? item(wanted) ?? GEMS.find((g) => g.id === wanted) : undefined
  const [park, setPark] = useState(spot?.park ?? day.park)
  const [layer, setLayer] = useState<Layer>(at.s?.startsWith('lieu:') ? (GEMS.some((g) => g.id === wanted) ? 'gem' : layerOf(wanted)) : 'plan')
  const [picked, setPicked] = useState<string | undefined>(wanted)
  const map = maps?.[park]
  const shown = useRef(day.id)
  useEffect(() => { if (shown.current !== day.id) { shown.current = day.id; setPark(day.park); setPicked(undefined) } }, [day.id, day.park])

  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 390, h: 460 })
  const [view, setView] = useState<View | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    o.observe(el)
    return () => o.disconnect()
  }, [map])

  const stops = useMemo(() => planned(day).filter((s) => !s.done).flatMap((s) => { const i = itemOf(s); return i?.park === park && i.lat !== undefined ? [{ s, i }] : [] }), [day, park])
  const pins = useMemo<Pin[]>(() => {
    if (!map) return []
    const out: Pin[] = []
    if (layer === 'plan') stops.forEach(({ s, i }, n) => out.push({ id: i.id, name: i.name, xy: toXY(map, i.lat!, i.lon!), label: String(n + 1), n: n + 1, tone: s.kind === 'meal' ? 'bg-creme' : 'bg-or', rank: 100 - n, aria: `${n + 1}. ${i.name}` }))
    else if (layer === 'gem') for (const g of GEMS) { if (g.park === park) out.push({ id: g.id, name: tc(g.name), xy: toXY(map, g.lat, g.lon), label: '✦', tone: 'bg-nuit text-or', rank: 1, aria: tc(g.name) }) }
    else for (const i of ITEMS) {
      if (i.park !== park || i.lat === undefined || layerOf(i.id) !== layer) continue
      const e = liveEntry(data, park, i.id)
      if (layer === 'show' && !e) continue
      const next = (e?.showtimes ?? []).map((x) => atPark(x.start)).filter((x) => x > app.now).sort((a, b) => +a - +b)[0]
      const shut = isClosed(e), w = e?.wait
      const label = layer === 'attraction' ? (shut ? '×' : w === undefined ? '' : String(w)) : layer === 'show' ? (next ? clock(next.getHours() * 60 + next.getMinutes()) : '') : '€'.repeat(i.price ?? 0)
      out.push({ id: i.id, name: i.name, xy: toXY(map, i.lat, i.lon!), label, tone: layer === 'attraction' ? (shut || w === undefined ? 'bg-trait' : `${FILL[level(w)]} ${w >= 45 ? 'text-white' : ''}`) : layer === 'restaurant' ? 'bg-creme' : 'bg-lilas', rank: (w ?? 0) + (label ? 5 : 0) - (shut ? 5 : 0), aria: `${i.name}${shut ? `, ${t('Fermée')}` : w !== undefined ? `, ${t('{n} min', { n: w })}` : label ? `, ${label}` : ''}` })
    }
    return out
  }, [map, layer, stops, park, data, app.now])

  const fitTo = (pts: Point[], pad = 50): View => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const k = Math.min(3, Math.max(minK(size), Math.min((size.w - pad * 2) / Math.max(40, x1 - x0), (size.h - pad * 2) / Math.max(40, y1 - y0))))
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k }
  }
  // Recadre au changement de parc, de jour ou de calque, puis laisse la main.
  const frame = `${park}/${layer}/${day.id}/${map ? 1 : 0}/${size.w}`
  const framed = useRef('')
  useEffect(() => {
    if (!map || framed.current === frame || !size.w) return
    const first = !framed.current
    framed.current = frame
    const target = first && spot?.lat !== undefined && spot.park === park ? toXY(map, spot.lat, spot.lon!) : null
    setView(target ? { x: target[0], y: target[1], k: 1.5 } : pins.length ? fitTo(pins.map((p) => p.xy)) : { x: 0, y: 0, k: minK(size) })
  })

  const me = map && position && locate(position.lat, position.lon) === park ? toXY(map, position.lat, position.lon) : null
  const line = useMemo(() => {
    if (!map) return { path: '', legs: [] as Point[][] }
    const legs: Point[][] = []
    if (layer === 'plan') for (let i = 1; i < stops.length; i++) { const a = stops[i - 1]!.i, b = stops[i]!.i; legs.push(walkRoute(map, toXY(map, a.lat!, a.lon!), toXY(map, b.lat!, b.lon!)).line) }
    return { path: legs.map(poly).join(''), legs }
  }, [map, layer, stops])
  const goal = picked ? item(picked) ?? GEMS.find((g) => g.id === picked) : undefined
  const guide = useMemo(() => (map && me && goal?.lat !== undefined && goal.park === park ? walkRoute(map, me, toXY(map, goal.lat, goal.lon!)) : null), [map, goal, park, me?.[0], me?.[1]])

  const v = view ?? { x: 0, y: 0, k: minK(size) }
  const screen = ([x, y]: Point): Point => [(x - v.x) * v.k + size.w / 2, (y - v.y) * v.k + size.h / 2]
  // Les repères importants gardent leur chiffre ; ceux qui se chevauchent deviennent des points jusqu'au prochain zoom.
  const kept: Point[] = []
  const drawn = [...pins].sort((a, b) => Number(b.id === picked) - Number(a.id === picked) || b.rank - a.rank).map((p) => {
    const s = screen(p.xy)
    const free = !!p.label && !kept.some((q) => Math.abs(q[0] - s[0]) < 38 && Math.abs(q[1] - s[1]) < 32)
    if (free || p.id === picked) kept.push(s)
    return { p, s, full: free || p.id === picked }
  }).filter(({ s }) => s[0] > -40 && s[1] > -40 && s[0] < size.w + 40 && s[1] < size.h + 40)

  const clamp = (n: View): View => {
    const [a, b, c, d] = map?.bounds ?? [-400, -400, 400, 400]
    return { k: Math.min(5, Math.max(minK(size), n.k)), x: Math.min(c, Math.max(a, n.x)), y: Math.min(d, Math.max(b, n.y)) }
  }
  const zoom = (f: number, px = size.w / 2, py = size.h / 2) => setView((o) => {
    const c = o ?? v, k = Math.min(5, Math.max(minK(size), c.k * f)), dx = px - size.w / 2, dy = py - size.h / 2
    return clamp({ k, x: c.x + dx / c.k - dx / k, y: c.y + dy / c.k - dy / k })
  })
  const touches = useRef(new Map<number, Point>())
  const moved = useRef(0)
  const local = (e: { clientX: number; clientY: number }): Point => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const move = (e: PointerEvent) => {
    const old = touches.current.get(e.pointerId)
    if (!old) return
    const p = local(e)
    if (touches.current.size === 1) {
      moved.current += Math.hypot(p[0] - old[0], p[1] - old[1])
      if (moved.current > 6 && !box.current!.hasPointerCapture(e.pointerId)) box.current!.setPointerCapture(e.pointerId)
      setView((c) => clamp({ ...(c ?? v), x: (c ?? v).x - (p[0] - old[0]) / v.k, y: (c ?? v).y - (p[1] - old[1]) / v.k }))
    } else {
      const other = [...touches.current].find(([id]) => id !== e.pointerId)![1]
      moved.current = 99
      zoom(Math.hypot(p[0] - other[0], p[1] - other[1]) / Math.max(1, Math.hypot(old[0] - other[0], old[1] - other[1])), (p[0] + other[0]) / 2, (p[1] + other[1]) / 2)
    }
    touches.current.set(e.pointerId, p)
  }
  const up = (e: PointerEvent) => touches.current.delete(e.pointerId)
  /** Un appui à côté des repères referme la petite fiche. */
  const release = (e: PointerEvent) => { up(e); if (moved.current < 6 && !(e.target as Element).closest('button')) setPicked(undefined) }
  useEffect(() => {
    const el = box.current
    if (!el) return
    // Dans l'aperçu, la molette fait défiler la page, sauf avec Ctrl ou ⌘.
    const wheel = (e: WheelEvent) => { if (mini && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY / 400), ...local(e)) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  const e = liveEntry(data, park, picked)
  const step = info.timed.find((x) => itemOf(x.stop)?.id === picked)
  const round = 'pointer-events-auto grid size-12 place-items-center rounded-full bg-white shadow-lg'
  return (
    <div className="flex flex-col gap-3">
      {!mini && <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6">
      {layer === 'plan' && trip!.days.length > 1 && <DayTabs />}
      {(layer !== 'plan' || park !== day.park || day.stops.some((s) => !s.bonus && s.park && s.park !== day.park)) && <ParkSwitch park={park} onPark={(p) => { setPark(p); setPicked(undefined) }} />}
      <Scroller label={t('Afficher')}>{LAYERS.map((l) => <Chip key={l.id} on={l.id === layer} onClick={() => { setLayer(l.id); setPicked(undefined) }}>{t(l.label)}</Chip>)}</Scroller>
      </div>}
      <div className={`relative isolate overflow-hidden ${mini ? 'rounded-3xl' : '-mx-5 lg:mx-0 lg:rounded-3xl'}`}>
        <div ref={box} role="application" aria-label={t('Carte du parc')} className={`relative ${mini ? 'h-[400px]' : 'h-[max(250px,calc(100dvh-370px))] lg:h-[max(360px,calc(100dvh-240px))]'} touch-none overflow-hidden bg-brume select-none`}
          onPointerDown={(ev) => { moved.current = 0; touches.current.set(ev.pointerId, local(ev)) }} onPointerMove={move} onPointerUp={release} onPointerCancel={up} onPointerLeave={(ev) => { if (ev.pointerType === 'mouse') up(ev) }}>
          {!map ? <p className="p-6">{t('La carte se déplie…')}</p> : (
            <>
              <svg width={size.w} height={size.h} className="absolute inset-0" aria-hidden="true">
                <g transform={`translate(${size.w / 2} ${size.h / 2}) scale(${v.k}) translate(${-v.x} ${-v.y})`}>
                  <Ground map={map} />
                  {line.path && <><path d={line.path} fill="none" stroke="#fff" strokeWidth={8 / v.k} strokeLinejoin="round" strokeLinecap="round" /><path d={line.path} fill="none" stroke="#23256b" strokeWidth={4 / v.k} strokeDasharray={`${0.1 / v.k} ${8 / v.k}`} strokeLinejoin="round" strokeLinecap="round" /></>}
                  {guide && <path d={poly(guide.line)} fill="none" stroke="#c2406e" strokeWidth={5 / v.k} strokeLinejoin="round" strokeLinecap="round" />}
                </g>
                {v.k < 2.2 && Object.entries(LANDS).filter(([k]) => k.startsWith(`${park}/`)).map(([k, l]) => {
                  const [x, y] = screen(toXY(map, l.reduce((n, p) => n + p.lat, 0) / l.length, l.reduce((n, p) => n + p.lon, 0) / l.length))
                  if (kept.some((q) => Math.abs(q[0] - x) < 62 && Math.abs(q[1] - (y - 28)) < 24)) return null
                  return <text key={k} x={x} y={y - 24} textAnchor="middle" className="fill-encre stroke-brume text-[0.8125rem] font-extrabold" strokeWidth="4" paintOrder="stroke">{l[0]!.name}</text>
                })}
              </svg>
              {drawn.map(({ p, s, full }) => (
                <button key={p.id} type="button" aria-label={p.aria} aria-pressed={p.id === picked} onClick={() => { if (moved.current < 8) setPicked(p.id) }}
                  style={{ transform: `translate(${s[0]}px, ${s[1]}px) translate(-50%, -50%)`, zIndex: p.id === picked ? 30 : full ? 20 : 10 }} className="absolute top-0 left-0 grid size-11 place-items-center">
                  <span className={`grid place-items-center rounded-full border-2 border-white text-[0.8125rem] font-extrabold ${full ? `${p.tone} h-7 min-w-7 px-1.5` : 'size-3.5 bg-doux'} ${p.id === picked ? 'outline-3 outline-nuit' : ''}`}>{full ? p.label : ''}</span>
                </button>
              ))}
              {me && <span className="absolute top-0 left-0 z-30 size-5 rounded-full border-4 border-white bg-[#2f6fd0] shadow-lg" style={{ transform: `translate(${screen(me)[0]}px, ${screen(me)[1]}px) translate(-50%, -50%)` }} role="img" aria-label={t('Vous êtes ici')} />}
            </>
          )}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 z-40 flex flex-col gap-2">
          <button type="button" className={round} aria-label={t('Me situer')} aria-pressed={locating} onClick={() => { setLocating(true); if (me) setView({ x: me[0], y: me[1], k: Math.max(v.k, 1.5) }) }}><Icon d={I.here} /></button>
          <button type="button" className={round} aria-label={t('Agrandir')} onClick={() => zoom(1.6)}><Icon d={I.plus} /></button>
          <button type="button" className={round} aria-label={t('Réduire')} onClick={() => zoom(1 / 1.6)}><Icon d={I.minus} /></button>
        </div>
        <a href="https://www.openstreetmap.org/copyright" className="absolute bottom-0 left-0 z-30 bg-white/85 px-2 py-0.5 text-xs">{OSM_ATTRIBUTION}</a>
        {goal && (
        <section className="absolute inset-x-3 bottom-7 z-40 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-lg" aria-live="polite">
          <div className="min-w-0 flex-1">
            <b className="block text-[1.0625rem] leading-snug">{'text' in goal ? tc(goal.name) : goal.name}</b>
            <span className="text-sm">{'text' in goal ? tc(goal.text) : [guide ? `${t('à {n} min à pied', { n: walkMinutes(guide.metres, trip!.family?.pace ?? 'normal') })}, ${dist(guide.metres)}` : '', step ? t('vers {h}', { h: about(step.start) }) : '', goal.land].filter(Boolean).join(' · ')}</span>
          </div>
          {!('text' in goal) && <>{goal.kind === 'attraction' && <Wait minutes={e?.wait} closed={isClosed(e)} />}<button type="button" className={`${small} bg-lilas`} onClick={() => go({ f: goal.id })}>{t('Fiche')}</button></>}
        </section>
        )}
      </div>
      {refused && <p className="text-sm">{t('La position est refusée. Autorisez-la dans les réglages de l’appareil pour vous voir sur la carte.')}</p>}
      {locating && position && !me && <p className="text-sm">{t('Vous n’êtes pas dans ce parc pour le moment.')}</p>}
      {!goal && <p className="text-sm text-doux">{layer === 'plan' ? (stops.length ? t('Le trait suit les allées, dans l’ordre de la journée.') : t('Aucune étape à venir dans ce parc.')) : layer === 'attraction' ? t('Le chiffre est l’attente en minutes. Agrandissez pour voir tous les lieux.') : layer === 'show' ? t('Heure de la prochaine séance.') : t('Touchez un repère pour en savoir plus.')}</p>}
    </div>
  )
}
const minK = (s: { w: number; h: number }) => Math.min(s.w / 760, s.h / 720)
function layerOf(id: string | undefined): Layer {
  const k = item(id)?.kind
  return k === 'restaurant' ? 'restaurant' : k === 'attraction' ? 'attraction' : 'show'
}
