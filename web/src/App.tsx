import { atPark } from './time'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { syncAlerts } from './alerts'
import { useParks, usePosition } from './api'
import { AppContext, type AppState } from './app-context'
import { Cover } from './Cover'
import { iso } from './engine'
import { getLang, guessLang, setLang, t } from './i18n'
import { goTab, useRoute, type Tab } from './nav'
import { dayDate, todayIndex } from './plan'
import { useShareSync } from './share'
import { loadRoot, newId, saveRoot, type Root } from './storage'
import type { Trip } from './types'
import { chosen, I, Icon, Notice } from './ui'
import { AlertsPage } from './views/AlertsPage'
import { CalendarPage } from './views/CalendarPage'
import { ExploreView } from './views/ExploreView'
import { FamilyPage } from './views/FamilyPage'
import { ItemSheet } from './views/ItemSheet'
import { MapView } from './views/MapView'
import { PlanView } from './views/PlanView'
import { PrintTrip } from './views/PrintTrip'
import { ReceivedPage, SharePage } from './views/SharePage'
import { TripView } from './views/TripView'
import { Welcome } from './views/Welcome'
import { Wizard } from './views/Wizard'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'plan', label: 'Programme', icon: I.plan }, { id: 'explore', label: 'Explorer', icon: I.explore },
  { id: 'map', label: 'Carte', icon: I.map }, { id: 'trip', label: 'Séjour', icon: I.trip },
]

/** Relit l'heure chaque minute, pour les séances et l'âge du relevé. */
function useNow() {
  const [now, setNow] = useState(() => atPark())
  useEffect(() => {
    const tick = () => setNow(atPark())
    const timer = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return now
}

export function App() {
  const [root, setRoot] = useState(loadRoot)
  const [ready, setReady] = useState('')
  const want = root.lang ?? guessLang()
  useEffect(() => { void setLang(want).catch(() => {}).then(() => setReady(want)) }, [want])
  const [saved, setSaved] = useState(true)
  useEffect(() => { setSaved(saveRoot(root)) }, [root])
  if (!ready) return <div className="min-h-dvh bg-nuit" />
  return <Shell key={`${ready}-${getLang()}`} root={root} setRoot={setRoot} saved={saved} />
}

function Shell({ root, setRoot, saved }: { root: Root; setRoot: (f: (r: Root) => Root) => void; saved: boolean }) {
  const route = useRoute()
  const trip = root.trips.find((x) => x.id === root.current) ?? null
  const [picked, setPicked] = useState<number | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const [locating, setLocating] = useState(false)
  const { pos, refused } = usePosition(locating)
  const { parks, data, failed } = useParks()
  const now = useNow()
  const readOnly = !!trip?.share && !trip.share.token
  const index = Math.min(picked ?? Math.max(0, trip ? todayIndex(trip, now) : 0), (trip?.days.length ?? 1) - 1)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(timer)
  }, [toast])
  // Une alerte vaut pour un jour ; la liste est renvoyée au démarrage et au retour du réseau.
  const alertsKept = useRef(root.alerts)
  alertsKept.current = root.alerts
  useEffect(() => {
    const kept = root.alerts.filter((a) => !a.date || a.date >= iso(atPark()))
    if (kept.length !== root.alerts.length) return setRoot((r) => ({ ...r, alerts: kept }))
    void syncAlerts(root.alerts)
  }, [root.alerts, setRoot])
  useEffect(() => {
    const again = () => void syncAlerts(alertsKept.current)
    window.addEventListener('online', again)
    return () => window.removeEventListener('online', again)
  }, [])

  const update = useCallback((patch: Partial<Root>) => setRoot((r) => ({ ...r, ...patch })), [setRoot])
  const put = useCallback((next: Trip) => setRoot((r) => ({ ...r, trips: r.trips.map((x) => (x.id === next.id ? next : x)) })), [setRoot])
  useShareSync(trip, put, (text, undo) => setToast({ text, undo: undo && (() => put(undo)) }))

  const change = (next: Trip, text?: string) => {
    if (readOnly) return setToast({ text: t('Ce séjour est en lecture seule') })
    // Sans texte, on retire l'ancien « Annuler » : il effacerait ce changement.
    setToast(text ? { text, undo: trip ? () => put(trip) : undefined } : null)
    put(next)
  }
  const app: AppState = {
    root, update, trip, index, change, parks, data, now, readOnly, position: pos, locating, refused, setLocating,
    setIndex: setPicked,
    setDay: (d, text) => { if (trip) change({ ...trip, days: trip.days.map((x) => (x.id === d.id ? d : x)) }, text) },
    addTrip: (x) => { const id = x.id ?? newId(); setRoot((r) => ({ ...r, trips: [...r.trips.filter((y) => y.id !== id), { ...x, id }], current: id })); setPicked(null) },
    removeTrip: (id) => setRoot((r) => { const trips = r.trips.filter((x) => x.id !== id); return { ...r, trips, current: r.current === id ? trips[0]?.id ?? null : r.current } }),
    inform: (text, undo) => setToast({ text, undo }),
  }

  const day = trip?.days[index]
  const live = day && data[day.park]?.live
  const age = live ? (now.getTime() - atPark(live.at).getTime()) / 60_000 : 0
  const today = !!trip && iso(dayDate(trip, index)) === iso(now)

  let screen
  if (route.share) screen = <ReceivedPage id={route.share} token={route.key} />
  else if (route.p === 'nouveau') screen = <Wizard />
  else if (route.p === 'calendrier') screen = <CalendarPage />
  else if (!trip || !day) screen = <Welcome />
  else if (route.p === 'famille') screen = <FamilyPage />
  else if (route.p === 'alertes') screen = <AlertsPage />
  else if (route.p === 'partage') screen = <SharePage />
  else screen = (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white pb-44 lg:max-w-none lg:pb-12 print:hidden">
      <Cover tab={route.tab} />
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 pt-3 lg:px-10 lg:pt-6">
        {!saved && <Notice role="alert">{t('Cet appareil n’enregistre pas vos changements. Quittez la navigation privée ou libérez de la place.')}</Notice>}
        {route.tab !== 'trip' && today && (failed || (live && age > 15)) && (
          <Notice>{live
            ? t('Dernières attentes connues : il y a {n} min. Votre programme reste utilisable.', { n: Math.round(age) })
            : t('Attentes indisponibles pour l’instant. Votre programme reste utilisable.')}</Notice>
        )}
        <main>
          {route.tab === 'plan' && <PlanView key={day.id} />}
          {route.tab === 'explore' && <ExploreView />}
          {route.tab === 'map' && <MapView />}
          {route.tab === 'trip' && <TripView />}
        </main>
      </div>
    </div>
  )

  // Un formulaire ou un séjour reçu occupe tout l'écran ; une page garde la reliure sur grand écran.
  const rail = !!trip && !!day && !route.share && route.p !== 'nouveau'
  const page = ['calendrier', 'famille', 'alertes', 'partage'].includes(route.p ?? '')

  return (
    <AppContext.Provider value={app}>
      <div className={rail ? 'lg:pl-60' : ''}>{screen}</div>
      {rail && <Nav tab={route.tab} page={page} onTab={(id) => { setToast(null); goTab(id) }} />}
      {route.f && !route.share && <ItemSheet key={route.f} id={route.f} />}
      {trip && <PrintTrip />}
      {toast && <Toast text={toast.text} onUndo={toast.undo && (() => { toast.undo!(); setToast(null) })} />}
    </AppContext.Provider>
  )
}

/** Barre à portée de pouce sur téléphone ; reliure du livre, à gauche, sur grand écran. */
function Nav({ tab, page, onTab }: { tab: Tab; page: boolean; onTab: (id: Tab) => void }) {
  return (
    <nav aria-label={t('Rubriques')} className={`fixed inset-x-0 bottom-0 z-10 mx-auto max-w-2xl grid-cols-4 border-t border-trait bg-white px-2 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:inset-x-auto lg:top-0 lg:left-0 lg:mx-0 lg:flex lg:w-60 lg:flex-col lg:gap-2 lg:border-0 lg:bg-nuit lg:px-4 lg:pt-6 print:hidden ${page ? 'hidden' : 'grid'}`}>
      <p className="mb-6 hidden px-3 font-conte text-4xl text-or lg:block">Parkadou</p>
      {TABS.map((x) => {
        const on = x.id === tab
        return (
          <button key={x.id} type="button" aria-current={on ? 'page' : undefined} onClick={() => onTab(x.id)}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[min(0.8125rem,3.5vw)] font-semibold lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-base ${on ? chosen : 'lg:text-white lg:hover:bg-white/10'}`}>
            <Icon d={x.icon} />{t(x.label)}
          </button>
        )
      })}
    </nav>
  )
}

/** Dans la couche supérieure du navigateur, et dans le panneau ouvert s'il y en a un : ailleurs, « Annuler » serait inerte.
 * Ce panneau peut être retiré au même moment : la bulle attend alors le rendu suivant pour s'ouvrir. */
function Toast({ text, onUndo }: { text: string; onUndo?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [host, setHost] = useState<Element>(document.body)
  useEffect(() => { const open = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body; if (open !== host) setHost(open) })
  useEffect(() => { const e = ref.current; if (!e?.isConnected) return; e.showPopover?.(); return () => { if (e.isConnected) e.hidePopover?.() } }, [text, host])
  return createPortal(
    <div ref={ref} popover="manual" role="status" className={`fixed inset-x-0 ${host === document.body ? 'top-auto bottom-[calc(142px+env(safe-area-inset-bottom))] lg:bottom-8' : 'top-[max(12px,env(safe-area-inset-top))] bottom-auto lg:top-auto lg:right-5 lg:bottom-24 lg:mr-0 lg:w-[440px]'} z-20 m-0 mx-auto flex w-[calc(100%-40px)] max-w-xl items-center gap-3 rounded-2xl border-0 bg-nuit py-1 pr-1 pl-4 text-white shadow-lg ring-1 ring-white/40 print:hidden`}>
      <span className="flex-1 py-2.5">{text}</span>
      {onUndo && <button type="button" className="min-h-11 px-3 font-extrabold text-or" onClick={onUndo}>{t('Annuler')}</button>}
    </div>, host)
}
