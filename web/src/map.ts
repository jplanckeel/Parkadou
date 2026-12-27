export interface Spot { lat: number; lon: number }
export const W = 350
export const H = 340

/** Projette des positions GPS sur la carte, nord en haut, à la même échelle partout. */
export function projector(spots: Spot[]) {
  const la = spots.map((s) => s.lat), lo = spots.map((s) => s.lon)
  const cy = (Math.min(...la) + Math.max(...la)) / 2, cx = (Math.min(...lo) + Math.max(...lo)) / 2
  const mLat = 111_320, mLon = mLat * Math.cos((cy * Math.PI) / 180)
  const k = Math.min((H - 80) / Math.max(60, (Math.max(...la) - Math.min(...la)) * mLat), (W - 70) / Math.max(60, (Math.max(...lo) - Math.min(...lo)) * mLon))
  const at = (s: Spot): [number, number] => [W / 2 + (s.lon - cx) * mLon * k, H / 2 - (s.lat - cy) * mLat * k]
  return { at, k }
}

/** Écarte légèrement les repères trop proches pour qu'ils restent lisibles. */
export function spread(points: [number, number][], gap: number): [number, number][] {
  const out = points.map(([x, y]) => [x, y] as [number, number])
  for (let n = 0; n < 60; n++) for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i]!, b = out[j]!
    const dx = b[0] - a[0] || 0.1, dy = b[1] - a[1], d = Math.hypot(dx, dy)
    if (d >= gap) continue
    const ux = ((dx / d) * (gap - d)) / 4, uy = ((dy / d) * (gap - d)) / 4
    a[0] -= ux; a[1] -= uy; b[0] += ux; b[1] += uy
  }
  return out
}

/** Repères de zones, à compléter pour chaque nouveau parc. */
export const LANDS: Record<string, { name: string; lat: number; lon: number }[]> = {
  'disneyland-park': [
    { name: 'Fantasyland', lat: 48.87535, lon: 2.7769 },
    { name: 'Discoveryland', lat: 48.87295, lon: 2.7781 },
    { name: 'Adventureland', lat: 48.87265, lon: 2.7731 },
    { name: 'Frontierland', lat: 48.8708, lon: 2.7745 },
  ],
  'disney-adventure-world': [
    { name: 'World of Frozen', lat: 48.86455, lon: 2.77395 },
    { name: 'Adventure Way', lat: 48.86575, lon: 2.77663 },
    { name: 'Worlds of Pixar', lat: 48.86835, lon: 2.7768 },
    { name: 'Avengers Campus', lat: 48.86555, lon: 2.7791 },
  ],
}
