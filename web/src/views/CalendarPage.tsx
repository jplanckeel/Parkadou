import { atPark } from '../time'
import { useState } from 'react'
import { useResource } from '../api'
import { useApp } from '../app-context'
import { iso, minutes } from '../engine'
import { clock, fmtDate, longDay, midNoun, monthName, t } from '../i18n'
import { close, go } from '../nav'
import { dayDate, parseDate } from '../plan'
import type { CalendarDay, CalendarReason, Grade, WeatherDay } from '../types'
import { GRADE_FILL, GRADE_WORD, GradeBadge, I, Icon, Page, primary, sky } from '../ui'
import { draft } from './Wizard'

function reason(r: CalendarReason): string {
  const zones = r.zones?.join(', ') ?? ''
  if (r.code === 'fr_school') return zones ? t('Vacances scolaires, zone {z}', { z: zones }) : t('Vacances scolaires')
  if (r.code === 'foreign_school') return t('Vacances dans les pays voisins ({c})', { c: r.countries?.join(', ') ?? '' })
  if (r.code === 'public_holiday') return t('Jour férié')
  if (r.code === 'bridge') return t('Pont')
  if (r.code === 'weekend') return t('Week-end')
  if (r.code === 'season') return t('Saison très demandée')
  return t('Période creuse')
}

export function CalendarPage() {
  const { trip, index, now, parks } = useApp()
  const first = trip ? dayDate(trip, index) : now
  const [month, setMonth] = useState(() => new Date(first.getFullYear(), first.getMonth(), 1))
  const [day, setDay] = useState(() => iso(first))
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const { data, failed } = useResource<{ days: CalendarDay[] }>(`/calendar?from=${iso(month)}&days=${count}`, 3_600_000)
  const sky1 = useResource<{ days: WeatherDay[] }>(`/weather?from=${day}&days=1`, 1_800_000).data?.days[0]
  const lead = (month.getDay() + 6) % 7
  const cur = data?.days.find((d) => d.date === day)
  const mine = new Set(trip?.days.map((_, n) => iso(dayDate(trip, n))))
  const move = (n: number) => { const m = new Date(month.getFullYear(), month.getMonth() + n, 1); setMonth(m); setDay(iso(m)) }
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const arrow = 'grid size-12 place-items-center disabled:opacity-30'
  const hours = sky1?.hours?.filter((h) => h.h >= 9 && h.h <= 21 && h.h % 2 === 1)
  return (
    <Page wide title={t('Quand partir ?')} onClose={() => close('p')} footer={day >= iso(now) && !mine.has(day) ? <button type="button" className={primary} onClick={() => { draft.start = day; go({ p: 'nouveau' }) }}>{t('Partir le {d}', { d: fmtDate(parseDate(day), { day: 'numeric', month: 'long' }) })}</button> : undefined}>
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-14">
      <section>
        <div className="mb-1 flex items-center justify-between">
          <button type="button" className={arrow} disabled={month <= start} aria-label={t('Mois précédent')} onClick={() => move(-1)}><Icon d={I.back} /></button>
          <h2 className="font-conte text-2xl" aria-live="polite">{monthName(month)}</h2>
          <button type="button" className={arrow} disabled={(month.getFullYear() - now.getFullYear()) * 12 + month.getMonth() - now.getMonth() >= 12} aria-label={t('Mois suivant')} onClick={() => move(1)}><Icon d={I.next} /></button>
        </div>
        <div className="-mx-4 grid grid-cols-7 gap-0.5 text-center lg:mx-0 lg:gap-1.5">
          {Array.from({ length: 7 }, (_, n) => <span key={n} className="text-[0.8125rem] font-semibold text-doux" aria-hidden="true">{fmtDate(new Date(2024, 0, 1 + n), { weekday: 'short' }).slice(0, 2)}</span>)}
          {Array.from({ length: lead }, (_, n) => <span key={`v${n}`} />)}
          {Array.from({ length: count }, (_, n) => {
            const id = iso(new Date(month.getFullYear(), month.getMonth(), n + 1)), c = data?.days.find((d) => d.date === id), past = id < iso(now)
            return (
              <button key={id} type="button" disabled={past} aria-pressed={id === day} aria-label={`${longDay(parseDate(id))}${c ? `, ${t('affluence')} ${c.grade}, ${t(GRADE_WORD[c.grade])}` : ''}`} onClick={() => setDay(id)}
                className={`flex min-h-13 flex-col items-center justify-center rounded-2xl leading-tight ${past || !c ? 'text-doux' : GRADE_FILL[c.grade]} ${id === day ? 'outline-3 -outline-offset-1 outline-nuit' : ''}`}>
                <span className={`text-[0.8125rem] ${mine.has(id) ? 'font-extrabold underline' : ''}`}>{n + 1}</span>{!past && c && <b>{c.grade}</b>}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-sm text-doux">{(['A', 'B', 'C', 'D', 'E', 'F'] as Grade[]).map((g) => `${g} ${t(GRADE_WORD[g]).toLowerCase()}`).join(', ')}.{mine.size ? ` ${t('Souligné : votre séjour.')}` : ''}</p>
        {failed && !data && <p>{t('Calendrier indisponible sans réseau.')}</p>}
      </section>
      {cur && (
        <section className="flex flex-col gap-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-conte text-2xl leading-tight">{longDay(parseDate(day))}</h2><GradeBadge grade={cur.grade} /></div>
          <ul>
            {cur.reasons?.map((r, n) => <li key={n}>{reason(r)}</li>)}
          </ul>
          {cur.parks && Object.entries(cur.parks).map(([slug, h]) => <p key={slug} className="flex justify-between gap-3 border-t border-trait pt-2"><span>{parks.find((p) => p.slug === slug)?.name ?? slug}</span><span className="text-right font-semibold">{t('{a} à {b}', { a: clock(minutes(atPark(h.open))), b: clock(minutes(atPark(h.close))) })}{h.extra_open && <span className="block text-sm font-normal">{t('dès {h} avec un hôtel Disney', { h: clock(minutes(atPark(h.extra_open))) })}</span>}</span></p>)}
          {sky1 && sky1.min !== undefined && (
            <div className="border-t border-trait pt-3">
              <p className="flex items-center gap-2"><Icon d={sky(sky1.code ?? 2).d} size={28} /><b>{t('{a} à {b}°', { a: Math.round(sky1.min), b: Math.round(sky1.max) })}</b><span>{sky1.basis === 'climat' ? t('moyenne de saison') : `${midNoun(t(sky(sky1.code).word))}, ${t('risque de pluie {n} %', { n: sky1.rain_prob ?? 0 })}`}</span></p>
              {hours && hours.length > 0 && <ul className="mt-3 grid auto-cols-fr grid-flow-col text-center text-sm">{hours.map((h) => <li key={h.h} className="flex flex-col items-center gap-0.5"><span className="text-doux">{h.h}h</span><Icon d={sky(h.code).d} size={20} /><b>{Math.round(h.temp)}°</b><span className="text-xs">{h.rain_prob} %</span></li>)}</ul>}
              {hours && hours.length > 0 && <p className="mt-2 text-sm text-doux">{t('Ressenti de {a} à {b}°, vent jusqu’à {v} km/h.', { a: Math.round(Math.min(...hours.map((h) => h.feels))), b: Math.round(Math.max(...hours.map((h) => h.feels))), v: Math.round(Math.max(...hours.map((h) => h.wind))) })}</p>}
            </div>
          )}
          <p className="text-sm text-doux">{t('Affluence estimée d’après les vacances, les jours fériés et la saison. Ce n’est pas une mesure.')}</p>
        </section>
      )}
      </div>
    </Page>
  )
}
