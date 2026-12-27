import raw from './data/catalog.json'
import { findEntity } from './plan'
import type { Gem, Item, Kid, Stop } from './types'

const data = raw as unknown as { items: Item[]; gems: Gem[] }

/** Certains spectacles sont situés hors du parc par la source : mieux vaut aucune position qu'une fausse. */
const near = (a: Item, b: Item) => Math.hypot((a.lat! - b.lat!) * 111_320, (a.lon! - b.lon!) * 73_200)
const solid = data.items.filter((i) => i.lat !== undefined && (i.kind === 'attraction' || i.kind === 'restaurant'))
export const ITEMS: Item[] = data.items.map((i) => {
  if (i.lat === undefined || i.kind === 'attraction' || i.kind === 'restaurant') return i
  return solid.some((s) => s.park === i.park && near(i, s) < 110) ? i : { ...i, lat: undefined, lon: undefined }
})
export const GEMS: Gem[] = data.gems
const byId = new Map(ITEMS.map((i) => [i.id, i]))
export const item = (id: string | undefined) => (id ? byId.get(id) : undefined)

const cache = new Map<string, Item | undefined>()
/** Fiche d'une étape, par identifiant ou, pour le modèle, par nom. */
export function itemOf(s: Stop): Item | undefined {
  if (s.entityId) return byId.get(s.entityId)
  if (!s.match) return undefined
  const key = `${s.park}/${s.match}`
  if (!cache.has(key)) cache.set(key, findEntity(s, ITEMS.filter((i) => i.park === s.park)))
  return cache.get(key)
}

export type Fit = 'oui' | 'accompagne' | 'non'
export function fit(i: Item, k: Kid): Fit {
  if (i.height && k.height < i.height) return i.heightAccompanied && k.height >= i.heightAccompanied ? 'accompagne' : 'non'
  return 'oui'
}
/** Vrai si tous les enfants peuvent monter. */
export const fitsAll = (i: Item, kids: Kid[]) => kids.every((k) => fit(i, k) !== 'non')
export const isShow = (i: Item) => i.kind === 'show' || i.kind === 'parade' || i.kind === 'character'
export const stopKind = (i: Item): Stop['kind'] => (i.kind === 'attraction' ? 'ride' : i.kind === 'restaurant' ? 'meal' : 'show')
