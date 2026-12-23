# Mise hors ligne d'une randonnée

Phase : **C1**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **C-01** Action « Rendre disponible hors ligne » sur **toute randonnée publique** et sur **ses propres randonnées**, privées comprises. Les randonnées sont **choisies une par une** : rien n'est mis hors ligne automatiquement, pas même un favori (décision de Gregory, 23/12/2026). Réservé aux utilisateurs connectés. Sur iPhone et iPad, seulement dans l'**application installée** (plan C1, validé par Gregory, 23/12/2026).
- **C-02** Sont stockés sur l'appareil : la trace, les étapes, les bivouacs de la randonnée, les **POI et bivouacs communautaires proches de la trace** (**ouvert** : à moins de 500 m, ou dans toute la zone de carte téléchargée ; [plan C1](plan-phase-c1.md), Q18), leurs descriptions, le profil altimétrique, et **la carte de la zone**.
- **C-03** La zone de carte téléchargée est un **couloir de 500 m de chaque côté de la trace**, arrondi à la tuile entière, plus une vue d'ensemble aux petits zooms (plan C1, validé par Gregory, 23/12/2026) ; il remplace « le plus fin possible » (12/12/2026), pensé pour des tuiles raster. On peut zoomer et dézoomer librement jusqu'au **zoom 19** : les données vectorielles s'arrêtent au zoom 15 et restent nettes agrandies. Hors du couloir, la carte est vide aux zooms élevés.
- **C-04** Avant le téléchargement, l'utilisateur voit la taille estimée. Pendant, une progression ; à la fin, une confirmation explicite « prête hors ligne ».
- **C-05** Liste des randonnées hors ligne, avec espace occupé et possibilité de supprimer. Sans réseau, c'est la page d'accueil de l'application (`C-21`, [position-gps.md](position-gps.md)).
- **C-06** Si la randonnée a été modifiée depuis sa mise hors ligne, l'utilisateur en est averti et peut mettre à jour. Si elle n'est **plus lisible** (dépubliée ou supprimée), l'utilisateur en est prévenu au retour du réseau, et sa copie **n'est effacée qu'une fois la randonnée fermée** (décisions de Gregory, 23/12/2026) : aussitôt si elle l'est déjà, sinon à sa fermeture, après confirmation (à valider). Quitter l'application, ou la voir tuée par iOS, n'est **pas** une fermeture : la randonnée ouverte est retenue et rouverte. On n'efface que sur réponse explicite du serveur, jamais sur une erreur. Détails : [plan C1](plan-phase-c1.md), Q3.
- **C-07** Photos des bivouacs et des POI incluses ou non, au choix de l'utilisateur : case **décochée par défaut**, avec la taille affichée (plan C1, validé par Gregory, 23/12/2026).
- **C-08** Le **fond vectoriel avec courbes de niveau** (voir la décision ci-dessous) arrive en **phase C1**. Il sert au hors ligne et peut aussi être **choisi en ligne** comme quatrième fond, à côté d'OSM standard, d'OpenTopoMap et du satellite (`A-04`) (décisions de Gregory, 12/12/2026).
- **C-16** Les données hors ligne sont **effacées à la déconnexion**, après confirmation ; elles sont gardées si la connexion a simplement expiré (plan C1, validé par Gregory, 23/12/2026).
- **C-17** Le fond couvre la **France, la Belgique, l'Espagne et le Luxembourg**, plus une bande frontalière ; ailleurs, il est vide et la mise hors ligne est refusée avec un message (plan C1, validé par Gregory, 23/12/2026).
- **C-18** **Cadre d'usage** (décision de Gregory, 23/12/2026) : la PWA vise des randonnées de **4 jours au maximum**, mises hors ligne **la veille au plus tôt** et gardées **7 jours au plus** ; la future app iOS fera mieux. C'est un cadre documenté (README du dépôt), **sans blocage ni effacement automatique** (à valider).
- **C-19** À chaque ouverture, l'application **vérifie que chaque randonnée hors ligne est complète** : « prête hors ligne », ou « incomplète, à recharger ». À la fin du téléchargement, elle conseille de revérifier avant le départ, avec du réseau.
- **C-09** Le fond vectoriel est **réservé aux utilisateurs connectés** : un visiteur ne peut pas l'utiliser (décision de Gregory, 12/12/2026).

## Explicitement exclu

- Pas de modification de la trace hors ligne (`H-11`).

## Contraintes

- **Tuiles OSM (vérifié le 12/12/2026)** : la [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/) **interdit le hors ligne et le pré-téléchargement** sur `tile.openstreetmap.org` (« Offline use is not permitted on tile.openstreetmap.org »). Le fond OpenStreetMap reste utilisable en ligne. **Résolu** : le hors ligne repose sur le fond vectoriel auto-hébergé (voir la décision ci-dessous).
- **PWA sur iOS** : le stockage hors ligne est soumis aux règles du navigateur d'Apple (espace disponible, éviction possible si l'app n'est pas utilisée). Justifie l'indicateur « prête hors ligne » (`C-04`). Vérifié le 23/12/2026 : voir la section 2 du [plan de la phase C1](plan-phase-c1.md).

## Ordre de grandeur du stockage

Estimation grossière, à vérifier sur un vrai cas. **Hypothèses** : randonnée de 3 jours, 60 km ; latitude des Alpes (45°) ; couloir de 500 m de large ; tuiles raster de 15 à 40 Ko ; trace rectiligne (une trace sinueuse demande environ 1,5 fois plus de tuiles).

| Niveaux de zoom téléchargés | Tuiles (environ) | Stockage pour un fond |
|---|---|---|
| 0 à 15 | 300 | moins de 10 Mo |
| 0 à 17 (zoom max d'OpenTopoMap) | 1 800 | 30 à 75 Mo |
| 0 à 18 | 5 200 | 80 à 200 Mo |
| 0 à 19 (zoom max d'OSM standard) | 17 000 | 250 à 700 Mo |

Le dernier niveau de zoom pèse à lui seul plus que tous les autres réunis : chaque niveau multiplie le nombre de tuiles par 2 à 4. Cette estimation concerne des tuiles raster ; elle reste ici à titre de comparaison, puisque seul le fond vectoriel est mis hors ligne. Le stockage d'une PWA sur iOS est limité et peut être vidé par le système : à vérifier en phase C1.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-27 | Hors des pays couverts par un modèle national, on se replie sur un modèle mondial d'environ 30 m (Copernicus GLO-30) : en pratique, la bande frontalière (`C-17`). | Sinon, pas de courbes de niveau du tout dans ces zones. |
| H-11 | Hors ligne, la consultation est en lecture seule. | Évite la gestion de conflits de synchronisation. |

### Source des tuiles hors ligne : décision

**Seul le fond vectoriel est disponible hors ligne** ; OSM standard, OpenTopoMap et le satellite restent utilisables en ligne uniquement (décision de Gregory, 12/12/2026).

**Tuiles vectorielles auto-hébergées** sur le serveur de Gregory (par ex. un fichier PMTiles de la région, généré par Protomaps), affichées avec un plugin Leaflet (décision de Gregory, 12/12/2026) : `protomaps-leaflet`, Leaflet étant gardé (décision de Gregory, 23/12/2026). Conséquences :

- **Zoom 19** : en vectoriel, les données s'arrêtent en général vers le zoom 14 ou 15 et restent nettes quand on agrandit jusqu'au zoom 19. La règle « jusqu'au zoom 19 » est donc respectée à l'écran sans télécharger ces niveaux.
- **Stockage** : bien plus faible que l'estimation raster ci-dessus (à mesurer sur une vraie randonnée).
- **Relief** : des **courbes de niveau** sont ajoutées au fond vectoriel, générées à partir d'un modèle numérique de terrain et hébergées elles aussi sur le serveur (décision de Gregory, 12/12/2026).
  - **Écart entre les courbes : 10 m.**
  - **Source** : un **modèle national plus précis** pour la **France, la Belgique, l'Espagne et le Luxembourg** au départ, et un modèle mondial ouvert d'environ 30 m ailleurs (décisions de Gregory, 12/12/2026 ; `H-27`).
  - **Extensible** : d'autres pays doivent pouvoir être ajoutés par la suite, un par un, sans refaire les pays existants. Chaque ajout demande un téléchargement, une vérification de licence et d'attribution, une conversion, et un raccord aux frontières (les courbes de deux modèles différents ne se rejoignent pas exactement).
  - **Modèles nationaux dès le départ**, sans étape provisoire en modèle mondial (décision de Gregory, 23/12/2026). Sources et licences vérifiées le 23/12/2026 : RGE ALTI de l'IGN (Licence Ouverte 2.0), MNT 2021-2022 de Wallonie (CC BY 4.0), Digitaal Hoogtemodel Vlaanderen II (licence flamande de réutilisation gratuite), MDT05 d'Espagne (CC BY 4.0), modèle du Luxembourg (CC0) ; détails dans le [plan C1](plan-phase-c1.md).
- **En ligne aussi** : ce fond peut être **choisi en ligne** par l'utilisateur, comme quatrième fond à côté d'OSM standard, d'OpenTopoMap et du satellite (décision de Gregory, 12/12/2026).

### Options étudiées (12/12/2026, historique de la décision)

Ce tableau décrit les options telles qu'elles se présentaient avant la décision ; l'ajout des courbes de niveau a été décidé ensuite.

| Option | Ce que c'est | Avantages | Inconvénients |
|---|---|---|---|
| **(a) Thunderforest** (style *Outdoors*, topographique) | Fournisseur commercial de tuiles raster basées sur OSM. Ses [conditions](https://www.thunderforest.com/terms/) autorisent le cache sur l'appareil pour le hors ligne, mais le pré-téléchargement exige un plan payant (« Small Business » ou plus). | Le plus simple : fonctionne directement avec Leaflet, style randonnée avec courbes de niveau. | Payant (prix à vérifier) ; dépendance à un tiers ; style différent d'OpenTopoMap ; interdiction de passer par un proxy de cache. |
| **(b) Tuiles vectorielles auto-hébergées** (ex. [Protomaps](https://protomaps.com/faq), un fichier PMTiles de la région sur ton serveur) | Les données OSM au format vectoriel, servies par ton propre serveur, affichées avec le plugin Leaflet `protomaps-leaflet`. | Gratuit, aucune restriction de tiers ; beaucoup plus léger : le vectoriel reste net au zoom 19 sans télécharger ces niveaux. | Pas de courbes de niveau par défaut (il faudrait ajouter une couche de relief) ; style différent d'OSM standard ; rendu plus gourmand pour le téléphone ; mise en place côté serveur. |
| **(c) Serveur de tuiles raster auto-hébergé** (rendu OSM standard, voire OpenTopoMap) | Recalculer soi-même les tuiles à partir des données OSM (et d'un modèle de terrain pour le topo). | Rendu identique à ce qu'on voit en ligne ; aucune restriction. | Lourd : base de données géographique, rendu, des dizaines à des centaines de Go de disque, maintenance des mises à jour. |

MapTiler a aussi été regardé : ses [conditions Cloud](https://www.maptiler.com/cloud/terms/) interdisent le téléchargement en masse sans accord écrit.
