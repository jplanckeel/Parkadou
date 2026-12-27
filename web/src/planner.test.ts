import { describe, expect, it } from 'vitest'
import { fit, item, ITEMS } from './catalog'
import { appeal, buildDays, COUNT, optimise, placeAt, stopFor, type BuildInput } from './planner'
import { schedule, toMin, type Ctx } from './schedule'
import { FAMILY } from './storage'
import type { Family, Kid, Stop } from './types'

const ctx = (over: Partial<Ctx> = {}): Ctx => ({ open: 570, close: 1260, wait: () => 20, walk: () => 5, shows: () => [], ...over })
const by = (name: string) => ITEMS.find((i) => i.name.startsWith(name))!
const ride = (name: string, moment: Stop['moment'] = 'matin') => stopFor(by(name), moment)
const kid = (age: number, height: number): Kid => ({ id: `k${age}`, age, height })
const build = (family: Partial<Family>, over: Partial<BuildInput> = {}, c = ctx()) => buildDays({
  days: ['2027-04-19', '2027-04-20'].map((date) => ({ date, park: 'disneyland-park', ctx: c })), family: { ...FAMILY, ...family }, musts: [],
  typical: () => 20, near: (_, l) => l[0], words: { nap: 'Pause', lunch: 'Déjeuner', dinner: 'Dîner', alone: 'À tour de rôle' }, ...over,
})
const acts = (stops: Stop[]) => stops.filter((s) => !s.bonus && (s.kind === 'ride' || s.kind === 'show'))

describe('tailles minimum', () => {
  it('ne laisse jamais monter un enfant trop petit', () => {
    expect(fit(by('Big Thunder'), kid(4, 101))).toBe('non')
    expect(fit(by('Big Thunder'), kid(4, 102))).toBe('oui')
    expect(fit(by('Autopia'), kid(4, 100))).toBe('accompagne')
    expect(fit(by('Autopia'), kid(1, 75))).toBe('non')
  })
  it('garde les limites annoncées par le parc', () => {
    const h = (n: string) => by(n).height
    expect([h('Indiana'), h('Star Wars Hyper'), h('Big Thunder'), h('Star Tours'), h('Crush'), h('RC Racer'), h('Avengers Assemble: F'), h('The Twilight'), h('Toy Soldiers')]).toEqual([140, 120, 102, 102, 107, 120, 120, 102, 81])
  })
  it('ne propose rien de trop haut ni de trop fort à un tout-petit', () => {
    const kids = [kid(3, 96)]
    for (const d of build({ kids })) for (const s of d.stops) if (s.kind === 'ride') {
      expect(fit(item(s.entityId)!, kids[0]!)).not.toBe('non')
      expect(item(s.entityId)!.thrill ?? 0).toBeLessThan(2)
    }
  })
  it('garde une envie trop haute, mais le signale', () => {
    const d = build({ kids: [kid(6, 116)] }, { musts: [by('Indiana').id] })
    expect(d.flatMap((x) => x.stops).find((s) => s.entityId === by('Indiana').id)?.note).toBe('À tour de rôle')
  })
})

describe('programme', () => {
  it('respecte le rythme, sans doublon, avec déjeuner et dîner', () => {
    for (const rhythm of ['doux', 'equilibre', 'plein'] as const) {
      const days = build({ rhythm })
      for (const d of days) {
        expect(acts(d.stops).length).toBeLessThanOrEqual(COUNT[rhythm])
        expect(acts(d.stops).length).toBeGreaterThan(1)
        expect(d.stops.filter((s) => s.kind === 'meal').map((s) => s.moment)).toEqual(['midi', 'soir'])
      }
      const ids = days.flatMap((d) => d.stops.map((s) => s.entityId)).filter(Boolean)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
  it('écarte ce qui est refusé et ce qui est annoncé fermé', () => {
    const no = by('Dumbo').id
    expect(build({ avoid: [no], rhythm: 'plein' }).flatMap((d) => d.stops.map((s) => s.entityId))).not.toContain(no)
    expect(appeal(by('Dumbo'), { ...FAMILY, avoid: [no] })).toBeLessThan(0)
    const studio = build({ rhythm: 'plein' }, { days: [{ date: '2027-04-19', park: 'disney-adventure-world', ctx: ctx() }] })
    expect(studio[0]!.stops.map((s) => s.name).join()).not.toContain('Crush')
  })
  it('tient avant la fermeture, même si tout est long', () => {
    for (const d of build({ rhythm: 'plein' }, {}, ctx({ wait: () => 90 }))) {
      const end = Math.max(...schedule(d.stops.filter((s) => !s.bonus), ctx({ wait: () => 90 })).map((x) => x.end))
      expect(end).toBeLessThanOrEqual(1260)
    }
  })
  it('créé en pleine après-midi, ne prévoit ni matin ni déjeuner', () => {
    const [d] = build({}, {}, ctx({ now: 16 * 60 }))
    expect(d!.stops.filter((s) => !s.bonus).every((s) => s.moment !== 'matin' && s.moment !== 'midi')).toBe(true)
  })
  it('place les longues files quand elles sont courtes', () => {
    const peter = by('Peter').id
    const wait = (s: Stop, at: number) => (s.entityId === peter ? (at < 620 ? 15 : 80) : 15)
    const seq = [ride('Dumbo'), ride('Le Carrousel'), ride('Orbitron'), ride('Peter')]
    expect(optimise(seq, ctx({ wait }), 'files').findIndex((s) => s.entityId === peter)).toBeLessThan(2)
  })
})

describe('horaires', () => {
  it('compte la marche, l’attente et la durée', () => {
    const [a, b] = schedule([ride('Dumbo'), ride('Orbitron')], ctx())
    expect(a!.start).toBe(575)
    expect(b!.start).toBe(a!.end + 5)
  })
  it('attend l’heure fixe, et prévient si elle est trop juste', () => {
    const at = (time: string) => schedule([ride('Dumbo'), { ...ride('Orbitron'), time }], ctx())[1]!
    expect(at('11:00')).toMatchObject({ start: 660, fixed: true })
    expect(at('09:40').late).toBeGreaterThan(5)
  })
  it('oublie ce qui est fait et repart de maintenant', () => {
    const [x, ...rest] = schedule([{ ...ride('Dumbo'), done: true }, ride('Orbitron')], ctx({ now: 900 }))
    expect(rest).toHaveLength(0)
    expect(x!.start).toBe(905)
  })
  it('range une étape à heure fixe au bon endroit', () => {
    const list = [ride('Dumbo'), ride('Orbitron'), ride('Peter')]
    const out = placeAt(list, list[2]!.id, '09:45', schedule(list, ctx()))
    expect(out.map((s) => s.name)[1]).toContain('Peter')
    expect(toMin(out[1]!.time!)).toBe(585)
  })
})
