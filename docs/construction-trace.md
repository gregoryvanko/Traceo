# Construction de la trace

Phases : **A** (construction), **B** (`B-23`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-10** Créer une nouvelle randonnée (titre obligatoire, description facultative).
- **A-11** Ajouter un point de passage par clic/tap sur la carte. Le premier point est le départ.
- **A-12** **Mode routé** : entre deux points de passage, la trace suit les sentiers calculés par **OpenRouteService, profil `foot-hiking`**.
- **A-13** **Mode libre** : entre deux points de passage, la trace est une ligne droite (hors sentier, passage non cartographié).
- **A-14** Le mode est choisi **par segment** : un mode par défaut s'applique aux nouveaux points, et l'utilisateur peut changer le mode d'un segment existant (`H-04`).
- **A-15** Déplacer un point de passage par glisser-déposer ; les segments adjacents sont recalculés.
- **A-16** Insérer un point de passage au milieu d'un segment (en tirant sur la trace).
- **A-17** Supprimer un point de passage ; les segments adjacents sont fusionnés et recalculés.
- **A-18** Annuler / rétablir les dernières modifications.
- **A-19** Inverser le sens de la randonnée.
- **A-20** Boucler la randonnée (relier l'arrivée au départ).
- **A-21** Si le routage échoue pour un segment (aucun chemin, service indisponible, quota atteint), l'utilisateur en est informé et le segment bascule en mode libre, avec une indication visuelle distincte.
- **A-22** Le service hébergé accepte au plus **50 points de passage par requête** (`H-05`).
- **T-09** L'application reste utilisable (tracé par points libres) si le service de routage est indisponible ou si son quota est atteint.
- **B-23** En construisant sa trace, ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte (voir [bivouacs.md](bivouacs.md)).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-03 | Une randonnée a un seul auteur ; pas d'édition collaborative. | La co-planification entre amis est un usage plausible. |
| H-04 | Le mode routé/libre se choisit segment par segment. | Simple pour l'utilisateur, mais à valider. |
| H-05 | Au-delà de 50 points de passage, l'app découpe les requêtes de routage de façon transparente. | Limite du service hébergé. |

| Id | Question | Options possibles |
|---|---|---|
| Q-15 | Les quotas du plan gratuit d'OpenRouteService (non vérifiés ici) sont atteints : que faire ? | (a) bascule en mode libre ; (b) message et attente ; (c) plan supérieur ou instance auto-hébergée plus tard. |
