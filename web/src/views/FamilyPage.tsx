import { useState } from 'react'
import { useApp } from '../app-context'
import { item, itemOf } from '../catalog'
import { compose } from '../compose'
import { iso } from '../engine'
import { t } from '../i18n'
import { close, goTab } from '../nav'
import { dayDate } from '../plan'
import { FAMILY, newId } from '../storage'
import type { Aim, Family, Kid, Pace, Rhythm } from '../types'
import { Choice, field, I, Icon, Page, primary, secondary, Stepper, Toggle } from '../ui'

/** Tailles moyennes par âge : un point de départ, à corriger. */
const HEIGHT = [70, 78, 88, 96, 103, 110, 116, 122, 128, 133, 139, 144, 150, 156, 162, 167, 170, 172]

export function KidsForm({ kids, onChange }: { kids: Kid[]; onChange: (k: Kid[]) => void }) {
  const patch = (id: string, p: Partial<Kid>) => onChange(kids.map((k) => (k.id === id ? { ...k, ...p } : k)))
  return (
    <div className="flex flex-col gap-3">
      <div className={`flex flex-col gap-3 ${kids.length > 1 ? 'lg:grid lg:grid-cols-2' : ''}`}>
      {kids.map((k, n) => (
        <fieldset key={k.id} className="flex min-w-0 flex-col gap-3 rounded-3xl bg-brume p-4">
          <legend className="sr-only">{t('Enfant {n}', { n: n + 1 })}</legend>
          <div className="flex items-center gap-2">
            <input aria-label={t('Prénom, facultatif')} placeholder={t('Prénom, facultatif')} value={k.name ?? ''} maxLength={20} onChange={(e) => patch(k.id, { name: e.target.value || undefined })} className={`${field} placeholder:font-normal placeholder:text-doux`} />
            <button type="button" aria-label={t('Retirer cet enfant')} onClick={() => onChange(kids.filter((x) => x.id !== k.id))} className="grid size-12 shrink-0 place-items-center"><Icon d={I.trash} /></button>
          </div>
          <Stepper label={t('Âge')} unit={t('ans')} value={k.age} min={0} max={17} onChange={(age) => patch(k.id, { age, height: k.height === HEIGHT[k.age] ? HEIGHT[age]! : k.height })} />
          <Stepper label={t('Taille')} unit="cm" value={k.height} min={50} max={200} onChange={(height) => patch(k.id, { height })} />
        </fieldset>
      ))}
      </div>
      {kids.length < 8 && <button type="button" className={`${secondary} flex items-center justify-center gap-2`} onClick={() => onChange([...kids, { id: newId(), age: 4, height: HEIGHT[4]! }])}><Icon d={I.plus} />{t('Ajouter un enfant')}</button>}
      <p className="text-sm text-doux">{t('Prénoms, âges et tailles restent sur cet appareil, même si vous partagez le séjour.')}</p>
    </div>
  )
}

export function RhythmForm({ f, onChange }: { f: Family; onChange: (p: Partial<Family>) => void }) {
  return (
    <>
      <Choice<Rhythm> label={t('Quel rythme ?')} value={f.rhythm} onChange={(rhythm) => onChange({ rhythm })} options={[
        { id: 'doux', label: t('Tout doux'), note: t('4 activités par jour, beaucoup de temps libre') },
        { id: 'equilibre', label: t('Équilibré'), note: t('7 activités par jour') },
        { id: 'plein', label: t('Bien rempli'), note: t('10 activités par jour, pour les bons marcheurs') }]} />
      <Choice<Aim> label={t('Le plus important ?')} value={f.aim} onChange={(aim) => onChange({ aim })} options={[{ id: 'files', label: t('Moins attendre') }, { id: 'marche', label: t('Moins marcher') }, { id: 'tout', label: t('Un peu des deux') }]} />
      <Choice<Pace> label={t('À pied, vous allez')} value={f.pace} onChange={(pace) => onChange({ pace })} options={[{ id: 'lent', label: t('Doucement') }, { id: 'normal', label: t('Normalement') }, { id: 'rapide', label: t('Vite') }]} />
      <div>
        <Toggle label={t('Une pause l’après-midi')} note={t('Sieste, retour à l’hôtel ou simple moment au calme')} on={f.nap} onChange={(nap) => onChange({ nap })} />
        <Toggle label={t('Nous dormons dans un hôtel Disney')} note={t('Entrée avancée le matin, quand le parc la propose')} on={f.hotel} onChange={(hotel) => onChange({ hotel })} />
      </div>
    </>
  )
}

export function FamilyPage() {
  const { trip, change, data, now } = useApp()
  const f = trip!.family ?? FAMILY
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const set = (p: Partial<Family>) => change({ ...trip!, family: { ...f, ...p } })
  const redo = async () => {
    if (!sure) return setSure(true)
    setBusy(true)
    // Les journées passées et les étapes déjà réservées ou faites sont gardées.
    const keep = trip!.days.map((d, n) => iso(dayDate(trip!, n)) <= iso(now) || d.stops.some((s) => s.done))
    const todo = trip!.days.flatMap((d, n) => (keep[n] ? [] : [{ n, date: iso(dayDate(trip!, n)), park: d.park }]))
    const fixed = trip!.days.map((d) => d.stops.filter((s) => s.booked || (s.time && !s.bonus)))
    const seen = new Set([...trip!.days.flatMap((d, n) => (keep[n] ? d.stops.map((s) => itemOf(s)?.id) : [])), ...fixed.flat().map((s) => itemOf(s)?.id)].filter((x): x is string => !!x))
    const made = await compose(todo, { ...f, avoid: [...f.avoid, ...seen] }, [], data)
    const days = trip!.days.map((d, n) => {
      const k = todo.findIndex((x) => x.n === n)
      if (k < 0) return d
      const held = fixed[n]!
      const taken = new Set(held.filter((s) => s.kind === 'meal').map((s) => s.moment))
      return { ...d, stops: [...held, ...made[k]!.stops.filter((s) => !(s.kind === 'meal' && taken.has(s.moment)))] }
    })
    setBusy(false)
    goTab('plan')
    change({ ...trip!, days }, t('Programme refait'))
  }
  return (
    <Page title={t('Notre famille')} onClose={() => close('p')}>
      <KidsForm kids={f.kids} onChange={(kids) => set({ kids })} />
      <RhythmForm f={f} onChange={set} />
      {f.avoid.length > 0 && (
        <section><h2 className="font-semibold">{t('Pas pour nous')}</h2>
          <ul>{f.avoid.map((id) => <li key={id} className="flex min-h-12 items-center gap-2 border-b border-trait"><span className="flex-1">{item(id)?.name}</span><button type="button" className="min-h-11 font-semibold underline" onClick={() => set({ avoid: f.avoid.filter((x) => x !== id) })}>{t('Remettre')}</button></li>)}</ul>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <p className="text-sm text-doux">{t('Ces réglages servent aux conseils et aux heures. Pour qu’ils changent aussi les activités, refaites le programme des jours à venir. Vos réservations et vos heures fixes sont gardées.')}</p>
        <button type="button" disabled={busy} className={sure ? primary : secondary} onClick={() => void redo()}>{busy ? t('Un instant…') : sure ? t('Oui, refaire les jours à venir') : t('Refaire le programme')}</button>
      </section>
    </Page>
  )
}
