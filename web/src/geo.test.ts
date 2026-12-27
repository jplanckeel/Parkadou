import { beforeAll, describe, expect, it } from 'vitest'
import { basemap, distances, loadBasemap, locate, route, toLatLon, toXY, walkMinutes, type Basemap, type Point } from './geo'

type Place = [name: string, lat: number, lon: number]

// Coordonnées des attractions relevées sur ThemeParks.wiki.
const DISNEYLAND: Place[] = [
  ["Alice's Curious Labyrinth", 48.874461, 2.774518], ['Adventure Isle', 48.872736, 2.77316],
  ['Blanche-Neige', 48.873445, 2.775298], ['Buzz Lightyear', 48.87343, 2.777947],
  ['Casey Jr.', 48.875176, 2.774151], ['Indiana Jones', 48.872429, 2.772029],
  ['Cabane des Robinson', 48.872336, 2.773744], ['Gare Frontierland', 48.870246, 2.772255],
  ['Gare Main Street', 48.870814, 2.77909], ['Dumbo', 48.874152, 2.774606],
  ['Frontierland Playground', 48.870336, 2.774223], ['Galerie de la Belle', 48.873101, 2.776212],
  ['Nautilus', 48.873432, 2.779553], ['Tanière du Dragon', 48.87308, 2.775918],
  ['Carrousel de Lancelot', 48.873908, 2.775168], ['Pinocchio', 48.873545, 2.775157],
  ['Orbitron', 48.873486, 2.778457], ['Peter Pan', 48.873838, 2.77408],
  ['Phantom Manor', 48.870977, 2.776827], ['Tea Cups', 48.874365, 2.775025],
  ['Main Street Vehicles', 48.871327, 2.778946], ['Pirate Galleon', 48.872927, 2.773621],
  ['Pirates of the Caribbean', 48.873493, 2.773381], ['Hyperspace Mountain', 48.873651, 2.778863],
  ["Pirates' Beach", 48.87274, 2.773771], ['Rustler Roundup', 48.871546, 2.775611],
  ['Riverboat', 48.871173, 2.776563], ['Aladdin', 48.872441, 2.775416],
  ['Autopia', 48.873417, 2.778797], ['Contes de Fées', 48.87519, 2.774483],
  ['Streetcars', 48.871058, 2.778806], ['Gare Discoveryland', 48.874733, 2.778446],
  ['Gare Fantasyland', 48.874647, 2.773755], ['Big Thunder Mountain', 48.871528, 2.774787],
  ["it's a small world", 48.87469, 2.776084], ['Star Tours', 48.874677, 2.778782],
  ['PhilharMagic', 48.87446, 2.779849],
]

const ADVENTURE_WORLD: Place[] = [
  ['Flight Force', 48.865448, 2.779415], ['Slinky Dog', 48.867136, 2.776959],
  ["Crush's Coaster", 48.868041, 2.778142], ['RC Racer', 48.866903, 2.776651],
  ['Cars Rallye', 48.867726, 2.777854], ['Tapis Volants', 48.868288, 2.778352],
  ['Toy Soldiers', 48.867188, 2.777234], ['Frozen Ever After', 48.864108, 2.773508],
  ['Cars Road Trip', 48.866519, 2.775024], ['Tower of Terror', 48.866753, 2.778767],
  ['Spider-Man', 48.866115, 2.779369], ['Raiponce', 48.866153, 2.77663],
  ['Ratatouille', 48.86757, 2.776222],
]

const PARKS = [
  ['disneyland-park', DISNEYLAND],
  ['disney-adventure-world', ADVENTURE_WORLD],
] as const

let maps: Record<string, Basemap>
beforeAll(async () => {
  maps = await loadBasemap()
})

function setup(slug: string, places: readonly Place[]) {
  const map = maps[slug]!
  const at = (name: string): Point => {
    const place = places.find((p) => p[0] === name)!
    return toXY(map, place[1], place[2])
  }
  return { map, at, points: places.map(([, lat, lon]) => toXY(map, lat, lon)) }
}

describe.each(PARKS)('%s', (slug, places) => {
  it('accroche chaque attraction à moins de 80 m du réseau', () => {
    const { map, points } = setup(slug, places)
    points.forEach((point, i) => {
      // Un trajet d'un point à lui-même a pour ligne : point, accroche, accroche, point.
      const [, at] = route(map, point, point).line
      expect(Math.hypot(at![0] - point[0], at![1] - point[1]), places[i]![0]).toBeLessThan(80)
    })
  })

  it('a un réseau d’un seul tenant', () => {
    const { nodes, edges } = maps[slug]!.graph
    const links = nodes.map((): number[] => [])
    for (const [a, b] of edges) {
      links[a]!.push(b)
      links[b]!.push(a)
    }
    const seen = new Set([0])
    for (const node of seen) for (const next of links[node]!) seen.add(next)
    expect(seen.size).toBe(nodes.length)
  })

  it('donne une matrice symétrique, cohérente avec route()', () => {
    const { map, points } = setup(slug, places)
    const matrix = distances(map, points)
    for (let i = 0; i < points.length; i += 3) {
      for (let j = 0; j < points.length; j += 4) {
        expect(matrix[i]![j]).toBe(matrix[j]![i])
        if (i === j) continue
        expect(Math.abs(route(map, points[i]!, points[j]!).metres - matrix[i]![j]!)).toBeLessThanOrEqual(2)
        expect(Math.abs(route(map, points[j]!, points[i]!).metres - matrix[i]![j]!)).toBeLessThanOrEqual(2)
      }
    }
  })
})

it('donne des distances plausibles', () => {
  const park = setup('disneyland-park', DISNEYLAND)
  const studios = setup('disney-adventure-world', ADVENTURE_WORLD)
  const cases: [ReturnType<typeof setup>, string, string, number, number][] = [
    [park, 'Dumbo', 'Peter Pan', 40, 160],
    [park, 'Gare Main Street', 'Galerie de la Belle', 300, 500],
    [park, 'Big Thunder Mountain', 'Hyperspace Mountain', 400, 800],
    [park, 'Indiana Jones', 'Star Tours', 550, 1100],
    [studios, 'Ratatouille', 'Tower of Terror', 180, 450],
    [studios, 'Frozen Ever After', "Crush's Coaster", 550, 1000],
  ]
  for (const [{ map, at }, from, to, min, max] of cases) {
    const { metres, line } = route(map, at(from), at(to))
    expect(metres, `${from} → ${to}`).toBeGreaterThan(min)
    expect(metres, `${from} → ${to}`).toBeLessThan(max)
    const drawn = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0)
    expect(Math.abs(drawn - metres) / metres, `tracé ${from} → ${to}`).toBeLessThan(0.08)
  }
})

it('calcule une matrice 30×30 en moins de 300 ms', () => {
  const { map, points } = setup('disneyland-park', DISNEYLAND)
  const start = performance.now()
  distances(map, points.slice(0, 30))
  expect(performance.now() - start).toBeLessThan(300)
})

it('retombe sur la ligne droite majorée sans réseau', () => {
  const empty: Basemap = { ...maps['disneyland-park']!, graph: { nodes: [], edges: [] } }
  expect(route(empty, [0, 0], [100, 0])).toEqual({ metres: 130, line: [[0, 0], [100, 0]] })
  expect(distances(empty, [[0, 0], [0, 100]])).toEqual([[0, 130], [130, 0]])
})

it('convertit les coordonnées dans les deux sens', async () => {
  const map = (await basemap('disneyland-park'))!
  const { lat, lon } = toLatLon(map, toXY(map, 48.873, 2.776))
  expect(lat).toBeCloseTo(48.873, 8)
  expect(lon).toBeCloseTo(2.776, 8)
})

it('situe les attractions dans le bon parc', () => {
  for (const [slug, places] of PARKS) {
    for (const [name, lat, lon] of places) expect(locate(lat, lon), name).toBe(slug)
  }
  expect(locate(48.8566, 2.3522)).toBeNull()
  expect(locate(48.8702, 2.7833)).toBeNull() // gare de Marne-la-Vallée
})

it('estime le temps de marche', () => {
  expect(walkMinutes(0, 'normal')).toBe(0)
  expect(walkMinutes(31, 'rapide')).toBe(1)
  expect(walkMinutes(350, 'lent')).toBe(10)
  expect(walkMinutes(500, 'normal')).toBe(10)
  expect(walkMinutes(650, 'rapide')).toBe(10)
})
