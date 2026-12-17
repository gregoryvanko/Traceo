# Bivouacs et POI

Phases : **A** (bivouacs personnels, POI), **B** (bivouacs communautaires). Retour à la [vue d'ensemble](README.md).

## Exigences

### Phase A : bivouacs personnels

- **A-50** Placer un bivouac sur la carte. **Aucune règle de distance à la trace** : la règle des 100 m (avec message d'attention) est **retirée** (décision de Gregory, 15/12/2026). Un bivouac posé au milieu d'un pré, loin du sentier, est **relié automatiquement** : BRouter s'arrête au point de sentier le plus proche, et la trace continue **en ligne droite** jusqu'au bivouac, puis en repart par le même chemin (aller et retour comptés dans la distance ; altitude interpolée le long de cette ligne). Même règle pour une **fin d'étape sans bivouac**. Rien n'est ajouté à moins de 50 m du sentier (décision de Gregory, 15/12/2026, qui remplace « relier à la main »).
- **A-51** Renseigner un bivouac : nom, description, une **liste fermée d'attributs** et un champ libre **« remarques »** (décision de Gregory, 12/12/2026). Attributs :
  - eau à proximité ;
  - abri ;
  - terrain plat ;
  - capacité en tentes ;
  - altitude, **calculée automatiquement** à partir de la position, par **BRouter** pour tout bivouac, isolé compris, à chaque pose ou déplacement (décision de Gregory, 15/12/2026). C'est l'altitude du **point de sentier le plus proche** où BRouter accroche un court trajet, pas celle du point exact ; sans réponse de BRouter (panne, point loin de tout chemin), l'altitude reste inconnue et le bivouac est enregistré quand même. L'utilisateur peut **corriger l'altitude à la main** dans la fiche (ou la vider) ; un **déplacement la recalcule** par BRouter, la correction est alors perdue (décisions de Gregory, 15/12/2026). Même règle pour les POI.
  Eau, abri et terrain plat se renseignent par **oui / non / inconnu**, la capacité par un **nombre** (validé par Gregory, 12/12/2026).
  Les attributs de la liste servent aux filtres de recherche ; les remarques ne sont pas filtrables.
- **A-52** Ajouter des photos à un **bivouac** ou à un **POI** (décisions de Gregory, 12/12/2026 ; POI ajoutés et randonnées retirées le 15/12/2026 : **une randonnée n'a pas de photos**) :
  - **3 photos au maximum**, par bivouac comme par POI, avec **la même limite et le même réglage** (`MAX_PHOTOS` dans `.env`) ;
  - formats acceptés : **JPEG et PNG uniquement**, **10 Mo au maximum** par photo (5 Mo jusqu'au 17/12/2026, relevée par Gregory). Le HEIC des iPhone n'est pas accepté ; Safari sur iPhone convertit souvent la photo en JPEG à l'envoi (à vérifier) ;
  - le traitement est fait **côté serveur** (décision de Gregory, 13/12/2026) : **toutes les métadonnées sont retirées, localisation GPS comprise** (décision de Gregory, 16/12/2026, qui supprime la règle « GPS conservé à moins de 100 m » : on n'en a pas besoin pour le moment). C'est signalé dans les [CGU](cgu.md), sans avertissement à l'envoi (décisions de Gregory, 12/12/2026) ;
  - l'image est **ré-encodée** : redressée selon son orientation, réduite à **2048 px** au plus grand côté, avec une **vignette** de 400 px ; l'**original n'est pas conservé** ; tout est enregistré en **JPEG** (un PNG transparent prend un fond blanc) (décisions de Gregory, 16/12/2026) ;
  - les photos sont rangées dans une **collection MongoDB à part** et **suivent leur contenu** : supprimées avec leur bivouac ou leur POI. Elles exigent le jeton comme toute l'API : le navigateur les télécharge avec le jeton (décisions de Gregory, 16/12/2026) ;
  - dans la fiche, **en haut, sous le nom** : une **rangée de vignettes** avec un compteur (« 2 / 3 ») et un bouton « + » (icône d'appareil photo) qui disparaît une fois la limite atteinte ; **une seule photo à la fois**, envoyée **tout de suite** (sans attendre « Enregistrer ») ; ordre d'envoi, sans légende ; une photo ajoutée par l'administrateur appartient au propriétaire du contenu ; images **jamais mises en cache** par le navigateur ; toucher une vignette ouvre une **visionneuse plein écran** (précédente / suivante, balayage sur écran tactile, suppression avec confirmation) (décision de Gregory, 16/12/2026) ;
  - l'utilisateur accorde à Traceo une **licence d'utilisation** non exclusive, gratuite et sans limite de durée sur ses photos, inscrite dans les [CGU](cgu.md) (décisions de Gregory, 12/12/2026).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit (et l'administrateur, `ADM-09`). Dans les specs, « bivouac personnel » = bivouac **privé**, « bivouac communautaire » = bivouac **publié**.
- **A-56** Une **couche « mes bivouacs et POI »** montre les bivouacs et POI de l'utilisateur dans la zone visible (mise à jour quand la carte bouge), **toujours** : dans « Mes randonnées », en consultation et en édition d'une randonnée (décision de Gregory, 15/12/2026, qui remplace « en édition seulement » du lot 7). Elle est **affichée par défaut**, se masque par une **entrée du menu hamburger** (décision de Gregory, 15/12/2026), et ce choix est gardé dans le navigateur. Seuls **ses propres** bivouacs et POI y figurent, administrateur compris (A-53) ; ceux des autres relèvent de la couche communautaire (B-12, phase B) (décisions de Gregory, 15/12/2026). En mode édition, toucher un bivouac l'ajoute à la fin de la trace (lot 7) ; sinon, toucher un bivouac ou un POI ouvre sa fiche dans « Mes bivouacs ».
- **A-57** **Bivouac isolé** : ajouter un bivouac à sa liste sans le rattacher à une trace ni à une randonnée. Il se crée, comme un POI, par le bouton **« + »** de « Mes bivouacs » : choisir le type, puis **toucher la carte** ; sa fiche s'ouvre ensuite (décision de Gregory, 15/12/2026). Construit au lot 8.
- **A-54** Ajouter des **POI**, choisis dans une **liste fermée** de trois types : **eau, point de vue, danger**, avec un nom facultatif, un champ libre « remarques », une altitude (BRouter, comme `A-51`) et des **photos** (`A-52`, décision de Gregory, 15/12/2026). Un POI est **indépendant des randonnées** : il n'appartient à aucune trace, s'affiche sur la carte dans la zone visible (`A-56`) et se gère dans la même liste que les bivouacs (`A-55`). Il est **privé en phase A** comme les bivouacs (`A-53`) ; la publication arrive en phase B (décisions de Gregory, 15/12/2026). D'autres types pourront être ajoutés plus tard (décisions de Gregory, 12/12/2026).
- **A-55 « Mes bivouacs et POI »** (nom de l'écran et de l'entrée du menu, demande de Gregory, 15/12/2026) : une **liste dans le panneau** (tiroir sur téléphone), ouverte par le menu hamburger, montre les bivouacs **et les POI** de l'utilisateur, **filtrable par type** (bivouacs, points d'eau, points de vue, dangers) ; pour un bivouac, le nombre de randonnées qui l'utilisent. Toucher un élément centre la carte dessus et ouvre sa **fiche** dans le panneau : modifier, **déplacer** (bouton puis toucher la nouvelle position sur la carte, ou glisser le marqueur tant que la fiche est ouverte), supprimer (décisions de Gregory, 15/12/2026). Un bivouac est indépendant des randonnées : **dupliquer** une randonnée **partage** ses bivouacs avec la copie (modifier le bivouac le modifie dans les deux), et **supprimer** une randonnée **garde** ses bivouacs, même si plus aucune randonnée ne les utilise ; ils se suppriment depuis cet écran (décisions de Gregory, 14/12/2026). **Supprimer un bivouac encore utilisé** est permis après une confirmation qui **nomme les randonnées** concernées : dans chacune, son point devient une **fin d'étape sans bivouac**, le découpage en étapes, leur nom et leur note restent (décision de Gregory, 15/12/2026). **Déplacer** un bivouac le déplace pour toutes ses randonnées (lot 7) ; leurs segments voisins sont recalculés. Construit au lot 8.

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
