import { useApp } from '../app-context'
import { getLang, LANGS, t } from '../i18n'
import { go } from '../nav'
import { Scene, Stars } from '../Scene'
import type { Lang } from '../types'
import { I, Icon, primary, secondary } from '../ui'
import { InstallHelp, installed } from './InstallHelp'

export function LangPicker() {
  const { update } = useApp()
  return (
    <label className="flex min-h-12 items-center gap-2 font-semibold"><Icon d={I.globe} size={20} /><span className="sr-only">{t('Langue')}</span>
      <select value={getLang()} onChange={(e) => update({ lang: e.target.value as Lang })} className="min-h-11 flex-1 bg-transparent">{LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
    </label>
  )
}

export function Welcome() {
  const points: [string, string, string][] = [
    [I.plan, 'Un programme à votre mesure', 'Selon l’âge, la taille et le rythme de chacun.'],
    [I.clock, 'Les attentes, en direct et prévues', 'Pour choisir le bon moment, sans courir.'],
    [I.magic, 'On change tout, sans rien perdre', 'Pluie, fatigue, attraction fermée : la journée s’adapte.'],
  ]
  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white pb-10 lg:max-w-none">
      <header className="on-nuit relative overflow-hidden bg-[linear-gradient(#23256b_40%,#5a4a9e_78%,#b46fb0)] pt-[env(safe-area-inset-top)] text-white">
        <Stars />
        <div className="relative mx-auto max-w-5xl px-5 pt-10 pb-6 lg:pt-16">
          <h1 className="font-conte text-5xl text-or lg:text-7xl">Parkadou</h1>
          <p className="mt-2 max-w-72 text-lg lg:max-w-none lg:text-2xl">{t('La journée au parc, au rythme de vos enfants.')}</p>
        </div>
        <Scene index={2} />
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-5 py-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-16 lg:py-12">
        <ul className="flex flex-col gap-4 lg:gap-7">
          {points.map(([d, a, b]) => <li key={a} className="flex gap-3"><span className="pt-0.5 text-nuit"><Icon d={d} size={26} /></span><span><b className="block text-[1.0625rem]">{t(a)}</b><span className="text-doux">{t(b)}</span></span></li>)}
        </ul>
        <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <button type="button" className={primary} onClick={() => go({ p: 'nouveau' })}>{t('Préparer mon séjour')}</button>
          <button type="button" className={secondary} onClick={() => go({ p: 'calendrier' })}>{t('Quand partir ? Voir l’affluence')}</button>
        </div>
        {!installed() && <details className="rounded-3xl bg-creme px-4 py-1"><summary className="min-h-11 py-2.5 font-semibold">{t('Installer Parkadou')}</summary><div className="pb-3"><InstallHelp /></div></details>}
        <LangPicker />
        <p className="text-sm text-doux">{t('Gratuit, sans compte et sans publicité. Parkadou est indépendant et n’est lié à aucun parc.')}</p>
        </div>
      </main>
    </div>
  )
}
