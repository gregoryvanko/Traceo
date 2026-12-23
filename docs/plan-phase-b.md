# Traceo : plan de développement de la phase B (communauté)

> Version **v1.9 du 22/12/2026** : lots **B1** à **B8 développés** (voir [publication.md](publication.md), [recherche.md](recherche.md), [reprise-randonnee.md](reprise-randonnee.md), [avis.md](avis.md), [compte-utilisateur.md](compte-utilisateur.md) et [landing-page.md](landing-page.md)) ; le lot B3 devient **favoris et export**, la reprise étant abandonnée (décision de Gregory, 22/12/2026), le lot **B9** est déroulé côté Claude ([recette-phase-b.md](recette-phase-b.md)), restent les essais de Gregory. Réponses de Gregory du 18/12/2026 intégrées (section 3) et reportées dans les specs ; plus aucun point ouvert. Établi à partir de `dev` après la clôture de la phase A (specs `docs/*.md`, `CLAUDE.md`, décisions des bivouacs communautaires du 18/12/2026).
> Les choix proposés sont en section 3, les contradictions entre specs en section 2. Selon la règle de Gregory (18/12/2026), **un choix sans réponse vaut accord** avec l'option recommandée ; les specs seront mises à jour une fois les réponses reçues, dans cette même PR.

## 1. Périmètre de la phase B

**Inclus** (d'après les specs) :

| Domaine | Exigences | Spec |
|---|---|---|
| Publication | B-01, B-02, B-03, B-06, B-08 | [publication.md](publication.md) |
| Visiteur, lecture publique | B-09, LP-20, LP-21, LP-22, T-06, A-08 (traces publiques des autres) | [recherche.md](recherche.md), [landing-page.md](landing-page.md), [carte.md](carte.md) |
| Recherche | B-10, B-11 (sans difficulté) | [recherche.md](recherche.md) |
| Fiches publiques | B-13 (randonnée), B-14 (bivouac), B-07 (avertissement) | [recherche.md](recherche.md), [bivouacs.md](bivouacs.md) |
| Favoris et export (reprise B-20, B-21, B-24 **abandonnée** le 22/12/2026) | B-41, B-22 | [reprise-randonnee.md](reprise-randonnee.md), [gpx.md](gpx.md) |
| Bivouacs communautaires | B-12 (couche), B-31 (fraîcheur) ; B-23 **déjà fait** (COM-08) ; B-04, B-05, B-34 **caduques** (COM-01, COM-09) | [bivouacs.md](bivouacs.md) |
| Avis | B-30, B-31 | [avis.md](avis.md) |
| Compte | B-40 (profil public), T-07 (export et suppression complétés : avis, profil) ; B-41 (favoris) : lot B3 | [compte-utilisateur.md](compte-utilisateur.md) |
| Administration | ADM-04, ADM-08 (contenus conservés d'un compte supprimé), ADM-09 (visibilité dans les listes globales) | [administration.md](administration.md) |
| Textes | CGU et politique de confidentialité mis à jour (bivouacs communautaires, publication, avis, profil public), reportés en B le 18/12/2026 ; landing LP-02 (« partager ») | [cgu.md](cgu.md), [confidentialite.md](confidentialite.md) |

**Exclu** : copie d'une randonnée (22/12/2026), signalements et modération (« plus tard », README §4), durée et difficulté (filtre B-11 par difficulté compris), réglementation du bivouac, messagerie, notifications ; fond vectoriel, hors ligne et position GPS (C1).

**Déjà en place depuis la phase A** (à réutiliser, pas à refaire) :
- champ `visibility` (`private` / `public`) sur la randonnée, toujours `private` aujourd'hui ; une copie est remise en `private` ;
- la suppression de compte (`account-deletion.js`) garde déjà les randonnées `public` (H-43) ;
- bivouacs et POI communautaires, demandes, règle des 50 m, ajout d'un bivouac communautaire à sa trace (COM-01 à COM-14, ADM-14) ;
- traces et icônes de la zone visible (A-08), groupe commun de marqueurs ;
- export GPX et ZIP (lot 10), export des données (lot 12).

## 2. Contradictions et points flous relevés dans les specs

| # | Où | Constat | Proposition |
|---|---|---|---|
| X1 | Mémoire du projet (« en suspens ») | « Pouvoir ajouter à sa randonnée le bivouac public d'un autre » est **déjà fait** par COM-08 (18/12/2026). | Retiré du plan ; noté comme acquis. |
| X2 | README §8, critère B-1 | « Publie une randonnée **et deux bivouacs** » : on ne publie plus un bivouac, il devient communautaire **24 h après sa création** (COM-01). | Réécrire : « crée deux bivouacs ; après 24 h, un second utilisateur les trouve… ». Tests automatiques en avançant la date ; test manuel avec l'admin ou en attendant 24 h. |
| X3 | B-10 vs LP-22, critère B-1 | B-10 ne parle que de **randonnées** ; LP-22 et le critère B-1 cherchent aussi des **bivouacs** par texte. | Recherche texte sur les randonnées publiques **et** les bivouacs / POI communautaires (par nom). Voir Q7. |
| X4 | B-14 vs COM-11 | B-14 : la fiche d'un bivouac montre « les randonnées qui l'utilisent » ; COM-11 : seulement **le nombre** de celles des autres, sans titre. | **Tranché (Q4)** : seulement le **nombre** de randonnées publiques qui l'utilisent, ni titres ni nombre des privées. |
| X5 | T-07, ADM-04, CGU, confidentialité | Parlent encore de « bivouacs **publiés** / **privés** », notions retirées le 18/12/2026. | Reformuler au lot B8 en « bivouacs et POI communautaires / de moins de 24 h ». |
| X6 | B-40 | « Randonnées et bivouacs **publiés** » sur le profil. | « Randonnées publiques et bivouacs / POI communautaires créés par lui ». |
| X7 | A-52 | Les photos « exigent le jeton comme toute l'API » et ne sont jamais mises en cache ; or un visiteur doit voir les photos des points communautaires (B-09, B-14). | Photos d'un point **communautaire** lisibles sans jeton ; celles d'un point de moins de 24 h restent protégées. Voir Q10. |
| X8 | COM-01 vs publication | Une randonnée publique peut utiliser un bivouac **de moins de 24 h** (encore caché des autres). Que voit le lecteur de la fiche publique ? | Voir Q3. |
| X9 | B-21 / B-03 | Lien « inspirée de… » vers un original **dépublié** ou **supprimé** : rien n'est dit. | Lien affiché seulement si l'original est public ; sinon « inspirée d'une randonnée qui n'est plus publique ». Voir Q6. |
| X10 | Avis sans modération (README §4) | Avis visibles de tous, sans signalement ni modération : un avis injurieux resterait en ligne. | Minimum : l'admin peut supprimer un avis (ce n'est pas un système de signalement). Voir Q9. |
| X11 | B-02 | « Région déduite de la trace si possible » : aucun service ne le fait aujourd'hui (ORS ne sert qu'au géocodage). | Voir Q2. |
| X12 | A-08 | En phase A, un toucher sur une trace **ouvre la randonnée** (la sienne) ; la trace publique d'un autre ne s'édite pas. | Toucher la trace d'un autre ouvre sa **fiche publique** en lecture. |
| X13 | B-40 | « Avatar facultatif » : nouvelle photo, nouveau traitement, nouvelle donnée personnelle. | Voir Q11. |

## 3. Choix et questions

> Réponses de Gregory du 18/12/2026 : Q4, Q6 et Q12 tranchés autrement que recommandé ; Q5 d'abord retiré, puis **rétabli** par Gregory (un lien pour partager une randonnée et la voir sans compte) ; **tous les autres validés** avec l'option recommandée.

| # | Question | Options | Recommandée |
|---|---|---|---|
| Q1 | **Ordre des lots** | **A** : fonctions d'abord pour les connectés, ouverture aux visiteurs ensuite (un seul lot qui ouvre les routes publiques, testé d'un bloc). **B** : visiteur d'abord (LP-20), puis on ajoute les fonctions. **C** : par critère de fin de phase (publication + recherche, puis reprise, puis avis). | **A**, plus sûr côté sécurité : on ouvre l'API une seule fois, quand on sait tout ce qu'il faut ouvrir. |
| Q2 | **Région** d'une randonnée publique (B-02) | **A** : pas de région, la recherche par zone de carte suffit. **B** : pays + région déduits du départ par géocodage inverse ORS (`/reverse`, même clé), modifiables. **C** : champ libre saisi par l'auteur. | **A** (le plus simple ; la carte sert déjà de filtre). **B** si la recherche texte doit trouver « Pyrénées ». |
| Q3 | Bivouac de **moins de 24 h** dans une randonnée publique (X8) | **A** : il apparaît sur la fiche de la randonnée (le lecteur le voit dans ce contexte), sans être sur la couche communautaire avant 24 h. **B** : publier rend tous ses bivouacs communautaires tout de suite. **C** : caché jusqu'à 24 h, l'étape s'affiche « fin d'étape ». | **A**, cohérent avec R7 (qui reprend un point caché le voit). |
| Q4 | Randonnées affichées sur la fiche d'un bivouac (X4) | **Tranché** : le **nombre de randonnées publiques** qui l'utilisent, rien d'autre. | Décision de Gregory. |
| Q5 | **Lien partageable** vers une fiche publique | **A** : adresse `APP_URL/#hike=<id>` (et `#bivouac=<id>`), ouvrable par un visiteur. **B** : pas de lien, on passe par la recherche. | **Tranché** : un **lien de partage** d'une randonnée, ouvrable **sans compte** (Gregory, 18/12/2026, qui revient sur « pas de lien »). Détails validés : randonnée **publique**, **bivouac** et **POI** communautaires (pas de moins de 24 h), bouton « Partager », « n'est plus public » sinon, pas de référencement, lot B7 (B-27). |
| Q6 | Lien « inspirée de… » si l'original n'est plus public (X9) | **A** : texte sans lien (« une randonnée qui n'est plus publique »). **B** : le lien disparaît. | **Sans objet depuis le 22/12/2026** (reprise abandonnée). Tranché avant : la mention « inspirée de… » est **toujours un texte simple**, sans lien ni toucher, que l'original soit public ou non. |
| Q7 | **Recherche texte** (B-10, X3) | **A** : index texte MongoDB sur titre + description des randonnées publiques et nom des bivouacs / POI communautaires, une seule liste de résultats par sorte. **B** : randonnées seulement. | **A** (exigé par le critère B-1). Sans accent ni majuscule ; pas de recherche « floue » (fautes de frappe). |
| Q8 | **Avis** : règles de base (B-30) | Un avis **par personne** et par randonnée / bivouac, **modifiable et supprimable** par son auteur ; pas d'avis sur sa propre randonnée ; avis sur les bivouacs communautaires (pas ceux de moins de 24 h) ; pas d'avis sur les POI. | Comme décrit. À dire : avis sur les **POI** aussi ? avis sur sa propre randonnée ? |
| Q9 | **Avis injurieux** sans modération (X10) | **A** : l'admin supprime un avis (depuis l'avis même et une liste « Avis » de l'administration), sans signalement. **B** : rien, la modération reste « plus tard ». **C** : signalements dès la phase B. | **A** (minimum responsable, peu de code). |
| Q10 | **Photos** pour les visiteurs (X7) | **A** : photos des points communautaires lisibles sans jeton, cache navigateur court autorisé. **B** : photos réservées aux connectés (le visiteur voit « connectez-vous pour voir les photos »). | **A**, sinon B-09 (« tout voir ») n'est pas tenu. |
| Q11 | **Avatar** du profil public (B-40, X13) | **A** : pas d'avatar, une pastille avec l'initiale du pseudo. **B** : photo envoyée (même traitement `sharp`, carrée 256 px). | **A** (moins de données personnelles, pas de modération d'images). |
| Q12 | **Favoris** (B-41) | **A** : favoris de randonnées et de bivouacs, liste dans « Mes randonnées » (onglet ou filtre « Favoris ») ; supprimés avec le compte ; inclus dans l'export. **B** : randonnées seulement. | **Tranché** : d'abord **pas de favoris** (18/12/2026), puis **favoris de randonnées, de bivouacs et de POI**, à la place de la reprise (décision de Gregory, 22/12/2026). |
| Q13 | Modifier une randonnée **déjà publique** | **A** : l'auteur la modifie librement, les changements sont publics tout de suite (le dernier enregistrement gagne). **B** : brouillon séparé à republier. | **A** (B ferait deux versions de chaque randonnée). |
| Q14 | Traces publiques des autres sur la carte (A-08) | Traces publiques de tous à partir du zoom 12, icônes au départ en dessous (même règle, mêmes limites 200 / 500) ; **une autre couleur** que les miennes. Couleur proposée : violet pour les miennes, **bleu-gris** pour celles des autres. | Comme décrit ; à dire si la même couleur suffit. |
| Q15 | **Protection de l'API publique** | **A** : limite simple par adresse IP sur les routes publiques (ex. 120 requêtes / minute), réponse `429`. **B** : rien de plus que maintenant. | **A** (sans elle, un robot peut aspirer tout le contenu public et charger MongoDB ; BRouter et le géocodage restent réservés aux connectés). |
| Q16 | Numérotation des lots | **A** : `B1` à `B9`. **B** : suite de la phase A (lots 15 à 23). | **A**. |

## 4. Lots, dans l'ordre proposé (Q1 option A)

Pour chaque lot : contenu, dépendances, ce qui est testable à la fin. Chaque lot donne une PR vers `dev`.

### Lot B1 : publication
- API : `PATCH /api/hikes/:id` accepte `visibility` (`private` / `public`) ; publier exige un titre et une description non vides (B-02, `400 PUBLISH_INCOMPLETE`) et une trace (`400 PUBLISH_WITHOUT_TRACK`, décision de Gregory, 22/12/2026) ; région selon Q2. Activité journalisée : `publish` / `unpublish` (objet `hike`), comme les autres activités (`create`, `update`…).
- Dépublier (B-03) : la randonnée sort des recherches ; les copies restent chez leurs auteurs.
- Front : dans le menu ⋯ de « Mes randonnées », « Publier » / « Rendre privée » (dialogue `dialog--action`) ; icône « public » sur la ligne. L'admin peut dépublier toute randonnée (ADM-08, ADM-09).
- Rien n'est encore visible des autres à la fin de ce lot (seul l'état change).
- *Dépend de* : phase A.
- *Testable* : publier sans description refusé ; dépublier ; un autre utilisateur ne voit toujours rien (lecture publique au lot B2).

### Lot B2 : fiches publiques et carte de la communauté (connectés)
- API de lecture : `GET /api/hikes/:id` renvoie une randonnée **publique** à tout connecté, en lecture (sans droit d'édition, `canEdit: false`) ; `GET /api/hikes?bbox=` ajoute les randonnées publiques des autres (Q14).
- Fiche publique d'une randonnée (B-13) : carte, profil, étapes, bivouacs (Q3), auteur et date (B-06), « Utilisateur supprimé » si besoin. Ouverte depuis la carte (X12), la recherche, un profil ou un lien de partage (Q5, ouvert aux visiteurs au lot B7).
- Fiche publique d'un bivouac (B-14) : attributs, photos, **nombre** de randonnées publiques qui l'utilisent (Q4), avertissement **B-07** sur tout bivouac communautaire. Les POI gardent leur fiche actuelle, avec le même avertissement (hypothèse : même texte).
- Couche communautaire (B-12) : existe déjà (A-56, COM-11) ; le lot vérifie seulement qu'elle reste masquable.
- *Dépend de* : B1.
- *Testable* : bob voit la randonnée publique d'alice sur la carte et dans sa fiche, ne peut pas la modifier (API `404` ou `403` sur `PUT …/track`) ; la randonnée privée d'alice reste invisible.

### Lot B3 : favoris et export
- La **reprise est abandonnée** et « Dupliquer » retiré (décision de Gregory, 22/12/2026) : trop de doublons.
- **Favoris** (B-41) : randonnées publiques, bivouacs et POI communautaires des autres, étoile dans la barre ou sur la fiche, onglet de « Mes enregistrements » ; détails dans [reprise-randonnee.md](reprise-randonnee.md).
- **Export GPX** de la randonnée publique d'un autre (B-22), depuis sa fiche.
- *Dépend de* : B2.
- *Testable* : critère B-2 réécrit ; une randonnée dépubliée quitte les favoris ; l'export d'une privée d'autrui reste `404`.

### Lot B4 : recherche
- **Développé** le 22/12/2026 ; mise en œuvre et choix dans [recherche.md](recherche.md).
- API `GET /api/search?q=&kind=hikes|places&bbox=&days=&distance=&ascent=&bivouacs=&rating=` (B-10, B-11) : recherche par morceaux de mots (Q7, modifiée par Gregory le 22/12/2026 : pas d'index texte), filtres nombre de jours, distance, D+, présence de bivouacs ; filtre « note moyenne » ajouté au lot B5 ; pagination ; 50 résultats par page.
- Front : écran « Rechercher » dans le panneau (entrée du menu hamburger + bouton loupe), liste des résultats, toucher = fiche publique et carte centrée.
- *Dépend de* : B2.
- *Testable* : critère B-1 côté recherche (randonnée et bivouacs trouvés par texte et par la carte) ; une randonnée dépubliée n'apparaît plus.

### Lot B5 : avis
- **Développé le 22/12/2026** : voir [avis.md](avis.md). Suppression des avis avec le compte et avis dans l'export faits dès ce lot (prévus au B8) ; la liste « Avis » de l'administration reste au lot B8.
- Modèle `reviews` (cible randonnée ou bivouac, auteur, note 1-5, commentaire, date de passage facultative), règles Q8 ; note moyenne et nombre d'avis dénormalisés sur la cible ; date du dernier avis sur un bivouac (B-31).
- API `GET|POST|PATCH|DELETE /api/<hikes|bivouacs>/:id/reviews` ; suppression par l'admin (Q9).
- Front : section « Avis » des fiches publiques ; filtre « note moyenne » de la recherche (B-11).
- *Dépend de* : B2 (fiches), B4 (filtre).
- *Testable* : critère B-3 côté connecté ; deux avis du même utilisateur refusés (`409 REVIEW_EXISTS`) ; moyenne recalculée à la suppression.

### Lot B6 : profil public
- **Développé le 22/12/2026** : voir `B-40` dans [compte-utilisateur.md](compte-utilisateur.md).
- Profil public (B-40) : pseudo, date d'inscription, randonnées publiques, bivouacs et POI communautaires créés (X6), avatar selon Q11 ; ouvert en touchant un pseudo. `GET /api/users/:login`.
- *Dépend de* : B2.
- *Testable* : profil d'un compte supprimé introuvable (`404`), ses contenus conservés affichent « Utilisateur supprimé ».

### Lot B7 : accès visiteur (sans compte)
- `accessControl` : ajout des routes **GET** de lecture publique à `PUBLIC_ROUTES` (randonnées publiques, bivouacs / POI communautaires de la zone, fiches, photos selon Q10, avis, profils, recherche). Chaque route publique filtre elle-même sur le contenu public ; tests qui vérifient, route par route, qu'aucun contenu privé ou de moins de 24 h ne sort sans jeton.
- Protection de l'API publique (Q15).
- **Lien de partage** d'une randonnée publique, d'un bivouac ou d'un POI communautaire (Q5, B-27) : bouton « Partager » sur la fiche (feuille de partage du téléphone, sinon copie du lien) ; le lien ouvre la fiche, visiteur compris ; randonnée devenue privée ou supprimée : message « cette randonnée n'est plus publique ».
- Front : bouton **« Voir la carte »** (LP-20) et **« Rechercher »** (LP-22) sur la landing ; application en lecture seule (pas de « Mes randonnées », pas d'édition, pas de recherche de lieux, A-02) ; toute action réservée ouvre l'invitation à se connecter ou s'inscrire (LP-21, H-23).
- *Dépend de* : B2 à B6 (on ouvre en une fois tout ce qui existe).
- *Testable* : critère B-3 côté visiteur (il voit l'avis, ne peut pas en laisser) ; un appel sans jeton à toute autre route reste `401`.

### Lot B8 : comptes, textes et administration
- **Développé le 22/12/2026** : voir `ADM-15` dans [administration.md](administration.md), [cgu.md](cgu.md), [confidentialite.md](confidentialite.md) et [landing-page.md](landing-page.md). La suppression et l'export des avis et des favoris existaient depuis les lots B3 et B5.
- Suppression de compte (T-07, ADM-04, ADM-08) : avis supprimés, profil supprimé, randonnées publiques gardées « Utilisateur supprimé », modifiables ou dépubliables par l'admin seul.
- Export (T-07) : ajouter les avis à `donnees.json`.
- Administration : colonne visibilité dans les listes globales ; liste « Avis » si Q9 = A.
- Textes : CGU et politique de confidentialité (favoris, clause des randonnées copiées à retirer, bivouacs communautaires, 24 h, demandes, publication, avis, profil public, photos visibles des visiteurs), **nouvelles versions** (`server/legal.js`, avis une fois par navigateur) ; landing LP-02 (« partager avec la communauté »), LP-03 déjà présent. Reformulations X5, X6.
- *Dépend de* : B5, B6, B7.
- *Testable* : après suppression d'un compte, ses avis ont disparu, ses randonnées publiques restent.

### Lot B9 : recette de fin de phase B
- **Déroulé le 22/12/2026** dans l'environnement de Claude : voir [recette-phase-b.md](recette-phase-b.md) ; restent les essais de Gregory sur ses appareils.
- Dérouler les 3 critères du README §8 (critère B-1 réécrit, X2) sur ordinateur, iPad et iPhone, avec deux comptes et un visiteur ; corriger, puis figer. Déroulé dans `docs/recette-phase-b.md`.

## 5. Dépendances (résumé)

```
B1 ─ B2 ─┬─ B3 ───────────────┐
         ├─ B4 ─ B5 ──────────┤
         └─ B6 ───────────────┴─ B7 ─ B8 ─ B9
```

Parallélisables : B3, B4 et B6 dès que B2 existe ; la rédaction des textes de B8 à tout moment.

## 6. Hypothèses faites pour ce plan

- H-B1 : même façon de travailler qu'en phase A (une PR par lot ou plus, choix validés en un seul message, fusion avec le feu vert de Gregory).
- H-B2 : aucune migration de données : les randonnées existantes restent privées ; les bivouacs et POI suivent déjà les règles communautaires.
- H-B3 : la future app iOS utilisera les mêmes routes publiques : aucune donnée de lecture n'est rendue par le serveur en HTML.
- H-B4 : pas de notification (ni e-mail ni dans l'application) quand quelqu'un met ma randonnée en favori, ou laisse un avis.
- H-B5 : une randonnée publique reste éditable par son auteur et par l'admin seulement ; les avis ne donnent aucun droit d'édition.
- H-B6 : la recherche et les fiches restent en FR/EN pour l'interface ; les textes des utilisateurs ne sont pas traduits (T-04).

## 7. Biais de ce plan

- **Biais sécurité** : j'ai repoussé l'accès visiteur (B7) en fin de phase pour n'ouvrir l'API qu'une fois. Conséquence : le bouton de la landing, très visible, arrive tard ; l'option Q1 B l'avance.
- **Biais d'exhaustivité** : toutes les exigences B sont incluses ; profil public et avis pourraient être repoussés si Gregory veut d'abord « publier, trouver, garder en favori » (critères B-1 et B-2).
- **Biais de développeur** : le découpage suit les API ; une démo « communauté » complète n'existe qu'à partir de B3.
- **Biais de simplicité** : plusieurs recommandations (pas de région, pas d'avatar, pas de recherche floue) visent le moins de code possible, au prix d'une recherche moins riche.
