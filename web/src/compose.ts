import { atPark } from './time'
import { load, peek, type ParkData } from './api'
import { loadForecasts, makeCtx, near } from './engine'
import { loadBasemap } from './geo'
import { t } from './i18n'
import { buildDays } from './planner'
import type { Day, Family, Forecast, Hours } from './types'

/** Rassemble prévisions, horaires et distances, puis compose les journées. Marche aussi sans réseau. */
export async function compose(days: { date: string; park: string }[], family: Family, musts: string[], data: Record<string, ParkData>): Promise<Day[]> {
  let maps: Awaited<ReturnType<typeof loadBasemap>> | null = null
  const all = Promise.all([loadBasemap().then((m) => { maps = m }, () => {}), loadForecasts(days), ...days.map((d) => load<Hours[]>(`/parks/${d.park}/hours`, 3_600_000))])
  // Réseau trop lent : on compose avec ce qui est déjà là.
  await Promise.race([all, new Promise((done) => setTimeout(done, 5_000))])
  // Loin du jour J : l'heure actuelle ne compte pas, sauf si la journée a commencé.
  const around = { data, maps, now: atPark(), pace: family.pace, early: family.hotel }
  const typical = (id: string) => {
    for (const d of days) {
      const h = peek<Forecast>(`/parks/${d.park}/forecast?date=${d.date}`)?.entities[id]?.hours
      if (h?.length) return h.reduce((n, x) => n + x.wait, 0) / h.length
    }
    return 0
  }
  return buildDays({
    days: days.map((d) => ({ ...d, ctx: makeCtx(d.park, d.date, around) })), family, musts, typical, near: near(maps),
    words: { nap: t('Pause au calme'), lunch: t('Déjeuner'), dinner: t('Dîner'), alone: t('À tour de rôle : un enfant est trop petit') },
  })
}
