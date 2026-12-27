#!/usr/bin/env node
// Génère web/src/data/basemap.json à partir d'OpenStreetMap (© les contributeurs
// d'OpenStreetMap, licence ODbL). Usage : node tools/basemap.mjs <dossier-cache>
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PARKS = [
  { slug: 'disneyland-park', boundary: 775180147, bbox: [48.8655, 2.7685, 48.8785, 2.7855] },
  { slug: 'disney-adventure-world', boundary: 205734843, bbox: [48.8605, 2.769, 48.8715, 2.7835] },
]
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const MARGIN = 40 // mètres autour de la limite du parc
const TOLERANCE = 1.3 // Douglas-Peucker des tracés dessinés, mètres
const GRAPH_TOLERANCE = 2.5 // les longueurs restent mesurées sur le tracé complet
const DETOUR = 1.12 // détour accepté avant d'ajouter une traversée de place
const out = resolve(dirname(fileURLToPath(import.meta.url)), '../web/src/data/basemap.json')

async function download(park, cache) {
  const file = join(cache, `${park.slug}.json`)
  if (!existsSync(file)) {
    const b = park.bbox.join(',')
    const query = `[out:json][timeout:180][maxsize:100000000];(way(${b});relation(${b})[type=multipolygon];relation(${b})[tourism];);out body;>;out skel qt;`
    const res = await fetch(OVERPASS, {
      method: 'POST',
      headers: { 'User-Agent': 'parkadou-basemap' },
      body: new URLSearchParams({ data: query }),
    })
    if (!res.ok) throw new Error(`Overpass a répondu ${res.status} pour ${park.slug}`)
    const text = await res.text()
    if (JSON.parse(text).remark) throw new Error(`réponse Overpass incomplète pour ${park.slug}`)
    writeFileSync(`${file}.tmp`, text)
    renameSync(`${file}.tmp`, file)
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

function segmentDistance(p, a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

function inRing(p, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]
    const b = ring[j]
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

/** Indices des points conservés par Douglas-Peucker. */
function keep(points, tolerance = TOLERANCE) {
  const kept = new Set([0, points.length - 1])
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop()
    let worst = 0
    let index = -1
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistance(points[i], points[from], points[to])
      if (d > worst) [worst, index] = [d, i]
    }
    if (worst > tolerance) {
      kept.add(index)
      stack.push([from, index], [index, to])
    }
  }
  return [...kept].sort((a, b) => a - b)
}

function rounded(points) {
  const result = []
  for (const p of points) {
    const q = [Math.round(p[0]) || 0, Math.round(p[1]) || 0]
    const last = result.at(-1)
    if (!last || last[0] !== q[0] || last[1] !== q[1]) result.push(q)
  }
  return result
}

const simplify = (points) => rounded(keep(points).map((i) => points[i]))

/** Recolle les membres d'un multipolygone en anneaux (listes d'identifiants de nœuds). */
function rings(ways) {
  const rest = ways.map((w) => [...w.nodes])
  const result = []
  while (rest.length) {
    const ring = rest.shift()
    while (ring[0] !== ring.at(-1)) {
      const i = rest.findIndex((w) => w[0] === ring.at(-1) || w.at(-1) === ring.at(-1))
      if (i < 0) break
      const [next] = rest.splice(i, 1)
      if (next[0] !== ring.at(-1)) next.reverse()
      ring.push(...next.slice(1))
    }
    if (ring[0] === ring.at(-1) && ring.length > 3) result.push(ring)
  }
  return result
}

const area = (r) => r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2

/** Relie chaque trou au contour par une fente : un seul anneau, les îles restent visibles. */
function withHoles(outer, holes) {
  let ring = outer
  for (let hole of holes) {
    if (area(hole) > 0 === area(outer) > 0) hole = [...hole].reverse()
    let best = [Infinity, 0, 0]
    ring.forEach((a, i) => hole.forEach((b, j) => {
      const d = dist(a, b)
      if (d < best[0]) best = [d, i, j]
    }))
    const [, i, j] = best
    ring = [...ring.slice(0, i + 1), ...hole.slice(j), ...hole.slice(0, j + 1), ...ring.slice(i)]
  }
  return ring
}

/** Sutherland-Hodgman sur le rectangle de l'emprise. */
function clip(ring, [minX, minY, maxX, maxY]) {
  let points = ring
  for (const [axis, limit, sign] of [[0, minX, 1], [0, maxX, -1], [1, minY, 1], [1, maxY, -1]]) {
    const next = []
    points.forEach((b, i) => {
      const a = points[(i + points.length - 1) % points.length]
      const inA = (a[axis] - limit) * sign >= 0
      const inB = (b[axis] - limit) * sign >= 0
      if (inA !== inB) {
        const t = (limit - a[axis]) / (b[axis] - a[axis])
        next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
      if (inB) next.push(b)
    })
    points = next
  }
  return points
}

function areaKind(t) {
  if (t.tunnel === 'yes' || t.location === 'underground' || Number(t.layer) < 0) return null
  if (t.natural === 'water' || t.water || t.waterway === 'riverbank' || t.amenity === 'fountain' || t.leisure === 'swimming_pool') return 'water'
  if (t.building && t.building !== 'no' && t.building !== 'roof') return 'buildings'
  if ((t.highway === 'pedestrian' && (t.area === 'yes' || t.type === 'multipolygon')) || t['area:highway'] === 'pedestrian' || t.place === 'square') return 'plaza'
  if (['grass', 'forest', 'meadow', 'flowerbed', 'village_green'].includes(t.landuse) || ['garden', 'park'].includes(t.leisure) || ['wood', 'scrub', 'heath', 'grassland'].includes(t.natural)) return 'green'
  return null
}

const WALKABLE = ['footway', 'pedestrian', 'path', 'steps', 'service', 'corridor', 'living_street']
function walkable(t) {
  if (!WALKABLE.includes(t.highway)) return false
  if (['private', 'no', 'permit'].includes(t.access) && !['yes', 'designated'].includes(t.foot)) return false
  if (['private', 'no'].includes(t.foot)) return false
  // Voies de service techniques et files d'attente souterraines à sens unique.
  if (t.highway === 'service' && ['parking_aisle', 'driveway', 'yard'].includes(t.service)) return false
  return !((t.tunnel === 'yes' || t.indoor === 'yes') && t.oneway === 'yes')
}

function build(park, elements) {
  const nodes = new Map()
  const ways = new Map()
  const relations = []
  for (const e of elements) {
    if (e.type === 'node') nodes.set(e.id, e)
    // « >;out skel » répète des ways sans étiquettes : garder la version étiquetée.
    else if (e.type === 'way') { if (e.tags || !ways.has(e.id)) ways.set(e.id, e) }
    else relations.push(e)
  }
  const boundary = ways.get(park.boundary)
  if (!boundary) throw new Error(`limite introuvable pour ${park.slug}`)
  const geo = boundary.nodes.map((id) => nodes.get(id))
  const lats = geo.map((n) => n.lat)
  const lons = geo.map((n) => n.lon)
  const round6 = (v) => Math.round(v * 1e6) / 1e6
  const origin = { lat: round6((Math.min(...lats) + Math.max(...lats)) / 2), lon: round6((Math.min(...lons) + Math.max(...lons)) / 2) }
  const kx = 111320 * Math.cos((origin.lat * Math.PI) / 180)
  const project = (n) => [(n.lon - origin.lon) * kx, (origin.lat - n.lat) * 111132]
  const xy = new Map([...nodes].map(([id, n]) => [id, project(n)]))
  const limit = boundary.nodes.map((id) => xy.get(id))
  const near = (p) => inRing(p, limit) || limit.some((a, i) => i > 0 && segmentDistance(p, limit[i - 1], a) <= MARGIN)
  const bounds = [
    Math.floor(Math.min(...limit.map((p) => p[0])) - MARGIN),
    Math.floor(Math.min(...limit.map((p) => p[1])) - MARGIN),
    Math.ceil(Math.max(...limit.map((p) => p[0])) + MARGIN),
    Math.ceil(Math.max(...limit.map((p) => p[1])) + MARGIN),
  ]
  const map = { origin, bounds, water: [], green: [], buildings: [], plaza: [], paths: [], rails: [] }
  const points = (ids) => ids.map((id) => xy.get(id))

  const addArea = (kind, outer, holes = []) => {
    if (outer.filter(near).length < outer.length * 0.4) return
    const tidy = (r) => simplify(r).slice(0, -1)
    const ring = withHoles(tidy(outer), holes.map(tidy).filter((h) => h.length > 2 && Math.abs(area(h)) > 12))
    const clipped = rounded(clip(ring, bounds))
    if (clipped.length > 2 && Math.abs(area(clipped)) > ({ buildings: 25, green: 30, plaza: 20, water: 8 })[kind]) map[kind].push(clipped)
  }
  /** Découpe une polyligne aux endroits qui sortent de la marge. */
  const addLine = (list, ids) => {
    let run = []
    const flush = () => {
      const line = run.length > 1 ? simplify(run) : []
      if (line.length > 1) list.push(line)
      run = []
    }
    for (const p of points(ids)) near(p) ? run.push(p) : flush()
    flush()
  }

  const inRelation = new Set()
  for (const r of relations) {
    const t = r.tags ?? {}
    const kind = areaKind(t)
    if (!kind) continue
    const members = (role) => r.members.filter((m) => m.type === 'way' && (m.role || 'outer') === role && ways.has(m.ref)).map((m) => ways.get(m.ref))
    const inners = rings(members('inner')).map(points)
    for (const outer of rings(members('outer')).map(points)) addArea(kind, outer, inners.filter((h) => inRing(h[0], outer)))
    for (const m of r.members) if (m.role !== 'inner') inRelation.add(`${kind}:${m.ref}`)
  }

  const walk = []
  const plazas = []
  for (const w of ways.values()) {
    const t = w.tags
    if (!t || w.id === park.boundary) continue
    const closed = w.nodes.length > 3 && w.nodes[0] === w.nodes.at(-1)
    const kind = closed ? areaKind(t) : null
    if (kind && !inRelation.has(`${kind}:${w.id}`)) addArea(kind, points(w.nodes))
    const underground = t.tunnel === 'yes' || Number(t.layer) < 0
    if (walkable(t)) {
      walk.push(w.nodes)
      if (kind === 'plaza') plazas.push({ outer: w.nodes, holes: [] })
      else if (!underground) addLine(map.paths, w.nodes)
    }
    if (!underground && (['rail', 'narrow_gauge'].includes(t.railway) || t.roller_coaster === 'track')) addLine(map.rails, w.nodes)
  }
  for (const r of relations) {
    const t = r.tags ?? {}
    if (t.highway !== 'pedestrian' || ['private', 'no', 'permit'].includes(t.access)) continue
    const members = (role) => r.members.filter((m) => m.type === 'way' && (m.role || 'outer') === role && ways.has(m.ref)).map((m) => ways.get(m.ref))
    const holes = rings(members('inner'))
    for (const outer of rings(members('outer'))) {
      walk.push(outer)
      plazas.push({ outer, holes: holes.filter((h) => inRing(xy.get(h[0]), points(outer))) })
    }
    for (const h of holes) walk.push(h)
  }

  map.graph = graph(walk, plazas, xy, near, map.water.concat(map.buildings))
  return { map, boundary: rounded(keep(limit, 12).map((i) => limit[i])).map(([x, y]) => [round6(origin.lat - y / 111132), round6(origin.lon + x / kx)]) }
}

function crosses(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

function graph(walk, plazas, xy, near, obstacles) {
  const adjacency = new Map()
  const link = (a, b) => {
    if (a === b) return
    if (!adjacency.has(a)) adjacency.set(a, new Set())
    if (!adjacency.has(b)) adjacency.set(b, new Set())
    adjacency.get(a).add(b)
    adjacency.get(b).add(a)
  }
  const uses = new Map()
  for (const ids of walk) {
    for (const id of new Set(ids)) uses.set(id, (uses.get(id) ?? 0) + 1)
    for (let i = 1; i < ids.length; i++) if (near(xy.get(ids[i - 1])) && near(xy.get(ids[i]))) link(ids[i - 1], ids[i])
  }
  // Traversée des places : liaisons directes entre leurs accès.
  const fixed = new Set()
  const candidates = []
  for (const { outer, holes } of plazas) {
    const edgeRings = [outer, ...holes].map((r) => r.map((id) => xy.get(id)))
    const doors = [...new Set([outer, ...holes].flat())].filter((id) => adjacency.has(id) && uses.get(id) > 1)
    for (let i = 0; i < doors.length; i++) {
      for (let j = i + 1; j < doors.length; j++) {
        const a = xy.get(doors[i])
        const b = xy.get(doors[j])
        const inside = [0.1, 0.25, 0.5, 0.75, 0.9].every((t) => {
          const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
          return inRing(p, edgeRings[0]) && !edgeRings.slice(1).some((h) => inRing(p, h))
        })
        const blocked = () => [...edgeRings, ...obstacles].some((r) => r.some((c, k) => crosses(a, b, c, r[(k + 1) % r.length])))
        if (inside && !blocked()) candidates.push([doors[i], doors[j], dist(a, b)])
      }
    }
  }
  // Ne garder qu'une traversée qui raccourcit nettement le chemin existant.
  for (const [a, b, length] of candidates.sort((p, q) => p[2] - q[2])) {
    if (within(a, b, length * DETOUR)) continue
    link(a, b)
    fixed.add(a).add(b)
  }

  /** Vrai s'il existe déjà un chemin d'au plus `limit` mètres. */
  function within(from, to, limit) {
    const best = new Map([[from, 0]])
    const queue = [from]
    while (queue.length) {
      const current = queue.shift()
      for (const next of adjacency.get(current)) {
        const d = best.get(current) + dist(xy.get(current), xy.get(next))
        if (d > limit || d >= (best.get(next) ?? Infinity)) continue
        if (next === to) return true
        best.set(next, d)
        queue.push(next)
      }
    }
    return false
  }

  // Simplification des chaînes entre carrefours.
  const anchors = new Set([...adjacency.keys()].filter((id) => adjacency.get(id).size !== 2 || fixed.has(id)))
  const seen = new Set()
  const index = new Map()
  const nodes = []
  const edges = new Map()
  const nodeOf = (id) => {
    const [x, y] = rounded([xy.get(id)])[0]
    const key = `${x},${y}`
    if (!index.has(key)) {
      index.set(key, nodes.length)
      nodes.push([x, y])
    }
    return index.get(key)
  }
  const emit = (chain) => {
    const pts = chain.map((id) => xy.get(id))
    const kept = keep(pts, GRAPH_TOLERANCE)
    for (let k = 1; k < kept.length; k++) {
      const a = nodeOf(chain[kept[k - 1]])
      const b = nodeOf(chain[kept[k]])
      if (a === b) continue
      let length = 0
      for (let i = kept[k - 1] + 1; i <= kept[k]; i++) length += dist(pts[i - 1], pts[i])
      // Longueur du tracé complet, arrondie au plus proche pour ne pas cumuler de biais.
      const metres = Math.max(1, Math.round(length))
      const key = a < b ? `${a},${b}` : `${b},${a}`
      if (!edges.has(key) || edges.get(key)[2] > metres) edges.set(key, [a, b, metres])
    }
  }
  const trace = (start, next) => {
    const chain = [start, next]
    seen.add(`${start}>${next}`)
    while (!anchors.has(chain.at(-1)) && chain.at(-1) !== start) {
      const current = chain.at(-1)
      chain.push([...adjacency.get(current)].find((n) => n !== chain.at(-2)))
    }
    seen.add(`${chain.at(-1)}>${chain.at(-2)}`)
    for (let i = 1; i < chain.length; i++) seen.add(`${chain[i - 1]}>${chain[i]}`).add(`${chain[i]}>${chain[i - 1]}`)
    emit(chain)
  }
  for (const start of anchors) for (const next of adjacency.get(start)) if (!seen.has(`${start}>${next}`)) trace(start, next)
  for (const [start, set] of adjacency) for (const next of set) if (!seen.has(`${start}>${next}`)) trace(start, next)

  return largest(nodes, [...edges.values()])
}

function largest(nodes, edges) {
  const parent = nodes.map((_, i) => i)
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (const [a, b] of edges) parent[find(a)] = find(b)
  const size = new Map()
  nodes.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1))
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0]
  console.log(`  composantes : ${size.size}, nœuds écartés : ${nodes.length - size.get(main)}`)
  const index = new Map()
  const kept = []
  nodes.forEach((n, i) => {
    if (find(i) === main) {
      index.set(i, kept.length)
      kept.push(n)
    }
  })
  return { nodes: kept, edges: edges.filter(([a]) => index.has(a)).map(([a, b, m]) => [index.get(a), index.get(b), m]) }
}

const cache = process.argv[2]
if (!cache) {
  console.error('usage : node tools/basemap.mjs <dossier-cache>')
  process.exit(1)
}
mkdirSync(cache, { recursive: true })
const result = {}
for (const [i, park] of PARKS.entries()) {
  if (i > 0) await new Promise((done) => setTimeout(done, 2000))
  console.log(park.slug)
  const { map, boundary } = build(park, await download(park, cache))
  result[park.slug] = map
  console.log(`  eau ${map.water.length}, vert ${map.green.length}, bâtiments ${map.buildings.length}, places ${map.plaza.length}, chemins ${map.paths.length}, rails ${map.rails.length}`)
  console.log(`  graphe : ${map.graph.nodes.length} nœuds, ${map.graph.edges.length} arêtes`)
  console.log(`  limite (geo.ts) : ${JSON.stringify(boundary)}`)
}
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(result))
console.log(`${out} : ${(JSON.stringify(result).length / 1024).toFixed(0)} Ko`)
