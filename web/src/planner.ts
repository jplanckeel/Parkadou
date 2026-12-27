import { fitsAll, isShow, ITEMS, itemOf, stopKind } from './catalog'
import { schedule, totals, toMin, type Ctx } from './schedule'
import type { Aim, Day, Family, Item, Moment, Rhythm, Stop } from './types'

export const COUNT: Record<Rhythm, number> = { doux: 4, equilibre: 7, plein: 10 }
const WEIGHT: Record<Aim, { wait: number; walk: number }> = { tout: { wait: 1, walk: 1 }, files: { wait: 1.8, walk: 0.6 }, marche: { wait: 0.7, walk: 2.6 } }

const isAct = (s: Stop) => s.kind === 'ride' || s.kind === 'show'
/** Hasard reproductible : le même séjour donne toujours le même programme. */
function rng(seed: number) {
  let x = seed || 1
  return () => ((x = (x * 48271) % 2147483647) / 2147483647)
}

/** Le moment d'une activité dépend de sa place autour des repas. */
function withMoments(seq: Stop[], now = 0): Stop[] {
  let m: Moment = now >= 18 * 60 ? 'soir' : now >= 13 * 60 ? 'aprem' : 'matin'
  return seq.map((s) => {
    if (s.kind === 'meal' || s.kind === 'nap' || s.kind === 'other') {
      if (s.moment === 'midi' || s.moment === 'sieste') m = 'aprem'
      else if (s.moment === 'soir') m = 'soir'
      return s
    }
    return s.moment === m ? s : { ...s, moment: m }
  })
}

function cost(seq: Stop[], ctx: Ctx, aim: Aim): number {
  const ts = schedule(seq, ctx)
  const { wait, walk } = totals(ts)
  const w = WEIGHT[aim]
  let c = wait * w.wait + walk * w.walk
  let morning = 0, acts = 0, prevMeal = false
  for (const x of ts) {
    if (x.late) c += 60 + x.late * 3
    if (x.end > ctx.close) c += (x.end - ctx.close) * 4
    c += (x.free ?? 0) * 0.15
    if (x.stop.kind === 'meal' && !x.stop.time) {
      const ideal = x.stop.moment === 'soir' ? 18 * 60 + 45 : 12 * 60 + 15
      c += Math.max(0, Math.abs(x.start - ideal) - 30) * 1.5
    }
    if (isAct(x.stop)) {
      acts++
      if (x.stop.moment === 'matin') morning++
      if (x.stop.moment === 'soir' && !x.fixed) c += 25
      if (prevMeal && (itemOf(x.stop)?.thrill ?? 0) >= 3) c += 12
    }
    prevMeal = x.stop.kind === 'meal'
  }
  if (!ctx.now) c += Math.max(0, morning - Math.ceil(acts * 0.6)) * 30 + (acts > 2 && morning === 0 ? 40 : 0)
  return c
}

/** Cherche un bon ordre : déplace les activités, jamais les repas ni la pause. */
export function optimise(stops: Stop[], ctx: Ctx, aim: Aim, rounds = 1200): Stop[] {
  const done = stops.filter((s) => s.done)
  let best = withMoments(stops.filter((s) => !s.done), ctx.now)
  const movable = best.filter(isAct).length
  if (movable < 1 || best.length < 2) return stops
  let low = cost(best, ctx, aim), cur = best, now = low
  const rand = rng(best.length * 7919 + 17)
  for (let n = 0; n < rounds; n++) {
    const i = Math.floor(rand() * cur.length), s = cur[i]!
    if (!isAct(s)) continue
    let next = cur.slice()
    const j = Math.floor(rand() * cur.length)
    if (rand() < 0.5 && isAct(cur[j]!)) { next[i] = cur[j]!; next[j] = s }
    else { next.splice(i, 1); next.splice(j, 0, s) }
    next = withMoments(next, ctx.now)
    const c = cost(next, ctx, aim)
    // Accepte parfois un détour, de moins en moins, pour sortir d'une impasse.
    if (c < now || rand() < 0.08 * (1 - n / rounds)) { cur = next; now = c }
    if (c < low - 0.01) { best = next; low = c }
  }
  return [...done, ...best]
}

/** À quel point une activité convient à la famille. Négatif : on ne la propose pas. */
export function appeal(i: Item, f: Family, typical = 0): number {
  if (f.avoid.includes(i.id) || i.seasonal) return -100
  const youngest = Math.min(99, ...f.kids.map((k) => k.age))
  const thrill = i.thrill ?? 0
  const table = youngest < 5 ? [10, 9, -40, -90] : youngest < 9 ? [5, 9, 9, -15] : [0, 5, 11, 12]
  let s = table[thrill] ?? 0
  if (youngest < 6 && i.scary) s -= 18
  if (i.ageHint && youngest < i.ageHint) s -= 12
  if (!fitsAll(i, f.kids)) s -= 60
  if (i.premier) s += 5
  // Une file habituellement longue signale une attraction très aimée.
  s += Math.min(8, typical / 6)
  // Une parade plaît à tous ; les autres rendez-vous restent au choix de la famille.
  if (i.kind === 'parade') s += i.duration && i.duration >= 20 ? 14 : -4
  else if (isShow(i)) s -= 4
  return s
}

export interface BuildDay { date: string; park: string; ctx: Ctx }
export interface BuildInput {
  days: BuildDay[]; family: Family; musts: string[]
  typical: (id: string) => number
  near: (id: string, list: Item[]) => Item | undefined
  words: { nap: string; lunch: string; dinner: string; alone: string }
}

export const closedOn = (i: Item, date: string) => !!i.closedUntil && date < i.closedUntil

let serial = 0
const uid = () => `p${Date.now().toString(36)}${(serial++).toString(36)}`
export const stopFor = (i: Item, moment: Moment = 'aprem'): Stop => ({ id: uid(), kind: stopKind(i), name: i.name, moment, park: i.park, entityId: i.id, ...(i.indoor ? { indoor: true } : {}) })

/** Compose le séjour complet : choix des activités, répartition, ordre, repas. */
export function buildDays(input: BuildInput): Day[] {
  const { days, family, musts, typical } = input
  const must = new Set(musts)
  const used = new Set<string>()
  const picks: Item[][] = days.map(() => [])
  const reserve: Item[][] = days.map(() => [])
  const meals: Item[][] = days.map(() => [])
  const size = COUNT[family.rhythm]

  for (const park of new Set(days.map((d) => d.park))) {
    const at = days.flatMap((d, n) => (d.park === park ? [n] : []))
    const pool = ITEMS.filter((i) => i.park === park)
    const least = (rows: Item[][]) => at.reduce((a, b) => (rows[b]!.length < rows[a]!.length ? b : a), at[0]!)
    for (const i of pool.filter((x) => must.has(x.id))) {
      const row = i.kind === 'restaurant' ? meals : picks
      row[least(row)]!.push(i); used.add(i.id)
    }
    const ranked = pool.filter((i) => i.kind !== 'restaurant' && !used.has(i.id) && !closedOn(i, days[at[0]!]!.date))
      .map((i) => ({ i, s: appeal(i, family, typical(i.id)) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)
    const twins = new Set<string>()
    for (const { i } of ranked) {
      // Les quatre gares du train sont une seule et même promenade.
      if (i.summary && twins.has(i.summary)) continue
      if (i.summary) twins.add(i.summary)
      const n = least(picks)
      if (picks[n]!.length < size) picks[n]!.push(i)
      else { const r = least(reserve); if (reserve[r]!.length < 4) reserve[r]!.push(i) }
    }
  }

  return days.map((d, n) => {
    const [first, second] = meals[n]!
    const meal = (i: Item | undefined, moment: Moment, name: string): Stop => (i ? stopFor(i, moment) : { id: uid(), kind: 'meal', name, moment })
    const acts = picks[n]!.map((i): Stop => ({ ...stopFor(i), ...(fitsAll(i, family.kids) ? {} : { note: input.words.alone }) }))
    const half = Math.ceil(acts.length / 2)
    // Au départ, les files les plus longues ouvrent la journée.
    acts.sort((a, b) => typical(b.entityId!) - typical(a.entityId!))
    let seq: Stop[] = [
      ...acts.slice(0, half), ...((d.ctx.now ?? 0) < 14 * 60 ? [meal(first, 'midi', input.words.lunch)] : []),
      ...(family.nap && (d.ctx.now ?? 0) < 16 * 60 ? [{ id: uid(), kind: 'nap' as const, name: input.words.nap, moment: 'sieste' as const }] : []),
      ...acts.slice(half), ...((d.ctx.now ?? 0) < 20 * 60 ? [meal((d.ctx.now ?? 0) < 14 * 60 ? second : first ?? second, 'soir', input.words.dinner)] : []),
    ]
    seq = optimise(seq, d.ctx, family.aim)
    // Les repas sans choix précis vont au plus près de l'étape qui précède.
    const eat = ITEMS.filter((i) => i.park === d.park && i.kind === 'restaurant' && !i.seasonal && !used.has(i.id) && !family.avoid.includes(i.id))
    seq = seq.map((s, k) => {
      if (s.kind !== 'meal' || s.entityId) return s
      const from = seq.slice(0, k).reverse().find((x) => x.entityId)?.entityId
      const ok = eat.filter((i) => !used.has(i.id) && (s.moment === 'midi' ? i.service === 'rapide' : i.service === 'buffet' || i.service === 'table' || i.service === 'rapide') && (i.price ?? 2) < 3)
      const pick = from ? input.near(from, ok) : ok[0]
      if (!pick) return s
      used.add(pick.id)
      return stopFor(pick, s.moment)
    })
    seq = optimise(seq, d.ctx, family.aim, 500)
    const late: Stop[] = []
    // Ce qui ne tient pas avant la fermeture passe en bonus, la plus longue file d'abord.
    for (;;) {
      const ts = schedule(seq, d.ctx)
      const end = Math.max(0, ...ts.map((x) => x.end)), queue = (s: Stop) => ts.find((x) => x.stop === s)?.wait ?? 0
      const drop = [...seq].reverse().filter(isAct).sort((a, b) => Number(must.has(a.entityId!)) - Number(must.has(b.entityId!)) || queue(b) - queue(a))[0]
      if (end <= d.ctx.close || !drop) break
      seq = seq.filter((s) => s !== drop); late.push({ ...drop, bonus: true })
    }
    if (late.length) seq = optimise(seq, d.ctx, family.aim, 500)
    return { id: `d${n + 1}-${uid()}`, park: d.park, scene: n % 4, stops: [...seq, ...late, ...reserve[n]!.map((i) => ({ ...stopFor(i), bonus: true }))] }
  })
}

/** Place une étape à heure fixe au bon endroit parmi les autres. */
export function placeAt(stops: Stop[], id: string, time: string | undefined, timed: { stop: Stop; start: number }[]): Stop[] {
  const s = stops.find((x) => x.id === id)
  if (!s) return stops
  if (!time) return stops.map((x) => (x.id === id ? { ...x, time: undefined } : x))
  const min = toMin(time)
  const after = timed.find((x) => x.stop.id !== id && x.start > min)
  const before = [...timed].reverse().find((x) => x.stop.id !== id && x.start <= min)
  const moment: Moment = s.kind === 'meal' ? (min < 16 * 60 ? 'midi' : 'soir')
    : min < 11 * 60 + 30 ? 'matin' : min < 18 * 60 ? (after?.stop.moment === 'matin' || before?.stop.moment === 'matin' && after?.stop.moment === 'midi' ? 'matin' : 'aprem') : 'soir'
  const moved: Stop = { ...s, time, moment }
  const rest = stops.filter((x) => x.id !== id)
  const k = after && after.stop.moment === moment ? rest.findIndex((x) => x.id === after.stop.id) : -1
  return k < 0 ? [...rest, moved] : [...rest.slice(0, k), moved, ...rest.slice(k)]
}
