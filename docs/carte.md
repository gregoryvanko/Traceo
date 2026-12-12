# Carte

Phase : **A** (utilisée par toutes les autres fonctionnalités). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-01** Afficher une carte OpenStreetMap navigable (zoom, déplacement, plein écran).
- **A-02** Rechercher un lieu par nom (ville, sommet, refuge) pour centrer la carte. Le géocodage utilise **OpenRouteService Geocoding** (décision de Gregory, 12/12/2026).
- **A-05** Si le service de géocodage est indisponible ou si son quota est atteint, un message l'indique ; le reste de la carte reste utilisable.
- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation (voir aussi [position-gps.md](position-gps.md)).
- **A-04** Changer de fond de carte si plusieurs sont proposés (ex. topographique). Le fond par défaut est OSM (`Q-09`).
- **T-03** L'attribution « © OpenStreetMap contributors » est toujours visible sur la carte (licence ODbL et politique d'usage des tuiles OSM).

## Contraintes

La [politique d'usage des tuiles OSM](https://operations.osmfoundation.org/policies/tiles/) impose une attribution visible, une application identifiable, et interdit le hors ligne et le pré-téléchargement sur `tile.openstreetmap.org`. Conséquence pour la phase C1 : voir [hors-ligne.md](hors-ligne.md).

## Contrainte de quota

Les quotas OpenRouteService sont **par service** (routage, géocodage *search*, *autocomplete*), avec une remise à zéro quotidienne, selon un [échange de 2019 sur le forum ORS](https://ask.openrouteservice.org/t/confusing-geocode-search-quota/868) (ordre de grandeur cité : 1 000 recherches par jour). Ces chiffres sont anciens et **à vérifier** dans le tableau de bord du compte ORS.

## Questions

| Id | Question | Options possibles |
|---|---|---|
| Q-08 | Recherche pendant la frappe (suggestions, endpoint *autocomplete*) ou seulement après validation (endpoint *search*) ? | (a) suggestions : plus confortable, mais beaucoup plus d'appels, donc de quota ; (b) recherche à la validation : économe ; (c) suggestions avec un délai et un minimum de 3 caractères. |
| Q-09 | Un seul fond (OSM standard) ou aussi un fond topographique (courbes de niveau) ? | Le fond OSM standard est peu lisible en montagne ; des fonds topo basés sur OSM existent chez des fournisseurs tiers. |
