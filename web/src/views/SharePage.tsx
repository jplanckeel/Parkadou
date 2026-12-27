import { useEffect, useState } from 'react'
import { useApp } from '../app-context'
import { longDay, t, tn } from '../i18n'
import { close, goTab } from '../nav'
import { HttpError } from '../api'
import { isActivity, parseDate, planned } from '../plan'
import { createShare, deleteShare, goodShare, readShare, shareLink, stamp, type Remote } from '../share'
import { newId } from '../storage'
import { I, Icon, Notice, Page, primary, secondary } from '../ui'

export function SharePage() {
  const { trip, change, inform, readOnly } = useApp()
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const s = trip!.share
  const send = async (url: string) => {
    try {
      if (navigator.share) await navigator.share({ title: 'Parkadou', url })
      else { await navigator.clipboard.writeText(url); inform(t('Lien copié')) }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') inform(t('Copie impossible. Sélectionnez le lien à la main.'))
    }
  }
  const create = async () => {
    setBusy(true)
    try { const s = await createShare(trip!); change({ ...trip!, share: { ...s, own: true, sent: stamp(trip!) } }) } catch { inform(t('Partage impossible pour l’instant. Réessayez avec du réseau.')) }
    setBusy(false)
  }
  const stop = async () => {
    if (!sure) return setSure(true)
    try { await deleteShare(s!.id, s!.token!) } catch (e) { if (!(e instanceof HttpError && e.status === 404)) return inform(t('Impossible pour l’instant. Réessayez avec du réseau.')) }
    change({ ...trip!, share: undefined }); setSure(false)
  }
  const link = (title: string, note: string, url: string, style: string) => (
    <section className="flex flex-col gap-2">
      <h2 className="font-extrabold">{title}</h2><p className="text-doux">{note}</p>
      <input readOnly value={url} aria-label={title} onFocus={(e) => e.target.select()} className="h-11 w-full rounded-2xl bg-brume px-3 text-sm" />
      <button type="button" className={`${style} flex items-center justify-center gap-2`} onClick={() => void send(url)}><Icon d={I.share} />{t('Envoyer ce lien')}</button>
    </section>
  )
  return (
    <Page title={t('Partager le séjour')} onClose={() => close('p')}>
      {readOnly ? <Notice>{t('Vous suivez le séjour de quelqu’un d’autre. Demandez-lui un lien pour le modifier.')}</Notice> : !s ? (
        <>
          <p>{t('Grands-parents, amis, autre téléphone : tout le monde voit le même programme, toujours à jour.')}</p>
          <p className="text-sm text-doux">{t('Le programme est alors enregistré sur le serveur de Parkadou. Les prénoms, âges et tailles des enfants ne sont jamais envoyés, mais vos notes d’étapes le sont.')}</p>
          <button type="button" className={primary} disabled={busy} onClick={() => void create()}>{busy ? t('Un instant…') : t('Créer un lien')}</button>
        </>
      ) : (
        <>
          {link(t('Pour suivre'), t('On voit le programme, sans pouvoir le changer.'), shareLink(s.id), primary)}
          {link(t('Pour modifier à plusieurs'), t('Ce lien permet de tout changer. Ne le donnez qu’à vos proches.'), shareLink(s.id, s.token), secondary)}
          {s.own && <button type="button" className="min-h-11 font-semibold underline" onClick={() => void stop()}>{sure ? t('Toucher encore pour arrêter le partage') : t('Arrêter le partage')}</button>}
        </>
      )}
    </Page>
  )
}

export function ReceivedPage({ id, token }: { id: string; token?: string }) {
  const { root, addTrip, update } = useApp()
  const [r, setR] = useState<Remote | 'absent' | 'reseau' | null>(null)
  useEffect(() => { readShare(id).then((x) => setR(goodShare(x.trip) ? x : 'absent'), (e) => setR(e instanceof HttpError ? 'absent' : 'reseau')) }, [id])
  const known = root.trips.find((x) => x.share?.id === id)
  const follow = () => {
    if (known && (known.share!.token || !token)) update({ current: known.id! })
    else if (r && typeof r === 'object') addTrip({ v: 1, start: r.trip.start, days: r.trip.days, title: r.trip.title, family: known?.family, id: known?.id ?? newId(), share: { id, rev: r.rev, sent: stamp(r.trip), ...(token ? { token } : {}) } })
    goTab('plan')
  }
  return (
    <Page title={t('Un séjour pour vous')} onClose={() => goTab('plan')} footer={r && typeof r === 'object' ? <button type="button" className={primary} onClick={follow}>{known ? t('Ouvrir le séjour') : token ? t('Rejoindre ce séjour') : t('Suivre ce séjour')}</button> : undefined}>
      {!r ? <p>{t('Chargement…')}</p> : r === 'absent' ? <Notice>{t('Ce séjour n’est plus partagé.')}</Notice> : r === 'reseau' ? <Notice>{t('Pas de réseau. Rouvrez ce lien un peu plus tard.')}</Notice> : (
        <>
          <p>{token ? t('Vous pourrez le modifier ensemble. Chacun voit les changements des autres.') : t('Vous verrez le programme se mettre à jour, sans pouvoir le changer.')}</p>
          {r.trip.title && <h2 className="font-conte text-2xl">{r.trip.title}</h2>}
          <ul>{r.trip.days.map((d, n) => { const x = parseDate(r.trip.start); return <li key={d.id} className="border-b border-trait py-3"><b className="block">{longDay(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n))}</b><span className="text-sm text-doux">{tn(planned(d).filter(isActivity).length, '{n} activité', '{n} activités')}</span></li> })}</ul>
        </>
      )}
    </Page>
  )
}
