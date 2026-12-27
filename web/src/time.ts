/** Tous les parcs suivis sont en France. Un parc d'un autre fuseau demanderait de passer `Park.timezone`. */
export const PARK_ZONE = 'Europe/Paris'
let clock: Intl.DateTimeFormat | undefined
/**
 * L'heure affichée aux horloges du parc, quel que soit le réglage du téléphone :
 * une famille qui prépare son séjour depuis Londres doit lire l'heure de Paris.
 * Le résultat se lit avec getHours(), getDate()… et ne se compare qu'à d'autres atPark().
 */
export function atPark(x: string | number | Date = Date.now()): Date {
  const d = new Date(x)
  clock ??= new Intl.DateTimeFormat('en-GB', { timeZone: PARK_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
  if (Number.isNaN(d.getTime())) return d
  const p = Object.fromEntries(clock.formatToParts(d).map((v) => [v.type, Number(v.value)]))
  return new Date(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!)
}
