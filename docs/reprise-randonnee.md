# Reprendre une randonnée existante

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-20** Depuis une fiche publique, reprendre la randonnée : une copie privée est créée dans « Mes randonnées », modifiable librement. **La copie est attribuée à l'utilisateur qui la fait** : il en est le propriétaire (décision de Gregory, 12/12/2026).
- **B-24** La copie survit à la suppression du compte de l'auteur de l'original. Le lien « inspirée de… » devient alors inactif (`H-18`).
- **B-21** La copie garde un lien vers l'original (« inspirée de… »). Les modifications ultérieures de l'original ne sont pas propagées (`H-10`).

L'export GPX sans reprise (`B-22`) est dans [gpx.md](gpx.md).

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-18 | Après suppression de l'auteur original, la mention « inspirée de… » reste sans lien (ou disparaît, selon `Q-28`). | Éviter un lien vers un contenu supprimé. |
| H-10 | Une copie est indépendante de l'original. | Pas de synchronisation, plus simple ; mais l'utilisateur ne profite pas des corrections de l'auteur. |
