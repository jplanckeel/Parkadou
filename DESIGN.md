---
name: Parkadou
description: Le programme du parc au rythme des enfants.
colors:
  nuit: "#23256b"
  or: "#ffd25e"
  rose: "#f58ab0"
  prune: "#3a0820"
  encre: "#1f1f4f"
  doux: "#5a5a85"
  blanc: "#ffffff"
  brume: "#f4f2fd"
  lilas: "#e9e6fb"
  trait: "#dedcf0"
  creme: "#fff2c9"
  calme: "#bfe3c6"
  moyen: "#ffc27a"
  long: "#c2406e"
  ciel-crepuscule: "#5a4a9e"
  ciel-horizon: "#b46fb0"
typography:
  display:
    fontFamily: "Berkshire Swash, Georgia, serif"
    fontSize: "48px"
    fontWeight: 400
    lineHeight: 1
  headline:
    fontFamily: "Berkshire Swash, Georgia, serif"
    fontSize: "27px"
    fontWeight: 400
    lineHeight: 1.25
  section:
    fontFamily: "Berkshire Swash, Georgia, serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.33
  title:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 800
    lineHeight: 1.5
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  note:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  md: "16px"
  lg: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  gutter: "20px"
components:
  button-primary:
    backgroundColor: "{colors.rose}"
    textColor: "{colors.prune}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "48px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.lilas}"
    textColor: "{colors.encre}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "48px"
    width: "100%"
  day-tab:
    backgroundColor: "{colors.lilas}"
    textColor: "{colors.encre}"
    rounded: "{rounded.md}"
    height: "48px"
  day-tab-selected:
    backgroundColor: "{colors.or}"
    textColor: "{colors.encre}"
    rounded: "{rounded.md}"
    height: "48px"
  park-switch:
    textColor: "{colors.encre}"
    rounded: "{rounded.md}"
    height: "48px"
  park-switch-selected:
    backgroundColor: "{colors.nuit}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.md}"
    height: "48px"
  wait-calme:
    backgroundColor: "{colors.calme}"
    textColor: "{colors.encre}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
  wait-moyen:
    backgroundColor: "{colors.moyen}"
    textColor: "{colors.encre}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
  wait-long:
    backgroundColor: "{colors.long}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
  wait-closed:
    backgroundColor: "{colors.trait}"
    textColor: "{colors.encre}"
    rounded: "{rounded.full}"
    padding: "4px 12px"
  input:
    backgroundColor: "{colors.blanc}"
    textColor: "{colors.encre}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "48px"
  notice:
    backgroundColor: "{colors.creme}"
    textColor: "{colors.encre}"
    typography: "{typography.note}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  panel-bonus:
    backgroundColor: "{colors.brume}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Parkadou

## 1. Overview

**Creative North Star: "Le livre du soir"**

Parkadou s'ouvre comme un livre qu'on lit avant de dormir. En haut, une couverture illustrée : un ciel de nuit, quelques étoiles dorées, une scène qui change chaque jour. Dessous, des pages blanches et aérées, où l'on trouve tout de suite ce qu'on cherche. La couverture donne le ton, la page donne la réponse.

Le téléphone est lu debout, en plein soleil, d'une seule main. C'est ce qui impose un thème clair, des textes foncés et de grandes surfaces à toucher. La nuit reste sur la couverture : elle ne descend jamais sous les informations.

Les éléments sont en papier découpé : des formes franches, très arrondies, posées à plat. Ni relief, ni reflet. Le système refuse la densité de l'appli officielle d'un parc, la froideur du tableau de bord, l'agitation du jeu pour enfants criard et l'anonymat de l'appli générique.

**Key Characteristics:**
- Une couverture illustrée par écran, puis une page blanche.
- Sur téléphone et tablette, une seule colonne, 672 px au plus, avec 20 px de marge de chaque côté. À partir de 64rem (1024 px), deux colonnes quand le contenu s'y prête.
- Des aplats francs et des coins très arrondis (16 et 24 px), sans ombre.
- Une écriture de conte pour les grands titres, une linéale ronde pour tout le reste.
- Une navigation fixe : en bas, à portée de pouce, sur téléphone ; à gauche, comme la reliure du livre, sur grand écran.

## 2. Colors

Une nuit bleu violet éclairée par une étoile dorée, avec des papiers pâles pour distinguer les moments de la journée.

### Primary
- **Nuit de conte** (nuit) : la couverture, le parc sélectionné, les contours des champs et des étoiles, le trajet sur la carte, le fond des messages.
- **Étoile dorée** (or) : ce qui est choisi ou gagné. Jour et rubrique en cours, étape prévue, étoile obtenue, nom Parkadou sur la nuit.

### Secondary
- **Rose bonbon** (rose), toujours écrit en **Prune profonde** (prune) : l'action principale, et le repère choisi sur la carte.

### Tertiary
- **Vert tilleul** (calme) : moins de 20 minutes d'attente.
- **Abricot** (moyen) : de 20 à 44 minutes.
- **Framboise** (long) : 45 minutes et plus. Sert aussi au contour de focus clavier.
- **Crépuscule** (ciel-crepuscule) et **Horizon mauve** (ciel-horizon) : uniquement dans le dégradé du ciel de la couverture.

### Neutral
- **Encre du soir** (encre) : le texte courant.
- **Encre passée** (doux) : notes, légendes, titres de moments. C'est le texte le plus clair autorisé.
- **Page blanche** (blanc) : le fond de tous les contenus.
- **Brume** (brume) : la réserve « En bonus » et le fond de carte.
- **Papier lilas** (lilas) : boutons secondaires, choix non sélectionnés, sieste.
- **Papier crème** (creme) : repas, conseils et avertissements.
- **Pli de page** (trait) : filets de séparation, attraction fermée.

### Named Rules

**The Page Blanche Rule.** Le décor de nuit reste dans l'en-tête. Aucun contenu utile n'est posé sur un ciel, une scène ou un dégradé, hormis le titre et le résumé de la couverture.

**The Étoile Rule.** Le doré veut dire « choisi » ou « gagné ». Il est interdit comme simple décoration en dehors de la couverture.

**The Chiffre d'abord Rule.** Une couleur d'attente est toujours accompagnée de ses minutes ou d'un mot (« Fermée »). La couleur confirme, elle n'informe jamais seule.

**The Encre foncée Rule.** Les textes en rose, doré, vert tilleul ou abricot sur fond clair sont interdits : ces couleurs sont des fonds. Le texte est en encre, ou en encre passée pour les notes.

## 3. Typography

**Display Font:** Berkshire Swash (with Georgia, serif)
**Body Font:** Figtree (with system-ui, sans-serif)

**Character:** Berkshire Swash apporte la voix du conteur, avec ses pleins et ses boucles. Figtree, ronde et nette, dit le reste sans se faire remarquer.

### Hierarchy
- **Display** (400, 48px, 1): le nom Parkadou sur l'écran d'accueil.
- **Headline** (400, 27px, 1.25): le titre de la couverture, la date du jour ou « Notre séjour ».
- **Section** (400, 24px, 1.33): titres de panneaux et de grandes parties (« En bonus », « Les repas »).
- **Title** (800, 17px, 1.5): le nom d'une étape. C'est le texte le plus important de la page.
- **Body** (400, 16px, 1.5): textes courants, 65 à 75 caractères par ligne au plus. En 600 pour les noms en liste et les libellés de champs, en 800 pour les boutons et les titres de moments.
- **Note** (400, 14px, 1.43): précisions sous une étape, âge du relevé, légendes.
- **Label** (600, 13px, 1.5): la navigation du bas.

### Named Rules

**The Voix du conteur Rule.** Berkshire Swash est réservée aux titres de 20 px et plus. Elle est interdite dans les boutons, les champs, les chiffres et les listes, et n'existe qu'en graisse 400 : ne jamais la forcer en gras.

**The Trois Graisses Rule.** Figtree s'emploie en 400, 600 et 800, rien d'autre : ce sont les seules graisses chargées.

## 4. Elevation

Le système est plat. La profondeur vient de la couleur du papier : blanc pour la page, brume pour la réserve, lilas et crème pour ce qui se distingue. Seul un élément qui flotte réellement au-dessus de la page a le droit à une ombre. Les panneaux du bas se détachent par un voile de nuit à 60 % posé sur la page, et la navigation par un simple filet.

### Shadow Vocabulary
- **Élément flottant** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`) : le message temporaire, le bouton « On change tout » et les commandes de la carte. Eux seuls passent au-dessus d'un contenu qui défile.

### Named Rules

**The Papier Posé Rule.** Un élément est posé à plat ou il flotte. Une ombre sur un bouton, une ligne ou un panneau fixe est interdite.

## 5. Components

Du papier découpé : aplats francs, coins généreux, aucun relief. Tout ce qui se touche mesure au moins 44 px de haut.

### Buttons
- **Shape:** coins très arrondis (16px), 48 px de haut au moins, texte en 800.
- **Primary:** rose bonbon et prune profonde, sur toute la largeur. Un seul par écran ou par panneau.
- **Secondary:** papier lilas et encre, même forme. Peut porter une seconde ligne de 14 px qui explique l'effet.
- **Focus:** contour framboise de 3 px, décalé de 2 px.
- **Disabled:** opacité de 40 %.
- **Hover / Active:** aucun style défini à ce jour.

### Chips
- **Durée d'attente:** pastille ronde, 14 px en 800, fond vert tilleul, abricot ou framboise selon la durée. « Fermée » en 600 sur pli de page. Sans donnée, aucune pastille : une attente inconnue n'est pas une attente de 0.
- **Choix du jour, filtres, rubrique:** papier lilas, doré avec un contour nuit de 2 px une fois sélectionné. Le doré seul se distingue trop mal du lilas en plein soleil.
- **Choix du parc:** contour nuit de 2 px, fond nuit et texte blanc une fois sélectionné.

### Cards / Containers
- **Corner Style:** 24px pour les panneaux, 16px pour les lignes et les avis.
- **Background:** brume pour la réserve, crème pour les conseils et les avis.
- **Shadow Strategy:** aucune, voir Elevation.
- **Border:** aucune. Les listes se séparent par un filet de 1 px en pli de page.
- **Internal Padding:** 16px.

### Inputs / Fields
- **Style:** fond blanc, contour nuit de 2 px, coins de 16px, 48 à 52 px de haut. Libellé en 600 au-dessus du champ, jamais remplacé par un texte indicatif.
- **Focus:** le même contour framboise que les boutons.
- **Cases à cocher:** 24 px, couleur nuit, dans une ligne entièrement cliquable.

### Navigation
- **Style:** quatre rubriques fixées en bas, sur blanc, avec un filet au-dessus. Icône au trait de 22 px et libellé toujours visible.
- **Active:** fond doré arrondi (16px) et contour nuit de 2 px sur toute la case.
- **Mobile:** respecte la zone de sécurité du bas de l'écran.
- **Grand écran:** colonne nuit de 240 px à gauche, avec le nom Parkadou. Elle reste visible sur les pages ouvertes depuis une rubrique, sauf dans l'assistant de création.

### Grand écran
Le programme garde la liste à gauche et montre la carte du jour et les bonus à droite. Explorer et les envies passent en deux colonnes, le calendrier met le détail du jour à côté du mois. Les formulaires restent étroits (672 px) pour se lire d'un trait. Le sol du décor se prolonge vers la gauche ; l'illustration reste à droite.

### Couverture
La pièce signature. Un dégradé de nuit vers l'horizon mauve, des étoiles dorées, puis une scène illustrée de 92 px de haut (130 px à partir de 640 px de large) sur le programme. Les autres rubriques gardent le ciel, sans la scène, pour laisser la place au contenu ; les pages ouvertes par-dessus ont une simple barre nuit avec un retour. La scène change avec le jour. Les illustrations sont originales, en aplats géométriques, et masquées aux lecteurs d'écran.

### Ligne d'étape
Une étoile à cocher (zone de 44 px), le nom en 17 px, une note, puis l'attente. Le fond donne la nature de l'étape : blanc pour une activité, crème pour un repas, lilas pour une sieste. L'étoile se remplit de doré et tourne de 72° en 300 ms ; c'est la seule animation du système, supprimée si l'utilisateur préfère moins de mouvement. Une étape faite passe en encre passée et barrée.

### Panneau
Sur grand écran, il glisse depuis la droite, sur toute la hauteur et 480 px de large. Sur téléphone, il monte du bas de l'écran pour modifier une étape ou réorganiser la journée : coins hauts de 24px, 576 px de large et 85 % de la hauteur au plus. Se ferme par la croix, par Échap ou en touchant à côté.

### Carte « Maintenant »
Panneau brume en tête du programme le jour même : l'étape à faire, la marche, l'attente, et deux gestes, « C'est fait » (doré) et « Y aller ». Elle remplace la ligne de cette étape dans la liste. Une seule suggestion à la fois, toujours refusable.

### On change tout
Le bouton rose rond, flottant au-dessus de la navigation sur téléphone, posé en tête du programme sur grand écran. C'est l'action principale du programme. Il demande ce qui se passe (fatigue, pluie, panne, retard), jamais des réglages.

### Note d'affluence
Une lettre de A à F toujours accompagnée de son mot : vert tilleul (A, B), crème (C), abricot (D), framboise (E), prune et blanc (F).

### Carte du parc
Aplats lilas (bâtiments), vert et bleu sur brume, allées blanches. Trajet en pointillé nuit qui suit les allées, étapes numérotées en doré. Les repères d'attente portent leurs minutes ; un repère qui en cacherait un autre se réduit à un point gris, sans couleur d'attente. Le lieu touché s'affiche dans une petite fiche posée au bas de la carte. L'attribution OpenStreetMap reste visible.

### Message temporaire
Fond nuit, texte blanc, « Annuler » en doré. Placé au-dessus de la navigation pendant 8 secondes. Toute modification importante de la journée en propose un. Quand un panneau est ouvert, il se place en haut de l'écran pour ne cacher aucun bouton.

## 6. Do's and Don'ts

### Do:
- **Do** garder le contenu sur la page blanche et le décor dans la couverture.
- **Do** donner au moins 44 px de haut à tout ce qui se touche, et placer les actions fréquentes en bas de l'écran.
- **Do** écrire les minutes à côté de chaque couleur d'attente.
- **Do** proposer « Annuler » après chaque changement de programme.
- **Do** utiliser 16 px d'arrondi pour ce qui se touche et 24 px pour ce qui contient.
- **Do** tenir un contraste d'au moins 4,5:1 pour le texte et 3:1 pour les contours utiles et le focus.
- **Do** dessiner des scènes originales, en aplats, sans dégradé ni contour.

### Don't:
- **Don't** ressembler à « l'appli officielle d'un parc » : dense, commerciale, pleine de promotions. Ne jamais imiter l'univers, les personnages ou l'identité visuelle de Disney ou d'un autre parc.
- **Don't** faire un « tableau de bord » : chiffres, graphiques et optimisation des files au premier plan. Les barres d'attente s'ouvrent dans la fiche d'un lieu, précédées d'une phrase qui dit quand y aller.
- **Don't** faire un « jeu pour enfants criard » : couleurs primaires partout, mascottes, animations permanentes.
- **Don't** faire une « appli générique » : cartes blanches identiques, dégradés, aucun caractère propre. Le seul dégradé permis est le ciel de la couverture.
- **Don't** ajouter d'ombre à un élément qui ne flotte pas.
- **Don't** mettre deux boutons roses sur le même écran.
- **Don't** écrire en Berkshire Swash sous 20 px ni dans un bouton.
- **Don't** afficher « 0 min » quand l'attente est inconnue.
- **Don't** marquer une ligne ou un avis par une bande de couleur sur le côté : utiliser un fond de papier entier.
