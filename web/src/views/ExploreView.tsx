import { atPark } from '../time'
import { useDeferredValue, useState } from 'react'
import { liveEntry, useApp } from '../app-context'
import { fitsAll, GEMS, isShow, ITEMS } from '../catalog'
import { minutes, useBasemap, walkBetween } from '../engine'
import { locate, walkMinutes } from '../geo'
import { clock, t, tc, tn } from '../i18n'
import { go, goTab } from '../nav'
import { isClosed, norm } from '../plan'
import type { Item } from '../types'
import { Chip, I, Icon, Scroller, Wait, Notice } from '../ui'
import { SERVICE } from './ItemSheet'

type Cat = 'attraction' | 'show' | 'character' | 'restaurant' | 'gem'
type Sort = 'wait' | 'near' | 'name'
const CATS: { id: Cat; label: string }[] = [{ id: 'attraction', label: 'Attractions' }, { id: 'show', label: 'Spectacles' }, { id: 'character', label: 'Personnages' }, { id: 'restaurant', label: 'Repas' }, { id: 'gem', label: 'Petits trésors' }]
const inCat = (i: Item, c: Cat) => (c === 'show' ? i.kind === 'show' || i.kind === 'parade' : i.kind === c)
// Gardés d'une visite à l'autre de l'écran : on revient où l'on était.
const memory = { cat: 'attraction' as Cat, sort: 'wait' as Sort, ours: true, fav: false, shelter: false, park: '' }

export function ExploreView() {
  const { trip, index, parks, data, now, root, position, locating, refused, setLocating } = useApp()
  const maps = useBasemap()
  const [cat, setCat] = useState(memory.cat)
  const [sort, setSort] = useState(memory.sort)
  const [ours, setOurs] = useState(memory.ours)
  const [fav, setFav] = useState(memory.fav)
  const [shelter, setShelter] = useState(memory.shelter)
  const [park, setPark] = useState(memory.park || trip!.days[index]!.park)
  const [text, setText] = useState('')
  const q = norm(useDeferredValue(text))
  Object.assign(memory, { cat, sort, ours, fav, shelter, park })
  const kids = trip!.family?.kids ?? []
  const at = minutes(now)
  const live = data[park]?.live
  const plannedIds = new Set(trip!.days.flatMap((d) => d.stops.filter((s) => !s.bonus).map((s) => s.entityId)))
  const here = position && locate(position.lat, position.lon) === park ? { ...position, park } : undefined

  const rows = ITEMS.filter((i) => (q ? norm(`${i.name} ${i.land ?? ''}`).includes(q) : i.park === park && inCat(i, cat)))
    .filter((i) => q || ((!fav || root.favorites.includes(i.id)) && (!shelter || i.indoor) && (!ours || cat !== 'attraction' || !kids.length || fitsAll(i, kids))))
    .map((i) => {
      const e = liveEntry(data, i.park, i.id)
      const next = (e?.showtimes ?? []).map((s) => minutes(atPark(s.start))).filter((m) => m >= at).sort((a, b) => a - b)[0]
      const d = here ? walkBetween(maps, here, i) : undefined
      return { i, e, next, shut: isClosed(e), walk: d === undefined ? undefined : walkMinutes(d, trip!.family?.pace ?? 'normal') }
    })
    // Hors saison, un spectacle absent du relevé n'a rien à faire dans la liste.
    .filter((r) => q || !live || !isShow(r.i) || r.e)
    .sort((a, b) => {
      const name = a.i.name.localeCompare(b.i.name)
      if (sort === 'name') return name
      const shut = Number(a.shut) - Number(b.shut)
      if (sort === 'near' && here) return shut || (a.walk ?? 999) - (b.walk ?? 999) || name
      if (isShow(a.i) && isShow(b.i)) return shut || (a.next ?? 9999) - (b.next ?? 9999) || name
      // Les aires de jeux et lieux sans file viennent après les vraies files.
      const free = (r: typeof a) => (r.e?.wait === undefined ? 2 : r.e.wait === 0 ? 1 : 0)
      return shut || free(a) - free(b) || (a.e?.wait ?? 999) - (b.e?.wait ?? 999) || name
    })
  const gems = GEMS.filter((g) => g.park === park)
  const hidden = !q && ours && cat === 'attraction' && kids.length ? ITEMS.filter((i) => i.park === park && i.kind === 'attraction' && !fitsAll(i, kids)).length : 0

  return (
    <div className="flex flex-col gap-3">
      <label className="flex h-12 items-center lg:max-w-md gap-2 rounded-2xl border-2 border-nuit px-3 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-long">
        <Icon d={I.explore} size={20} /><span className="sr-only">{t('Chercher un lieu')}</span>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Chercher un lieu')} className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-doux" />
      </label>
      {!q && (
        <>
          <ParkSwitch park={park} onPark={setPark} />
          <Scroller label={t('Catégorie')}>{CATS.map((c) => <Chip key={c.id} on={c.id === cat} onClick={() => setCat(c.id)}>{t(c.label)}</Chip>)}</Scroller>
          {cat !== 'gem' && (
            <Scroller label={t('Tri et filtres')}>
              {kids.length > 0 && cat === 'attraction' && <Chip on={ours} onClick={() => setOurs(!ours)}>{t('À notre taille')}</Chip>}
              <Chip on={sort === 'near' && locating} onClick={() => { if (sort === 'near') setSort('wait'); else { setSort('near'); setLocating(true) } }}>{t('Près de nous')}</Chip>
              <Chip on={fav} onClick={() => setFav(!fav)}>{t('Coups de cœur')}</Chip>
              {cat !== 'restaurant' && <Chip on={shelter} onClick={() => setShelter(!shelter)}>{t('À l’abri')}</Chip>}
              <Chip on={sort === 'name'} onClick={() => setSort(sort === 'name' ? 'wait' : 'name')}>{t('De A à Z')}</Chip>
            </Scroller>
          )}
        </>
      )}
      {!q && sort === 'near' && locating && !here && (refused || position) && <Notice>{refused ? t('La position est refusée. Autorisez-la dans les réglages de l’appareil pour vous voir sur la carte.') : t('Vous n’êtes pas dans ce parc pour le moment.')}</Notice>}
      {!q && cat === 'gem' ? (
        <ul className="lg:grid lg:grid-cols-2 lg:gap-x-12">
          {gems.map((g) => (
            <li key={g.id} className="border-b border-trait py-3">
              <b className="text-[1.0625rem]">{t(g.name) === g.name ? tc(g.name) : t(g.name)}</b>
              <p className="mt-0.5">{tc(g.text)}</p>
              <button type="button" className="min-h-11 font-semibold underline" onClick={() => goTab('map', { s: `lieu:${g.id}` })}>{t('Voir sur la carte')}</button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="lg:grid lg:grid-cols-2 lg:gap-x-12">
          {rows.map(({ i, e, next, shut, walk }) => (
            <li key={i.id} className="border-b border-trait">
              <button type="button" onClick={() => go({ f: i.id })} className="flex min-h-16 w-full items-center gap-3 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.0625rem] leading-snug font-extrabold">{i.name}{plannedIds.has(i.id) && <span className="text-sm font-semibold text-doux"> · {t('prévu')}</span>}</span>
                  <span className="block text-sm text-doux">{[walk ? t('{n} min à pied', { n: walk }) : '', i.land, i.kind === 'restaurant' ? [i.service && t(SERVICE[i.service]!), i.price && '€'.repeat(i.price)].filter(Boolean).join(' ') : '', i.height ? t('dès {n} cm', { n: i.heightAccompanied ?? i.height }) : ''].filter(Boolean).join(' · ')}</span>
                </span>
                {i.kind === 'attraction' ? <Wait minutes={e?.wait} closed={shut} /> : isShow(i) ? (next !== undefined ? <b className="shrink-0 text-sm">{clock(next)}</b> : e && <span className="shrink-0 text-sm text-doux">{e.showtimes?.length ? t('terminé') : ''}</span>) : shut ? <span className="shrink-0 text-sm font-semibold">{t('Fermé')}</span> : null}
                {root.favorites.includes(i.id) && <Icon d={I.heart} size={18} fill />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!rows.length && (q || cat !== 'gem') && <p className="rounded-3xl bg-brume p-5">{q ? t('Aucun lieu à ce nom.') : fav ? t('Pas encore de coup de cœur ici. Touchez le cœur sur une fiche pour la retrouver.') : t('Rien à montrer ici pour l’instant.')}</p>}
      {hidden > 0 && <button type="button" className="min-h-11 text-left text-sm font-semibold underline" onClick={() => setOurs(false)}>{tn(hidden, '{n} attraction est masquée : un enfant est trop petit. Tout montrer', '{n} attractions sont masquées : un enfant est trop petit. Tout montrer')}</button>}
      {live && cat !== 'gem' && <p className="text-sm text-doux">{t('Relevé de {h}.', { h: clock(minutes(atPark(live.at))) })}</p>}
      {!parks.length && !live && <p className="text-sm text-doux">{t('Sans réseau, les attentes ne s’affichent pas.')}</p>}
    </div>
  )
}

export function ParkSwitch({ park, onPark }: { park: string; onPark: (p: string) => void }) {
  const { parks } = useApp()
  if (parks.length < 2) return null
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] rounded-2xl border-2 border-nuit p-0.5 lg:w-full lg:max-w-md" role="group" aria-label={t('Choisir un parc')}>
      {parks.map((p) => <button key={p.slug} type="button" aria-pressed={p.slug === park} onClick={() => onPark(p.slug)} className={`min-h-11 rounded-[13px] px-1 text-sm leading-tight font-semibold ${p.slug === park ? 'bg-nuit text-white' : ''}`}>{p.name}</button>)}
    </div>
  )
}
