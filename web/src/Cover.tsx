import { useEffect, useRef } from 'react'
import { useApp } from './app-context'
import { iso, parkHours } from './engine'
import { clock, longDay, t, tn } from './i18n'
import type { Tab } from './nav'
import { dayDate } from './plan'
import { Scene, Stars } from './Scene'

/** La couverture du livre : un titre, un résumé, une scène qui change chaque jour. */
export function Cover({ tab }: { tab: Tab }) {
  const { trip, index, parks, data } = useApp()
  const day = trip!.days[index]!
  const date = dayDate(trip!, index)
  const h = parkHours(data[day.park]?.hours, iso(date))
  const park = parks.find((p) => p.slug === day.park)?.name ?? t('Parc')
  const title = tab === 'trip' ? trip!.title || t('Notre séjour') : tab === 'explore' ? t('Explorer') : tab === 'map' ? t('La carte') : longDay(date)
  const note = tab === 'trip' ? tn(trip!.days.length, '{n} jour au parc', '{n} jours au parc') : `${park}${h.known ? `, ${t('{a} à {b}', { a: clock(h.open), b: clock(h.close) })}` : ''}`
  const tall = tab === 'plan'
  const head = useRef<HTMLHeadingElement>(null)
  // Au retour d'une page, le lecteur d'écran repart du titre.
  useEffect(() => { if (document.activeElement === document.body) head.current?.focus({ preventScroll: true }) }, [])
  return (
    <header className="on-nuit relative overflow-hidden bg-[linear-gradient(#23256b_30%,#5a4a9e_74%,#b46fb0)] pt-[env(safe-area-inset-top)] text-white">
      <Stars />
      <div className={`relative mx-auto max-w-6xl px-5 pt-4 lg:px-10 lg:pt-6 ${tall ? 'lg:absolute lg:inset-x-0 lg:top-0 lg:z-10' : 'pb-4'}`}>
        <h1 ref={head} tabIndex={-1} className="pr-16 outline-none font-conte text-[1.6875rem] leading-tight lg:text-4xl">{title}</h1>
        <p className="mt-0.5 pr-10 text-[0.9375rem] text-lilas">{note}</p>
      </div>
      {tall && <div className="lg:pt-14"><Scene index={day.scene} /></div>}
    </header>
  )
}
