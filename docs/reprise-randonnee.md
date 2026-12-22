# Reprendre une randonnée existante

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-20** Depuis une fiche publique, reprendre la randonnée : une copie privée est créée dans « Mes randonnées », modifiable librement. **La copie est attribuée à l'utilisateur qui la fait** : il en est le propriétaire (décision de Gregory, 12/12/2026).
- **B-24** La copie survit à la suppression du compte de l'auteur de l'original. L'original reste lui aussi, et le lien « inspirée de… » continue de pointer vers lui, sous le libellé « Utilisateur supprimé » (sans pseudo).
- **B-21** La copie garde la mention de l'original (« inspirée de… »), **en texte simple, sans lien ni toucher**, que l'original soit encore public ou non (décision de Gregory, 18/12/2026, plan de la phase B). Les modifications ultérieures de l'original ne sont pas propagées (`H-10`).

L'export GPX sans reprise (`B-22`) est dans [gpx.md](gpx.md).

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-10 | Une copie est indépendante de l'original. | Pas de synchronisation, plus simple ; mais l'utilisateur ne profite pas des corrections de l'auteur. |
