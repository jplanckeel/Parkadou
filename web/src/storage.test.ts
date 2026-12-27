import { beforeEach, expect, it, vi } from 'vitest'
import { emptyRoot, loadRoot, saveRoot } from './storage'
import { toddlerTemplate } from './template'

const box = new Map<string, string>()
beforeEach(() => {
  box.clear()
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) })
})
const old = () => ({ v: 1, start: '2026-08-10', days: toddlerTemplate() })

it('reprend un séjour de la première version, étoiles comprises', () => {
  const t = old()
  t.days[0]!.stops[0]!.done = true
  box.set('parkadou-sejour', JSON.stringify(t))
  const r = loadRoot()
  expect(r.trips).toHaveLength(1)
  expect(r.current).toBe(r.trips[0]!.id)
  expect(r.trips[0]!.days[0]!.stops[0]!.done).toBe(true)
  expect(box.has('parkadou-sejour')).toBe(true) // gardé tant que rien n'est enregistré
  saveRoot(r)
  expect(box.has('parkadou-sejour')).toBe(false)
  expect(loadRoot().trips).toEqual(r.trips)
})
it('garde les séjours lisibles quand l’un d’eux est abîmé', () => {
  const good = { ...old(), id: 'bon' }
  box.set('parkadou', JSON.stringify({ ...emptyRoot(), trips: [{ id: 'x', v: 1, start: 'demain' }, good], current: 'x' }))
  expect(loadRoot().trips.map((t) => t.id)).toEqual(['bon'])
  expect(loadRoot().current).toBe('bon')
})
it('repart de zéro si tout est illisible, et signale un enregistrement refusé', () => {
  box.set('parkadou', '{oups')
  expect(loadRoot().trips).toEqual([])
  vi.stubGlobal('localStorage', { setItem: () => { throw new Error('plein') }, removeItem: () => {} })
  expect(saveRoot(emptyRoot())).toBe(false)
})
