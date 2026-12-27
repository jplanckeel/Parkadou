import { atPark } from '../time'
import { useEffect, useState } from 'react'
import { useResource } from '../api'
import { useApp } from '../app-context'
import { fitsAll, isShow, ITEMS } from '../catalog'
import { compose } from '../compose'
import { iso } from '../engine'
import { longDay, t, tc, tn } from '../i18n'
import { close, go, restart, useRoute } from '../nav'
import { parseDate } from '../plan'
import { appeal, closedOn } from '../planner'
import { Scene, Stars } from '../Scene'
import { FAMILY, newId } from '../storage'
import type { CalendarDay, Family, Item } from '../types'
import { Choice, chosen as picked, field, GradeBadge, I, Icon, Notice, Page, primary, Stepper } from '../ui'
import { facts } from './ItemSheet'
import { KidsForm, RhythmForm } from './FamilyPage'

const STEPS = ['Quand venez-vous ?', 'Qui vient ?', 'Quel parc, quel jour ?', 'Vos envies', 'Votre rythme'] as const
const A = 'disneyland-park', B = 'disney-adventure-world'
export const later = (start: string, n: number) => { const d = parseDate(start); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n) }
/** Date choisie dans le calendrier d'affluence, reprise à la première étape. */
export const draft = { start: '' }

export function Wizard() {
  const { addTrip, data, root, inform } = useApp()
  const [start, setStart] = useState(draft.start)
  const past = !!start && start < iso(atPark())
  // L'étape est dans l'adresse : le retour du téléphone revient d'un pas, sans rien perdre.
  const at = Number(useRoute().s) || 0
  const step = start && !past ? Math.min(STEPS.length - 1, at) : 0
  const [count, setCount] = useState(3)
  const last = root.trips.find((x) => x.id === root.current)?.family
  const [family, setFamily] = useState<Family>(last ?? FAMILY)
  const [parks, setParks] = useState<string[]>([])
  const [musts, setMusts] = useState<string[]>(root.favorites)
  const [busy, setBusy] = useState(false)
  const cal = useResource<{ days: CalendarDay[] }>(start && !past ? `/calendar?from=${start}&days=${count}` : null, 3_600_000).data?.days
  const set = (p: Partial<Family>) => setFamily((f) => ({ ...f, ...p }))
  const days = start ? Array.from({ length: count }, (_, n) => iso(later(start, n))) : []
  // Proposition : alterner, en donnant les jours les plus calmes au Parc Disneyland, le plus grand.
  const auto = (() => {
    const order = days.map((d, n) => ({ n, s: cal?.find((c) => c.date === d)?.score ?? n })).sort((a, b) => a.s - b.s)
    const out = days.map(() => B)
    order.slice(0, Math.ceil(days.length / 2)).forEach(({ n }) => { out[n] = A })
    return out
  })()
  const chosen = days.map((_, n) => parks[n] ?? auto[n]!)
  useEffect(() => { window.scrollTo(0, 0) }, [step])

  const finish = async () => {
    setBusy(true)
    try {
      const plan = await compose(days.map((date, n) => ({ date, park: chosen[n]! })), family, musts, data)
      draft.start = ''
      addTrip({ v: 1, id: newId(), start, days: plan, family })
      restart('plan')
    } catch {
      setBusy(false)
      inform(t('Impossible d’écrire le programme. Réessayez.'))
    }
  }
  if (busy) return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col overflow-hidden lg:max-w-none bg-[linear-gradient(#23256b_40%,#5a4a9e_78%,#b46fb0)] text-white" role="status">
      <Stars /><div className="relative flex flex-1 items-center px-8 lg:justify-center"><p className="font-conte text-3xl leading-snug">{t('Nous écrivons votre histoire…')}</p></div><Scene index={1} />
    </div>
  )
  return (
    <Page wide={step === 3} title={t(STEPS[step]!)} onClose={() => close('s', ...(step ? [] : ['p' as const]))} footer={
      <button type="button" disabled={!start || past} className={primary} onClick={() => (step < STEPS.length - 1 ? go({ s: String(step + 1) }) : void finish())}>{step < STEPS.length - 1 ? t('Continuer') : t('Écrire notre programme')}</button>
    }>
      <div className="-mb-2 flex gap-1.5" role="img" aria-label={t('Étape {a} sur {b}', { a: step + 1, b: STEPS.length })}>{STEPS.map((s, n) => <span key={s} className={`h-1.5 flex-1 rounded-full ${n <= step ? 'bg-or' : 'bg-lilas'}`} />)}</div>
      {step === 0 && (
        <>
          <label className="flex flex-col gap-1 font-semibold">{t('Premier jour au parc')}<input type="date" value={start} min={iso(atPark())} onChange={(e) => setStart(e.target.value)} className={field} /></label>
          <Stepper label={t('Jours au parc')} unit={count > 1 ? t('jours') : t('jour')} value={count} min={1} max={7} onChange={setCount} />
          {cal && <Grades days={days} cal={cal} />}
          {past && <Notice role="alert">{t('Choisissez aujourd’hui ou un jour à venir.')}</Notice>}
          {!start && <p className="text-doux">{t('Pas encore de date ? Revenez en arrière et ouvrez le calendrier d’affluence.')}</p>}
        </>
      )}
      {step === 1 && (<><p>{t('La taille compte : certaines attractions ont une taille minimum. Entre adultes, passez à la suite.')}</p><KidsForm kids={family.kids} onChange={(kids) => set({ kids })} /></>)}
      {step === 2 && (
        <>
          <p>{t('Voici notre proposition. Changez ce que vous voulez.')}</p>
          {days.map((d, n) => {
            const c = cal?.find((x) => x.date === d)
            return (
              <div key={d}>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2"><b>{longDay(parseDate(d))}</b>{c && <GradeBadge grade={c.grade} />}</div>
                <Choice hide label={longDay(parseDate(d))} value={chosen[n]!} onChange={(v) => setParks(chosen.map((x, k) => (k === n ? v : x)))} options={[{ id: A, label: 'Parc Disneyland' }, { id: B, label: 'Adventure World' }]} />
              </div>
            )
          })}
        </>
      )}
      {step === 3 && <Wishes parks={[...new Set(chosen)]} date={start} family={family} musts={musts} onMusts={setMusts} onAvoid={(avoid) => set({ avoid })} />}
      {step === 4 && <RhythmForm f={family} onChange={set} />}
    </Page>
  )
}

function Grades({ days, cal }: { days: string[]; cal: CalendarDay[] }) {
  return (
    <ul>{days.map((d) => {
      const c = cal.find((x) => x.date === d)
      return c && <li key={d} className="flex min-h-12 items-center justify-between gap-2 border-b border-trait"><span>{longDay(parseDate(d))}</span><GradeBadge grade={c.grade} /></li>
    })}</ul>
  )
}

type Wish = 'attraction' | 'show' | 'restaurant'
function Wishes({ parks, date, family, musts, onMusts, onAvoid }: { parks: string[]; date: string; family: Family; musts: string[]; onMusts: (m: string[]) => void; onAvoid: (a: string[]) => void }) {
  const [kind, setKind] = useState<Wish>('attraction')
  const small = ITEMS.filter((i) => parks.includes(i.park) && !closedOn(i, date) && !i.seasonal && (kind === 'show' ? isShow(i) : i.kind === kind))
    .filter((i) => kind !== 'restaurant' || i.service === 'table' || i.service === 'buffet' || i.service === 'rapide')
  const ok = small.filter((i) => fitsAll(i, family.kids)).sort((a, b) => appeal(b, { ...family, avoid: [] }) - appeal(a, { ...family, avoid: [] }) || a.name.localeCompare(b.name))
  const no = small.filter((i) => !fitsAll(i, family.kids))
  const yes = (id: string) => { onAvoid(family.avoid.filter((x) => x !== id)); onMusts(musts.includes(id) ? musts.filter((x) => x !== id) : [...musts, id]) }
  const not = (id: string) => { onMusts(musts.filter((x) => x !== id)); onAvoid(family.avoid.includes(id) ? family.avoid.filter((x) => x !== id) : [...family.avoid, id]) }
  const row = (i: Item) => (
    <li key={i.id} className="flex items-center gap-1 border-b border-trait py-2">
      <span className="min-w-0 flex-1"><b className="block leading-snug">{i.name}</b><span className="block text-sm text-doux">{tc(i.summary)}</span><span className="block text-sm text-doux">{facts(i).slice(0, 3).join(' · ')}</span></span>
      <button type="button" aria-pressed={musts.includes(i.id)} aria-label={t('On y tient : {name}', { name: i.name })} onClick={() => yes(i.id)} className={`grid size-12 shrink-0 place-items-center rounded-2xl ${musts.includes(i.id) ? picked : 'bg-lilas'}`}><Icon d={I.heart} fill={musts.includes(i.id)} /></button>
      <button type="button" aria-pressed={family.avoid.includes(i.id)} aria-label={t('Pas pour nous : {name}', { name: i.name })} onClick={() => not(i.id)} className={`grid size-12 shrink-0 place-items-center rounded-2xl ${family.avoid.includes(i.id) ? 'bg-nuit text-white' : ''}`}><Icon d={I.cross} size={18} /></button>
    </li>
  )
  return (
    <>
      <p>{t('Un cœur : on y tient. Une croix : pas pour nous. Sans avis, nous choisissons selon votre famille.')}</p>
      <Choice hide label={t('Catégorie')} value={kind} onChange={setKind} options={[{ id: 'attraction', label: t('Attractions') }, { id: 'show', label: t('Spectacles') }, { id: 'restaurant', label: t('Repas') }]} />
      <ul className="lg:grid lg:grid-cols-2 lg:gap-x-12">{ok.map(row)}</ul>
      {no.length > 0 && <section><h2 className="font-semibold">{tn(no.length, 'Trop haute pour un de vos enfants', 'Trop hautes pour un de vos enfants')}</h2><p className="text-sm text-doux">{t('Un adulte peut y aller avec les plus grands, à tour de rôle.')}</p><ul className="lg:grid lg:grid-cols-2 lg:gap-x-12">{no.map(row)}</ul></section>}
      <Notice>{tn(musts.length, '{n} envie notée', '{n} envies notées')}</Notice>
    </>
  )
}
