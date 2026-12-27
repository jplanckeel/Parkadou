import { call, send } from './api'
import { getLang } from './i18n'
import type { Alert } from './types'

export type PushState = 'ok' | 'refuse' | 'impossible' | 'erreur'
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const registration = () => Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))])

/** Demande l'autorisation, seulement après un geste de l'utilisateur. */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported()) return 'impossible'
  if ((await Notification.requestPermission()) !== 'granted') return 'refuse'
  const reg = await registration()
  if (!reg) return 'impossible'
  try {
    if (!(await reg.pushManager.getSubscription())) {
      const { key } = await call<{ key: string }>('/push/key')
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
    }
    return 'ok'
  } catch {
    return 'erreur'
  }
}

/** Envoie la liste complète des alertes au serveur, qui remplace l'ancienne. */
export async function syncAlerts(alerts: Alert[]): Promise<boolean> {
  if (!pushSupported()) return false
  const sub = await (await registration())?.pushManager.getSubscription()
  if (!sub) return false
  try {
    await send('PUT', '/push/subscription', { subscription: sub.toJSON(), lang: getLang(), alerts })
    return true
  } catch {
    return false
  }
}
