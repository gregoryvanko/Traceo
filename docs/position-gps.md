# Position GPS et consultation sur le terrain

Phases : **A** (`A-03`), **C1**. Retour à la [vue d'ensemble](README.md). **Pas de guidage.**

## Exigences

- `A-03` (centrer la carte sur sa position) est décrit dans [carte.md](carte.md).
- **C-10** À l'ouverture, la position GPS s'affiche sur la carte **si l'autorisation est déjà donnée**, sans déplacer la carte ; sinon, au premier appui sur le bouton. Elle est suivie tant que la carte est visible, avec un indicateur de précision (plan C1, validé par Gregory, 23/12/2026). Écran éteint, elle s'arrête : limite du web. Elle n'est jamais envoyée au serveur.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI proches de la trace (`C-02`), fiches des étapes et des bivouacs, profil altimétrique.
- **C-13** La **position de l'utilisateur est affichée sur le profil altimétrique**, au point de la trace le plus proche (décision de Gregory, 12/12/2026). Au-delà d'une distance de la trace (ex. 100 m, réglable), la position n'est plus placée sur le profil et un texte neutre « loin de la trace » s'affiche, **sans alerte** (validé par Gregory, 12/12/2026). L'alerte de hors-trace reste hors périmètre. Quand la trace se recoupe ou revient sur ses pas, on retient le point le plus proche de la **dernière position connue** (au départ, le premier passage) (plan C1, validé par Gregory, 23/12/2026).
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne.

## Explicitement exclu

- Bouton « garder l'écran allumé » (plan C1, validé par Gregory, 23/12/2026).
- Suivi de position en arrière-plan, enregistrement de la trace parcourue (future app iOS).
- Alerte de sortie de trace, instructions de direction, estimation d'arrivée (future app iOS).
