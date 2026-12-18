# Import et export GPX

Phases : **A** (import/export), **B** (`B-22`), **C1** (`C-14`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **T-08** Format d'échange de référence : GPX 1.1.

### Import

- **A-60** Importer un fichier GPX pour créer une randonnée (bouton d'import à côté du « + » de « Mes randonnées » ; la randonnée créée s'ouvre) :
  - une trace (`trk`) devient la trace de la randonnée ; ses morceaux (`trkseg`) sont **mis bout à bout**, ils ne deviennent pas des étapes (une montre en crée à chaque pause) (décision de Gregory, 16/12/2026) ;
  - une route (`rte`) devient une suite de points de passage reliés par des **segments routés**, calculés par BRouter à l'ouverture (décision de Gregory, 16/12/2026) ; un fichier qui a des traces et des routes n'importe que les traces ;
  - un waypoint (`wpt`) dont le type ou le symbole est `bivouac`, `Campground`, `Camping`, `Camp` ou `Campsite` (casse ignorée ; choix 4 validé par Gregory, 16/12/2026) à moins de 50 m d'une fin d'étape (ou du départ) devient le **bivouac** de ce point ; il **réutilise un bivouac de l'utilisateur à moins de 20 m**, sinon un bivouac est créé ; **tous les autres waypoints sont ignorés** (décisions de Gregory, 16/12/2026, qui remplacent « POI convertibles en bivouacs », `H-07`).
- **A-61** Une trace importée est modifiable. Depuis le 18/12/2026 (demande de Gregory), elle est **retracée par BRouter** au moment de l'import, pour suivre les sentiers et recevoir l'altitude, en restant fidèle au fichier :
  - **chaque paire de points consécutifs** du fichier est demandée à BRouter (seuls les doublons et les points alignés à moins de 1 m sont retirés ; au-delà de 1 000 paires, la trace est d'abord simplifiée à ~5 m) ;
  - le chemin de BRouter est gardé si sa longueur ne dépasse pas la **distance à vol d'oiseau entre ces deux points du GPX de plus de 10 % ou de 5 m** (le plus grand des deux, décision de Gregory, 18/12/2026) ; sinon, ou si BRouter ne trouve aucun chemin, la **ligne droite** du fichier est gardée (BRouter changerait trop la trace) ;
  - la ligne droite est gardée aussi si BRouter accroche l'un des deux points à **plus de 15 m** de sa position (point hors sentier, GPS imprécis), et chaque segment routé commence et finit exactement sur son point du GPX, pour que la trace reste **continue** (correctif du 18/12/2026, fichier « Hautes Fagnes ») ;
  - les paires routées qui se suivent forment des **segments routés**, les lignes droites des **segments libres** (sans recalcul automatique) ; les altitudes des lignes droites sont interpolées (A-35) ;
  - **points de passage tous les ~500 m** (décision de Gregory, 18/12/2026, au lieu de ~1 km), plus un à chaque passage d'un segment routé à un segment libre, pour que la retoucher reste local ; au-delà de 500 points de passage, les poignées sont espacées davantage (décision de Gregory, 18/12/2026) ; seule une trace dont les passages routé / ligne droite dépassent à eux seuls 500 reste en lignes droites ;
  - si BRouter ne répond pas, l'import n'est pas bloqué : la trace garde ses lignes droites (comme avant le 18/12/2026), et la panne est journalisée.
- **A-62** Si le fichier contient plusieurs traces, l'utilisateur choisit de les fusionner (une trace = une étape, nom et description de la trace = nom et note de l'étape) ou d'en garder une seule. Un fichier exporté par Traceo (attribut `creator="Traceo"`) est **fusionné d'office**, sans question (choix validé par Gregory, 16/12/2026).
- **A-63** Signaler clairement un fichier invalide ou vide.

### Export

- **A-64** Exporter une randonnée en GPX :
  - toute la randonnée, avec **au moment de l'export le choix du format multi-jours** (décision de Gregory, 12/12/2026) :
    1. une seule trace (`trk`) avec un segment (`trkseg`) par jour ;
    2. une trace (`trk`) par jour, dans un seul fichier (**proposé par défaut**) ;
    3. un fichier par jour, livré dans **une archive ZIP** ; chaque fichier ne contient que les bivouacs de son jour (celui du départ et celui du soir) ;
    (format par défaut et archive ZIP validés par Gregory, 12/12/2026) ;
  - ou une étape seule ;
  - l'export se lance depuis le **menu ⋯** de la randonnée dans « Mes randonnées » (décision de Gregory, 16/12/2026) ;
  - les **bivouacs** des étapes en waypoints (`wpt`), avec nom, description (`desc`), remarques (`cmt`), altitude et `<type>bivouac</type>` ; **aucun POI** : ils ne sont liés à aucune randonnée depuis le lot 8 (décision de Gregory, 16/12/2026) ;
  - chaque point porte l'**altitude du profil de Traceo**, estimée comprise sur les lignes droites, pour que l'application qui ouvre le fichier montre le même profil et le même D+ (choix validé par Gregory, 16/12/2026) ;
  - **GPX standard seul**, sans extension propre à Traceo (décision de Gregory, 16/12/2026) : au réimport, les segments deviennent libres et le mode routé est perdu. Le format 1 (une seule trace) réimporté perd ses étapes et ses bivouacs (conséquence acceptée du choix sur les `trkseg`).
- **A-65** Le GPX exporté est lisible par les applications de randonnée et GPS courants. Critère : ouverture testée dans **Komoot** et **Wikiloc** (décision de Gregory, 13/12/2026).
- **A-66** Tout GPX exporté contient la mention « © contributeurs OpenStreetMap (ODbL) » dans ses métadonnées.
- **B-22** Exporter le GPX d'une randonnée publique sans la reprendre. Réservé aux utilisateurs connectés : un visiteur sans compte ne peut pas exporter.
- **C-14** Exporter le GPX depuis le téléphone, y compris hors ligne.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-07 | ~~Les waypoints importés deviennent des POI, convertibles en bivouacs.~~ Remplacée le 16/12/2026 : seuls les waypoints `<type>bivouac</type>` proches d'une fin d'étape sont repris (A-60). | GPX n'a pas de notion standard de « bivouac ». |
