import { useState } from 'react'
import { HttpError, useResource } from '../api'
import { useApp } from '../app-context'
import { itemOf } from '../catalog'
import { iso, loadForecasts } from '../engine'
import { clock, fmtDate, longDay, t, tn } from '../i18n'
import { close, go, goTab, restart, useRoute } from '../nav'
import { dayDate, isActivity, parseDate, planned } from '../plan'
import { toMin } from '../schedule'
import { deleteShare, stamp } from '../share'
import type { CalendarDay, Trip } from '../types'
import { chosen, field, GradeBadge, h2, I, Icon, primary, Row, secondary, Sheet, sky } from '../ui'
import { InstallHelp, installed } from './InstallHelp'
import { LangPicker } from './Welcome'

export function TripView() {
  const { trip: maybe, root, change, setIndex, parks, readOnly, update, removeTrip, addTrip, inform } = useApp()
  const trip = maybe!
  const [busy, setBusy] = useState(false)
  const route = useRoute()
  const days = trip.days.length
  const cal = useResource<{ days: CalendarDay[] }>(`/calendar?from=${trip.start}&days=${days}`, 1_800_000).data?.days
  const meals = trip.days.flatMap((d, i) => planned(d).filter((s) => s.kind === 'meal' && s.park).map((s) => ({ d, i, s })))
  const stars = trip.days.reduce((n, d) => n + d.stops.filter((s) => s.done).length, 0)
  const print = async () => { await loadForecasts(trip.days.map((d, n) => ({ park: d.park, date: iso(dayDate(trip, n)) }))); setTimeout(() => window.print(), 300) }
  const book = (id: string, day: string, booked: boolean) => change({ ...trip, days: trip.days.map((x) => (x.id === day ? { ...x, stops: x.stops.map((y) => (y.id === id ? { ...y, booked } : y)) } : x)) })
  const erase = async () => {
    setBusy(true)
    // Le lien est arrêté d'abord : une fois le séjour effacé, plus personne n'en aurait la clé.
    if (trip.share?.own) try { await deleteShare(trip.share.id, trip.share.token!) } catch (e) {
      if (!(e instanceof HttpError && e.status === 404)) { setBusy(false); return inform(t('Impossible pour l’instant. Réessayez avec du réseau.')) }
    }
    const kept = { ...trip, share: trip.share?.own ? undefined : trip.share }
    removeTrip(trip.id!)
    restart('plan')
    inform(t('Séjour effacé'), () => addTrip(kept))
  }
  return (
    <div className="flex flex-col gap-7 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start lg:gap-16">
      {route.p === 'effacer' && (
        <Sheet title={t('Effacer ce séjour ?')} onClose={() => close('p')}>
          <p>{t('Le programme et ses étoiles disparaissent de cet appareil.')}{trip.share?.own ? ` ${t('Le lien partagé cessera aussi de fonctionner.')}` : ''}</p>
          <button type="button" className={primary} onClick={() => close('p')}>{t('Garder le séjour')}</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => void erase()}>{t('Effacer ce séjour')}</button>
        </Sheet>
      )}
      <div className="flex min-w-0 flex-col gap-7">
      <ul>
        {trip.days.map((d, n) => {
          const date = dayDate(trip, n), c = cal?.find((x) => x.date === iso(date)), acts = planned(d).filter(isActivity)
          return (
            <li key={d.id}>
              <button type="button" onClick={() => { setIndex(n); goTab('plan') }} className="flex min-h-18 w-full items-center gap-3 border-b border-trait py-3 text-left">
                <span className="min-w-0 flex-1"><b className="block text-[1.0625rem]">{longDay(date)}</b>
                  <span className="block text-sm text-doux">{parks.find((p) => p.slug === d.park)?.name}, {tn(acts.length, '{n} activité', '{n} activités')}</span>
                  {c && <span className="mt-1.5 flex items-center gap-2 text-sm"><GradeBadge grade={c.grade} />{c.weather && <><Icon d={sky(c.weather.code).d} size={20} />{Math.round(c.weather.max)}°</>}</span>}
                </span>
                <Icon d={I.next} size={18} />
              </button>
            </li>
          )
        })}
      </ul>
      {stars > 0 && <p className="rounded-3xl bg-or px-4 py-3 font-semibold">★ {tn(stars, '{n} étoile gagnée ensemble', '{n} étoiles gagnées ensemble')}</p>}
      {meals.length > 0 && (
        <section>
          <h2 className={h2}>{t('Les repas')}</h2>
          <p className="text-sm text-doux">{t('Cochez ceux qui sont réservés ou organisés.')}</p>
          <ul>{meals.map(({ d, i, s }) => (
            <li key={s.id} className="border-b border-trait"><label className="flex min-h-16 items-center gap-3 py-2">
              <input type="checkbox" disabled={readOnly} checked={!!s.booked} className="size-6 shrink-0 accent-nuit" onChange={(e) => book(s.id, d.id, e.target.checked)} />
              <span><b className="block">{s.name}</b><span className="text-sm text-doux">{fmtDate(dayDate(trip, i), { weekday: 'long', day: 'numeric' })}, {s.moment === 'midi' ? t('déjeuner') : t('dîner')}{s.time ? ` ${t('à {h}', { h: clock(toMin(s.time)) })}` : ''}{itemOf(s)?.service === 'rapide' ? `, ${t('sans réservation')}` : ''}</span></span>
            </label></li>
          ))}</ul>
        </section>
      )}
      </div>
      <div className="flex min-w-0 flex-col gap-7">
      <section>
        <Row icon={I.plan} title={t('Quand partir ?')} note={t('Affluence, horaires et météo')} onClick={() => go({ p: 'calendrier' })} />
        {!readOnly && <Row icon={I.family} title={t('Notre famille')} note={trip.family?.kids.length ? trip.family.kids.map((k) => k.name || t('{n} ans', { n: k.age })).join(', ') : t('Âges, tailles et rythme')} onClick={() => go({ p: 'famille' })} />}
        <Row icon={I.bell} title={t('Nos alertes')} note={root.alerts.length ? tn(root.alerts.length, '{n} alerte', '{n} alertes') : t('Aucune pour l’instant')} onClick={() => go({ p: 'alertes' })} />
        <Row icon={I.share} title={t('Partager le séjour')} note={trip.share ? (readOnly ? t('Vous suivez ce séjour') : trip.share.sent === stamp(trip) ? t('Partagé, toujours à jour') : t('Changements à envoyer dès le retour du réseau')) : t('Avec la famille ou un autre appareil')} onClick={() => go({ p: 'partage' })} />
        <Row icon={I.print} title={t('Imprimer ou enregistrer en PDF')} onClick={() => void print()} />
      </section>
      {!readOnly && (
        <section className="flex flex-col gap-3">
          <h2 className={h2}>{t('Ce séjour')}</h2>
          <label className="flex flex-col gap-1 font-semibold">{t('Nom du séjour')}<input key={trip.id} defaultValue={trip.title ?? ''} maxLength={40} placeholder={t('Notre séjour')} onBlur={(e) => { const title = e.target.value.trim(); if (title !== (trip.title ?? '')) change({ ...trip, title: title || undefined }) }} className={`${field} placeholder:font-normal placeholder:text-doux`} /></label>
          <label className="flex flex-col gap-1 font-semibold">{t('Premier jour au parc')}<input type="date" required value={trip.start} onChange={(e) => { if (e.target.value) change({ ...trip, start: e.target.value }, t('Dates modifiées')) }} className={field} /></label>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className={h2}>{t('Nos séjours')}</h2>
        {root.trips.length > 1 && <ul>{root.trips.map((x: Trip) => <li key={x.id}><button type="button" aria-pressed={x.id === trip.id} onClick={() => { update({ current: x.id! }); setIndex(0); window.scrollTo(0, 0) }} className={`mb-2 min-h-14 w-full rounded-2xl px-4 py-2 text-left ${x.id === trip.id ? chosen : 'bg-lilas'}`}><b className="block">{x.title || t('Notre séjour')}</b><span className="text-sm">{fmtDate(parseDate(x.start), { day: 'numeric', month: 'long', year: 'numeric' })}</span></button></li>)}</ul>}
        <button type="button" className={secondary} onClick={() => go({ p: 'nouveau' })}>{t('Préparer un autre séjour')}</button>
        <button type="button" className="min-h-11 font-semibold underline" onClick={() => go({ p: 'effacer' })}>{t('Effacer ce séjour')}</button>
      </section>
      {!installed() && <section className="rounded-3xl bg-creme p-4"><h2 className="mb-1 text-lg font-extrabold">{t('Installer Parkadou')}</h2><InstallHelp /></section>}
      <LangPicker />
      <p className="text-sm text-doux">{t('Attentes et horaires : ThemeParks.wiki. Météo : Open-Meteo. Carte : OpenStreetMap. À titre indicatif. Parkadou est indépendant et n’est lié à aucun parc.')}</p>
      </div>
    </div>
  )
}
