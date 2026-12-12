# Publication d'une randonnée

Phase : **B**. Retour à la [vue d'ensemble](README.md). La publication des bivouacs est dans [bivouacs.md](bivouacs.md).

## Exigences

- **B-01** Une randonnée a deux visibilités seulement (décision de Gregory, 12/12/2026) :
  - **privée** (par défaut) : visible par son auteur seul (`H-29`) ;
  - **publique** : visible par tout le monde, visiteurs sans compte compris.
  Pas de lien secret, pas de partage à des personnes précises.
- **B-02** Publier demande un minimum d'informations : titre, description, région (déduite de la trace si possible), photos facultatives.
- **B-03** Dépublier retire la randonnée des recherches. Les copies déjà faites par d'autres utilisateurs restent chez eux (`H-09`).
- **B-06** Chaque contenu publié affiche son auteur (pseudo) et sa date.

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-29 | L'administrateur ne consulte pas les randonnées privées ; il peut seulement les supprimer avec le compte de leur auteur. | « Visible que par moi » exclut a priori l'admin ; à confirmer si la modération doit y accéder. |
| H-09 | Dépublier n'efface pas les copies faites par d'autres. | Équilibre entre contrôle de l'auteur et usage des copies. |

| Id | Question | Options possibles |
|---|---|---|
| Q-16 | Licence des contenus publiés (traces, textes, photos) ? | Traces routées dérivées de données ODbL ; licence des textes et photos à définir dans les CGU. |
