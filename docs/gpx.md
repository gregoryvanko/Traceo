# Import et export GPX

Phases : **A** (import/export), **B** (`B-22`), **C1** (`C-14`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **T-08** Format d'échange de référence : GPX 1.1.

### Import

- **A-60** Importer un fichier GPX pour créer une randonnée :
  - une trace (`trk`) devient la trace de la randonnée ;
  - une route (`rte`) devient une suite de points de passage ;
  - les waypoints (`wpt`) deviennent des POI, ou des bivouacs si l'utilisateur le choisit (`H-07`).
- **A-61** Une trace importée est modifiable. Les segments importés sont en mode libre et gardent leur géométrie d'origine (pas de recalcul automatique).
- **A-62** Si le fichier contient plusieurs traces, l'utilisateur choisit de les fusionner (une trace = une étape) ou d'en garder une seule.
- **A-63** Signaler clairement un fichier invalide ou vide.

### Export

- **A-64** Exporter une randonnée en GPX :
  - toute la randonnée, avec **au moment de l'export le choix du format multi-jours** (décision de Gregory, 12/12/2026) :
    1. une seule trace (`trk`) avec un segment (`trkseg`) par jour ;
    2. une trace (`trk`) par jour, dans un seul fichier (proposé par défaut, `H-30`) ;
    3. un fichier par jour (`H-31`) ;
  - ou une étape seule ;
  - les bivouacs et POI en waypoints (`wpt`), avec nom et description.
- **A-65** Le GPX exporté est lisible par les applications de randonnée et GPS courants (critère : ouverture testée dans au moins deux applications tierces à choisir).
- **B-22** Exporter le GPX d'une randonnée publique sans la reprendre. Réservé aux utilisateurs connectés : un visiteur sans compte ne peut pas exporter.
- **C-14** Exporter le GPX depuis le téléphone, y compris hors ligne.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-30 | Le format « une trace par jour dans un fichier » est proposé par défaut. | C'est le plus largement compris par les applications tierces ; à confirmer. |
| H-31 | Le format « un fichier par jour » est livré dans une archive ZIP, et chaque fichier ne contient que les bivouacs et POI de son jour. | Un téléchargement unique est plus simple, surtout sur iPhone. |
| H-07 | Les waypoints importés deviennent des POI, convertibles en bivouacs. | GPX n'a pas de notion standard de « bivouac ». |

| Id | Question | Options possibles |
|---|---|---|
| Q-16 | Licence des contenus exportés et publiés ? | Les traces routées sont dérivées de données OSM (ODbL) ; une attribution est à prévoir dans les fichiers exportés. |
