import { useApp } from '../app-context'
import { itemOf } from '../catalog'
import type { useDay } from '../engine'
import { clock, longDay, t } from '../i18n'
import { close, go } from '../nav'
import { dayDate, isActivity, nextVisit, planned, postpone, shift, updateStop } from '../plan'
import { placeAt } from '../planner'
import { duration, toTime } from '../schedule'
import type { Stop } from '../types'
import { chosen, field, I, Icon, secondary, Sheet, Stepper, Toggle } from '../ui'
import { MomentPicker } from './PlanView'

export function StopSheet({ stop, info }: { stop: Stop; info: NonNullable<ReturnType<typeof useDay>> }) {
  const { trip, index, change, setDay } = useApp()
  const day = trip!.days[index]!
  const i = itemOf(stop)
  const peers = planned(day).filter((s) => s.moment === stop.moment)
  const at = peers.findIndex((s) => s.id === stop.id)
  const next = nextVisit(trip!, index, stop)
  const shows = stop.kind === 'show' ? info.ctx.shows(stop) : []
  const done = t('Programme modifié')
  const patch = (p: Partial<Stop>) => setDay(updateStop(day, stop.id, p), done)
  const setTime = (time: string | undefined) => setDay({ ...day, stops: placeAt(day.stops, stop.id, time, info.timed) }, done)
  const leave = () => close('s')
  const arrow = 'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-lilas font-semibold disabled:opacity-40'
  return (
    <Sheet title={stop.name} onClose={() => close('s')}>
      {i && <button type="button" className={secondary} onClick={() => go({ f: i.id })}>{t('Voir la fiche')}</button>}
      {shows.length > 0 && (
        <div>
          <p className="mb-1.5 font-semibold">{info.today ? t('Séances du jour') : t('Séances d’aujourd’hui, à confirmer le jour même')}</p>
          <div className="flex flex-wrap gap-2">
            {shows.map((m) => { const v = toTime(m); return <button key={v} type="button" aria-pressed={stop.time === v} onClick={() => setTime(stop.time === v ? undefined : v)} className={`min-h-11 rounded-full px-4 font-semibold ${stop.time === v ? chosen : 'bg-lilas'}`}>{clock(m)}</button> })}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <MomentPicker value={stop.moment} onChange={(moment) => patch({ moment, time: undefined })} />
        <label className="flex min-w-0 flex-col gap-1 font-semibold">{t('Heure fixe')}
          <input type="time" value={stop.time ?? ''} onChange={(e) => setTime(e.target.value || undefined)} className={field} />
        </label>
      </div>
      {stop.kind === 'meal' && <Toggle label={t('Table réservée')} on={!!stop.booked} onChange={(booked) => patch({ booked })} />}
      {stop.kind !== 'ride' && <Stepper label={t('Durée')} value={duration(stop)} unit="min" min={10} max={240} step={5} onChange={(minutes) => patch({ minutes })} />}
      <label className="flex flex-col gap-1 font-semibold">{t('Note')}
        <input key={stop.id} defaultValue={stop.note ?? ''} maxLength={120} className={field} onBlur={(e) => { const note = e.target.value.trim(); if (note !== (stop.note ?? '')) patch({ note: note || undefined }) }} />
      </label>
      {!stop.bonus && peers.length > 1 && (
        <div className="flex gap-3">
          <button type="button" className={arrow} disabled={at <= 0} onClick={() => setDay(shift(day, stop.id, -1), done)}><Icon d={I.up} />{t('Plus tôt')}</button>
          <button type="button" className={arrow} disabled={at === peers.length - 1} onClick={() => setDay(shift(day, stop.id, 1), done)}><Icon d={I.down} />{t('Plus tard')}</button>
        </div>
      )}
      {isActivity(stop) && next !== null && <button type="button" className={secondary} onClick={() => { leave(); change(postpone(trip!, index, stop.id), t('Reporté : {name}', { name: stop.name })) }}>{t('Reporter : {day}', { day: longDay(dayDate(trip!, next)) })}</button>}
      {isActivity(stop) && !stop.bonus && <button type="button" className={secondary} onClick={() => { leave(); setDay(updateStop(day, stop.id, { bonus: true, time: undefined }), t('En bonus : {name}', { name: stop.name })) }}>{t('Mettre en bonus')}</button>}
      <button type="button" className="min-h-11 font-semibold underline" onClick={() => { leave(); setDay({ ...day, stops: day.stops.filter((s) => s.id !== stop.id) }, t('Retiré : {name}', { name: stop.name })) }}>{t('Retirer du programme')}</button>
    </Sheet>
  )
}
