# Avis

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-30** Laisser un avis sur une randonnée ou un bivouac : note (1 à 5) et commentaire, avec date de passage facultative. Réservé aux utilisateurs connectés (`B-09`). **Un avis par personne** et par randonnée ou bivouac, modifiable et supprimable par son auteur ; pas d'avis sur sa propre randonnée, ni sur un POI, ni sur un bivouac de moins de 24 h (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-35** L'**administrateur peut supprimer un avis** (depuis l'avis et depuis une liste « Avis » de l'administration), sans système de signalement (décision de Gregory, 18/12/2026, plan de la phase B).

La fraîcheur des avis sur un bivouac (`B-31`) et la détection de doublons (`B-34`) sont dans [bivouacs.md](bivouacs.md).

## Mise en œuvre (lot B5)

Choix validés par Gregory (22/12/2026).

- **Commentaire obligatoire** (2 000 caractères au plus), note entière de 1 à 5 ; seule la date de passage est facultative, et jamais dans le futur.
- **Bivouac** : son créateur peut aussi donner un avis, puisque le bivouac appartient à la communauté. L'administrateur donne des avis comme tout le monde.
- **Modifier** un avis change sa date : c'est la date affichée, celle du tri (derniers écrits ou modifiés d'abord) et celle du « Dernier avis » d'un bivouac (`B-31`).
- **Administrateur** : il supprime l'avis d'un autre, sans pouvoir le réécrire ; son auteur n'est pas prévenu. L'auteur d'une randonnée ne peut ni supprimer un avis reçu, ni y répondre. La liste « Avis » de l'administration (`B-35`, lot B8) est décrite dans [administration.md](administration.md) (`ADM-15`).
- **Randonnée redevenue privée** : ses avis sont gardés, cachés, et reviennent si elle est publiée à nouveau. Randonnée ou bivouac supprimé : ses avis aussi.
- **Compte supprimé** : ses avis disparaissent et les moyennes sont recalculées ; le dialogue de suppression en dit le nombre. Les avis sont dans l'export des données (`T-07`).
- **Affichage** : section « Avis » en bas de la carte des étapes d'une randonnée publique (rappel de la note en tête, qui y mène) et de la fiche en lecture d'un bivouac communautaire. Mon avis d'abord, puis ceux des autres, 20 par page. Étoiles bleues. La note est aussi dans les résultats de la recherche.
- **Moyenne** arrondie au dixième, gardée avec la randonnée ou le bivouac ; donner un avis ne change pas sa date de modification.
- API : `GET|POST /api/<hikes|bivouacs>/:id/reviews`, `PATCH|DELETE …/reviews/:reviewId` (`server/routes/reviews.js`), la lecture (`GET`) étant ouverte aux visiteurs depuis le lot B7.

## Reporté : signalements et modération

Les **signalements** et la **modération** (file de signalements, masquage ou suppression de contenus, information de l'auteur) sont **reportés à plus tard**, hors du périmètre actuel (décision de Gregory, 12/12/2026). Les anciennes exigences `B-32` et `B-33` et l'hypothèse `H-08` sont retirées.
