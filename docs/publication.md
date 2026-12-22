# Publication d'une randonnée

Phase : **B**. Retour à la [vue d'ensemble](README.md). La publication des bivouacs est dans [bivouacs.md](bivouacs.md).

## Exigences

- **B-01** Une randonnée a deux visibilités seulement (décision de Gregory, 12/12/2026) :
  - **privée** (par défaut) : visible par son auteur et par l'**administrateur**, qui voit tout (`ADM-09` ; décision de Gregory, 12/12/2026) ;
  - **publique** : visible par tout le monde, visiteurs sans compte compris.
  Pas de lien secret, pas de partage à des personnes précises.
- **B-02** Publier demande un minimum d'informations : titre, description et **une trace** (décision de Gregory, 22/12/2026), **sans région** (la recherche par zone de carte suffit, (décision de Gregory, 18/12/2026, plan de la phase B)), pas de photos propres à la randonnée : seuls ses bivouacs et POI en ont (`A-52`, décision de Gregory, 15/12/2026).
  - **Mise en œuvre (lot B1, choix validés par Gregory, 22/12/2026)** : « Publier » et « Rendre privée » sont dans le menu ⋯ de « Mes randonnées ». Le dialogue « Publier » rappelle ce qui devient public et permet de compléter la description. API : `PATCH /api/hikes/:id` avec `visibility` (`400 PUBLISH_INCOMPLETE` sans description, y compris si on vide celle d'une randonnée déjà publique). Sans trace (distance nulle) : `400 PUBLISH_WITHOUT_TRACK`. Une randonnée **déjà publique** ne peut pas non plus perdre toute sa trace : l'enregistrement est refusé avec un message, et la dernière version publique reste (choix de Claude, à valider). La date de publication (`publishedAt`, `B-06`) est celle de la dernière publication ; elle est effacée quand la randonnée redevient privée.
  - **Seul l'auteur publie** ; l'administrateur peut rendre privée la randonnée d'un autre (`ADM-08`), jamais la publier à sa place (`403 PUBLISH_FORBIDDEN`) (validé par Gregory, 22/12/2026).
  - Depuis le lot B2, une randonnée publique est visible de tous les **connectés** (carte et fiche, `B-13`, `B-15`) ; les visiteurs sans compte la verront au lot B7.
- **B-03** Dépublier retire la randonnée des recherches. Les copies déjà faites par d'autres utilisateurs restent chez eux (`H-09`).
- **B-25** Une randonnée **déjà publique** reste modifiable par son auteur (et l'administrateur) : chaque modification est publique tout de suite, sans brouillon (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-26** Un bivouac de **moins de 24 h** (`COM-01`) utilisé par une randonnée publique est visible **sur la fiche de cette randonnée** ; il n'apparaît sur la couche communautaire qu'après ses 24 h (décision de Gregory, 18/12/2026, plan de la phase B). Mise en œuvre (lot B2) : sa fiche et ses photos se lisent alors depuis la randonnée, sans modification, photo ajoutée ni demande (`readOnly`).
- **B-27** **Lien de partage** (demande de Gregory, 18/12/2026) : une randonnée **publique**, un **bivouac** ou un **POI communautaire** se partagent par un lien qui ouvre leur fiche, y compris pour un visiteur sans compte. Bouton « Partager » sur la fiche (menu de partage sur téléphone, copie du lien sinon). Pas de lien secret pour une randonnée privée (`B-01`) ; un bivouac ou un POI de moins de 24 h n'a pas encore de lien. Randonnée redevenue privée, contenu supprimé : « n'est plus public ». Pas de référencement par les moteurs de recherche. Ouvert aux visiteurs au lot B7 (choix validés par Gregory, 18/12/2026).
- **B-08** Licence : l'utilisateur accorde à Traceo une **licence d'utilisation non exclusive, gratuite et sans limite de durée** sur **tout ce qu'il envoie**, publié ou privé (traces, textes, bivouacs, avis, photos), comme indiqué dans les [CGU](cgu.md). Gregory considère ce simple droit d'usage compatible avec la licence ODbL des données OSM ; l'attribution OSM reste obligatoire (décisions de Gregory, 12/12/2026).
- **B-06** Chaque contenu publié affiche son auteur (pseudo) et sa date. Pour un compte supprimé, le libellé « Utilisateur supprimé » remplace le pseudo (`T-07`).

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-09 | Dépublier n'efface pas les copies faites par d'autres. | Équilibre entre contrôle de l'auteur et usage des copies. |
