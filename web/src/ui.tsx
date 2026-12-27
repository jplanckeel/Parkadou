import { useEffect, useRef, type ReactNode } from 'react'
import { t } from './i18n'
import { level } from './plan'
import type { Grade } from './types'

const LEVEL = { calme: 'bg-calme text-encre', moyen: 'bg-moyen text-encre', long: 'bg-long text-white' }
export const FILL = { calme: 'bg-calme', moyen: 'bg-moyen', long: 'bg-long' }

/** Minutes d'attente. `guess` : prévision, à ne pas confondre avec un relevé. */
export function Wait({ minutes, closed, guess }: { minutes?: number; closed?: boolean; guess?: boolean }) {
  if (closed) return <span className="shrink-0 rounded-full bg-trait px-3 py-1 text-sm font-semibold">{t('Fermée')}</span>
  if (minutes === undefined) return null
  return (
    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-extrabold whitespace-nowrap ${LEVEL[level(minutes)]}`}>
      {guess && <span aria-hidden="true">≈ </span>}{guess && <span className="sr-only">{t('Prévision')} </span>}{t('{n} min', { n: minutes })}
    </span>
  )
}

export const GRADE_WORD: Record<Grade, string> = { A: 'Très calme', B: 'Calme', C: 'Modérée', D: 'Animée', E: 'Chargée', F: 'Très chargée' }
export const GRADE_FILL: Record<Grade, string> = { A: 'bg-calme', B: 'bg-calme', C: 'bg-creme', D: 'bg-moyen', E: 'bg-long text-white', F: 'bg-prune text-white' }
export function GradeBadge({ grade }: { grade: Grade }) {
  return <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-extrabold ${GRADE_FILL[grade]}`}>{grade}<span className="font-semibold"> {t(GRADE_WORD[grade])}</span></span>
}

export function Icon({ d, size = 22, fill }: { d: string; size?: number; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={d} />
    </svg>
  )
}
export const I = {
  plan: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4', explore: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  map: 'M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11zM12 8v4', trip: 'M4 8h16v11H4zM9 8V5h6v3',
  next: 'M9 5l7 7-7 7', back: 'M15 5l-7 7 7 7', cross: 'M5 5l14 14M19 5L5 19', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M4 12l6 6L20 6',
  heart: 'M12 20S4 15 4 9a4.200 4.200 0 018-1.800A4.200 4.200 0 0120 9c0 6-8 11-8 11z', bell: 'M6 17V11a6 6 0 0112 0v6l2 1H4zM10 21h4',
  walk: 'M13 5v.01M9 21l3-6-2-3 2-4 3 3h3M10 12l-3 1M12 15l3 2 1 4', up: 'M12 19V5M5 12l7-7 7 7', down: 'M12 5v14M5 12l7 7 7-7',
  here: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 100 10 5 5 0 000-10z', share: 'M12 15V4M8 7l4-4 4 4M5 12v8h14v-8',
  family: 'M8 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-4 2-6 5-6s5 2 5 6M17 13a2 2 0 100-4 2 2 0 000 4zM15 20c0-3 1-4 2.500-4s3.500 1 3.500 4',
  meal: 'M7 3v7a2 2 0 002 0V3M8 11v10M17 3c-2 2-3 5-3 8h3zM17 11v10', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l4 2', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', magic: 'M5 19L15 9M18 3v4M16 5h4M8 4v2M7 5h2M19 13v2M18 14h2',
}

const STAR = 'M12 2.500l2.900 6.100 6.700.9-4.900 4.600 1.200 6.600L12 17.500l-5.900 3.200 1.200-6.600L2.400 9.500l6.700-.9z'
export function StarButton({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} aria-label={label} onClick={onClick} disabled={disabled} className="grid size-11 shrink-0 place-items-center">
      <svg width="34" height="34" viewBox="0 0 24 24" className={`stroke-nuit transition-transform duration-300 ${on ? 'rotate-[72deg] scale-110 fill-or' : 'fill-white'}`} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d={STAR} /></svg>
    </button>
  )
}
export function Rating({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div role="group" aria-label={t('Notre note')} className="-ml-1.5 flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-pressed={value === n} aria-label={t('{n} sur 5', { n })} onClick={() => onChange(value === n ? 0 : n)} className="grid size-11 place-items-center">
          <svg width="28" height="28" viewBox="0 0 24 24" className={`stroke-nuit ${n <= value ? 'fill-or' : 'fill-white'}`} strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d={STAR} /></svg>
        </button>
      ))}
    </div>
  )
}

/** Ce qui est choisi : le doré, plus un contour qui reste lisible en plein soleil. */
export const chosen = 'bg-or ring-2 ring-inset ring-nuit'
const press = 'transition-[filter,transform] duration-150 active:scale-[.98] active:brightness-95 disabled:opacity-40'
export const big = `min-h-12 w-full rounded-2xl px-4 font-extrabold ${press}`
export const primary = `${big} bg-rose text-prune`
export const secondary = `${big} bg-lilas text-encre`
export const golden = `${big} bg-or text-encre`
export const small = `min-h-11 shrink-0 rounded-2xl px-4 text-sm font-semibold ${press}`
export const field = 'h-12 w-full min-w-0 rounded-2xl border-2 border-nuit bg-white px-3 font-semibold'
export const h2 = 'font-conte text-2xl'

/** Choix exclusif, sur une ligne. */
export function Choice<T extends string>({ label, value, options, onChange, hide }: { label: string; value: T; options: { id: T; label: string; note?: string }[]; onChange: (v: T) => void; hide?: boolean }) {
  const noted = options.some((o) => o.note)
  return (
    <fieldset className="min-w-0">
      <legend className={hide ? 'sr-only' : 'mb-1.5 font-semibold'}>{label}</legend>
      <div className={noted ? 'flex flex-col gap-2' : 'grid auto-cols-fr grid-flow-col gap-2'}>
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}
            className={`min-h-12 rounded-2xl px-3 font-semibold ${press} ${noted ? 'py-2.5 text-left' : 'text-[0.9375rem] leading-tight'} ${o.id === value ? chosen : 'bg-lilas'}`}>
            {o.label}{o.note && <span className="block text-sm font-normal">{o.note}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
export function Chip({ on, onClick, children, label }: { on?: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return <button type="button" aria-pressed={!!on} aria-label={label} onClick={onClick} className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-semibold whitespace-nowrap ${press} ${on ? chosen : 'bg-lilas'}`}>{children}</button>
}
/** Rangée qui défile de côté, sans déborder de la page. */
export const Scroller = ({ children, label }: { children: ReactNode; label: string }) => (
  <div role="group" aria-label={label} className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">{children}</div>
)
export function Toggle({ on, onChange, label, note }: { on: boolean; onChange: (v: boolean) => void; label: string; note?: string }) {
  return (
    <label className="flex min-h-14 items-center gap-3 py-1.5">
      <span className="flex-1"><b className="font-semibold">{label}</b>{note && <span className="block text-sm text-doux">{note}</span>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-8 w-14 shrink-0 rounded-full border-2 border-nuit bg-white transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-6 before:rounded-full before:bg-nuit before:transition-transform peer-checked:bg-or peer-checked:before:translate-x-6 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-long" />
    </label>
  )
}
export function Stepper({ label, value, unit, min, max, step = 1, onChange }: { label: string; value: number; unit: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const b = `grid size-12 shrink-0 place-items-center rounded-2xl bg-lilas ${press}`
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3">
      <span className="flex-1 font-semibold">{label}</span>
      <button type="button" className={b} disabled={value <= min} aria-label={t('Moins')} onClick={() => onChange(Math.max(min, value - step))}><Icon d={I.minus} /></button>
      <output className="w-20 text-center text-lg font-extrabold tabular-nums" aria-live="polite">{value} {unit}</output>
      <button type="button" className={b} disabled={value >= max} aria-label={t('Plus')} onClick={() => onChange(Math.min(max, value + step))}><Icon d={I.plus} /></button>
    </div>
  )
}
/** Ligne qui ouvre une page. */
export function Row({ icon, title, note, onClick, end }: { icon?: string; title: string; note?: ReactNode; onClick: () => void; end?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`flex min-h-16 w-full items-center gap-3 border-b border-trait py-2.5 text-left ${press}`}>
      {icon && <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-lilas text-nuit"><Icon d={icon} size={20} /></span>}
      <span className="min-w-0 flex-1"><b className="block font-semibold">{title}</b>{note && <span className="block text-sm text-doux">{note}</span>}</span>
      {end}<Icon d={I.next} size={18} />
    </button>
  )
}
export const Notice = ({ children, role = 'status' }: { children: ReactNode; role?: 'status' | 'alert' }) => <p role={role} className="rounded-2xl bg-creme px-4 py-3 text-sm">{children}</p>

/** Barres par heure : le chiffre est toujours écrit, la couleur confirme. */
export function Bars({ bars, now, caption }: { bars: { h: number; w: number; ghost?: boolean }[]; now?: number; caption: string }) {
  const max = Math.max(...bars.map((b) => b.w), 30)
  return (
    <figure>
      <div className="flex items-end gap-[3px] text-xs tabular-nums">
        {bars.map((b) => (
          <div key={b.h} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
            <span className="font-semibold">{b.w}</span>
            <span className={`w-full rounded-t-md ${FILL[level(b.w)]} ${b.ghost ? 'opacity-55' : ''}`} style={{ height: Math.max(5, (b.w / max) * 72) }} />
            <span className={`w-full rounded-full text-center ${b.h === now ? 'bg-nuit font-extrabold text-white' : 'text-doux'}`}>{b.h}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-1.5 text-sm text-doux">{caption}</figcaption>
    </figure>
  )
}

/** Panneau qui monte du bas de l'écran. Échap, retour et un appui à côté le ferment. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current, opener = document.activeElement as HTMLElement | null
    if (d && !d.open) d.showModal()
    document.documentElement.style.overflow = 'hidden'
    return () => {
      d?.close(); document.documentElement.style.overflow = ''
      // On revient là d'où l'on venait, ou au titre si la ligne a disparu.
      const back = opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>('h1')
      if (!document.querySelector('dialog[open]')) back?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="sheet m-0 mx-auto mt-auto max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white p-0 text-encre backdrop:bg-nuit/60 open:flex lg:mt-0 lg:mr-0 lg:h-dvh lg:max-h-none lg:max-w-[480px] lg:rounded-none lg:rounded-l-3xl lg:pt-2">
      <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-1">
        <h2 className="font-conte text-2xl leading-tight">{title}</h2>
        <button type="button" aria-label={t('Fermer')} onClick={onClose} className="-mr-2 grid size-11 shrink-0 place-items-center"><Icon d={I.cross} /></button>
      </div>
      <div className={`flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 ${footer ? 'pb-4' : 'pb-[max(24px,env(safe-area-inset-bottom))]'}`}>{children}</div>
      {footer && <div className="shrink-0 border-t border-trait bg-white px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</div>}
    </dialog>
  )
}
/** Page entière ouverte depuis une rubrique. `wide` : elle a de quoi remplir un grand écran. */
export function Page({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => { window.scrollTo(0, 0); head.current?.focus({ preventScroll: true }) }, [title])
  const width = wide ? 'lg:max-w-5xl' : 'lg:max-w-2xl'
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col bg-white lg:max-w-none print:hidden">
      <header className="sticky top-0 z-10 bg-nuit pt-[max(6px,env(safe-area-inset-top))] pb-1.5 text-white">
        <div className={`mx-auto flex items-center gap-1 px-2 lg:py-2 ${width}`}>
          <button type="button" aria-label={t('Retour')} onClick={onClose} className="grid size-12 place-items-center"><Icon d={I.back} size={24} /></button>
          <h1 ref={head} tabIndex={-1} className="font-conte text-2xl outline-none">{title}</h1>
        </div>
      </header>
      <main className={`mx-auto flex w-full flex-1 flex-col gap-6 px-5 pt-5 pb-10 lg:pt-8 ${width}`}>{children}</main>
      {footer && <div className="sticky bottom-0 z-10 border-t border-trait bg-white"><div className={`mx-auto px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] lg:flex lg:justify-end lg:[&>button]:max-w-xs ${width}`}>{footer}</div></div>}
    </div>
  )
}

/** Temps du ciel, d'après le code météo de l'OMM. */
export function sky(code: number): { word: string; d: string } {
  if (code <= 1) return { word: 'Soleil', d: 'M12 7a5 5 0 100 10 5 5 0 000-10zM12 1.500v2M12 20.500v2M1.500 12h2M20.500 12h2M4.600 4.600L6 6M18 18l1.400 1.400M4.600 19.400L6 18M18 6l1.400-1.400' }
  if (code <= 3) return { word: 'Nuages', d: 'M7 18a4 4 0 010-8 5.500 5.500 0 0110.500 1A3.500 3.500 0 0117.500 18z' }
  if (code <= 48) return { word: 'Brouillard', d: 'M4 9h16M6 13h12M4 17h16' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { word: 'Neige', d: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9' }
  if (code >= 95) return { word: 'Orage', d: 'M7 14a4 4 0 010-8 5.500 5.500 0 0110.500 1A3.500 3.500 0 0117.500 14M13 12l-3 5h4l-3 5' }
  return { word: 'Pluie', d: 'M7 14a4 4 0 010-8 5.500 5.500 0 0110.500 1A3.500 3.500 0 0117.500 14zM8 18l-1 3M13 18l-1 3M18 18l-1 3' }
}
