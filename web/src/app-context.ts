import { createContext, useContext, useSyncExternalStore } from 'react'
import type { ParkData } from './api'
import type { Root } from './storage'
import type { Day, Entry, Park, Trip } from './types'

export interface AppState {
  root: Root
  update: (patch: Partial<Root>) => void
  trip: Trip | null
  index: number
  setIndex: (i: number) => void
  /** Applique un changement ; avec un texte, propose de l'annuler. */
  change: (next: Trip, text?: string) => void
  setDay: (d: Day, text?: string) => void
  addTrip: (t: Trip) => void
  removeTrip: (id: string) => void
  inform: (text: string, undo?: () => void) => void
  parks: Park[]
  data: Record<string, ParkData>
  now: Date
  /** Vrai si le séjour suivi appartient à quelqu'un d'autre. */
  readOnly: boolean
  position: { lat: number; lon: number; acc: number } | null
  locating: boolean
  refused: boolean
  setLocating: (on: boolean) => void
}
export const AppContext = createContext<AppState | null>(null)
export function useApp(): AppState {
  const c = useContext(AppContext)
  if (!c) throw new Error('contexte absent')
  return c
}
export const liveEntry = (data: Record<string, ParkData>, park: string | undefined, id: string | undefined): Entry | undefined =>
  park && id ? data[park]?.live?.entries.find((e) => e.id === id) : undefined

const large = () => matchMedia('(min-width: 64rem)')
const onLarge = (f: () => void) => { const m = large(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }
/** Grand écran : la place d'afficher deux choses côte à côte. Même seuil que `lg:` dans Tailwind. */
export const useWide = () => useSyncExternalStore(onLarge, () => large().matches)
