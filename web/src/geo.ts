// Plan des parcs, itinéraires à pied et localisation, sans réseau.
// Données : © les contributeurs d'OpenStreetMap (ODbL), voir tools/basemap.mjs.

export type Point = [number, number]
export type ParkSlug = 'disneyland-park' | 'disney-adventure-world'
export type Pace = 'lent' | 'normal' | 'rapide'

/** x en mètres vers l'est, y en mètres vers le SUD de l'origine. */
export interface Basemap {
  origin: { lat: number; lon: number }
  /** [minX, minY, maxX, maxY] */
  bounds: [number, number, number, number]
  water: Point[][]
  green: Point[][]
  buildings: Point[][]
  plaza: Point[][]
  paths: Point[][]
  rails: Point[][]
  graph: { nodes: Point[]; edges: [number, number, number][] }
}

export interface Route {
  metres: number
  line: Point[]
}

/** Mention à afficher avec le plan (obligatoire). */
export const OSM_ATTRIBUTION = '© OpenStreetMap'

/** Le plan pèse lourd : il est chargé à la demande, dans son propre fragment. */
export async function loadBasemap(): Promise<Record<string, Basemap>> {
  const data = await import('./data/basemap.json')
  return data.default as unknown as Record<string, Basemap>
}

export async function basemap(park: string): Promise<Basemap | undefined> {
  return (await loadBasemap())[park]
}

const METRES_PER_LAT = 111132
const metresPerLon = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180)

export function toXY(map: Basemap, lat: number, lon: number): Point {
  return [(lon - map.origin.lon) * metresPerLon(map.origin.lat), (map.origin.lat - lat) * METRES_PER_LAT]
}

export function toLatLon(map: Basemap, [x, y]: Point): { lat: number; lon: number } {
  return {
    lat: map.origin.lat - y / METRES_PER_LAT,
    lon: map.origin.lon + x / metresPerLon(map.origin.lat),
  }
}

/** Limites des parcs en [lat, lon], simplifiées à une douzaine de mètres. */
const BOUNDARIES: Record<ParkSlug, Point[]> = {
  'disneyland-park': [[48.871077,2.770605],[48.872544,2.770495],[48.872616,2.770072],[48.873084,2.770209],[48.875,2.771902],[48.875801,2.773555],[48.876062,2.774688],[48.876008,2.776764],[48.875918,2.777502],[48.875333,2.777597],[48.875279,2.779141],[48.875783,2.779441],[48.875792,2.779783],[48.874362,2.781927],[48.873822,2.781954],[48.872823,2.780998],[48.871797,2.780698],[48.871005,2.779537],[48.871113,2.780001],[48.87078,2.779673],[48.870609,2.779837],[48.870303,2.779291],[48.870429,2.779209],[48.870357,2.778635],[48.870564,2.778745],[48.869781,2.777543],[48.869269,2.777392],[48.868576,2.775876],[48.868531,2.774415],[48.868828,2.772121],[48.869143,2.771834],[48.869655,2.771957],[48.870879,2.770591],[48.871077,2.770605]],
  'disney-adventure-world': [[48.868557,2.777354],[48.86764,2.777504],[48.867523,2.777094],[48.867829,2.77689],[48.86773,2.776521],[48.867973,2.776357],[48.867919,2.776125],[48.868377,2.775824],[48.868161,2.775128],[48.867289,2.775729],[48.867235,2.776098],[48.86701,2.775606],[48.868296,2.77465],[48.868674,2.772055],[48.867397,2.772055],[48.867397,2.772738],[48.866146,2.773585],[48.86593,2.77338],[48.865669,2.772288],[48.865021,2.771728],[48.864742,2.771687],[48.864499,2.772055],[48.864697,2.772738],[48.864499,2.772738],[48.864472,2.772998],[48.864283,2.772834],[48.8644,2.772533],[48.864067,2.772888],[48.863977,2.772288],[48.863707,2.772438],[48.863581,2.772247],[48.863455,2.772356],[48.863689,2.77353],[48.86386,2.773448],[48.863959,2.773762],[48.863779,2.774022],[48.864175,2.774568],[48.864103,2.775497],[48.863095,2.775906],[48.862169,2.775469],[48.862124,2.775702],[48.862601,2.777108],[48.863491,2.777654],[48.864481,2.777805],[48.864481,2.778897],[48.865291,2.779034],[48.864832,2.779266],[48.864904,2.779798],[48.864319,2.78014],[48.864184,2.77958],[48.863752,2.779798],[48.863905,2.780549],[48.864913,2.780071],[48.864976,2.780331],[48.865885,2.780454],[48.866218,2.779826],[48.866353,2.779907],[48.865957,2.780604],[48.866263,2.780932],[48.866659,2.780454],[48.867307,2.7807],[48.86764,2.780222],[48.867874,2.781041],[48.86826,2.780822],[48.86835,2.780358],[48.868692,2.780126],[48.867982,2.779771],[48.867721,2.779074],[48.868152,2.779593],[48.868449,2.779238],[48.868269,2.778801],[48.868467,2.778351],[48.868305,2.778064],[48.868647,2.777668],[48.868557,2.777354]],
}

function contains(ring: Point[], lat: number, lon: number): boolean {
  let inside = false
  ring.forEach(([aLat, aLon], i) => {
    const [bLat, bLon] = ring[(i + 1) % ring.length]!
    if (aLat > lat !== bLat > lat && lon < ((bLon - aLon) * (lat - aLat)) / (bLat - aLat) + aLon) inside = !inside
  })
  return inside
}

/** Parc contenant le point, ou null. */
export function locate(lat: number, lon: number): ParkSlug | null {
  const slugs: ParkSlug[] = ['disneyland-park', 'disney-adventure-world']
  return slugs.find((slug) => contains(BOUNDARIES[slug], lat, lon)) ?? null
}

/** Allures en famille, foule comprise, en mètres par minute. */
const SPEEDS: Record<Pace, number> = { lent: 35, normal: 50, rapide: 65 }

export function walkMinutes(metres: number, pace: Pace): number {
  const minutes = Math.round(metres / SPEEDS[pace])
  return metres > 30 ? Math.max(1, minutes) : minutes
}

interface Link {
  to: number
  metres: number
}

const adjacencies = new WeakMap<Basemap, Link[][]>()

function adjacency(map: Basemap): Link[][] {
  let links = adjacencies.get(map)
  if (!links) {
    links = map.graph.nodes.map((): Link[] => [])
    for (const [a, b, metres] of map.graph.edges) {
      links[a]?.push({ to: b, metres })
      links[b]?.push({ to: a, metres })
    }
    adjacencies.set(map, links)
  }
  return links
}

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Point du réseau le plus proche : sur une arête, à `da` mètres de `a` et `db` de `b`. */
interface Snap {
  at: Point
  offset: number
  edge: number
  a: number
  b: number
  da: number
  db: number
}

function snap(map: Basemap, from: Point): Snap | null {
  let best: Snap | null = null
  const { nodes, edges } = map.graph
  for (let edge = 0; edge < edges.length; edge++) {
    const [a, b, metres] = edges[edge]!
    const p = nodes[a]!
    const q = nodes[b]!
    const dx = q[0] - p[0]
    const dy = q[1] - p[1]
    const length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((from[0] - p[0]) * dx + (from[1] - p[1]) * dy) / length)) : 0
    const at: Point = [p[0] + t * dx, p[1] + t * dy]
    const offset = gap(from, at)
    if (!best || offset < best.offset) best = { at, offset, edge, a, b, da: t * metres, db: (1 - t) * metres }
  }
  return best
}

/** Tas binaire minimal de [priorité, nœud]. */
class Queue {
  private items: [number, number][] = []

  push(priority: number, node: number): void {
    const items = this.items
    let i = items.length
    while (i > 0) {
      const up = (i - 1) >> 1
      if (items[up]![0] <= priority) break
      items[i] = items[up]!
      i = up
    }
    items[i] = [priority, node]
  }

  pop(): [number, number] | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (!last || !items.length) return top
    let i = 0
    for (;;) {
      let child = 2 * i + 1
      if (child >= items.length) break
      if (child + 1 < items.length && items[child + 1]![0] < items[child]![0]) child++
      if (items[child]![0] >= last[0]) break
      items[i] = items[child]!
      i = child
    }
    items[i] = last
    return top
  }
}

/**
 * Plus courts chemins depuis un point accroché. Avec `goal`, A* qui s'arrête dès
 * que le trajet vers ce point ne peut plus s'améliorer ; sinon Dijkstra complet.
 */
function search(map: Basemap, start: Snap, goal?: Snap) {
  const links = adjacency(map)
  const nodes = map.graph.nodes
  const cost = new Float64Array(nodes.length).fill(Infinity)
  const previous = new Int32Array(nodes.length).fill(-1)
  const queue = new Queue()
  // Vol d'oiseau réduit de 10 % : les longueurs d'arêtes sont arrondies au mètre.
  const estimate = (i: number) => (goal ? 0.9 * gap(nodes[i]!, goal.at) : 0)
  const reach = (node: number, metres: number, from: number) => {
    if (metres >= cost[node]!) return
    cost[node] = metres
    previous[node] = from
    queue.push(metres + estimate(node), node)
  }
  reach(start.a, start.da, -1)
  reach(start.b, start.db, -1)

  let best = Infinity
  let last = -1
  for (let item = queue.pop(); item; item = queue.pop()) {
    const [priority, node] = item
    // Marge de 2 m : le point d'arrivée accroché tombe entre deux mètres entiers.
    if (priority >= best + 2) break
    const here = cost[node]!
    if (priority > here + estimate(node)) continue
    if (goal) {
      const tail = node === goal.a ? goal.da : node === goal.b ? goal.db : Infinity
      if (here + tail < best) {
        best = here + tail
        last = node
      }
    }
    for (const link of links[node]!) reach(link.to, here + link.metres, node)
  }
  return { cost, previous, best, last }
}

const straight = (from: Point, to: Point): Route => ({ metres: Math.round(gap(from, to) * 1.3), line: [from, to] })

const alongEdge = (a: Snap, b: Snap) => (a.edge === b.edge ? Math.abs(a.da - b.da) : Infinity)

/** Itinéraire à pied ; à vol d'oiseau majoré de 30 % si le réseau ne relie pas les points. */
export function route(map: Basemap, fromXY: Point, goalXY: Point): Route {
  const start = snap(map, fromXY)
  const goal = snap(map, goalXY)
  if (!start || !goal) return straight(fromXY, goalXY)
  const { previous, best, last } = search(map, start, goal)
  const direct = alongEdge(start, goal)
  const metres = Math.min(best, direct)
  if (!Number.isFinite(metres)) return straight(fromXY, goalXY)
  const through: Point[] = []
  if (best < direct) for (let i = last; i >= 0; i = previous[i]!) through.push(map.graph.nodes[i]!)
  return {
    metres: Math.round(metres + start.offset + goal.offset),
    line: [fromXY, start.at, ...through.reverse(), goal.at, goalXY],
  }
}

/** Matrice symétrique des distances à pied, en mètres. */
export function distances(map: Basemap, points: Point[]): number[][] {
  const snaps = points.map((p) => snap(map, p))
  const matrix = points.map(() => new Array<number>(points.length).fill(0))
  for (let i = 0; i < points.length - 1; i++) {
    const start = snaps[i]
    const cost = start ? search(map, start).cost : null
    for (let j = i + 1; j < points.length; j++) {
      const goal = snaps[j]
      let metres = Infinity
      if (start && goal && cost) {
        const walked = Math.min(cost[goal.a]! + goal.da, cost[goal.b]! + goal.db, alongEdge(start, goal))
        metres = Math.round(walked + start.offset + goal.offset)
      }
      if (!Number.isFinite(metres)) metres = straight(points[i]!, points[j]!).metres
      matrix[i]![j] = metres
      matrix[j]![i] = metres
    }
  }
  return matrix
}
