# Administration

Phase : **A** par hypothèse (`H-13`). Retour à la [vue d'ensemble](README.md).
La journalisation technique (ce qui est enregistré et comment) est dans `CLAUDE.md`.

## Exigences

- **ADM-01** Il existe **un seul administrateur**. Son identifiant et son mot de passe sont définis dans le fichier `.env` et pris en compte par l'application au démarrage. Il n'est pas possible de nommer d'autres administrateurs (décision de Gregory, 12/12/2026). Le pseudo défini par `ADMIN_LOGIN` est **réservé** : aucun utilisateur ne peut s'inscrire avec (décision de Gregory, 13/12/2026).
- **ADM-10** L'administrateur est aussi un **randonneur normal** : il planifie, publie, copie comme tout utilisateur. Il a seulement des **menus supplémentaires** (décision de Gregory, 12/12/2026).
- **ADM-02** L'administrateur a accès à des **interfaces supplémentaires**, invisibles et inaccessibles pour les autres utilisateurs.
- **ADM-09** L'administrateur **voit tout le contenu**, y compris les randonnées et bivouacs **privés**. Cet accès est conservé même sans modération (décisions de Gregory, 12/12/2026). Il y accède depuis une **liste globale** des randonnées et des bivouacs de tous les utilisateurs (décision de Gregory, 13/12/2026). Il peut aussi **modifier, dupliquer et supprimer** la randonnée d'un autre utilisateur, comme son auteur ; une copie qu'il fait lui appartient (décision de Gregory, 14/12/2026).
- **ADM-03 Gestion des utilisateurs** : l'administrateur voit la liste des utilisateurs (identifiant, date d'inscription, dernière connexion, nombre de randonnées et de bivouacs).
- **ADM-04 Suppression** : l'administrateur peut supprimer un utilisateur et les données le concernant. **Exceptions conservées** (décision de Gregory, 12/12/2026) : ses **bivouacs publiés** et ses **randonnées publiées**, affichés sous le libellé « Utilisateur supprimé » (sans pseudo), ainsi que les copies faites par d'autres (elles appartiennent à ceux qui les ont faites). Ses randonnées privées, ses bivouacs privés et ses avis sont supprimés. La suppression est confirmée avant d'être exécutée et elle est définitive.
- **ADM-08** Seul l'administrateur peut modifier ou dépublier les contenus conservés d'un utilisateur supprimé. Mêmes règles que la suppression par l'utilisateur lui-même (voir [compte-utilisateur.md](compte-utilisateur.md), `T-07`, [CGU](cgu.md)).
- **ADM-12** L'administrateur **ne peut ni suspendre un compte, ni réinitialiser le mot de passe** d'un utilisateur (décision de Gregory, 12/12/2026).
- **ADM-13 Paramètres de routage** : un écran d'administration permet de régler les paramètres du profil BRouter `hiking-mountain`. Les valeurs sont **globales** (les mêmes pour tous les utilisateurs), stockées en base, et s'appliquent aux calculs suivants sans redémarrage ; les traces déjà calculées ne changent pas. Les paramètres techniques sans rapport avec la marche (`use_proposed_cycleroutes`, `add_beeline`, `turnInstructionMode`) ne sont pas exposés (décisions de Gregory, 12/12/2026 ; `H-42`). Paramètres, avec leur valeur par défaut d'après le [profil officiel](https://github.com/abrensch/brouter/blob/master/misc/profiles2/hiking-mountain.brf) :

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
- **ADM-11** Quand un utilisateur est supprimé (par lui-même ou par l'admin), **ses logs sont supprimés** avec lui. La suppression elle-même reste journalisée, sans pseudo ni e-mail (ex. « compte supprimé par l'administrateur », avec la date) (décisions de Gregory, 12/12/2026).
- **ADM-05 Lecture des logs** : l'administrateur dispose d'une interface pour lire les logs de l'application : appels au serveur et aux API, activités des utilisateurs, erreurs.
- **ADM-06** Dans l'interface de logs, l'administrateur peut filtrer par type (appel, activité, erreur), par utilisateur et par période (`H-14`).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-42 | La valeur est stockée en base (pas dans `.env`), pour pouvoir la changer depuis l'interface sans redémarrer. | « Variable dans une interface administrateur » suppose une modification à chaud. |
| H-13 | L'administration arrive dès la phase A, puisque les comptes existent dès A. | Ajoute du travail à la première phase. |
| H-14 | L'interface de logs propose des filtres simples. La demande dit seulement « lire les logs ». | Sans filtre, les logs deviennent vite illisibles. |
