import { useApp } from '../app-context'
import { t } from '../i18n'
import { close, go, goTab } from '../nav'
import { Page, secondary } from '../ui'
import { alertText } from './ItemSheet'

export function AlertsPage() {
  const { root, update } = useApp()
  return (
    <Page title={t('Nos alertes')} onClose={() => close('p')}>
      <p>{t('Attente qui baisse, réouverture, spectacle qui approche : Parkadou vous écrit, même fermé. Une alerte vaut pour la journée.')}</p>
      {root.alerts.length ? (
        <ul>{root.alerts.map((a) => (
          <li key={a.id} className="flex min-h-16 items-center gap-2 border-b border-trait">
            <button type="button" className="min-h-14 min-w-0 flex-1 text-left" onClick={() => go({ f: a.entity })}><b className="block">{a.name}</b><span className="text-sm text-doux">{alertText(a)}</span></button>
            <button type="button" className="min-h-11 px-2 font-semibold underline" aria-label={t('Retirer {name}', { name: a.name })} onClick={() => update({ alerts: root.alerts.filter((x) => x.id !== a.id) })}>{t('Retirer')}</button>
          </li>
        ))}</ul>
      ) : <p className="rounded-3xl bg-brume p-5">{t('Aucune alerte. Ouvrez la fiche d’une attraction ou d’un spectacle pour en créer une.')}</p>}
      <button type="button" className={secondary} onClick={() => goTab('explore')}>{t('Choisir un lieu')}</button>
    </Page>
  )
}
