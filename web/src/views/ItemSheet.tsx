import { atPark } from '../time'
import { useState } from 'react'
import { enablePush } from '../alerts'
import { send, useHistory, useResource } from '../api'
import { liveEntry, useApp } from '../app-context'
import { fit, isShow, item } from '../catalog'
import { forecastAt, iso, minutes, useBasemap, useForecast, walkBetween } from '../engine'
import { walkMinutes } from '../geo'
import { clock, fmtDate, shortDay, t, tc, tn } from '../i18n'
import { close, goTab } from '../nav'
import { dayDate, hourly, isClosed } from '../plan'
import { closedOn, stopFor } from '../planner'
import { momentAt, toTime } from '../schedule'
import { newId } from '../storage'
import type { Alert, Item, Stats } from '../types'
import { Bars, big, Choice, I, Icon, Notice, primary, Rating, secondary, Sheet, small, Wait } from '../ui'

const THRILL = ['Tout calme', 'Douce', 'À sensations', 'Fortes sensations']
export const SERVICE: Record<string, string> = { rapide: 'Service rapide', table: 'Service à table', buffet: 'Buffet', snack: 'Sur le pouce', bar: 'Bar' }

/** Ce qu'un parent veut savoir avant d'y aller, en étiquettes courtes. */
export function facts(i: Item): string[] {
  const out: string[] = []
  if (i.kind === 'restaurant') {
    if (i.service) out.push(t(SERVICE[i.service]!))
    if (i.cuisine) out.push(tc(i.cuisine))
    if (i.price) out.push('€'.repeat(i.price))
    if (i.characters) out.push(t('Avec des personnages'))
  }
  if (i.kind === 'attraction' && i.thrill !== undefined) out.push(t(THRILL[i.thrill]!))
  if (i.dark) out.push(t('Dans le noir'))
  if (i.scary) out.push(t('Peut faire peur'))
  if (i.wet) out.push(t('Ça mouille'))
  if (i.indoor && i.kind !== 'restaurant') out.push(t('À l’abri'))
  if (i.duration) out.push(t('{n} min sur place', { n: i.duration }))
  if (i.ageHint) out.push(t('Dès {n} ans environ', { n: i.ageHint }))
  return out
}

export function ItemSheet({ id }: { id: string }) {
  const app = useApp()
  const { root, trip, data, now, index, readOnly, position } = app
  const i = item(id)
  const e = liveEntry(data, i?.park, id)
  const [mode, setMode] = useState<'jour' | 'passe'>('jour')
  const [adding, setAdding] = useState(false)
  const [away, setAway] = useState<number | null>(null)
  const maps = useBasemap()
  const planDate = trip ? dayDate(trip, index) : now
  const day = planDate < now ? now : planDate
  const today = iso(day) === iso(now)
  const f = useForecast(i?.kind === 'attraction' ? i.park : undefined, iso(day))
  const hist = useHistory(i?.park ?? '', i?.kind === 'attraction' && today ? id : undefined)
  const stats = useResource<Stats>(i?.kind === 'attraction' && mode === 'passe' ? `/parks/${i.park}/stats?entity=${encodeURIComponent(id)}` : null, 3_600_000)
  const votes = useResource<Record<string, { avg: number; count: number }>>('/ratings', 600_000).data?.[id]
  if (!i) return <Sheet title={t('Fiche introuvable')} onClose={() => close('f')}><p>{t('Ce lieu n’existe plus dans le catalogue.')}</p></Sheet>

  const kids = trip?.family?.kids ?? []
  const closed = isClosed(e)
  const guess = f?.entities[id]
  const past = new Map((hist ? hourly(hist) : []).map((x) => [x.h, x.w]))
  const bars = (guess?.hours ?? []).map((x) => (today && past.has(x.h) && x.h <= now.getHours() ? { h: x.h, w: past.get(x.h)! } : { h: x.h, w: x.wait, ghost: true }))
  const ahead = (guess?.hours ?? []).filter((x) => !today || x.h > now.getHours())
  const calm = ahead.length ? ahead.reduce((a, b) => (b.wait < a.wait ? b : a)) : undefined
  const usual = today ? forecastAt(f, id, minutes(now)) : undefined
  const fav = root.favorites.includes(id)
  const shows = (e?.showtimes ?? []).map((s) => minutes(atPark(s.start))).sort((a, b) => a - b)
  const metres = position ? walkBetween(maps, { ...position, park: i.park }, i) : undefined
  const planned = trip?.days.flatMap((d, n) => (d.stops.some((s) => !s.bonus && s.entityId === id) ? [n] : [])) ?? []

  const add = (n: number, time?: number) => {
    if (!trip) return
    const d = trip.days[n]!
    const old = d.stops.find((s) => s.entityId === id)
    const moment = time !== undefined ? momentAt(time) : i.kind === 'restaurant' ? (d.stops.some((s) => s.kind === 'meal' && s.moment === 'midi' && !s.bonus) ? 'soir' : 'midi') : iso(dayDate(trip, n)) === iso(now) ? (momentAt(minutes(now)) === 'midi' ? 'aprem' : momentAt(minutes(now))) : 'aprem'
    const s = { ...(old ?? stopFor(i)), moment, bonus: false, ...(time !== undefined ? { time: toTime(time) } : {}) }
    // Un repas choisi remplace le repas encore vide du même moment.
    const rest = d.stops.filter((x) => x.id !== old?.id && !(i.kind === 'restaurant' && x.kind === 'meal' && !x.entityId && !x.match && x.moment === moment))
    app.change({ ...trip, days: trip.days.map((x, k) => (k === n ? { ...x, stops: [...rest, s] } : x)) }, t('Ajouté : {name}', { name: i.name }))
    setAdding(false)
  }
  const parkName = (slug: string) => app.parks.find((p) => p.slug === slug)?.name ?? t('Parc')
  /** Changer de parc en cours de journée coûte cher : on le dit avant. */
  const choose = (n: number) => (trip!.days[n]!.park === i.park ? add(n) : setAway(n))
  const rate = (stars: number) => {
    const ratings = { ...root.ratings }
    if (stars) ratings[id] = stars; else delete ratings[id]
    app.update({ ratings })
    void send('PUT', `/ratings/${encodeURIComponent(id)}`, { voter: root.voter, stars }).catch(() => {})
  }

  return (
    <Sheet title={i.name} onClose={() => close('f')} footer={trip && !readOnly ? (
      away !== null ? (
        <div className="flex flex-col gap-3">
          <p>{t('Ce jour-là, vous êtes à {park}. Il faudra changer de parc.', { park: parkName(trip.days[away]!.park) })}</p>
          <div className="grid grid-cols-2 gap-3"><button type="button" className={secondary} onClick={() => setAway(null)}>{t('Retour')}</button><button type="button" className={primary} onClick={() => { add(away); setAway(null) }}>{t('Ajouter quand même')}</button></div>
        </div>
      ) : adding && trip.days.length > 1 ? (
        <div>
          <p className="mb-2 font-semibold">{t('Quel jour ?')}</p>
          <div className="grid grid-cols-2 gap-2">{trip.days.map((d, n) => <button key={d.id} type="button" className={`${small} bg-lilas py-1.5`} onClick={() => choose(n)}><b className="block">{shortDay(dayDate(trip, n))} {dayDate(trip, n).getDate()}</b><span className="font-normal">{parkName(d.park)}</span></button>)}</div>
        </div>
      ) : (
        <div className="flex gap-3">
          <button type="button" className={planned.length ? secondary : primary} onClick={() => (trip.days.length > 1 ? setAdding(true) : choose(0))}>{planned.length ? t('Ajouter un autre jour') : t('Ajouter au programme')}</button>
          <button type="button" aria-pressed={fav} aria-label={t('Coup de cœur')} className={`grid size-12 shrink-0 place-items-center rounded-2xl ${fav ? 'bg-or' : 'bg-lilas'}`} onClick={() => app.update({ favorites: fav ? root.favorites.filter((x) => x !== id) : [...root.favorites, id] })}><Icon d={I.heart} fill={fav} /></button>
        </div>
      )
    ) : undefined}>
      <div>
        {i.land && <p className="text-sm font-semibold text-doux">{i.land}{metres !== undefined && metres < 2000 ? `, ${t('à {n} min à pied', { n: walkMinutes(metres, trip?.family?.pace ?? 'normal') })}` : ''}</p>}
        <p className="mt-1">{tc(i.summary)}</p>
      </div>
      {planned.length > 0 && trip && <p className="text-sm font-semibold">★ {t('Au programme : {days}', { days: planned.map((n) => fmtDate(dayDate(trip, n), { weekday: 'long' })).join(', ') })}</p>}
      {closedOn(i, iso(now)) && <Notice>{t('Fermeture annoncée jusqu’au {d}. À vérifier auprès du parc.', { d: fmtDate(new Date(`${i.closedUntil}T12:00`), { day: 'numeric', month: 'long', year: 'numeric' }) })}</Notice>}

      <Height i={i} kids={kids} />

      {i.kind === 'attraction' && e && (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-brume px-4 py-3">
          <div className="flex items-center justify-between gap-3"><b>{t('En ce moment')}</b>{closed || e.wait !== undefined ? <Wait minutes={e.wait} closed={closed} /> : <span className="text-sm">{t('Attente non publiée')}</span>}</div>
          {!closed && e.wait !== undefined && usual !== undefined && Math.abs(usual - e.wait) >= 10 && <p className="text-sm">{e.wait < usual ? t('Moins que d’habitude à cette heure (environ {n} min).', { n: usual }) : t('Plus que d’habitude à cette heure (environ {n} min).', { n: usual })}</p>}
          {!closed && e.single_wait !== undefined && <p className="flex justify-between text-sm"><span>{t('File « seul », sans rester groupés')}</span><b>{t('{n} min', { n: e.single_wait })}</b></p>}
          {!closed && e.premier && <p className="flex justify-between gap-3 text-sm"><span>{t('Accès payant Premier')}{e.premier.state === 'AVAILABLE' && e.premier.start ? `, ${t('retour vers {h}', { h: clock(minutes(atPark(e.premier.start))) })}` : ''}</span><b>{e.premier.state === 'AVAILABLE' && e.premier.price ? `${(e.premier.price / 100).toLocaleString('fr-FR')} €` : t('Épuisé')}</b></p>}
          {e.virtual && <p className="text-sm">{t('File virtuelle')} : <b>{e.virtual.state === 'AVAILABLE' ? t('ouverte, dans l’appli officielle') : e.virtual.state === 'TEMP_FULL' ? t('complète pour le moment') : t('terminée')}</b></p>}
        </div>
      )}
      {isShow(i) && (
        <div>
          <b>{t('Séances d’aujourd’hui')}</b>
          {trip && !readOnly && iso(dayDate(trip, index)) === iso(now) && shows.some((m) => m >= minutes(now)) && <p className="text-sm text-doux">{t('Touchez une heure pour l’ajouter au programme.')}</p>}
          {shows.length ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {shows.map((m, k) => { const gone = m < minutes(now); return <button key={`${m}-${k}`} type="button" disabled={gone || !trip || readOnly || iso(dayDate(trip, index)) !== iso(now)} onClick={() => add(index, m)} className={`min-h-11 rounded-full px-4 font-semibold ${gone ? 'bg-brume text-doux line-through' : 'bg-lilas'}`}>{clock(m)}</button> })}
            </div>
          ) : <p className="text-sm text-doux">{t('Aucune séance publiée pour aujourd’hui.')}</p>}
          {e?.virtual && <p className="mt-2 text-sm">{t('File virtuelle')} : {e.virtual.state === 'AVAILABLE' ? t('ouverte, dans l’appli officielle') : e.virtual.state === 'TEMP_FULL' ? t('complète pour le moment') : t('terminée')}</p>}
        </div>
      )}
      {i.kind === 'restaurant' && (
        <p>{e?.hours?.length ? t('Ouvert aujourd’hui de {a} à {b}.', { a: clock(minutes(atPark(e.hours[0]!.start))), b: clock(minutes(atPark(e.hours[0]!.end ?? e.hours[0]!.start))) }) : closed ? t('Fermé aujourd’hui.') : t('Horaires du jour non publiés.')}
          {(i.service === 'table' || i.service === 'buffet') && <span className="block text-sm text-doux">{t('Réservation conseillée, dans l’appli officielle du parc.')}</span>}</p>
      )}

      {bars.length > 0 && (
        <div className="flex flex-col gap-3">
          <Choice hide label={t('Période')} value={mode} onChange={setMode} options={[{ id: 'jour', label: today ? t('Aujourd’hui') : fmtDate(day, { weekday: 'long', day: 'numeric' }) }, { id: 'passe', label: t('D’habitude') }]} />
          {mode === 'jour' ? (
            <>
              {calm && !closed && <p>{today && e?.wait !== undefined && e.wait <= calm.wait ? t('C’est le bon moment : l’attente ne devrait guère baisser aujourd’hui.') : t('Moment le plus calme : vers {h}, environ {n} min.', { h: clock(calm.h * 60), n: calm.wait })}</p>}
              <Bars bars={bars} now={today ? now.getHours() : undefined} caption={`${t('Minutes d’attente par heure.')} ${today ? t('En pâle : prévision.') : ''} ${guess?.basis === 'historique' ? tn(guess.days, 'Prévision fondée sur {n} jour de relevés.', 'Prévision fondée sur {n} jours de relevés.') : t('Première estimation, qui s’affinera avec nos relevés.')}`} />
            </>
          ) : stats.data && stats.data.days > 0 ? (
            <>
              <Bars bars={stats.data.by_hour.map((x) => ({ h: x.h, w: Math.round(x.avg) }))} caption={tn(stats.data.days, 'Attente moyenne par heure, sur {n} jour.', 'Attente moyenne par heure, sur {n} jours.')} />
              {stats.data.by_weekday.length > 2 && <p className="text-sm">{t('Jour le plus calme : {d}.', { d: fmtDate(new Date(2024, 0, stats.data.by_weekday.reduce((a, b) => (b.avg < a.avg ? b : a)).d), { weekday: 'long' }) })}</p>}
              {stats.data.recent.length > 0 && (
                <details><summary className="min-h-11 py-2.5 font-semibold">{t('Les derniers jours')}</summary>
                  <ul>{[...stats.data.recent].reverse().slice(0, 14).map((r) => <li key={r.date} className="flex justify-between border-b border-trait py-2 text-sm"><span>{fmtDate(new Date(`${r.date}T12:00`), { weekday: 'long', day: 'numeric', month: 'long' })}</span><span>{t('{a} min en moyenne, {b} au plus', { a: Math.round(r.avg), b: Math.round(r.max) })}</span></li>)}</ul>
                </details>
              )}
            </>
          ) : <p className="text-sm text-doux">{stats.failed ? t('Historique indisponible sans réseau.') : stats.data ? t('Parkadou n’a pas encore assez de relevés pour ce lieu.') : t('Chargement…')}</p>}
        </div>
      )}

      <ul className="flex flex-wrap gap-2" aria-label={t('À savoir')}>{facts(i).map((x) => <li key={x} className="rounded-full border border-trait px-3 py-1 text-sm">{x}</li>)}</ul>

      {i.kind !== 'restaurant' && <AlertBox i={i} closed={closed} shows={shows.length > 0} date={iso(now)} />}
      {i.lat !== undefined && <button type="button" className={secondary} onClick={() => goTab('map', { s: `lieu:${id}` })}>{t('Voir sur la carte')}</button>}
      <div>
        <b>{t('Notre note')}</b>
        <Rating value={root.ratings[id] ?? 0} onChange={rate} />
        {votes && <p className="text-sm text-doux">{t('{a} sur 5 en moyenne, {n} avis', { a: votes.avg.toFixed(1), n: votes.count })}</p>}
      </div>
    </Sheet>
  )
}

/** La taille est une règle de sécurité : elle passe avant tout le reste. */
function Height({ i, kids }: { i: Item; kids: { id: string; name?: string; age: number; height: number }[] }) {
  if (!i.height) return null
  const who = (k: { name?: string; age: number }) => k.name || t('Enfant de {n} ans', { n: k.age })
  return (
    <div className="rounded-2xl bg-creme px-4 py-3">
      <b>{t('Taille minimum : {n} cm', { n: i.heightAccompanied ?? i.height })}</b>
      {i.heightAccompanied && <p className="text-sm">{t('Avec un adulte. Seul à partir de {n} cm.', { n: i.height })}</p>}
      {kids.length > 0 && (
        <ul className="mt-1 text-sm">
          {kids.map((k) => { const f = fit(i, k); return <li key={k.id} className="flex items-center gap-2 py-0.5"><Icon d={f === 'non' ? I.cross : I.check} size={16} /><span>{who(k)} ({k.height} cm) : <b>{f === 'oui' ? t('peut monter') : f === 'accompagne' ? t('avec un adulte') : t('pas encore')}</b></span></li> })}
        </ul>
      )}
      <p className="mt-1 text-xs text-doux">{t('Vérifiez toujours la toise à l’entrée.')}</p>
    </div>
  )
}

function AlertBox({ i, closed, shows, date }: { i: Item; closed: boolean; shows: boolean; date: string }) {
  const { root, update, inform, data } = useApp()
  const e = liveEntry(data, i.park, i.id)
  const mine = root.alerts.filter((a) => a.entity === i.id)
  const cap = [10, 15, 20, 30, 45, 60].filter((n) => e?.wait === undefined || n < e.wait).slice(-3)
  const add = async (a: Omit<Alert, 'id' | 'park' | 'entity' | 'name'>) => {
    const state = await enablePush()
    if (state !== 'ok') return inform(state === 'refuse' ? t('Autorisez les notifications dans les réglages de l’appareil') : state === 'impossible' ? t('Installez d’abord Parkadou sur l’écran d’accueil pour recevoir des alertes') : t('Alerte impossible pour l’instant. Réessayez avec du réseau.'))
    update({ alerts: [...root.alerts, { id: newId(), park: i.park, entity: i.id, name: i.name, date, ...a }] })
    inform(t('C’est noté, nous vous préviendrons'))
  }
  if (mine.length) return (
    <div className="flex items-center gap-3 rounded-2xl bg-or px-4 py-2">
      <Icon d={I.bell} /><span className="flex-1 font-semibold">{mine.map(alertText).join(', ')}</span>
      <button type="button" className="min-h-11 font-semibold underline" onClick={() => update({ alerts: root.alerts.filter((a) => a.entity !== i.id) })}>{t('Retirer')}</button>
    </div>
  )
  const b = `${big} flex items-center justify-center gap-2 bg-lilas`
  if (i.kind !== 'attraction') return shows ? <button type="button" className={b} onClick={() => void add({ type: 'show', minutes_before: 20 })}><Icon d={I.bell} />{t('Me prévenir 20 min avant')}</button> : null
  if (closed) return <button type="button" className={b} onClick={() => void add({ type: 'reopen' })}><Icon d={I.bell} />{t('Me prévenir à la réouverture')}</button>
  if (e?.wait === undefined || !cap.length) return null
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-2 font-semibold"><Icon d={I.bell} />{t('Me prévenir sous')}</p>
      <div className="grid grid-cols-3 gap-2">{cap.map((n) => <button key={n} type="button" className={`${small} bg-lilas`} onClick={() => void add({ type: 'wait_below', threshold: n })}>{t('{n} min', { n })}</button>)}</div>
    </div>
  )
}
export const alertText = (a: Alert) => (a.type === 'reopen' ? t('Alerte à la réouverture') : a.type === 'show' ? t('Rappel {n} min avant', { n: a.minutes_before ?? 20 }) : t('Alerte sous {n} min', { n: a.threshold ?? 20 }))
