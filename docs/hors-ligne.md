# Mise hors ligne d'une randonnée

Phase : **C1**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **C-01** Depuis une randonnée (personnelle ou copiée), action « Rendre disponible hors ligne ».
- **C-02** Sont stockés sur l'appareil : la trace, les étapes, les bivouacs et POI de la randonnée, leurs descriptions, le profil altimétrique, et **la carte de la zone**.
- **C-03** La zone de carte téléchargée est un **couloir autour de la trace** (largeur à définir, ex. 1 à 2 km), sur une plage de niveaux de zoom définie (`Q-13`).
- **C-04** Avant le téléchargement, l'utilisateur voit la taille estimée. Pendant, une progression ; à la fin, une confirmation explicite « prête hors ligne ».
- **C-05** Liste des randonnées hors ligne, avec espace occupé et possibilité de supprimer.
- **C-06** Si la randonnée a été modifiée depuis sa mise hors ligne, l'utilisateur en est averti et peut mettre à jour.
- **C-07** Photos des bivouacs incluses ou non, au choix de l'utilisateur (impact sur la taille).

## Explicitement exclu

- Pas de modification de la trace hors ligne (`H-11`).

## Contraintes

- **Tuiles OSM (vérifié le 12/12/2026)** : la [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/) **interdit le hors ligne et le pré-téléchargement** sur `tile.openstreetmap.org` (« Offline use is not permitted on tile.openstreetmap.org »). Le fond OpenStreetMap reste possible, mais C1 suppose une source de tuiles OSM qui autorise le pré-téléchargement. **Bloquant pour C1** (`Q-13`).
- **PWA sur iOS** : le stockage hors ligne est soumis aux règles du navigateur d'Apple (espace disponible, éviction possible si l'app n'est pas utilisée). Justifie l'indicateur « prête hors ligne » (`C-04`). À vérifier au démarrage de C1.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-11 | Hors ligne, la consultation est en lecture seule. | Évite la gestion de conflits de synchronisation. |

| Id | Question | Options possibles |
|---|---|---|
| Q-13 | Source des tuiles hors ligne, largeur du couloir, niveaux de zoom ? Les deux fonds retenus (OSM standard et OpenTopoMap) passent par des serveurs publics ; OSM interdit le pré-téléchargement, et pour OpenTopoMap ce n'est pas confirmé. | (a) fournisseur OSM tiers qui autorise le pré-téléchargement (payant au-delà d'un seuil) ; (b) tuiles auto-hébergées (coût d'infrastructure) ; (c) tuiles vectorielles stockées par zone. |
