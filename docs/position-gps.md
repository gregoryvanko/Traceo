# Position GPS et consultation sur le terrain

Phases : **A** (`A-03`), **C1**. Retour à la [vue d'ensemble](README.md). **Pas de guidage.**

## Exigences

- **A-03** Centrer la carte sur la position de l'utilisateur, sur demande et après autorisation.
- **C-10** À l'ouverture de la PWA, après autorisation, la position GPS actuelle s'affiche sur la carte, avec un indicateur de précision.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI, fiches des étapes et des bivouacs, profil altimétrique.
- **C-13** Si la position est proche de la trace, le profil altimétrique peut indiquer le point correspondant (`Q-14`).
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne.

## Explicitement exclu (future app iOS)

- Suivi de position en arrière-plan, enregistrement de la trace parcourue.
- Alerte de sortie de trace, instructions de direction, estimation d'arrivée.

## Questions

| Id | Question | Options possibles |
|---|---|---|
| Q-14 | Montrer la position sur le profil altimétrique, ou est-ce déjà du guidage ? | La frontière entre « consulter » et « naviguer » est à fixer. |
