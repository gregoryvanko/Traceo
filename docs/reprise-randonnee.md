# Reprendre une randonnée existante

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-20** Depuis une fiche publique, reprendre la randonnée : une copie privée est créée dans « Mes randonnées », modifiable librement. **La copie est attribuée à l'utilisateur qui la fait** : il en est le propriétaire (décision de Gregory, 12/12/2026).
- **B-24** La copie survit à la suppression du compte de l'auteur de l'original. L'original reste lui aussi, et le lien « inspirée de… » continue de pointer vers lui, sous le libellé « Utilisateur supprimé » (sans pseudo).
- **B-21** La copie garde la mention de l'original (« inspirée de… »), **en texte simple, sans lien ni toucher**, que l'original soit encore public ou non (décision de Gregory, 18/12/2026, plan de la phase B). Les modifications ultérieures de l'original ne sont pas propagées (`H-10`).

### Mise en œuvre (lot B3, 22/12/2026, choix de Claude à valider)

- Bouton **« Reprendre »** (icône et texte) sur la fiche publique de la randonnée d'un autre, sans confirmation. La copie s'ouvre aussitôt, **en édition**.
- La copie reprend tout : titre (sans « (copie) »), description, trace, étapes, notes ; ses bivouacs sont **partagés** (`A-55`), y compris ceux de moins de 24 h (`B-26`). Reprendre deux fois fait deux copies.
- Mention en tête de la carte des étapes, même quand la copie est privée : « Inspirée de « titre », de pseudo. » ; « Utilisateur supprimé » pour un compte supprimé. Elle garde le **titre du jour de la reprise** : un original renommé ou redevenu privé ne révèle rien de nouveau.
- Dupliquer sa propre reprise garde la mention. Reprendre une reprise publiée désigne celle qu'on reprend, pas la première de la chaîne. La mention ne se retire pas, et reste visible de tous si la copie est publiée à son tour (permis, avec une description).
- L'administrateur qui duplique une randonnée **privée** d'un autre n'a pas de mention.
- API : `POST /api/hikes/:id/duplicate` (la même que « Dupliquer »), ouverte à toute randonnée publique ; `inspiredBy: { title, author: { id, login } }` ou `null` dans la forme complète, sans l'identifiant de l'original ; activité `copy`. L'auteur de l'original n'est pas prévenu (`H-B4`).

L'export GPX sans reprise (`B-22`) est dans [gpx.md](gpx.md).

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-10 | Une copie est indépendante de l'original. | Pas de synchronisation, plus simple ; mais l'utilisateur ne profite pas des corrections de l'auteur. |
