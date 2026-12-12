# Bivouacs et POI

Phases : **A** (bivouacs personnels, POI), **B** (bivouacs communautaires). Retour à la [vue d'ensemble](README.md).

## Exigences

### Phase A : bivouacs personnels

- **A-50** Placer un bivouac sur la carte. Il n'a pas besoin d'être sur la trace, mais doit en être **proche (100 m)**. Au-delà, un **message d'attention** s'affiche, **sans bloquer** : l'utilisateur peut garder le bivouac. La distance est mesurée à vol d'oiseau jusqu'au point le plus proche de la trace (décisions de Gregory, 12/12/2026). La règle vaut aussi quand on ajoute un bivouac communautaire à sa randonnée (`B-23`).
- **A-51** Renseigner un bivouac : nom, description, une **liste fermée d'attributs** et un champ libre **« remarques »** (décision de Gregory, 12/12/2026). Attributs :
  - eau à proximité ;
  - abri ;
  - terrain plat ;
  - capacité en tentes ;
  - altitude, **calculée automatiquement** à partir de la position.
  Eau, abri et terrain plat se renseignent par **oui / non / inconnu**, la capacité par un **nombre** (validé par Gregory, 12/12/2026).
  Les attributs de la liste servent aux filtres de recherche ; les remarques ne sont pas filtrables.
- **A-52** Ajouter des photos à un bivouac (décisions de Gregory, 12/12/2026) :
  - **3 photos au maximum**, nombre **configurable** (`H-35`) ;
  - formats acceptés : **JPEG et PNG uniquement**, **5 Mo au maximum** par photo. Le HEIC des iPhone n'est pas accepté ; Safari sur iPhone convertit souvent la photo en JPEG à l'envoi (à vérifier) ;
  - la **position GPS contenue dans les métadonnées EXIF est retirée** à l'envoi (`H-36`) ;
  - l'utilisateur accorde à Traceo une **licence d'utilisation** non exclusive, gratuite et sans limite de durée sur ses photos, inscrite dans les [CGU](cgu.md) (décisions de Gregory, 12/12/2026).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit.
- **A-54** Ajouter des POI facultatifs le long de la trace, choisis dans une **liste fermée** de trois types : **eau, point de vue, danger**, avec un champ libre « remarques » D'autres types pourront être ajoutés plus tard (décisions de Gregory, 12/12/2026).

### Phase B : bivouacs communautaires

- **B-04** Publier un bivouac indépendamment d'une randonnée, pour qu'il apparaisse sur la carte communautaire.
- **B-05** En publiant une randonnée, l'auteur choisit quels bivouacs personnels publier en même temps.
- **B-07** Tout bivouac communautaire affiche l'avertissement : « point proposé par la communauté, non vérifié ; renseignez-vous sur les règles locales ». (La réglementation détaillée reste hors périmètre.)
- **B-12** Afficher sur la carte les bivouacs communautaires de la zone visible, en couche activable.
- **B-14** Fiche publique d'un bivouac : position, attributs, photos, avis, randonnées qui l'utilisent.
- **B-23** Ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte.
- **B-31** Un bivouac affiche la date du dernier avis, pour juger de la fraîcheur de l'information.
- **B-34** À la publication d'un bivouac proche d'un bivouac existant (distance à définir), proposer de rejoindre l'existant plutôt que d'en créer un nouveau.

## Hypothèses, questions et ambiguïtés

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-35 | Le maximum de 3 photos s'applique par bivouac et par randonnée ; il est réglé dans `.env` (ex. `MAX_PHOTOS`). | « Configurable » ne dit pas où ni pour quels contenus. |
| H-36 | « Faut-il retirer la position EXIF » est lu comme « il faut la retirer ». Les autres métadonnées EXIF (appareil, date) sont aussi retirées, sauf décision contraire. | La position d'une photo peut révéler un lieu personnel. |


| Id | Question | Options possibles |
|---|---|---|

**Ambiguïté** : le besoin initial parle de *zones* de bivouac, la décision retenue parle de *points*. Cette spec modélise des **points**. Une zone (polygone, ex. « bivouac toléré dans ce vallon ») serait un ajout futur.
