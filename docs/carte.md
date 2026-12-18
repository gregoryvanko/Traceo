# Carte

Phase : **A** (utilisée par toutes les autres fonctionnalités). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-01** Afficher une carte OpenStreetMap navigable (zoom, déplacement, plein écran). Là où le navigateur n'offre pas le vrai plein écran (Safari sur iPhone), le bouton masque l'en-tête et le panneau pour agrandir la carte ; les barres de Safari restent (décision de Gregory, 14/12/2026).
- **A-02** Rechercher un lieu par nom (ville, sommet, refuge) pour centrer la carte. Le géocodage utilise **OpenRouteService Geocoding**. La recherche se lance **à la validation**, sans suggestions pendant la frappe. **Réservé aux utilisateurs connectés** : un visiteur ne peut pas rechercher de lieu (décisions de Gregory, 12/12/2026).
- **A-06** Plusieurs lieux trouvés : une liste d'au plus 5 lieux s'affiche sous le champ de recherche, l'utilisateur choisit ; un seul lieu trouvé : la carte s'y rend directement. Les lieux **proches du centre de la carte** sont classés en premier, sans que les autres soient exclus (décisions de Gregory, 14/12/2026).
- **A-07** À l'ouverture, la carte reprend la **dernière vue** (centre et zoom, mémorisés dans le navigateur) ; au tout premier lancement, elle montre la **Belgique** (décision de Gregory, 14/12/2026).
- **A-05** Si le service de géocodage est indisponible ou si son quota est atteint, un message l'indique ; le reste de la carte reste utilisable. Ce message, comme « aucun lieu trouvé », s'efface dès qu'on modifie le champ de recherche, qu'on touche ou déplace la carte, ou avec son bouton × (décision de Gregory, 14/12/2026).
- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation (voir aussi [position-gps.md](position-gps.md)).
- **A-04** L'utilisateur peut **choisir entre trois fonds** : OSM standard, un fond topographique, **OpenTopoMap** (décisions de Gregory, 12/12/2026), et un fond **satellite**, **Esri World Imagery**, la photo seule, sans sentiers ni noms par-dessus (décision de Gregory, 14/12/2026). Le fond par défaut est OSM standard (`H-25`). Le **fond vectoriel avec courbes de niveau** s'y ajoute comme quatrième fond en **phase C1**, pas en phase A (`C-08`, [hors-ligne.md](hors-ligne.md) ; décision de Gregory, 12/12/2026).
- **A-08** À partir du **zoom 12** (environ une vallée), la carte montre la **trace de chaque randonnée dont une partie passe dans la zone visible** : les siennes, celles de **tous** pour l'administrateur ; celles des autres, publiques, viendront avec la publication (phase B). Sous le zoom 12, rien n'est affiché. **Toucher une trace ouvre la randonnée** (barre du bas complète : titre, étapes, profil, crayon) **sans recadrer la carte**. En arrivant au zoom 12, la **première trace apparue à l'écran** (ex æquo : la plus ancienne créée) **s'ouvre toute seule, une seule fois** : après l'avoir fermée (×), rien ne se rouvre avant de repasser sous le zoom 12 ; rien ne s'ouvre pendant l'édition, ni au lancement de l'application quand la carte reprend une vue déjà au zoom 12 ou plus (« Mes randonnées » reste l'écran d'arrivée), ni tant que le panneau affiche « Mes bivouacs et POI ». Comme une ouverture depuis la liste, elle referme le panneau. En édition, les autres traces restent visibles mais ne se touchent pas (le toucher ajoute un point). Quand une randonnée est ouverte, les autres traces restent visibles et se touchent pour passer de l'une à l'autre (décisions de Gregory, 15/12/2026). Chaque trace affichée montre aussi son **départ** (pastille verte) et son **arrivée** (pastille noire), comme la randonnée ouverte ; quand ils sont au **même endroit** (moins de 50 m), une **seule pastille**, mi-verte mi-noire (demande de Gregory, 18/12/2026). **Sous le zoom 12**, une **icône** (violette, comme les traces) marque le **point de départ** de chacune de ces randonnées, pour voir qu'il y a quelque chose à cet endroit ; elle disparaît dès que les traces s'affichent. Les icônes **proches se regroupent**, **avec les bivouacs et POI** (un seul groupe commun, décision de Gregory, 17/12/2026, pour que leurs groupes ne se superposent plus), en une icône qui donne le **nombre de chaque sorte** (une pastille violette pour les randonnées, une blanche pour les bivouacs et POI) ; la toucher les **écarte en éventail**, et chacune se touche ensuite. Toucher l'icône **ouvre la randonnée cadrée en entier**, comme depuis la liste. Pas d'icône pour la randonnée ouverte ; en édition, les icônes restent visibles mais ne se touchent pas (demande de Gregory, 17/12/2026 ; départ, regroupement, toucher et limite de 500 icônes : décisions de Gregory, 17/12/2026).
- **T-03** L'attribution « © OpenStreetMap contributors » est toujours visible sur la carte (licence ODbL et politique d'usage des tuiles OSM). Avec le fond topographique, l'attribution mentionne aussi **OpenTopoMap** et sa licence **CC-BY-SA** ; avec le fond satellite, « Powered by Esri » et les sources des images (Esri, Maxar, Earthstar Geographics…), en plus d'OSM, dont viennent les traces routées. Avec le fond vectoriel (C1), elle cite aussi les sources des courbes de niveau, selon ce qu'exige leur licence.

## Contraintes

La [politique d'usage des tuiles OSM](https://operations.osmfoundation.org/policies/tiles/) impose une attribution visible, une application identifiable, et interdit le hors ligne et le pré-téléchargement sur `tile.openstreetmap.org`. Conséquence pour la phase C1 : voir [hors-ligne.md](hors-ligne.md).

Pour **OpenTopoMap**, le [wiki OSM](https://wiki.openstreetmap.org/wiki/OpenTopoMap) indique une licence CC-BY-SA, l'obligation de toujours citer opentopomap.org, et demande de contacter les mainteneurs pour les projets plus importants. Traceo utilise OpenTopoMap **sans les contacter** pour l'instant, le risque d'un blocage si le trafic grossit étant accepté (décision de Gregory, 14/12/2026). OpenTopoMap n'est pas utilisé hors ligne : seul le fond vectoriel l'est (voir [hors-ligne.md](hors-ligne.md)).

Pour **Esri World Imagery**, les conditions d'Esri visent un compte ArcGIS (ArcGIS Location Platform, avec un quota gratuit) ; Traceo appelle les tuiles **sans compte ni clé**, comme la plupart des projets Leaflet, sans avoir confirmé que c'est autorisé : le risque d'un blocage est accepté, comme pour OpenTopoMap (décision de Gregory, 14/12/2026). L'attribution « Powered by Esri » reste toujours visible avec ce fond. Il n'est pas utilisé hors ligne. Certaines régions n'ont pas d'images au-delà du zoom 18 : la carte agrandit alors les tuiles du zoom 18.

## Contrainte de quota

Le routage passe désormais par BRouter ; ORS ne sert qu'au géocodage. Les quotas OpenRouteService sont **par service** (géocodage *search*, *autocomplete*, etc.), avec une remise à zéro quotidienne, selon un [échange de 2019 sur le forum ORS](https://ask.openrouteservice.org/t/confusing-geocode-search-quota/868) (ordre de grandeur cité : 1 000 recherches par jour). Ces chiffres sont anciens et **à vérifier** dans le tableau de bord du compte ORS.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-25 | Le fond OSM standard est affiché par défaut, et le dernier fond choisi est mémorisé (dans le navigateur, comme la langue). | Évite de surprendre un nouvel utilisateur ; le topo reste à un clic. |

## Mise en page (lot 3)

La carte occupe tout l'écran sous l'en-tête. « Mes randonnées » s'affiche dans un **panneau par-dessus la carte** : à gauche sur ordinateur et iPad, en tiroir en bas de l'écran sur téléphone ; il s'ouvre à la connexion (LP-12) et se referme pour libérer la carte (décision de Gregory, 14/12/2026, `T-02`). Sur téléphone, l'en-tête étant étroit, le pseudo et « Se déconnecter » sont regroupés dans un menu « compte » (décision de Gregory, 14/12/2026).


