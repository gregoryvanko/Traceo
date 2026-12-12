# Mise hors ligne d'une randonnée

Phase : **C1**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **C-01** Depuis une randonnée (personnelle ou copiée), action « Rendre disponible hors ligne ».
- **C-02** Sont stockés sur l'appareil : la trace, les étapes, les bivouacs et POI de la randonnée, leurs descriptions, le profil altimétrique, et **la carte de la zone**.
- **C-03** La zone de carte téléchargée est un **couloir le plus fin possible autour de la trace**, et **tous les niveaux de zoom** sont disponibles hors ligne, pour zoomer et dézoomer librement (décisions de Gregory, 12/12/2026). Hors du couloir, la carte est vide aux zooms élevés. Voir l'ordre de grandeur ci-dessous et `Q-38`.
- **C-04** Avant le téléchargement, l'utilisateur voit la taille estimée. Pendant, une progression ; à la fin, une confirmation explicite « prête hors ligne ».
- **C-05** Liste des randonnées hors ligne, avec espace occupé et possibilité de supprimer.
- **C-06** Si la randonnée a été modifiée depuis sa mise hors ligne, l'utilisateur en est averti et peut mettre à jour.
- **C-07** Photos des bivouacs incluses ou non, au choix de l'utilisateur (impact sur la taille).

## Explicitement exclu

- Pas de modification de la trace hors ligne (`H-11`).

## Contraintes

- **Tuiles OSM (vérifié le 12/12/2026)** : la [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/) **interdit le hors ligne et le pré-téléchargement** sur `tile.openstreetmap.org` (« Offline use is not permitted on tile.openstreetmap.org »). Le fond OpenStreetMap reste possible, mais C1 suppose une source de tuiles OSM qui autorise le pré-téléchargement. **Bloquant pour C1** (`Q-13`).
- **PWA sur iOS** : le stockage hors ligne est soumis aux règles du navigateur d'Apple (espace disponible, éviction possible si l'app n'est pas utilisée). Justifie l'indicateur « prête hors ligne » (`C-04`). À vérifier au démarrage de C1.

## Ordre de grandeur du stockage

Estimation grossière, à vérifier sur un vrai cas. **Hypothèses** : randonnée de 3 jours, 60 km ; latitude des Alpes (45°) ; couloir de 500 m de large ; tuiles raster de 15 à 40 Ko ; trace rectiligne (une trace sinueuse demande environ 1,5 fois plus de tuiles).

| Niveaux de zoom téléchargés | Tuiles (environ) | Stockage pour un fond |
|---|---|---|
| 0 à 15 | 300 | moins de 10 Mo |
| 0 à 17 (zoom max d'OpenTopoMap) | 1 800 | 30 à 75 Mo |
| 0 à 18 | 5 200 | 80 à 200 Mo |
| 0 à 19 (zoom max d'OSM standard) | 17 000 | 250 à 700 Mo |

Le dernier niveau de zoom pèse à lui seul plus que tous les autres réunis : chaque niveau multiplie le nombre de tuiles par 2 à 4. Si les deux fonds (OSM et OpenTopoMap) sont mis hors ligne, le stockage s'additionne. Le stockage d'une PWA sur iOS est limité et peut être vidé par le système : à vérifier en phase C1.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-11 | Hors ligne, la consultation est en lecture seule. | Évite la gestion de conflits de synchronisation. |

| Id | Question | Options possibles |
|---|---|---|
| Q-13 | Source des tuiles hors ligne ? Les deux fonds retenus (OSM standard et OpenTopoMap) passent par des serveurs publics ; OSM interdit le pré-téléchargement, et pour OpenTopoMap ce n'est pas confirmé. | (a) fournisseur OSM tiers qui autorise le pré-téléchargement (payant au-delà d'un seuil) ; (b) tuiles auto-hébergées (coût d'infrastructure) ; (c) tuiles vectorielles stockées par zone. |
| Q-38 | « Tous les niveaux de zoom » : faut-il télécharger réellement jusqu'au zoom 19, ou s'arrêter au zoom 17 et **agrandir** les tuiles du zoom 17 pour les niveaux 18 et 19 (Leaflet sait le faire) ? | (a) jusqu'au 19 : image nette, mais environ 10 fois plus lourd ; (b) jusqu'au 17 avec agrandissement : 30 à 75 Mo, image un peu floue au zoom maximal ; (c) laisser l'utilisateur choisir au moment du téléchargement. |
| Q-39 | Les deux fonds sont-ils mis hors ligne, ou un seul au choix ? | (a) au choix de l'utilisateur ; (b) toujours les deux (stockage doublé) ; (c) OpenTopoMap seulement. |
