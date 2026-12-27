import { atPark } from '../time'
import { useState } from 'react'
import { useResource } from '../api'
import { liveEntry, useApp, useWide } from '../app-context'
import { fitsAll, itemOf, ITEMS } from '../catalog'
import { forecastAt, iso, minutes, useDay, walkBetween } from '../engine'
import { walkMinutes } from '../geo'
import { about, clock, midNoun, span, t, tn } from '../i18n'
import { close, go, goTab, useRoute } from '../nav'
import { dayDate, isActivity, isClosed, MOMENTS, planned, replan, updateStop, type Reason } from '../plan'
import { optimise, stopFor } from '../planner'
import { totals, type Timed } from '../schedule'
import { FAMILY, newId } from '../storage'
import type { Item, Moment, Stop, WeatherDay } from '../types'
import { Choice, field, golden, GRADE_WORD, I, Icon, primary, secondary, Sheet, sky, small, StarButton, Wait } from '../ui'
import { DayTabs } from './DayTabs'
import { MapView } from './MapView'
import { StopSheet } from './StopSheet'

const TONE: Partial<Record<Stop['kind'], string>> = { meal: 'bg-creme', nap: 'bg-lilas' }

export function PlanView() {
  const app = useApp()
  const { trip, index, data, readOnly, setDay } = app
  const route = useRoute()
  const wide = useWide()
  const day = trip!.days[index]!
  const info = useDay(trip, index)!
  const family = trip!.family ?? FAMILY
  const list = planned(day)
  const bonus = day.stops.filter((s) => s.bonus)
  const timedOf = new Map(info.timed.map((x) => [x.stop.id, x]))
  const next = info.today ? info.timed[0] : undefined
  const entity = (s: Stop) => liveEntry(data, s.park, itemOf(s)?.id ?? s.entityId)
  const closed = (s: Stop) => info.today && isClosed(entity(s))
  const { wait, walk } = totals(info.timed)
  const acts = list.filter(isActivity)
  const allDone = info.today && list.length > 0 && !info.timed.length

  const apply = (reason: Reason) => {
    close('p')
    if (reason === 'ordre') {
      const order = optimise(list, info.ctx, family.aim)
      if (order.every((s, i) => s.id === list[i]?.id)) return app.inform(t('L’ordre est déjà le meilleur que je connaisse'))
      return setDay({ ...day, stops: [...order, ...bonus] }, t('Ordre revu selon les attentes'))
    }
    const shut = new Set(day.stops.filter((s) => closed(s)).map((s) => s.id))
    const after = replan(day, reason, shut)
    if (after === day) return app.inform(reason === 'panne' ? t('Aucune activité prévue n’est fermée') : t('La journée est déjà adaptée'))
    const moved = after.stops.filter((s, i) => s.bonus && !day.stops[i]!.bonus).length
    const added = after.stops.filter((s, i) => !s.bonus && day.stops[i]!.bonus).map((s) => s.name).join(', ')
    setDay(after, [moved ? tn(moved, '{n} étape mise en bonus', '{n} étapes mises en bonus') : '', added && t('Ajouté : {name}', { name: added })].filter(Boolean).join('. '))
  }
  const toggle = (s: Stop) => setDay(updateStop(day, s.id, { done: !s.done }), s.done ? t('Étape remise au programme') : t('Une étoile de plus !'))

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:gap-12">
      <div className="flex min-w-0 flex-col gap-4">
      <DayTabs />
      <Ambiance />
      {!readOnly && acts.some((s) => !s.done) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(78px+env(safe-area-inset-bottom))] z-10 mx-auto flex max-w-2xl justify-end px-5 lg:static lg:mx-0 lg:justify-start lg:px-0">
          <button type="button" className="pointer-events-auto flex min-h-13 items-center gap-2 rounded-full bg-rose px-5 font-extrabold text-prune shadow-lg transition-transform lg:shadow-none active:scale-95" onClick={() => go({ p: 'change' })}><Icon d={I.magic} />{t('On change tout')}</button>
        </div>
      )}
      {next && <NextCard x={next} closed={closed(next.stop)} onDone={() => toggle(next.stop)} readOnly={readOnly} />}
      {info.today && !readOnly && <Idea walkPace={family.pace} />}
      {allDone && (
        <section className="rounded-3xl bg-brume p-5 text-center">
          <h2 className="font-conte text-2xl">{t('Quelle belle journée !')}</h2>
          <p className="mt-1">{t('Tout est fait. Reposez-vous bien.')}</p>
        </section>
      )}

      {MOMENTS.map((m) => {
        const items = list.filter((s) => s.moment === m.id && s.id !== next?.stop.id)
        if (!items.length) {
          // Un après-midi vidé reste visible : le temps libre fait partie du programme.
          return m.id === 'aprem' && !info.today && list.length > 0 ? <section key={m.id}><h2 className="font-extrabold text-doux">{t(m.label)}</h2><p className="py-1">{t('Temps libre.')}</p></section> : null
        }
        return (
          <section key={m.id}>
            <h2 className="mb-1 font-extrabold text-doux">{t(m.label)}</h2>
            <ul className="flex flex-col gap-1">
              {items.map((s) => <StopRow key={s.id} s={s} x={timedOf.get(s.id)} closed={closed(s)} live={info.today} readOnly={readOnly} onStar={() => toggle(s)} />)}
            </ul>
          </section>
        )
      })}
      {!list.length && <p className="rounded-3xl bg-brume p-5">{t('Rien de prévu ce jour-là. Ajoutez une activité, ou gardez une journée libre.')}</p>}

      {info.timed.length > 1 && (
        <p className="text-sm text-doux">
          {tn(acts.length, '{n} activité', '{n} activités')}, {t('environ {a} d’attente et {b} de marche.', { a: span(wait), b: span(walk) })} {t('Les heures sont des estimations.')}
        </p>
      )}

      </div>
      <aside className="flex min-w-0 flex-col gap-4 lg:gap-6">
        {wide && <MapView mini />}
      {bonus.length > 0 && (
        <section className="rounded-3xl bg-brume p-4">
          <h2 className="font-conte text-2xl">{t('En bonus')}</h2>
          <p className="text-sm text-doux">{t('Si tout le monde est en forme')}</p>
          <ul>
            {bonus.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 border-t border-trait py-1.5 first:border-0">
                <button type="button" className="min-h-11 min-w-[min(100%,8rem)] flex-1 text-left font-semibold" onClick={() => (itemOf(s) ? go({ f: itemOf(s)!.id }) : go({ s: s.id }))}>{s.name}</button>
                {s.kind === 'ride' && <Wait minutes={info.today ? entity(s)?.wait : undefined} closed={closed(s)} />}
                {!readOnly && <button type="button" onClick={() => setDay({ ...day, stops: [...day.stops.filter((x) => x.id !== s.id), { ...s, bonus: false }] }, t('Ajouté : {name}', { name: s.name }))} aria-label={t('Ajouter {name}', { name: s.name })} className={`${small} bg-or`}>{t('Ajouter')}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!readOnly && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={secondary} onClick={() => goTab('explore')}>{t('Ajouter une activité')}</button>
          <button type="button" className={secondary} onClick={() => go({ p: 'etape' })}>{t('Autre étape')}</button>
        </div>
      )}
      </aside>

      {route.p === 'change' && (
        <Sheet title={t('Que se passe-t-il ?')} onClose={() => close('p')}>
          {([['fatigue', 'On est fatigués', 'Une seule activité par demi-journée'], ['pluie', 'Il pleut', 'On garde ce qui est à l’abri'], ['panne', 'Une attraction est fermée', 'On retire ce qui ne tourne pas en ce moment'], ['ordre', 'On a pris du retard', 'Même programme, dans un meilleur ordre']] as const).filter(([id]) => info.today || id === 'fatigue' || id === 'pluie').map(([id, a, b]) => (
            <button key={id} type="button" className={`${secondary} py-2.5`} onClick={() => apply(id)}>{t(a)}<span className="block text-sm font-normal">{t(b)}</span></button>
          ))}
          <p className="text-sm text-doux">{t('Rien n’est perdu : ce qui est retiré passe en bonus.')}</p>
        </Sheet>
      )}
      {route.p === 'etape' && <Custom />}
      {route.s && day.stops.some((s) => s.id === route.s) && <StopSheet key={route.s} stop={day.stops.find((s) => s.id === route.s)!} info={info} />}
    </div>
  )
}

/** Affluence et météo du jour, sur une ligne. */
function Ambiance() {
  const { trip, index, now } = useApp()
  const date = iso(dayDate(trip!, index))
  const { data } = useResource<{ days: WeatherDay[] }>(`/weather?from=${date}&days=1`, 1_800_000)
  const info = useDay(trip, index)
  const w = data?.days[0], grade = info?.forecast?.grade
  if (!w && !grade) return null
  const s = w && w.code !== undefined ? sky(w.code) : null
  const hour = date === iso(now) ? w?.hours?.find((h) => h.h === now.getHours()) : undefined
  const warm = w && w.min !== undefined ? t('{a} à {b}°', { a: Math.round(w.min), b: Math.round(w.max) }) : ''
  return (
    <button type="button" onClick={() => go({ p: 'calendrier' })} className="flex min-h-11 items-center gap-2 text-left text-[0.9375rem]">
      {s && <Icon d={s.d} size={26} />}
      <span className="min-w-0 flex-1">
        {s && <><b className="font-semibold">{hour ? `${Math.round(hour.temp)}°, ${midNoun(t(sky(hour.code).word))}` : `${warm}, ${midNoun(t(s.word))}`}</b>{w!.basis === 'climat' ? ` ${t('(moyenne de saison)')}` : w!.rain_prob >= 30 ? `, ${t('pluie {n} %', { n: w!.rain_prob })}` : ''}. </>}
        {grade && <>{t('Journée')} <b className="font-semibold">{t(GRADE_WORD[grade]).toLowerCase()}</b> ({grade}).</>}
      </span>
      <Icon d={I.next} size={18} />
    </button>
  )
}

/** Répond à la question du moment : et maintenant ? */
function NextCard({ x, closed, onDone, readOnly }: { x: Timed; closed: boolean; onDone: () => void; readOnly: boolean }) {
  const { now } = useApp()
  const i = itemOf(x.stop)
  const leave = x.start - (x.walk ?? 0)
  const early = x.fixed && leave - minutes(now) > 5
  return (
    <section aria-label={t('Maintenant')} className="rounded-3xl bg-brume p-4">
      <div className="flex flex-wrap items-start gap-x-3">
        <button type="button" className="min-w-[min(100%,8rem)] flex-1 text-left" onClick={() => go({ s: x.stop.id })}>
          <p className="font-extrabold text-doux">{early || (x.free ?? 0) > 20 ? t('Ensuite') : t('Maintenant')}</p>
          <h2 className="font-conte text-[1.6875rem] leading-tight">{x.stop.name}</h2>
        </button>
        {x.stop.kind === 'ride' && <div className="pt-1"><Wait minutes={x.wait} closed={closed} /></div>}
      </div>
      <p className="mt-1 mb-3">
        {closed ? t('Fermée pour l’instant. « On change tout » vous propose autre chose.')
          : x.late ? t('Vous risquez d’arriver {n} min après le début.', { n: Math.round(x.late) })
          : x.fixed ? `${t('À {h}.', { h: clock(x.start) })} ${early ? t('Partez vers {h}.', { h: clock(leave) }) : t('C’est le moment d’y aller.')}`
          : (x.free ?? 0) > 20 ? t('Rien ne presse : vous avez du temps jusqu’à {h}.', { h: about(leave) })
          : x.walk ? t('À {n} min à pied.', { n: x.walk }) : i ? t('Vous y êtes presque.') : x.stop.note || t('Prenez votre temps.')}
        {i?.land ? ` ${i.land}.` : ''}
      </p>
      <div className={i?.lat ? 'grid grid-cols-2 gap-3' : ''}>
        {!readOnly && <button type="button" className={golden} onClick={onDone}>{t('C’est fait')}</button>}
        {i?.lat !== undefined && <button type="button" className={`${secondary}`} onClick={() => goTab('map', { s: x.stop.id })}>{t('Y aller')}</button>}
      </div>
    </section>
  )
}

/** Une file inhabituellement courte, tout près : une seule idée à la fois. */
function Idea({ walkPace }: { walkPace: 'lent' | 'normal' | 'rapide' }) {
  const { trip, index, data, now, position, setDay } = useApp()
  const info = useDay(trip, index)!
  const [skip, setSkip] = useState<string[]>([])
  const day = trip!.days[index]!
  const kids = trip!.family?.kids ?? []
  const here = info.timed[0] && !info.timed[0].fixed ? info.timed[0].stop : undefined
  const lastDone = [...planned(day)].reverse().find((s) => s.done && itemOf(s))
  const from = position ? { ...position, park: day.park } : lastDone ? itemOf(lastDone) : here ? itemOf(here) : undefined
  const used = new Set(day.stops.filter((s) => !s.bonus).map((s) => itemOf(s)?.id))
  let best: { i: Item; wait: number; usual: number; walk?: number } | undefined
  for (const i of ITEMS) {
    if (i.park !== day.park || i.kind !== 'attraction' || used.has(i.id) || skip.includes(i.id) || !fitsAll(i, kids) || trip!.family?.avoid.includes(i.id)) continue
    if (kids.some((k) => k.age < 5) && ((i.thrill ?? 0) > 1 || i.scary)) continue
    const e = liveEntry(data, i.park, i.id)
    const usual = forecastAt(info.forecast, i.id, minutes(now))
    if (!e || isClosed(e) || e.wait === undefined || usual === undefined || usual - e.wait < 10 || e.wait > usual * 0.65) continue
    const d = walkBetween(info.maps, from, i)
    const walk = d === undefined ? undefined : walkMinutes(d, walkPace)
    if ((walk ?? 0) > 8) continue
    if (!best || usual - e.wait > best.usual - best.wait) best = { i, wait: e.wait, usual, walk }
  }
  if (!best) return null
  const b = best
  const add = () => {
    const old = day.stops.find((s) => itemOf(s)?.id === b.i.id)
    const s = { ...(old ?? stopFor(b.i)), bonus: false, moment: info.timed[0]?.stop.moment ?? ('aprem' as Moment) }
    setDay({ ...day, stops: [s, ...day.stops.filter((x) => x.id !== old?.id)] }, t('Ajouté : {name}', { name: b.i.name }))
  }
  return (
    <section className="flex items-center gap-2 rounded-3xl border-2 border-or px-4 py-3">
      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => go({ f: b.i.id })}>
        <b className="block">{t('Bonne idée : {name}', { name: b.i.name })}</b>
        <span className="text-sm">{t('{n} min d’attente au lieu de {m}', { n: b.wait, m: b.usual })}{b.walk ? `, ${t('à {n} min à pied', { n: b.walk })}` : ''}</span>
      </button>
      <button type="button" className={`${small} bg-or`} onClick={add}>{t('Ajouter')}</button>
      <button type="button" aria-label={t('Ignorer cette idée')} className="-mr-3 grid size-11 shrink-0 place-items-center" onClick={() => setSkip([...skip, b.i.id])}><Icon d={I.cross} size={16} /></button>
    </section>
  )
}

function StopRow({ s, x, closed, live, readOnly, onStar }: { s: Stop; x?: Timed; closed: boolean; live: boolean; readOnly: boolean; onStar: () => void }) {
  const i = itemOf(s)
  const when = s.done ? null : s.time || (x?.fixed && live) ? <b className="font-semibold text-encre">{clock(x?.start ?? 0)}{s.booked ? `, ${t('réservé')}` : ''}</b> : x ? t('vers {h}', { h: about(x.start) }) : null
  const bits = [x?.walk ? t('{n} min à pied', { n: x.walk }) : '', s.note ?? ''].filter(Boolean).join('. ')
  return (
    <li className={`flex items-center gap-1 rounded-2xl py-1.5 pr-2 ${TONE[s.kind] ?? ''}`}>
      <StarButton on={!!s.done} disabled={readOnly} label={t('{name} : fait', { name: s.name })} onClick={onStar} />
      <button type="button" onClick={() => go(readOnly && i ? { f: i.id } : { s: s.id })} className="min-h-12 min-w-0 flex-1 text-left">
        <span className={`block text-[1.0625rem] leading-snug font-extrabold ${s.done ? 'text-doux line-through' : ''}`}>{s.name}</span>
        <span className="block text-sm text-doux">{when}{when && bits ? ' · ' : ''}{!s.done && bits}{x?.late ? ` · ${t('trop juste')}` : ''}</span>
      </button>
      {s.kind === 'ride' && !s.done && <Wait minutes={x?.wait} closed={closed} guess={!live || (x?.start ?? 0) - 45 > (x ? minutes(atPark()) : 0)} />}
    </li>
  )
}

export function MomentPicker({ value, onChange }: { value: Moment; onChange: (m: Moment) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 font-semibold">{t('Moment')}
      <select value={value} onChange={(e) => onChange(e.target.value as Moment)} className={field}>
        {MOMENTS.map((m) => <option key={m.id} value={m.id}>{t(m.label)}</option>)}
      </select>
    </label>
  )
}

function Custom() {
  const { trip, index, setDay } = useApp()
  const day = trip!.days[index]!
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'other' | 'meal' | 'nap'>('other')
  const [moment, setMoment] = useState<Moment>('aprem')
  return (
    <Sheet title={t('Nouvelle étape')} onClose={() => close('p')}>
      <form className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        close('p')
        setDay({ ...day, stops: [...day.stops, { id: newId(), kind, name: name.trim(), moment }] }, t('Ajouté : {name}', { name: name.trim() }))
      }}>
        <label className="flex flex-col gap-1 font-semibold">{t('Nom')}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={field} />
        </label>
        <Choice label={t('Type')} value={kind} onChange={(k) => { setKind(k); if (k === 'nap') { setMoment('sieste'); if (!name) setName(t('Pause au calme')) } }} options={[{ id: 'other', label: t('Autre') }, { id: 'meal', label: t('Repas') }, { id: 'nap', label: t('Pause') }]} />
        <MomentPicker value={moment} onChange={setMoment} />
        <button type="submit" className={primary}>{t('Ajouter')}</button>
      </form>
    </Sheet>
  )
}
