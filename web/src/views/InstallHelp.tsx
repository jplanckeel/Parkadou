import { t } from '../i18n'

export const installed = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export function InstallHelp() {
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return <p>{ios
    ? t('Touchez Partager, puis « Sur l’écran d’accueil ». Ouvrez ensuite Parkadou depuis son icône : un séjour créé dans Safari n’y serait pas repris.')
    : t('Ouvrez le menu du navigateur, puis « Installer l’application ». Votre programme restera lisible sans réseau.')}</p>
}
