# Position GPS et consultation sur le terrain

Phases : **A** (`A-03`), **C1**. Retour à la [vue d'ensemble](README.md). **Pas de guidage.**

## Exigences

- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation.
- **C-10** À l'ouverture de la PWA, après autorisation, la position GPS actuelle s'affiche sur la carte, avec un indicateur de précision.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI, fiches des étapes et des bivouacs, profil altimétrique.
- **C-13** La **position de l'utilisateur est affichée sur le profil altimétrique**, au point de la trace le plus proche (décision de Gregory, 12/12/2026). Si l'utilisateur est loin de la trace, le profil l'indique simplement, sans alerte (`H-28`).
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne.

## Explicitement exclu (future app iOS)

- Suivi de position en arrière-plan, enregistrement de la trace parcourue.
- Alerte de sortie de trace, instructions de direction, estimation d'arrivée.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-28 | Au-delà d'une distance de la trace (ex. 100 m, à régler), la position n'est plus placée sur le profil ; un texte neutre « loin de la trace » s'affiche. Ce n'est pas une alerte de hors-trace, qui reste hors périmètre. | Sinon le point sur le profil serait trompeur. |
