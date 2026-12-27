# Parkadou

Préparer et vivre une journée dans un parc d'attractions avec de jeunes enfants.

Deux briques :

- un **serveur** (Go, sans dépendance) qui relève les temps d'attente toutes les
  5 minutes, prévoit l'affluence, envoie les alertes et garde les séjours partagés ;
- un **site** (`web/`, React) pour téléphone et ordinateur, installable et utilisable sans réseau :
  programme sur mesure, attentes, carte, calendrier d'affluence, partage, impression.
  En français, anglais, espagnol et allemand.

Projet indépendant, sans lien avec les parcs cités.

## Lancer

```sh
docker compose up -d --build
curl localhost:8080/healthz
```

Le site et l'API sont alors sur <http://localhost:8080>.

En développement, avec Go 1.25, Node et [Task](https://taskfile.dev) :

```sh
task dev    # API sur :8080, site sur :5173
task prod   # site compilé, servi avec l'API sur :8080 (alertes et mode hors ligne actifs)
```

Le collecteur seul :

```sh
go run ./cmd/parkadou once    # un seul relevé, pour vérifier
go run ./cmd/parkadou serve   # en continu
```

| Variable | Défaut | Rôle |
|---|---|---|
| `PARKADOU_DATA` | `data` (`/data` dans Docker) | Dossier des données |
| `PARKADOU_INTERVAL` | `5m` | Rythme des relevés, 1 minute au moins |
| `PARKADOU_ADDR` | `:8080` | Adresse de l'API |
| `PARKADOU_WEB` | aucun (`/web` dans Docker) | Dossier du site compilé à servir |
| `PARKADOU_CONTACT` | aucun | Adresse `mailto:` ou `https://` transmise aux services de notification ; exigée par Apple |
| `PARKADOU_TRUST_PROXY` | `0` | `1` derrière un proxy : lit l'adresse du visiteur dans `X-Forwarded-For` |
| `THEMEPARKS_URL`, `OPENMETEO_URL` | API officielles | Utiles pour les essais |

En ligne, le site doit être servi en **HTTPS** : sans lui, ni installation, ni
alertes, ni position sur la carte. Derrière un proxy, activez `PARKADOU_TRUST_PROXY` :
sinon tous les visiteurs partagent la même limite de requêtes.

Surveillez `/healthz` : il passe en erreur 503 si un parc n'a plus de relevé
depuis trois intervalles.

## API

| Adresse | Contenu |
|---|---|
| `GET /api/v1/parks` | Parcs suivis |
| `GET /api/v1/parks/{parc}/live` | Dernier relevé |
| `GET /api/v1/parks/{parc}/places` | Lieux et positions |
| `GET /api/v1/parks/{parc}/hours` | Horaires du parc |
| `GET /api/v1/parks/{parc}/history?entity=ID&date=AAAA-MM-JJ` | Courbe d'une journée |
| `GET /api/v1/parks/{parc}/forecast?date=AAAA-MM-JJ` | Attentes prévues heure par heure |
| `GET /api/v1/parks/{parc}/stats?entity=ID` | Habitudes d'une attraction |
| `GET /api/v1/calendar?from=AAAA-MM-JJ&days=N` | Affluence de A à F, vacances, horaires |
| `GET /api/v1/weather?from=AAAA-MM-JJ&days=N` | Météo, ou moyenne de saison |
| `POST /api/v1/shares`, `GET` `PUT` `DELETE /api/v1/shares/{id}` | Séjours partagés (jeton `Bearer` pour modifier) |
| `GET /api/v1/push/key`, `PUT` `DELETE /api/v1/push/subscription` | Alertes |
| `GET /api/v1/ratings`, `PUT /api/v1/ratings/{entity}` | Notes |

Une attente absente (`wait` manquant ou `null`) n'est pas une attente de 0.

## Données

Un fichier par parc et par jour, `live/<parc>/<jour>.ndjson`, une ligne par
relevé. **Sauvegardez ce dossier : l'historique ne se rattrape pas.**
`shares/`, `push/` et `ratings/` contiennent les séjours partagés, les
abonnements aux alertes et les notes. Perdre `push/vapid.json` rend muettes
toutes les alertes déjà créées.

Au début, les prévisions s'appuient sur des **estimations écrites à la main**
(`internal/forecast/priors.json`). Elles laissent la place aux relevés au fil des jours.

Pour passer à PostgreSQL :

```sh
go run ./cmd/parkadou export > attentes.csv
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -c "\copy wait_times FROM 'attentes.csv' CSV HEADER"
```

## Ajouter un parc

Côté serveur, tout se passe dans `internal/parks/parks.json`. Le Parc Astérix y est déjà, avec
`"enabled": false`. Pour une autre source de données, écrivez une implémentation
de `source.Source`.

Côté site, il faut aussi son catalogue (`web/src/data/catalog.json` : tailles
minimum, durées, résumés), sa carte (`node tools/basemap.mjs`) et son entrée
(`GATE` dans `web/src/engine.ts`).

## Tests

```sh
task test
```

## Sources

Attentes et horaires : [ThemeParks.wiki](https://themeparks.wiki). Météo :
[Open-Meteo](https://open-meteo.com). Carte : © les contributeurs
d'[OpenStreetMap](https://www.openstreetmap.org/copyright). Vérifiez leurs
conditions avant tout usage commercial.
