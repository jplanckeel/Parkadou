import { useApp } from '../app-context'
import { iso } from '../engine'
import { shortDay, t } from '../i18n'
import { dayDate } from '../plan'
import { chosen } from '../ui'

export function DayTabs() {
  const { trip, index, setIndex, now } = useApp()
  const few = trip!.days.length <= 5
  return (
    <div className={few ? 'grid gap-2 lg:w-full lg:max-w-md' : '-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]'} style={few ? { gridTemplateColumns: `repeat(${trip!.days.length}, minmax(0, 1fr))` } : undefined} role="group" aria-label={t('Choisir un jour')}>
      {trip!.days.map((d, i) => {
        const date = dayDate(trip!, i)
        const today = iso(date) === iso(now)
        return (
          <button key={d.id} type="button" aria-pressed={i === index} onClick={() => setIndex(i)} className={`min-h-12 rounded-2xl px-1 leading-tight font-semibold ${few ? '' : 'w-16 shrink-0'} ${i === index ? chosen : 'bg-lilas'}`}>
            <span className="block text-[0.8125rem]">{today ? t('Auj.') : shortDay(date)}</span>{date.getDate()}
          </button>
        )
      })}
    </div>
  )
}
