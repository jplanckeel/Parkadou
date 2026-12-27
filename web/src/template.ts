import type { Day, Kind, Moment, Stop } from './types'

const P = 'disneyland-park'
const A = 'disney-adventure-world'

type Extra = Partial<Omit<Stop, 'id' | 'kind' | 'name' | 'moment'>>

/** Modèle : quatre jours à Disneyland Paris avec un enfant de 2 à 4 ans. */
export function toddlerTemplate(): Day[] {
  let n = 0
  const s = (kind: Kind, moment: Moment, name: string, extra: Extra = {}): Stop => ({ id: `s${++n}`, kind, moment, name, ...extra })
  const nap = (note: string) => s('nap', 'sieste', 'Sieste', { note })
  return [
    {
      id: 'd1', park: P, scene: 0, stops: [
        s('other', 'matin', 'Arrivée', { note: 'Bagages à l’hôtel, puis entrée au parc' }),
        s('meal', 'midi', 'Hakuna Matata', { park: P, match: 'hakuna', note: 'Service rapide, à Adventureland' }),
        nap('En poussette, à Adventureland'),
        s('ride', 'aprem', 'Thunder Mesa Riverboat', { park: P, match: 'riverboat', note: 'Croisière tranquille' }),
        s('ride', 'aprem', 'Disneyland Railroad', { park: P, match: 'frontierland depot', note: 'De Frontierland jusqu’à la sortie' }),
        s('ride', 'aprem', 'Passage enchanté d’Aladdin', { park: P, match: 'passage enchante', indoor: true, bonus: true, note: 'À pied, à l’abri' }),
        s('meal', 'soir', 'Dîner à l’hôtel', { note: 'Puis coucher tôt' }),
      ],
    },
    {
      id: 'd2', park: A, scene: 1, stops: [
        s('ride', 'matin', 'Frozen Ever After', { park: A, match: 'frozen ever after', indoor: true, note: 'En premier, dès l’ouverture. Une descente et des passages sombres' }),
        s('ride', 'matin', 'Spirale de Raiponce', { park: A, match: 'tangled spin', note: 'Attraction voisine' }),
        s('show', 'matin', 'Rencontre Anna et Elsa', { park: A, indoor: true, bonus: true, note: 'File virtuelle dans l’appli du parc' }),
        s('meal', 'midi', 'PYM Kitchen', { park: A, match: 'pym', note: 'Buffet, en revenant vers la sortie' }),
        nap('À l’hôtel'),
        s('show', 'aprem', 'Minnie’s Dream Factory', { park: A, match: 'dream factory', indoor: true, bonus: true, note: 'Spectacle en salle' }),
        s('show', 'aprem', 'Parade Disney Stars', { park: P, match: 'stars on parade', note: 'Au Parc Disneyland' }),
        s('meal', 'soir', 'Walt’s', { park: P, match: 'walt s', note: 'Sur Main Street. Ou Plaza Gardens, s’il a rouvert' }),
      ],
    },
    {
      id: 'd3', park: P, scene: 2, stops: [
        s('ride', 'matin', 'Peter Pan’s Flight', { park: P, match: 'peter pan', indoor: true, note: 'En premier, dès l’ouverture' }),
        s('ride', 'matin', 'Dumbo', { park: P, match: 'dumbo', note: 'Juste après Peter Pan' }),
        s('ride', 'matin', 'Carrousel de Lancelot', { park: P, match: 'lancelot', note: 'À deux pas' }),
        s('ride', 'matin', 'Tasses du Chapelier', { park: P, match: 'tea cups', bonus: true }),
        s('meal', 'midi', 'Pizzeria Bella Notte', { park: P, match: 'bella notte', note: 'Service rapide. Arrivez avant midi' }),
        nap('À l’hôtel'),
        s('show', 'aprem', 'Rencontre avec Mickey', { park: P, match: 'meet mickey', indoor: true, note: 'File virtuelle dans l’appli du parc' }),
        s('ride', 'aprem', 'Labyrinthe d’Alice', { park: P, match: 'curious labyrinth', bonus: true, note: 'Pour se dégourdir les jambes' }),
        s('meal', 'soir', 'Agrabah Café', { park: P, match: 'agrabah cafe', note: 'Buffet, à Adventureland' }),
      ],
    },
    {
      id: 'd4', park: A, scene: 3, stops: [
        s('ride', 'matin', 'Slinky Dog', { park: A, match: 'slinky', note: 'En premier, dès l’ouverture' }),
        s('ride', 'matin', 'Ratatouille', { park: A, match: 'ratatouille', indoor: true, note: 'Dans le noir' }),
        s('ride', 'matin', 'Cars Quatre Roues Rallye', { park: A, match: 'quatre roues', bonus: true }),
        s('ride', 'matin', 'Tapis volants', { park: A, match: 'tapis volants', bonus: true }),
        s('meal', 'midi', 'Bistrot Chez Rémy', { park: A, match: 'chez remy', note: 'À côté de Ratatouille' }),
        nap('À l’hôtel'),
        s('ride', 'aprem', 'it’s a small world', { park: P, match: 'small world', indoor: true, note: 'Au calme et assis' }),
        s('ride', 'aprem', 'Casey Junior', { park: P, match: 'casey', bonus: true, note: 'Petit train' }),
        s('ride', 'aprem', 'Pays des Contes de Fées', { park: P, match: 'contes de fees', bonus: true, note: 'Balade en bateau' }),
        s('meal', 'soir', 'Captain Jack’s', { park: P, match: 'captain jack', note: 'À Adventureland. Ou Silver Spur' }),
      ],
    },
  ]
}
