# Construction de la trace

Phases : **A** (construction), **B** (`B-23`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-10** Créer une nouvelle randonnée (titre obligatoire, description facultative).
- **A-11** Ajouter un point de passage par clic/tap sur la carte. Le premier point est le départ.
- **A-12** **Mode routé** : entre deux points de passage, la trace suit les sentiers calculés par **BRouter**, avec un profil de randonnée pédestre utilisant le paramètre **`hiking_routes_preference`** (préférence pour les itinéraires de randonnée balisés). Sa valeur est **réglable par l'administrateur** dans une interface d'administration (voir [administration.md](administration.md), `ADM-13`) (décisions de Gregory, 12/12/2026, BRouter en remplacement d'OpenRouteService ; `H-39`, `H-41`).
- **A-13** **Mode libre** : entre deux points de passage, la trace est une ligne droite (hors sentier, passage non cartographié).
- **A-14** Le mode est choisi **par segment** : un mode par défaut s'applique aux nouveaux points, et l'utilisateur peut changer le mode d'un segment existant (`H-04`).
- **A-15** Déplacer un point de passage par glisser-déposer ; les segments adjacents sont recalculés.
- **A-16** Insérer un point de passage au milieu d'un segment (en tirant sur la trace).
- **A-17** Supprimer un point de passage ; les segments adjacents sont fusionnés et recalculés.
- **A-18** Annuler / rétablir les dernières modifications.
- **A-19** Inverser le sens de la randonnée.
- **A-20** Boucler la randonnée (relier l'arrivée au départ).
- **A-21** Si le routage échoue pour un segment (aucun chemin, service indisponible, quota atteint), l'utilisateur en est informé et le segment bascule en mode libre, avec une indication visuelle distincte.
- **A-26 Mode « édition »** : la trace ne se modifie que lorsque l'utilisateur a **activé le mode « édition »** par un bouton bien visible. Hors de ce mode, toucher ou cliquer la carte ne fait que la déplacer ou sélectionner un élément Le mode « édition » existe sur **tous les appareils**, desktop compris, pour un même comportement partout (décisions de Gregory, 12/12/2026).
- **A-23 Édition tactile** (iPad, iPhone) : en mode « édition », chaque action a un équivalent au doigt (`T-14`) :
  - ajouter un point : toucher la carte ;
  - déplacer un point : le faire glisser ;
  - supprimer un point ou changer le mode d'un segment : toucher le point ou le segment pour ouvrir un petit menu ;
  - insérer un point : toucher la trace entre deux points.
- **A-24** Sur téléphone, les points et poignées sont assez grands pour être touchés précisément, et une loupe ou un réticule aide à placer un point .
- **A-25** Le profil altimétrique interactif (`A-32`) fonctionne au toucher (glisser le doigt sur le profil) et non seulement au survol.
- **T-09** L'application reste utilisable si BRouter est indisponible : l'utilisateur en est informé et peut continuer en **tracé libre** (`H-40`).
- **B-23** En construisant sa trace, ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte (voir [bivouacs.md](bivouacs.md)).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-03 | Une randonnée a un seul auteur ; pas d'édition collaborative. | La co-planification entre amis est un usage plausible. |
| H-04 | Le mode routé/libre se choisit segment par segment. | Simple pour l'utilisateur, mais à valider. |
| H-39 | BRouter est **hébergé sur le serveur de Gregory** (container Docker), avec les données des régions couvertes, au minimum France, Belgique, Espagne et Luxembourg. | « Remplacement » ne dit pas où il tourne ; le serveur public brouter.de n'est pas prévu pour un usage applicatif intensif. |
| H-41 | Le profil utilisé est le profil officiel **`hiking-mountain`** de BRouter, qui contient [`hiking_routes_preference`](https://github.com/abrensch/brouter/blob/master/misc/profiles2/hiking-mountain.brf) : valeur par défaut **0,20**, réglable de 0,10 à 2,0 (plus la valeur est haute, plus les chemins non balisés sont pénalisés). Les autres paramètres gardent leurs valeurs par défaut. | Seul ce paramètre a été demandé. |
| H-40 | En cas d'indisponibilité de BRouter, les nouveaux segments passent en mode libre et sont signalés ; ils peuvent être recalculés plus tard. | Plus de quota avec un BRouter auto-hébergé, mais le service peut tomber. |

| Id | Question | Options possibles |
|---|---|---|
