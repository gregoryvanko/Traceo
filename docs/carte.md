# Carte

Phase : **A** (utilisée par toutes les autres fonctionnalités). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-01** Afficher une carte OpenStreetMap navigable (zoom, déplacement, plein écran).
- **A-02** Rechercher un lieu par nom (ville, sommet, refuge) pour centrer la carte (`Q-08`).
- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation (voir aussi [position-gps.md](position-gps.md)).
- **A-04** Changer de fond de carte si plusieurs sont proposés (ex. topographique). Le fond par défaut est OSM (`Q-09`).
- **T-03** L'attribution « © OpenStreetMap contributors » est toujours visible sur la carte (licence ODbL et politique d'usage des tuiles OSM).

## Contraintes

La [politique d'usage des tuiles OSM](https://operations.osmfoundation.org/policies/tiles/) impose une attribution visible, une application identifiable, et interdit le hors ligne et le pré-téléchargement sur `tile.openstreetmap.org`. Conséquence pour la phase C1 : voir [hors-ligne.md](hors-ligne.md).

## Questions

| Id | Question | Options possibles |
|---|---|---|
| Q-08 | Quel service de recherche de lieux (géocodage) ? | Choix technique, mais il a des contraintes d'usage comparables à celles des tuiles. |
| Q-09 | Un seul fond (OSM standard) ou aussi un fond topographique (courbes de niveau) ? | Le fond OSM standard est peu lisible en montagne ; des fonds topo basés sur OSM existent chez des fournisseurs tiers. |
