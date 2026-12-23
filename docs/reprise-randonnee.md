# Favoris (à la place de la reprise d'une randonnée)

Phase : **B**. Retour à la [vue d'ensemble](README.md).

> **La reprise est abandonnée** (décision de Gregory, 22/12/2026) : copier une randonnée créerait trop de doublons. `B-20`, `B-21`, `B-24` et `H-10` sont **retirées**. « Dupliquer » ses propres randonnées est **retiré aussi** (décision de Gregory, 22/12/2026) ; les copies déjà faites restent des randonnées ordinaires. À la place, on garde une randonnée publique en **favori** (`B-41`).

## Exigences

- **B-41** (décision de Gregory, 22/12/2026, qui remplace le retrait du 18/12/2026) Un utilisateur connecté ajoute la **randonnée publique**, le **bivouac** ou le **POI communautaire** d'un autre à ses **favoris** ; la liste est dans **« Mes enregistrements »**.

### Mise en œuvre (lot B3, 22/12/2026 ; choix validés par Gregory le 22/12/2026, sauf ceux marqués « à valider »)

- **Étoile** dans la barre de la randonnée ouverte, à la place du crayon, et en haut de la **fiche en lecture** d'un bivouac ou d'un POI (à valider) : vide, elle ajoute ; pleine, elle retire. Sans confirmation ni message.
- Onglet **« Favoris »** (étoile) de « Mes enregistrements », après les randonnées et les bivouacs et POI (demande de Gregory, 23/12/2026) : randonnées, bivouacs et POI **mélangés**, derniers ajoutés d'abord, avec leur icône, leur auteur, et distance et D+ d'une randonnée ; **filtre par sorte** et recherche par titre, nom ou auteur (à valider). Toucher une randonnée l'ouvre, cadrée, en lecture ; toucher un bivouac ou un POI centre la carte dessus, sans ouvrir sa fiche, comme dans l'onglet des bivouacs et POI (à valider). L'étoile de la ligne retire le favori ; la ligne reste jusqu'à la prochaine ouverture de la page, pour pouvoir le remettre.
- Un favori est un **lien vers l'original**, pas une copie : il montre toujours la version actuelle.
- Randonnée **redevenue privée** : elle disparaît des favoris, sans message ; elle y revient si son auteur la publie à nouveau. Randonnée **supprimée** : le favori l'est aussi. Compte de l'auteur supprimé : la randonnée publique reste, au nom d'« Utilisateur supprimé ».
- Bivouacs et POI : **communautaires** seulement (plus de 24 h) et créés par un **autre** ; les siens sont déjà dans l'onglet « Bivouacs et POI » (à valider). Point supprimé : le favori l'est aussi ; déplacé ou modifié : le favori suit.
- Pas sur ses propres randonnées. L'administrateur : seulement les contenus des autres, comme tout le monde.
- Les favoris sont **privés** : l'auteur n'est ni prévenu ni informé de leur nombre.
- Ils sont supprimés avec le compte et inclus dans l'export des données (`T-07`)  ; les CGU et la politique de confidentialité en parlent depuis le lot B8.
- API : `PUT` et `DELETE /api/<hikes|bivouacs|pois>/:id/favorite` (`400 FAVORITE_NOT_ALLOWED`), `GET /api/account/favorites` → `{ favorites }`, champ `favorite` de la forme complète d'une randonnée, `favorite` et `canFavorite` de la fiche d'un point. Collection `favorites`.

L'export GPX de la randonnée d'un autre (`B-22`) est gardé (décision de Gregory, 22/12/2026) : [gpx.md](gpx.md).
