# Import et export GPX

Phases : **A** (import/export), **B** (`B-22`), **C1** (`C-14`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **T-08** Format d'échange de référence : GPX 1.1.

### Import

- **A-60** Importer un fichier GPX pour créer une randonnée (bouton d'import à côté de la recherche de « Mes randonnées » ; la randonnée créée s'ouvre) :
  - une trace (`trk`) devient la trace de la randonnée ; ses morceaux (`trkseg`) sont **mis bout à bout**, ils ne deviennent pas des étapes (une montre en crée à chaque pause) (décision de Gregory, 16/12/2026) ;
  - une route (`rte`) devient une suite de points de passage reliés par des **segments routés**, calculés par BRouter à l'ouverture (décision de Gregory, 16/12/2026) ; un fichier qui a des traces et des routes n'importe que les traces ;
  - un waypoint (`wpt`) dont le type ou le symbole est `bivouac`, `Campground`, `Camping`, `Camp` ou `Campsite` (casse ignorée ; choix 4 validé par Gregory, 16/12/2026) à moins de 50 m d'une fin d'étape (ou du départ) devient le **bivouac** de ce point ; il **réutilise un bivouac de l'utilisateur à moins de 20 m**, sinon un bivouac est créé ; **tous les autres waypoints sont ignorés** (décisions de Gregory, 16/12/2026, qui remplacent « POI convertibles en bivouacs », `H-07`).
- **A-61** Une trace importée est modifiable. Les segments importés sont en mode libre et gardent leur géométrie d'origine (pas de recalcul automatique). Elle est **simplifiée à ~5 m**, et coupée en **points de passage tous les ~500 m** (~1 km jusqu'au 18/12/2026) pour que la retoucher reste local (décisions de Gregory, 16/12/2026). Elle est affichée en **trait plein**, comme une trace routée, et reste fidèle au fichier (pas de routage BRouter) ; une ligne droite (segment libre de 2 points) aussi, depuis le 18/12/2026 (demande de Gregory) : seul le **saut** est en tirets ; le trou entre deux traces du fichier est un **saut** (hors distance et D+, A-47, décision de Gregory, 18/12/2026), et au réimport d'un export Traceo, deux `trkseg` qui ne se touchent pas redeviennent un saut (les autres fichiers gardent leurs `trkseg` bout à bout) (décision de Gregory, 18/12/2026, qui annule le routage des traces importées des PR 70 et 71). Une trace **sans altitude** reçoit celle de **BRouter**, sans changement de géométrie : un point tous les ~20 m au moins (plus le premier et le dernier), les autres interpolés (A-35) ; altitude ignorée si BRouter accroche le point à plus de 30 m (hors sentier) ; au plus 1 000 appels, un à la fois ; BRouter muet → import sans altitude (demande de Gregory, 18/12/2026).
- **A-62** Si le fichier contient plusieurs traces, l'utilisateur choisit de les fusionner (une trace = une étape, nom et description de la trace = nom et note de l'étape) ou d'en garder une seule. Un fichier exporté par Traceo (attribut `creator="Traceo"`) est **fusionné d'office**, sans question (choix validé par Gregory, 16/12/2026).
- **A-63** Signaler clairement un fichier invalide ou vide.
- **A-67** Ajouter un GPX en **étape supplémentaire** à la fin d'une randonnée existante, par un bouton d'import dans l'en-tête du panneau des étapes (demande de Gregory, 18/12/2026). Mêmes règles que A-60 à A-63 (trace d'origine, altitudes, bivouacs, choix entre plusieurs traces). Le dernier point existant devient une fin d'étape (sauf s'il est déjà un arrêt) ; si le départ du GPX est à plus de 50 m, un **saut** les relie (ligne droite en tirets qui ne compte ni dans la distance ni dans le D+ / D-, voir A-47), sinon le GPX part exactement de ce point et un wpt « bivouac » de son départ devient le bivouac de la coupure. Une seule étape ajoutée prend le nom du GPX. Le titre et la description de la randonnée ne changent pas.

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
- **B-22** Exporter le GPX de la randonnée publique d'un autre (gardé quand la reprise a été abandonnée, décision de Gregory, 22/12/2026). Réservé aux utilisateurs connectés : un visiteur sans compte ne peut pas exporter. Mise en œuvre (lot B3) : bouton d'export en tête de sa fiche, même dialogue et mêmes formats que `A-64`, bivouacs de moins de 24 h compris (`B-26`).
- **C-14** Exporter le GPX depuis le téléphone, y compris hors ligne : **un seul fichier**, toute la randonnée ou une étape ; l'archive ZIP reste réservée au mode en ligne (plan C1, validé par Gregory, 23/12/2026).
  Mise en œuvre (lot C1-6, 23/12/2026, choix à valider par Gregory) :
  - même bouton (carte des étapes, en suivi) et même dialogue qu'en ligne, sans le choix de l'archive ZIP ; le fichier est **identique à celui du serveur** (même code), à l'heure d'export près ;
  - il vient de la **copie enregistrée sur l'appareil**, dont le dialogue donne la date : une modification faite depuis n'y est pas. Une copie incomplète s'exporte aussi, seuls des morceaux de carte ou des photos y manquent ;
  - la copie sert sans réseau, quand le serveur ne répond pas en 8 secondes, et quand la randonnée est suivie depuis l'appareil, même si le réseau est revenu ;
  - iPhone et iPad : **feuille de partage** ; ailleurs, téléchargement. En ligne, l'export du serveur ne change pas ;
  - une randonnée qui n'est pas enregistrée ne s'exporte pas sans réseau : un message le dit ;
  - un export sans réseau n'est **pas journalisé** : le serveur n'en sait rien.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-07 | ~~Les waypoints importés deviennent des POI, convertibles en bivouacs.~~ Remplacée le 16/12/2026 : seuls les waypoints `<type>bivouac</type>` proches d'une fin d'étape sont repris (A-60). | GPX n'a pas de notion standard de « bivouac ». |
