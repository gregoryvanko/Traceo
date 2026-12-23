# Construction de la trace

Phases : **A** (construction), **B** (`B-23`). Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-10** Créer une nouvelle randonnée (titre obligatoire, description facultative) ; une fois validée, la randonnée créée **s'ouvre aussitôt sur la carte**, en mode « édition » puisqu'elle est vide (A-26), pour placer directement le premier point (décision de Gregory, 18/12/2026, qui remplace « la randonnée reste dans la liste »).
- **A-11** Ajouter un point de passage par clic/tap sur la carte. Le premier point est le départ.
- **A-12** **Mode routé** : entre deux points de passage, la trace suit les sentiers calculés par **BRouter**, avec le profil de randonnée **`hiking-mountain`**, dont les paramètres (préférence pour les itinéraires balisés, difficulté SAC maximale et préférée, etc.) sont **réglables par l'administrateur** dans une interface d'administration (voir [administration.md](administration.md), `ADM-13`) (décisions de Gregory, 12/12/2026, BRouter en remplacement d'OpenRouteService ; `H-41`). BRouter est **hébergé sur le serveur de Gregory, dans un container Docker**, avec les données de routage d'au moins la France, la Belgique, l'Espagne et le Luxembourg (validé).
- **A-27** **Point hors sentier** : quand un point de passage en mode routé est à plus de 10 m du sentier où BRouter s'arrête, la trace quitte le sentier au point le plus proche, va **en ligne droite** jusqu'au point, puis revient par la même ligne avant de reprendre le sentier (aller simple pour le départ et l'arrivée). Ce détour compte dans la distance, le profil et le GPX ; son altitude est interpolée (`A-35`). Même règle pour un point simple, un bivouac et une fin d'étape (demande de Gregory, 23/12/2026 ; elle ne valait que pour les arrêts, au-delà de 50 m, depuis le 15/12/2026 ; seuil de 10 m choisi par Claude, à valider). Une randonnée enregistrée avant cette règle est reliée à sa prochaine ouverture par son auteur ou l'admin. Les traces GPX importées ne changent pas.
- **A-13** **Mode libre** : entre deux points de passage, la trace est une ligne droite (hors sentier, passage non cartographié).
- **A-14** Le mode est choisi **par segment** : un mode par défaut s'applique aux nouveaux points, et l'utilisateur peut changer le mode d'un segment existant (`H-04`).
- **A-15** Déplacer un point de passage par glisser-déposer ; les segments adjacents sont recalculés.
- **A-16** Insérer un point de passage au milieu d'un segment (en tirant sur la trace).
- **A-17** Supprimer un point de passage ; les segments adjacents sont fusionnés et recalculés. Le segment fusionné prend le mode du segment qui arrivait au point supprimé (décision de Gregory, 14/12/2026).
- **A-18** Annuler / rétablir les dernières modifications. L'historique ne dure que **le temps de la session d'édition** : il est perdu à la fermeture (décision de Gregory, 13/12/2026). Il dure tant que la randonnée reste ouverte, même si l'on quitte puis reprend le mode « édition » (décision de Gregory, 14/12/2026).
- **A-19** Inverser le sens de la randonnée. La trace est retournée telle quelle, sans nouveau calcul par BRouter (décision de Gregory, 14/12/2026).
- **A-20** Boucler la randonnée (relier l'arrivée au départ). Une fois la boucle fermée, la randonnée ouverte ne montre plus qu'**une seule pastille**, mi-verte mi-noire, au lieu du départ (vert) et de l'arrivée (noir) superposés ; une arrivée seulement proche du départ garde ses deux pastilles (décision de Gregory, 18/12/2026).
- **A-21** Si BRouter ne trouve **aucun chemin** pour un segment, l'utilisateur en est informé et le segment bascule en mode libre, avec une indication visuelle distincte. Le cas où BRouter ne répond pas est traité par `T-09`.
- **A-26 Mode « édition »** : la trace ne se modifie que lorsque l'utilisateur a **activé le mode « édition »** par un bouton bien visible. Hors de ce mode, toucher ou cliquer la carte ne fait que la déplacer ou sélectionner un élément. Le mode « édition » existe sur **tous les appareils**, desktop compris, pour un même comportement partout (décisions de Gregory, 12/12/2026). Exception : une randonnée **sans aucun point** s'ouvre directement en mode « édition » (décision de Gregory, 14/12/2026).
- **A-23 Édition tactile** (iPad, iPhone) : en mode « édition », chaque action a un équivalent au doigt (`T-14`) :
  - ajouter un point : toucher la carte ;
  - déplacer un point : le faire glisser ;
  - supprimer un point : toucher le point pour ouvrir un petit menu ; ce menu propose aussi de changer le mode (sentiers ou ligne droite) du segment qui arrive à ce point (le point de départ n'en a pas), raccourci du menu du segment (décision de Gregory, 14/12/2026), et en fait un bivouac, une fin d'étape sans bivouac ou un point simple (lot 7, A-41, décision de Gregory, 15/12/2026) ;
  - insérer un point ou changer le mode d'un segment : toucher la trace pour ouvrir un petit menu (« insérer un point ici », « changer le mode ») ; à la souris, tirer sur la trace insère directement un point (décision de Gregory, 14/12/2026).
- **A-24** Sur téléphone, les points et poignées sont assez grands pour être touchés précisément, et un réticule aide à placer un point : il s'affiche sur demande, par un bouton, sur tous les appareils (décision de Gregory, 14/12/2026).
- **A-25** Le profil altimétrique interactif (`A-32`) fonctionne au toucher (glisser le doigt sur le profil) et non seulement au survol.
- **T-09** Si BRouter ne répond pas, l'utilisateur en est informé et les nouveaux segments sont tracés **en ligne droite** (mode libre) ; ils sont signalés et pourront être recalculés plus tard (validé par Gregory, 12/12/2026).
Phase B : l'ajout d'un bivouac communautaire à sa randonnée (`B-23`) est décrit dans [bivouacs.md](bivouacs.md).

## Hypothèses et questions

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-03 | Une randonnée a un seul auteur ; pas d'édition collaborative. | La co-planification entre amis est un usage plausible. |
| H-04 | Le mode routé/libre se choisit segment par segment. | Simple pour l'utilisateur, mais à valider. |
| H-41 | Le profil utilisé est le profil officiel **`hiking-mountain`** de BRouter. Ses paramètres (dont `hiking_routes_preference`) sont réglables par l'administrateur ; voir `ADM-13` dans [administration.md](administration.md). | Un réglage global, pas propre à chaque utilisateur. |
