# Administration

Phase : **A** par hypothèse (`H-13`). Retour à la [vue d'ensemble](README.md).
La journalisation technique (ce qui est enregistré et comment) est dans `CLAUDE.md`.

## Exigences

- **ADM-01** Il existe **un seul administrateur**. Son identifiant et son mot de passe sont définis dans le fichier `.env` et pris en compte par l'application au démarrage. Il n'est pas possible de nommer d'autres administrateurs (décision de Gregory, 12/12/2026). Le pseudo défini par `ADMIN_LOGIN` est **réservé** : aucun utilisateur ne peut s'inscrire avec (décision de Gregory, 13/12/2026).
- **ADM-10** L'administrateur est aussi un **randonneur normal** : il planifie, publie comme tout utilisateur. Il a seulement des **menus supplémentaires** (décision de Gregory, 12/12/2026).
- **ADM-02** L'administrateur a accès à des **interfaces supplémentaires**, invisibles et inaccessibles pour les autres utilisateurs.
- **ADM-14 Demandes** (décisions de Gregory, 18/12/2026, `COM-03` à `COM-05` dans [bivouacs](bivouacs.md)) : un onglet « Demandes » liste les demandes en attente (modifier la fiche, déplacer ou supprimer un bivouac / POI communautaire, retirer la photo d'un autre), avec leur auteur, leur date et leur commentaire ; une modification montre chaque champ « actuel → proposé » ; l'administrateur les **accepte** (le changement est fait) ou les **refuse** sans motif ; accepter une **suppression** demande une confirmation, les autres non (décision de Gregory, 18/12/2026) ; toucher une demande ouvre la fiche du point. L'onglet affiche le nombre de demandes en attente.
- **ADM-15 Avis** (`B-35` dans [avis](avis.md), décision de Gregory, 18/12/2026 ; lot B8, choix validés par Gregory, 22/12/2026) : un onglet « Avis » (étoile) liste tous les avis, derniers écrits ou modifiés d'abord, avec leur note, leur texte, leur auteur et le contenu visé ; recherche par texte, titre ou auteur. Ceux d'une randonnée **redevenue privée** y sont aussi, marqués « caché ». Toucher un avis ouvre la randonnée ou la fiche du bivouac ; la corbeille le supprime après confirmation, sans prévenir son auteur. API : `GET /api/admin/reviews`, suppression par la route habituelle des avis.
- **ADM-09** L'administrateur **voit tout le contenu**, y compris les randonnées et bivouacs **privés**. Cet accès est conservé même sans modération (décisions de Gregory, 12/12/2026). Il y accède depuis une **liste globale** des randonnées et des bivouacs de tous les utilisateurs (décision de Gregory, 13/12/2026). Il peut aussi **modifier et supprimer** la randonnée d'un autre utilisateur, comme son auteur (décision de Gregory, 14/12/2026 ; dupliquer retiré, décision de Gregory, 22/12/2026).
- **ADM-03 Gestion des utilisateurs** : l'administrateur voit la liste des utilisateurs (identifiant, date d'inscription, dernière connexion, nombre de randonnées et de bivouacs).
- **ADM-04 Suppression** : l'administrateur peut supprimer un utilisateur et les données le concernant. **Exceptions conservées** (décision de Gregory, 12/12/2026) : ses **bivouacs et POI communautaires** et ses **randonnées publiques**, affichés sous le libellé « Utilisateur supprimé » (sans pseudo). Ses randonnées privées, ses bivouacs et POI de moins de 24 h, les photos de ce qui est supprimé, ses avis, ses favoris et son profil public sont supprimés ; un bivouac supprimé que la randonnée d'un autre utilisait y devient une fin d'étape sans bivouac (décisions de Gregory, 16/12/2026, lot 11). La suppression est confirmée avant d'être exécutée et elle est définitive. **Bivouacs et POI communautaires** (décisions de Gregory, 18/12/2026, voir `COM-13` dans [bivouacs](bivouacs.md)) : ses bivouacs et POI communautaires (plus de 24 h), avec ses photos, sont **gardés** (« Utilisateur supprimé »), comme ses photos ajoutées aux fiches d'autres ; seuls ses points de moins de 24 h et leurs photos sont supprimés ; ses demandes en attente restent, anonymes.
- **ADM-08** Seul l'administrateur peut modifier ou dépublier les contenus conservés d'un utilisateur supprimé. Il dépublie toute randonnée publique depuis le menu ⋯ de la liste globale, où elle porte la pastille « publique » (un bivouac ou un POI de moins de 24 h y est marqué « Moins de 24 h », lot B8) ; il ne publie que les siennes (lot B1, validé par Gregory, 22/12/2026). Mêmes règles que la suppression par l'utilisateur lui-même (voir [compte-utilisateur.md](compte-utilisateur.md), `T-07`, [CGU](cgu.md)).
- **ADM-12** L'administrateur **ne peut ni suspendre un compte, ni réinitialiser le mot de passe** d'un utilisateur (décision de Gregory, 12/12/2026).
- **ADM-16 Paramètres de l'application** (demande de Gregory, 23/12/2026) : l'onglet « Paramètres » (ancien onglet « Routage (BRouter) ») regroupe les réglages généraux, une section par sujet, chacune avec son bouton « Enregistrer ». Section « Bivouacs et POI » : **attente avant de rendre public** un bivouac ou un POI (`placeDelayHours`), en heures entières de 1 à 720 (30 jours), **24 h par défaut**, stockée en base (collection `appsettings`). Quand elle change, un point déjà communautaire le reste ; les autres suivent la nouvelle attente, comptée depuis leur création, et peuvent donc devenir publics aussitôt si elle est plus courte (décision de Gregory, 23/12/2026). Section « BRouter » : `ADM-13`.
- **ADM-13 Paramètres de routage** : la section « BRouter » de l'onglet « Paramètres » (`ADM-16`) permet de régler les paramètres du profil BRouter `hiking-mountain`. Les valeurs sont **globales** (les mêmes pour tous les utilisateurs), stockées en base, et s'appliquent aux calculs suivants sans redémarrage ; les traces déjà calculées ne changent pas. Les paramètres techniques sans rapport avec la marche (`use_proposed_cycleroutes`, `add_beeline`, `turnInstructionMode`) ne sont pas exposés (décisions de Gregory, 12/12/2026 ; `H-42`). Paramètres, avec leur valeur par défaut d'après le [profil officiel](https://github.com/abrensch/brouter/blob/master/misc/profiles2/hiking-mountain.brf) :

  | Paramètre | Rôle | Valeur par défaut |
  |---|---|---|
  | `hiking_routes_preference` | Pénalise les chemins hors itinéraires balisés (0,10 à 2,0) | 0,20 |
  | `SAC_scale_limit` | Difficulté maximale autorisée, échelle SAC de 0 (aucun sentier SAC) à 6 (T6) | 3 |
  | `SAC_scale_preferred` | Difficulté préférée, même échelle | 1 |
  | `consider_elevation` | Préférer peu de dénivelé | non |
  | `consider_noise` | Préférer un itinéraire calme | non |
  | `consider_river` | Préférer longer rivières et lacs | non |
  | `consider_forest` | Préférer forêts et espaces verts | non |
  | `consider_town` | Éviter les villes autant que possible | non |
  | `iswet` | Éviter les chemins boueux (temps humide) | non |
  | `allow_steps` | Autoriser les escaliers | oui |
  | `allow_ferries` | Autoriser les ferries | oui |
- **ADM-07** Les logs sont effacés automatiquement après **90 jours**, durée configurable dans `.env`.
- **ADM-11** Quand un utilisateur est supprimé (par lui-même ou par l'admin), **ses logs sont supprimés** avec lui. La suppression elle-même reste journalisée, sans pseudo ni e-mail (ex. « compte supprimé par l'administrateur », avec la date) (décisions de Gregory, 12/12/2026), mais avec l'identifiant interne du compte et le nombre de contenus effacés, pour la relier plus tard à ses contenus publiés conservés (décision de Gregory, 16/12/2026).
- **ADM-05 Lecture des logs** : l'administrateur dispose d'une interface pour lire les logs de l'application : appels au serveur et aux API, activités des utilisateurs, erreurs.
- **ADM-06** Dans l'interface de logs, l'administrateur peut filtrer par type (appel, activité, erreur), par utilisateur et par période (`H-14`).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-42 | La valeur est stockée en base (pas dans `.env`), pour pouvoir la changer depuis l'interface sans redémarrer. | « Variable dans une interface administrateur » suppose une modification à chaud. |
| H-13 | L'administration arrive dès la phase A, puisque les comptes existent dès A. | Ajoute du travail à la première phase. |
| H-14 | L'interface de logs propose des filtres simples. La demande dit seulement « lire les logs ». | Sans filtre, les logs deviennent vite illisibles. |
| H-43 | (Lot 11, validé par Gregory le 16/12/2026.) En phase A tout est privé : supprimer un compte efface **toutes** ses randonnées, ses bivouacs, ses POI et leurs photos. Le code garde déjà le contenu `public` pour la phase B. | Sans publication, la règle « publié conservé » ne garde rien aujourd'hui. |
| H-44 | (Lot 11, validé par Gregory le 16/12/2026.) Un bivouac du compte supprimé, utilisé par la randonnée d'un autre (en phase A : une copie faite par l'admin), est supprimé ; dans cette randonnée, son point devient une fin d'étape sans bivouac, comme une suppression depuis « Mes bivouacs ». | L'autre choix (le garder sous « Utilisateur supprimé ») garderait un contenu privé d'un compte supprimé. |
| H-45 | (Lot 11, validé par Gregory le 16/12/2026, reporté dans ADM-04.) Les POI et les photos suivent la règle des bivouacs : privés → supprimés avec le compte. | ADM-04 ne parle pas des POI (lot 8) ni des photos (lot 9). |
| H-46 | (Lot 11, validé par Gregory le 16/12/2026.) Depuis la liste globale, l'administrateur ouvre la fiche d'un bivouac ou d'un POI d'autrui et peut tout y faire (modifier, déplacer, photos, supprimer), comme pour les randonnées (ADM-09). | Les droits sur les bivouacs d'autrui n'étaient pas écrits ; le serveur les donnait déjà depuis le lot 8. |
