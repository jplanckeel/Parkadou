import { parseSync } from 'vite'
import { describe, expect, it } from 'vitest'
import catalog from './data/catalog.json'

// Les textes français servent de clés : ce test relit le code pour vérifier
// que chacun a sa traduction, et que rien d'inutile ne traîne.
// Lancer avec `npx vitest run src/locales.test.ts` : les clés manquantes sont listées.
type Node = { type: string; [k: string]: unknown }
const code = import.meta.glob<string>(['./*.{ts,tsx}', './views/*.tsx', '!./*.test.ts', '!./map.ts', '!./template.ts', '!./views/WaitView.tsx'], { query: '?raw', import: 'default', eager: true })
const dicts = import.meta.glob<Record<string, string>>('./locales/*.json', { import: 'default', eager: true })

const ui = new Set<string>()
/** Tables de libellés : traduites plus loin, par t(x.label), t(SERVICE[…])… */
const TABLES = ['GRADE_WORD', 'SERVICE', 'THRILL', 'STEPS']
const strings = (n: unknown, out: string[] = []): string[] => {
  if (Array.isArray(n)) n.forEach((x) => strings(x, out))
  else if (n && typeof n === 'object') {
    const node = n as Node
    if (node.type === 'Literal' && typeof node.value === 'string') out.push(node.value)
    for (const k in node) if (k !== 'key') strings(node[k], out)
  }
  return out
}
const words = (n: unknown) => strings(n).filter((s) => /^[A-ZÀ-Ý][’a-zà-ÿ ]/.test(s)).forEach((s) => ui.add(s))
/** Textes possibles d'un argument : un littéral, ou les deux branches d'une condition. */
function choices(n: Node | undefined) {
  if (n?.type === 'Literal' && typeof n.value === 'string') ui.add(n.value)
  if (n?.type === 'ConditionalExpression') { choices(n.consequent as Node); choices(n.alternate as Node) }
}
function visit(n: unknown) {
  if (Array.isArray(n)) return n.forEach(visit)
  if (!n || typeof n !== 'object') return
  const node = n as Node, name = (x: unknown) => (x as Node | undefined)?.name as string
  if (node.type === 'CallExpression' && name(node.callee) === 't') choices((node.arguments as Node[])[0])
  if (node.type === 'CallExpression' && name(node.callee) === 'tn') (node.arguments as Node[]).slice(1, 3).forEach(choices)
  if (node.type === 'Property' && ['label', 'word'].includes(name(node.key))) words(node.value)
  if (node.type === 'VariableDeclarator' && TABLES.includes(name(node.id))) words(node.init)
  if (node.type === 'TSAsExpression') words(node.expression)
  for (const k in node) visit(node[k])
}
for (const f in code) visit(parseSync(f, code[f]!).program)
for (const own of ['Français', 'English', 'Español', 'Deutsch']) ui.delete(own)

const content = new Set<string>()
for (const i of catalog.items as { summary?: string; cuisine?: string }[]) for (const s of [i.summary, i.cuisine]) if (s) content.add(s)
for (const g of catalog.gems) { content.add(g.name); content.add(g.text) }

const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()

describe.each(['en', 'es', 'de'])('traductions %s', (lang) => {
  it.each([['ui', ui], ['content', content]] as const)('%s : complètes, avec les mêmes variables', (set, keys) => {
    const dict = dicts[`./locales/${set}.${lang}.json`] ?? {}
    expect([...keys].filter((k) => !dict[k]), 'manquantes').toEqual([])
    expect(Object.keys(dict).filter((k) => !keys.has(k)), 'inutiles').toEqual([])
    expect(Object.entries(dict).filter(([k, v]) => holes(k) !== holes(v)).map(([k]) => k), 'variables différentes').toEqual([])
    expect(Object.values(dict).filter((v) => v.includes('—')), 'tirets longs').toEqual([])
  })
})
it('retrouve les textes de l’interface', () => expect(ui.size).toBeGreaterThan(300))
export { content, ui }
