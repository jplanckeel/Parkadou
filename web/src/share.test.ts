import { expect, it } from 'vitest'
import { goodShare, publicTrip, stamp } from './share'
import { toddlerTemplate } from './template'
import { FAMILY } from './storage'
import type { Trip } from './types'

const trip = (): Trip => ({ v: 1, id: 'a', start: '2027-04-19', days: toddlerTemplate(), family: { ...FAMILY, kids: [{ id: 'k', name: 'Zoé', age: 4, height: 103 }] }, share: { id: 'x', token: 'secret', rev: 3 } })

it('partage : ni les enfants ni la clé ne quittent le téléphone', () => {
  const sent = JSON.stringify(publicTrip(trip()))
  for (const word of ['Zoé', 'secret', 'family', 'height']) expect(sent).not.toContain(word)
})
it('partage : refuse un séjour malformé, qui bloquerait l’application', () => {
  expect(goodShare(publicTrip(trip()))).toBe(true)
  const bad = (days: unknown) => goodShare({ v: 1, start: '2027-04-19', days } as unknown as Trip)
  expect(bad([{ id: 'd', park: 'p', scene: 0, stops: [null] }])).toBe(false)
  expect(bad([{ id: 'd', park: 'p', scene: 0, stops: [{ id: 's', name: {}, moment: 'matin', kind: 'ride' }] }])).toBe(false)
  expect(bad([])).toBe(false)
})
it('partage : l’empreinte suit le programme, pas la famille', () => {
  const a = trip(), b = trip()
  b.family!.kids = []
  expect(stamp(a)).toBe(stamp(b))
  b.days[0]!.stops[0]!.done = true
  expect(stamp(a)).not.toBe(stamp(b))
})
