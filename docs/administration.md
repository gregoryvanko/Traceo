# Administration

Phase : **A** par hypothèse (`H-13`). Retour à la [vue d'ensemble](README.md).
La journalisation technique (ce qui est enregistré et comment) est dans `CLAUDE.md`.

## Exigences

- **ADM-01** Il existe un **utilisateur administrateur**. Son identifiant et son mot de passe sont définis dans le fichier `.env` et pris en compte par l'application au démarrage.
- **ADM-02** L'administrateur a accès à des **interfaces supplémentaires**, invisibles et inaccessibles pour les autres utilisateurs.
- **ADM-03 Gestion des utilisateurs** : l'administrateur voit la liste des utilisateurs (identifiant, date d'inscription, dernière connexion, nombre de randonnées et de bivouacs).
- **ADM-04 Suppression** : l'administrateur peut supprimer un utilisateur **ainsi que toutes les données le concernant** (randonnées, bivouacs, avis, photos, favoris, profil). La suppression est confirmée avant d'être exécutée et elle est définitive.
- **ADM-05 Lecture des logs** : l'administrateur dispose d'une interface pour lire les logs de l'application : appels au serveur et aux API, activités des utilisateurs, erreurs.
- **ADM-06** Dans l'interface de logs, l'administrateur peut filtrer par type (appel, activité, erreur), par utilisateur et par période (`H-14`).
- **B-33** En phase B, l'administrateur traite aussi les signalements (voir [avis-et-moderation.md](avis-et-moderation.md)).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-13 | L'administration arrive dès la phase A, puisque les comptes existent dès A. | Ajoute du travail à la première phase. |
| H-14 | L'interface de logs propose des filtres simples. La demande dit seulement « lire les logs ». | Sans filtre, les logs deviennent vite illisibles. |
| H-08 | La modération (phase B) est assurée par l'administrateur. | Un seul rôle à privilège, pas de rôle « modérateur » distinct. |

| Id | Question | Options possibles |
|---|---|---|
| Q-20 | Un seul administrateur (celui du `.env`), ou peut-il donner le rôle à d'autres utilisateurs ? | (a) un seul, défini par `.env` ; (b) plusieurs, promus depuis l'interface. |
| Q-21 | L'administrateur est-il aussi un randonneur normal (il planifie, publie) ou un compte technique ? | (a) compte normal avec droits en plus ; (b) compte réservé à l'administration. |
| Q-22 | Supprimer « toutes les données » d'un utilisateur : que deviennent les randonnées que d'autres ont reprises (copies) et les bivouacs communautaires qu'il a créés et que d'autres utilisent ? | (a) les copies restent chez les autres (ce sont leurs données), les bivouacs disparaissent ; (b) tout disparaît, copies comprises ; (c) les bivouacs sont anonymisés et conservés. |
| Q-23 | Les logs eux-mêmes concernent l'utilisateur : sont-ils supprimés ou anonymisés avec lui ? | (a) supprimés ; (b) anonymisés (utile pour l'historique des erreurs) ; (c) conservés jusqu'à expiration normale. |
| Q-24 | Combien de temps garder les logs d'activité ? Journaliser toutes les activités, c'est traiter des données personnelles (RGPD). | Durée fixe (ex. 30, 90 ou 365 jours) avec purge automatique ; à mentionner dans la politique de confidentialité. |
| Q-25 | L'admin peut-il aussi suspendre un compte sans le supprimer, ou réinitialiser un mot de passe ? | Non demandé ; utile si `Q-18` (b) est retenu. |
