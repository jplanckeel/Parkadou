export type Moment = 'matin' | 'midi' | 'sieste' | 'aprem' | 'soir'

/** Une étape : attraction avec file, spectacle à heure fixe, repas, sieste ou autre. */
export type Kind = 'ride' | 'show' | 'meal' | 'nap' | 'other'

export interface Stop {
  id: string
  kind: Kind
  name: string
  moment: Moment
  note?: string
  /** Parc, et morceau du nom à retrouver dans les données en direct. */
  park?: string
  match?: string
  entityId?: string
  indoor?: boolean
  /** En réserve : proposée, mais pas prévue. */
  bonus?: boolean
  done?: boolean
  /** Heure fixée par la famille (HH:MM) : réservation, séance choisie. */
  time?: string
  booked?: boolean
  /** Durée en minutes, si elle diffère de l'habitude. */
  minutes?: number
}

export interface Day {
  id: string
  park: string
  scene: number
  stops: Stop[]
}

export interface Kid { id: string; name?: string; age: number; height: number }
export type Rhythm = 'doux' | 'equilibre' | 'plein'
export type Pace = 'lent' | 'normal' | 'rapide'
export type Aim = 'tout' | 'files' | 'marche'

/** Reste sur le téléphone : jamais envoyé avec un séjour partagé. */
export interface Family { kids: Kid[]; rhythm: Rhythm; pace: Pace; aim: Aim; nap: boolean; hotel: boolean; avoid: string[] }

/** `sent` : empreinte de la dernière version connue du serveur, pour repérer ce qui reste à envoyer. */
export interface ShareInfo { id: string; token?: string; rev: number; sent?: string; /** Créé sur ce téléphone : lui seul peut arrêter le partage. */ own?: boolean }

export interface Trip {
  v: 1
  start: string
  days: Day[]
  id?: string
  title?: string
  family?: Family
  share?: ShareInfo
}

export interface Slot { start: string; end?: string }

export interface Entry {
  id: string
  name: string
  kind: 'attraction' | 'show' | 'restaurant'
  status: string
  wait?: number
  single_wait?: number
  showtimes?: Slot[]
  hours?: Slot[]
  premier?: { price?: number; currency?: string; state: string; start?: string; end?: string }
  virtual?: { state: string; start?: string; end?: string }
}

export interface Live { at: string; entries: Entry[] }
export interface Place { id: string; name: string; kind: Entry['kind']; lat?: number; lon?: number }
export interface Hours { date: string; type: string; open: string; close: string }
export interface Park { slug: string; name: string; destination: string; timezone: string }
export interface Point { at: string; status: string; wait: number | null }

export interface HourWait { h: number; wait: number }
export interface Forecast { date: string; grade: Grade; entities: Record<string, { basis: 'estimation' | 'historique'; days: number; hours: HourWait[] }> }
export interface Stats {
  entity: string; days: number
  by_hour: { h: number; avg: number; min: number; max: number }[]
  by_weekday: { d: number; avg: number }[]
  recent: { date: string; avg: number; max: number }[]
}
export type Grade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'
export interface CalendarReason { code: string; zones?: string[]; countries?: string[]; name?: string }
export interface CalendarDay {
  date: string; grade: Grade; score: number; reasons?: CalendarReason[]
  parks?: Record<string, { open: string; close: string; extra_open?: string }>
  weather?: { min: number; max: number; rain_prob: number; code: number }
}
export interface WeatherDay {
  date: string; basis: 'prevision' | 'climat'; min: number; max: number; rain_prob: number; code: number
  hours?: { h: number; temp: number; feels: number; rain_prob: number; wind: number; code: number }[]
}

export type ItemKind = 'attraction' | 'show' | 'parade' | 'character' | 'restaurant'
export interface Item {
  id: string; park: string; kind: ItemKind; name: string; land: string
  lat?: number; lon?: number; summary?: string; indoor?: boolean; duration?: number
  thrill?: number; height?: number; heightAccompanied?: number; dark?: boolean; scary?: boolean; wet?: boolean; ageHint?: number
  singleRider?: boolean; premier?: boolean
  service?: 'rapide' | 'table' | 'buffet' | 'snack' | 'bar'; price?: number; cuisine?: string; characters?: boolean; seasonal?: boolean
  /** Fermé jusqu'à cette date, d'après une annonce du parc. */
  closedUntil?: string
}
export interface Gem { id: string; park: string; land: string; name: string; lat: number; lon: number; text: string; source?: string }

export interface Alert {
  id: string; park: string; entity: string; name: string
  type: 'wait_below' | 'reopen' | 'show'
  threshold?: number; minutes_before?: number; date?: string
}
export type Lang = 'fr' | 'en' | 'es' | 'de'
