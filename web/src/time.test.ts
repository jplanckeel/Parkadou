import { expect, it } from 'vitest'
import { parkHours } from './engine'
import { hourly } from './plan'
import { atPark } from './time'

// À lancer aussi avec TZ=America/New_York : le résultat ne doit pas dépendre du téléphone.
it('lit l’heure du parc, en été comme en hiver', () => {
  expect([atPark('2027-01-10T08:30:00Z').getHours(), atPark('2027-07-10T07:30:00Z').getHours()]).toEqual([9, 9])
  const night = atPark('2027-07-10T22:30:00Z')
  expect([night.getDate(), night.getHours()]).toEqual([11, 0])
})
it('horaires et relevés suivent le parc', () => {
  const h = [{ date: '2027-07-10', type: 'OPERATING', open: '2027-07-10T09:30:00+02:00', close: '2027-07-10T23:00:00+02:00' }]
  expect(parkHours(h, '2027-07-10')).toEqual({ open: 570, close: 1380, known: true })
  expect(hourly([{ at: '2027-07-10T08:00:00Z', status: 'OPERATING', wait: 20 }])).toEqual([{ h: 10, w: 20 }])
})
