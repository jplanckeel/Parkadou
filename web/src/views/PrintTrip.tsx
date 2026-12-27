import { useApp } from '../app-context'
import { itemOf } from '../catalog'
import { useDay } from '../engine'
import { about, clock, longDay, t } from '../i18n'
import { dayDate, MOMENTS, planned } from '../plan'

/** Version papier du séjour, invisible à l'écran. « Imprimer » permet aussi d'enregistrer en PDF. */
export function PrintTrip() {
  const { trip } = useApp()
  return (
    <div className="hidden text-black print:block" lang={document.documentElement.lang}>
      <h1 className="font-conte text-3xl">{trip!.title || t('Notre séjour')}</h1>
      {trip!.days.map((d, n) => <PrintDay key={d.id} n={n} />)}
      <p className="mt-4 text-sm">{t('Heures estimées. Vérifiez les horaires et les tailles minimum au parc.')} Parkadou</p>
    </div>
  )
}
function PrintDay({ n }: { n: number }) {
  const { trip, parks } = useApp()
  const day = trip!.days[n]!
  const info = useDay(trip, n)
  const at = new Map(info?.timed.map((x) => [x.stop.id, x]))
  const list = planned(day)
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="border-b border-black pb-1 text-xl font-extrabold">{longDay(dayDate(trip!, n))}, {parks.find((p) => p.slug === day.park)?.name}</h2>
      {MOMENTS.map((m) => {
        const items = list.filter((s) => s.moment === m.id)
        return items.length > 0 && (
          <div key={m.id} className="mt-2"><h3 className="font-semibold">{t(m.label)}</h3>
            <ul>{items.map((s) => { const x = at.get(s.id); return <li key={s.id} className="flex gap-3 py-0.5"><span className="w-14 tabular-nums">{x ? (x.fixed ? clock : about)(x.start) : ''}</span><span className="flex-1"><b>{s.name}</b> {[itemOf(s)?.land, s.booked ? t('réservé') : '', x?.walk ? t('{n} min à pied', { n: x.walk }) : '', x?.wait ? t('environ {n} min d’attente', { n: x.wait }) : '', s.note].filter(Boolean).join(', ')}</span></li> })}</ul>
          </div>
        )
      })}
    </section>
  )
}
