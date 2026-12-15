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
  - altitude, **calculée automatiquement** à partir de la position. Open-Meteo étant abandonné (`A-35`, décision de Gregory, 15/12/2026), la source reste **à trancher au lot 8** (par exemple l'altitude du point de la trace le plus proche, ou une saisie manuelle).
  Eau, abri et terrain plat se renseignent par **oui / non / inconnu**, la capacité par un **nombre** (validé par Gregory, 12/12/2026).
  Les attributs de la liste servent aux filtres de recherche ; les remarques ne sont pas filtrables.
- **A-52** Ajouter des photos à un **bivouac** ou à un **POI** (décisions de Gregory, 12/12/2026 ; POI ajoutés et randonnées retirées le 15/12/2026 : **une randonnée n'a pas de photos**) :
  - **3 photos au maximum**, par bivouac comme par POI, avec **la même limite et le même réglage** (`MAX_PHOTOS` dans `.env`) ;
  - formats acceptés : **JPEG et PNG uniquement**, **5 Mo au maximum** par photo. Le HEIC des iPhone n'est pas accepté ; Safari sur iPhone convertit souvent la photo en JPEG à l'envoi (à vérifier) ;
  - le traitement est fait **côté serveur** (décision de Gregory, 13/12/2026) : **toutes les métadonnées sont retirées sauf la localisation GPS**, qui n'est conservée **que si elle est à moins de 100 m du bivouac ou du POI** auquel la photo est jointe (règle étendue aux POI, décision de Gregory, 15/12/2026) ; sinon elle est retirée aussi. Une position conservée reste visible dans les photos publiées. C'est signalé dans les [CGU](cgu.md), sans avertissement à l'envoi (décisions de Gregory, 12/12/2026) ;
  - l'utilisateur accorde à Traceo une **licence d'utilisation** non exclusive, gratuite et sans limite de durée sur ses photos, inscrite dans les [CGU](cgu.md) (décisions de Gregory, 12/12/2026).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit (et l'administrateur, `ADM-09`). Dans les specs, « bivouac personnel » = bivouac **privé**, « bivouac communautaire » = bivouac **publié**.
- **A-56** En mode édition de la trace, une **couche « mes bivouacs »** montre les bivouacs de l'utilisateur dans la zone visible (mise à jour quand la carte bouge). Elle est **affichée par défaut**, se masque par un bouton, et ce choix est gardé dans le navigateur. Seuls **ses propres** bivouacs y figurent, administrateur compris (A-53) ; ceux des autres relèvent de la couche communautaire (B-12, phase B) (décisions de Gregory, 15/12/2026). Construite au lot 7.
- **A-57** **Bivouac isolé** : ajouter un bivouac à sa liste sans le rattacher à une trace ni à une randonnée. Construit au **lot 8** (décision de Gregory, 15/12/2026).
- **A-54** Ajouter des POI facultatifs le long de la trace, choisis dans une **liste fermée** de trois types : **eau, point de vue, danger**, avec un champ libre « remarques » et des **photos** (`A-52`, décision de Gregory, 15/12/2026). D'autres types pourront être ajoutés plus tard (décisions de Gregory, 12/12/2026).
- **A-55 « Mes bivouacs »** : un écran liste les bivouacs de l'utilisateur, qui peut les **voir, modifier et supprimer**. Un bivouac est indépendant des randonnées : **dupliquer** une randonnée **partage** ses bivouacs avec la copie (modifier le bivouac le modifie dans les deux), et **supprimer** une randonnée **garde** ses bivouacs, même si plus aucune randonnée ne les utilise ; ils se suppriment depuis cet écran (décisions de Gregory, 14/12/2026). Construit au lot 8.

### Phase B : bivouacs communautaires

- **B-04** Publier un bivouac indépendamment d'une randonnée, pour qu'il apparaisse sur la carte communautaire.
- **B-05** En publiant une randonnée, l'auteur choisit quels bivouacs personnels publier en même temps.
- **B-07** Tout bivouac communautaire affiche l'avertissement : « point proposé par la communauté, non vérifié ; renseignez-vous sur les règles locales ». (La réglementation détaillée reste hors périmètre.)
- **B-12** Afficher sur la carte les bivouacs communautaires de la zone visible, en couche activable.
- **B-14** Fiche publique d'un bivouac : position, attributs, photos, avis, randonnées qui l'utilisent.
- **B-23** Ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte.
- **B-31** Un bivouac affiche la date du dernier avis, pour juger de la fraîcheur de l'information.
- **B-34** À la publication d'un bivouac proche d'un bivouac existant (distance à définir), proposer de rejoindre l'existant plutôt que d'en créer un nouveau.

## Ambiguïtés

**Ambiguïté** : le besoin initial parle de *zones* de bivouac, la décision retenue parle de *points*. Cette spec modélise des **points**. Une zone (polygone, ex. « bivouac toléré dans ce vallon ») serait un ajout futur.
