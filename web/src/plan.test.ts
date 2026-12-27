import { describe, expect, it } from 'vitest'
import { projector, spread } from './map'
import { findEntity, hourly, nextVisit, planned, postpone, replan, shift, todayIndex } from './plan'
import { toddlerTemplate } from './template'
import type { Trip } from './types'

const trip = (): Trip => ({ v: 1, start: '2027-04-19', days: toddlerTemplate() })
const find = (t: Trip, i: number, name: string) => t.days[i]!.stops.find((s) => s.name.startsWith(name))!
const names = (t: Trip, i: number) => planned(t.days[i]!).map((s) => s.name)

describe('modèle', () => {
  it('reste léger : 4 activités au plus par jour, et des identifiants uniques', () => {
    const t = trip()
    for (const d of t.days) expect(planned(d).filter((s) => s.kind === 'ride' || s.kind === 'show').length).toBeLessThanOrEqual(4)
    const ids = t.days.flatMap((d) => d.stops.map((s) => s.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('retrouve les vrais noms des attractions', () => {
    const t = trip()
    const at = (name: string) => [{ id: 'x', name }]
    expect(findEntity(find(t, 0, 'Passage'), at('Le Passage Enchanté d\'Aladdin'))?.id).toBe('x')
    expect(findEntity(find(t, 3, 'it’s'), at('"it\'s a small world"'))?.id).toBe('x')
    expect(findEntity(find(t, 1, 'Walt'), at('Walt\'s – an American restaurant'))?.id).toBe('x')
    expect(findEntity(find(t, 3, 'Cars'), at('Cars ROAD TRIP'))).toBeUndefined()
  })
})

describe('séjour', () => {
  it('reconnaît le jour en cours, même tard le soir', () => {
    expect(todayIndex(trip(), new Date(2027, 3, 20, 23, 50))).toBe(1)
    expect(todayIndex(trip(), new Date(2027, 3, 24))).toBe(-1)
  })
  it('reporte au prochain passage dans le même parc', () => {
    const t = trip()
    expect(nextVisit(t, 1, find(t, 1, 'Frozen'))).toBe(3)
    const p = postpone(t, 1, find(t, 1, 'Frozen').id)
    expect(names(p, 1)).not.toContain('Frozen Ever After')
    expect(find(p, 3, 'Frozen').moment).toBe('matin')
    // Jeudi, le Parc Disneyland n'est au programme que l'après-midi.
    expect(find(postpone(t, 2, find(t, 2, 'Dumbo').id), 3, 'Dumbo').moment).toBe('aprem')
    expect(nextVisit(t, 3, find(t, 3, 'Slinky'))).toBeNull()
  })
  it('change l’ordre sans sortir du moment', () => {
    const d = trip().days[2]!
    const dumbo = d.stops.find((s) => s.name === 'Dumbo')!
    expect(planned(shift(d, dumbo.id, -1))[0]!.name).toBe('Dumbo')
    expect(shift(d, d.stops[0]!.id, -1)).toBe(d)
  })
})

describe('on change tout', () => {
  const day = () => trip().days[2]!
  const kept = (d: ReturnType<typeof day>) => planned(d).filter((s) => s.kind === 'ride' || s.kind === 'show').map((s) => s.name)
  it('fatigue : une activité par demi-journée, sans rien perdre', () => {
    const d = day(), r = replan(d, 'fatigue')
    expect(kept(r)).toEqual(['Peter Pan’s Flight', 'Rencontre avec Mickey'])
    expect(r.stops).toHaveLength(d.stops.length)
    expect(replan(r, 'fatigue')).toBe(r)
  })
  it('pluie : ne garde que l’abri, sans toucher à ce qui est fait', () => {
    const d = day()
    d.stops.find((s) => s.name === 'Dumbo')!.done = true
    expect(kept(replan(d, 'pluie'))).toEqual(['Peter Pan’s Flight', 'Dumbo', 'Rencontre avec Mickey'])
    // Lundi, tout est dehors : le passage d'Aladdin prend le relais.
    expect(kept(replan(trip().days[0]!, 'pluie'))).toEqual(['Passage enchanté d’Aladdin'])
  })
  it('panne : retire seulement ce qui est fermé', () => {
    const d = day(), id = d.stops[0]!.id
    expect(kept(replan(d, 'panne', new Set([id])))).not.toContain('Peter Pan’s Flight')
    expect(replan(d, 'panne')).toBe(d)
  })
})

it('carte : le nord est en haut et les repères ne se touchent plus', () => {
  const { at } = projector([{ lat: 48.87, lon: 2.772 }, { lat: 48.875, lon: 2.779 }])
  expect(at({ lat: 48.875, lon: 2.779 })[1]).toBeLessThan(at({ lat: 48.87, lon: 2.772 })[1])
  const [a, b] = spread([[10, 10], [10, 10]], 20)
  expect(Math.hypot(a![0] - b![0], a![1] - b![1])).toBeGreaterThan(19)
})

it('courbe : ignore les relevés sans attente', () => {
  const at = (h: number) => new Date(2027, 3, 20, h).toISOString()
  expect(hourly([{ at: at(9), status: 'OPERATING', wait: 10 }, { at: at(9), status: 'OPERATING', wait: 20 }, { at: at(10), status: 'CLOSED', wait: null }])).toEqual([{ h: 9, w: 15 }])
})
