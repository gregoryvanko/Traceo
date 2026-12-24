# Mise hors ligne d'une randonnée

Phase : **C1**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **C-01** Action « Rendre disponible hors ligne » sur **toute randonnée publique** et sur **ses propres randonnées**, privées comprises. Les randonnées sont **choisies une par une** : rien n'est mis hors ligne automatiquement, pas même un favori (décision de Gregory, 23/12/2026). Réservé aux utilisateurs connectés. Sur iPhone et iPad, seulement dans l'**application installée** (plan C1, validé par Gregory, 23/12/2026).
- **C-02** Sont stockés sur l'appareil : la trace, les étapes, les bivouacs de la randonnée, les autres **POI et bivouacs jusqu'à 200 m autour de la surface de la randonnée, pas plus** (décision de Gregory, 23/12/2026), leurs descriptions, le profil altimétrique, et **la carte de la zone**.
- **C-03** La zone de carte téléchargée va jusqu'à **200 m autour de la surface de la randonnée** (décision de Gregory, 23/12/2026), arrondie à la tuile entière, plus une vue d'ensemble aux petits zooms. La « surface » est **toute la zone que la randonnée entoure** (décision de Gregory, 23/12/2026) : l'enveloppe de la trace ([plan C1](plan-phase-c1.md), Q20). Elle remplace les 500 m du plan C1 et « le plus fin possible » (12/12/2026), pensé pour des tuiles raster. On peut zoomer et dézoomer librement jusqu'au **zoom 19** : les données vectorielles s'arrêtent au zoom 14 et restent nettes agrandies. Hors de cette zone, la carte est vide aux zooms élevés.
- **C-04** Avant le téléchargement, l'utilisateur voit la taille estimée. Pendant, une progression ; à la fin, une confirmation explicite « prête hors ligne ».
- **C-05** Liste des randonnées hors ligne, avec espace occupé et possibilité de supprimer. Sans réseau, c'est la page d'accueil de l'application (`C-21`, [position-gps.md](position-gps.md)).
- **C-06** Si la randonnée a été modifiée depuis sa mise hors ligne, l'utilisateur en est averti et peut mettre à jour. Si elle n'est **plus lisible** (dépubliée ou supprimée), l'utilisateur en est prévenu au retour du réseau, et sa copie **n'est effacée qu'une fois la randonnée fermée** (décisions de Gregory, 23/12/2026) : aussitôt si elle l'est déjà, sinon à sa fermeture, après confirmation (à valider). Quitter l'application, ou la voir tuée par iOS, n'est **pas** une fermeture : la randonnée ouverte est retenue et rouverte. On n'efface que sur réponse explicite du serveur, jamais sur une erreur. Détails : [plan C1](plan-phase-c1.md), Q3.
- **C-07** Photos des bivouacs et des POI incluses ou non, au choix de l'utilisateur : case **décochée par défaut**, avec la taille affichée (plan C1, validé par Gregory, 23/12/2026).
- **C-08** Le **fond vectoriel** (voir la décision ci-dessous), **sans courbes de niveau** (décision de Gregory, 23/12/2026), arrive en **phase C1**. Il sert au hors ligne et peut aussi être **choisi en ligne** comme quatrième fond, à côté d'OSM standard, d'OpenTopoMap et du satellite (`A-04`) (décisions de Gregory, 12/12/2026).
- **C-16** Les données hors ligne sont **effacées à la déconnexion**, après confirmation ; elles sont gardées si la connexion a simplement expiré (plan C1, validé par Gregory, 23/12/2026).
- **C-17** Le fond couvre le **monde entier** (OpenFreeMap) : la mise hors ligne n'est plus limitée à quatre pays (décision de Gregory, 23/12/2026, qui remplace celle du même jour).
- **C-22** Les données de carte sont téléchargées **directement de leur source par l'appareil**, sans passer par le serveur de Traceo : **OpenFreeMap** (décisions de Gregory, 23/12/2026). Au plus 3 000 tuiles et 50 Mo par téléchargement, 4 requêtes à la fois ; au-delà, plusieurs téléchargements, chacun lancé par l'utilisateur.
- **C-18** **Cadre d'usage** (décision de Gregory, 23/12/2026) : la PWA vise des randonnées de **4 jours au maximum**, mises hors ligne **la veille au plus tôt** et gardées **7 jours au plus** ; la future app iOS fera mieux. C'est un cadre documenté (README du dépôt), **sans blocage ni effacement automatique** (à valider).
- **C-19** À chaque ouverture, l'application **vérifie que chaque randonnée hors ligne est complète** : « prête hors ligne », ou « incomplète, à recharger ». À la fin du téléchargement, elle conseille de revérifier avant le départ, avec du réseau.
- **C-09** Le fond vectoriel est **réservé aux utilisateurs connectés** : un visiteur ne peut pas l'utiliser (décision de Gregory, 12/12/2026). Avec une source directe (`C-22`), c'est l'interface qui ne le propose pas ; la source, elle, est publique.

- **C-24** **Ajouter un bivouac ou un POI sans réseau** (demande de Gregory, 24/12/2026) : il est gardé sur l'appareil, puis envoyé au serveur dès que Traceo répond. C'est la seule création possible hors ligne (exception à `H-11`).

## Mise en œuvre de C-24 (24/12/2026, choix à valider par Gregory)

- **Quand** : réseau absent, ou serveur sans réponse claire (15 s au plus). Le point reste sur la carte avec une petite **flèche bleue**, même après un arrêt de l'application. Le même mécanisme sert hors suivi si le réseau se perd ; pas pour un point de trace converti en bivouac, qui a besoin du serveur.
- **Envoi** : automatique, **application ouverte** (au lancement, au retour du réseau, puis toutes les minutes en cas d'échec) ; iOS ne permet pas l'envoi application fermée. Chaque point porte un identifiant (`clientId`) : une réponse perdue ne crée pas de doublon.
- **Délai de 24 h** : compté depuis l'arrivée sur le serveur, pas depuis la création sur le terrain. Altitude calculée à ce moment aussi.
- **Avant l'envoi** : le point se modifie, se déplace et se supprime sur l'appareil. **Pas de photos** : elles s'ajoutent une fois le point envoyé.
- **Règle des 50 m** : vérifiée sur l'appareil avec les points qu'il connaît, puis par le serveur. **Refusé** (un autre point créé entre-temps, par exemple), il reste sur l'appareil avec un « ! » rouge et la raison sur sa fiche ; il repart une fois modifié ou déplacé.
- **Copie de la randonnée suivie** : le point envoyé y est ajouté, pour rester visible si le réseau se perd de nouveau.
- **Où les voir** : carte, « Mes enregistrements », et leur nombre sur la page sans réseau.
- **Compte** : se déconnecter envoie d'abord ce qui peut l'être, puis prévient de ce qui serait perdu. Un autre compte qui se connecte ne les voit pas et ne les efface pas.
- **Non vérifié** : vrai iPhone.

## Mise en œuvre (lot C1-5, 23/12/2026, choix à valider par Gregory)

- **Où** : bouton dans la carte des étapes (ou la fiche d'une randonnée publique), entrée du menu ⋯ de mes randonnées, et proposition en touchant « Suivre », avec « Suivre sans enregistrer ». Liste : onglet « Hors ligne » de « Mes enregistrements », avant les favoris, et page d'accueil sans réseau.
- **Taille annoncée** : nombre de tuiles × 45 Ko, un ordre de grandeur (de moitié trop faible sur une très petite boucle d'essai). La taille des photos est exacte.
- **Très grande zone** : au-delà de 3 000 tuiles ou d'environ 46 Mo, « Continuer » lance le téléchargement suivant ; au-delà de 12 000 tuiles, la randonnée est refusée.
- **Pause et coupure** : fermer la fenêtre met en pause ; seul ce qui manque est redemandé. Si OpenFreeMap a changé la date de sa carte entre-temps, les tuiles repartent de zéro, pour ne pas mélanger deux versions.
- **Copie incomplète** : elle s'ouvre quand même sans réseau, avec un avertissement.
- **Mise à jour** : proposée quand la randonnée ou un de ses bivouacs a changé. Un nouveau POI ou bivouac de la zone n'est **pas** signalé ; « Mettre à jour » les reprend. L'ancienne copie sert jusqu'à la fin de la nouvelle.
- **En suivi** : la carte de l'appareil s'affiche d'office, avec ou sans réseau ; les autres fonds restent au choix avec du réseau. Avec du réseau, les bivouacs et POI viennent du serveur, sinon de l'appareil. Quitter le suivi sans réseau mène à la liste.
- **Plus lisible** (Q3) : « ouverte » veut dire **suivie**. Une randonnée seulement consultée en ligne, sans la suivre, voit sa copie effacée aussitôt, avec un message.
- **Relance** : la randonnée suivie et enregistrée se rouvre aussitôt depuis l'appareil, sans attendre le serveur ; la session est vérifiée en quittant le suivi.
- **Compte** : déconnexion (après confirmation), suppression du compte ou connexion d'un autre compte effacent toutes les copies. Identifiant, pseudo et rôle sont gardés sur l'appareil pour l'ouverture sans réseau, jamais le mot de passe.
- **Administrateur** : pas de mise hors ligne de la randonnée privée d'un autre. La mise hors ligne est une activité du journal (`offline`).
- **Export GPX sans réseau** : lot C1-6, voir `C-14` dans [gpx.md](gpx.md).
- **Textes juridiques** : lot C1-7, voir [confidentialite.md](confidentialite.md) et [cgu.md](cgu.md).
- **Non vérifié** : vrai iPhone, vraie randonnée de plusieurs jours, stockage plein.

## Explicitement exclu

- Pas de modification de la trace hors ligne (`H-11`).

## Contraintes

- **Tuiles OSM (vérifié le 12/12/2026)** : la [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/) **interdit le hors ligne et le pré-téléchargement** sur `tile.openstreetmap.org` (« Offline use is not permitted on tile.openstreetmap.org »). Le fond OpenStreetMap reste utilisable en ligne. **Résolu** : le hors ligne repose sur le fond vectoriel (voir la décision ci-dessous).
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
| H-27 | Retirée le 23/12/2026 : plus de courbes de niveau. | |
| H-11 | Hors ligne, la consultation est en lecture seule, sauf l'ajout d'un bivouac ou d'un POI (`C-24`). | Évite la gestion de conflits de synchronisation. |

### Source des tuiles hors ligne : décision

**Seul le fond vectoriel est disponible hors ligne** ; OSM standard, OpenTopoMap et le satellite restent utilisables en ligne uniquement (décision de Gregory, 12/12/2026).

> **Changé le 23/12/2026** (décisions de Gregory) : la carte ne vient plus de son serveur ; l'appareil la télécharge directement chez **[OpenFreeMap](https://openfreemap.org)** (`C-22`), service gratuit, sans compte et sans garantie, et les **courbes de niveau sont abandonnées**. Vérifications : [plan C1](plan-phase-c1.md), section 2. L'hébergement décrit ci-dessous est celui de la décision du 12/12/2026, gardé pour mémoire ; le reste (vectoriel, Leaflet) tient toujours.

**Tuiles vectorielles auto-hébergées** sur le serveur de Gregory (par ex. un fichier PMTiles de la région, généré par Protomaps), affichées avec un plugin Leaflet (décision de Gregory, 12/12/2026) : `protomaps-leaflet`, Leaflet étant gardé (décision de Gregory, 23/12/2026). Conséquences :

- **Zoom 19** : en vectoriel, les données s'arrêtent en général vers le zoom 14 ou 15 et restent nettes quand on agrandit jusqu'au zoom 19. La règle « jusqu'au zoom 19 » est donc respectée à l'écran sans télécharger ces niveaux.
- **Stockage** : bien plus faible que l'estimation raster ci-dessus (à mesurer sur une vraie randonnée).
- **Relief** : **pas de courbes de niveau** (décision de Gregory, 23/12/2026, qui annule celles du 12/12/2026 : courbes tous les 10 m, modèles nationaux). Sans réseau, le relief se lit sur le profil.
- **En ligne aussi** : ce fond peut être **choisi en ligne** par l'utilisateur, comme quatrième fond à côté d'OSM standard, d'OpenTopoMap et du satellite (décision de Gregory, 12/12/2026).

### Options étudiées (12/12/2026, historique de la décision)

Ce tableau décrit les options telles qu'elles se présentaient avant la décision ; l'ajout des courbes de niveau a été décidé ensuite.

| Option | Ce que c'est | Avantages | Inconvénients |
|---|---|---|---|
| **(a) Thunderforest** (style *Outdoors*, topographique) | Fournisseur commercial de tuiles raster basées sur OSM. Ses [conditions](https://www.thunderforest.com/terms/) autorisent le cache sur l'appareil pour le hors ligne, mais le pré-téléchargement exige un plan payant (« Small Business » ou plus). | Le plus simple : fonctionne directement avec Leaflet, style randonnée avec courbes de niveau. | Payant (prix à vérifier) ; dépendance à un tiers ; style différent d'OpenTopoMap ; interdiction de passer par un proxy de cache. |
| **(b) Tuiles vectorielles auto-hébergées** (ex. [Protomaps](https://protomaps.com/faq), un fichier PMTiles de la région sur ton serveur) | Les données OSM au format vectoriel, servies par ton propre serveur, affichées avec le plugin Leaflet `protomaps-leaflet`. | Gratuit, aucune restriction de tiers ; beaucoup plus léger : le vectoriel reste net au zoom 19 sans télécharger ces niveaux. | Pas de courbes de niveau par défaut (il faudrait ajouter une couche de relief) ; style différent d'OSM standard ; rendu plus gourmand pour le téléphone ; mise en place côté serveur. |
| **(c) Serveur de tuiles raster auto-hébergé** (rendu OSM standard, voire OpenTopoMap) | Recalculer soi-même les tuiles à partir des données OSM (et d'un modèle de terrain pour le topo). | Rendu identique à ce qu'on voit en ligne ; aucune restriction. | Lourd : base de données géographique, rendu, des dizaines à des centaines de Go de disque, maintenance des mises à jour. |

MapTiler a aussi été regardé : ses [conditions Cloud](https://www.maptiler.com/cloud/terms/) interdisent le téléchargement en masse sans accord écrit.
