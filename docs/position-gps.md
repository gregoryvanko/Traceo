# Position GPS et consultation sur le terrain

Phases : **A** (`A-03`), **C1**. Retour à la [vue d'ensemble](README.md). **Pas de guidage.**

## Exigences

- `A-03` (centrer la carte sur sa position) est décrit dans [carte.md](carte.md).
- **C-10** À l'ouverture, la position GPS s'affiche sur la carte **si l'autorisation est déjà donnée**, sans déplacer la carte ; sinon, au premier appui sur le bouton. Elle est suivie tant que la carte est visible, avec un indicateur de précision (plan C1, validé par Gregory, 23/12/2026). Écran éteint, elle s'arrête : limite du web. Elle n'est jamais envoyée au serveur.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI (`C-02`), fiches des étapes et des bivouacs, profil altimétrique. Tout est en **lecture seule** ; profil, étapes, fiches et export GPX sont repliés et **ouverts à la demande** (décision de Gregory, 23/12/2026).
- **C-13** La **position de l'utilisateur est affichée sur le profil altimétrique**, au point de la trace le plus proche (décision de Gregory, 12/12/2026). On est **loin de la trace** au-delà de **20 m plus la précision du GPS du moment** (donc environ 30 à 36 m avec les mesures de l'essai) : la position n'est plus placée sur le profil, un texte neutre « loin de la trace » s'y affiche, et une **ligne rouge pointillée** relie la position au point le plus proche de la randonnée (décisions de Gregory, 23/12/2026, à la place des 100 m). Ni son ni notification : l'alerte de hors-trace reste hors périmètre. Quand la trace revient sur ses pas, la nouvelle position est comparée à la dernière mesurée pour connaître le **sens de marche**, et on retient le passage parcouru dans ce sens (demande de Gregory, 23/12/2026).
- **C-23** Pendant le suivi, les **km parcourus et restants** sur la randonnée sont toujours visibles, sans ouvrir le profil (demande de Gregory, 23/12/2026). « Parcouru » = distance le long de la trace, du départ au point le plus proche, pas la distance réellement marchée ; les sauts (transport) n'y comptent pas. Un **anneau** dans la barre, juste avant le bouton des étapes, se remplit selon la part parcourue de la distance totale et affiche ce **pourcentage** en son centre ; 100 % seulement quand il ne reste rien (demande de Gregory, 23/12/2026).
- **C-20** **Mode « suivre une randonnée »** (demande de Gregory, 23/12/2026), identique avec et sans réseau : la carte ne contient que la **randonnée suivie**, les **POI et bivouacs de la partie visible** et la **position GPS**. Ni autre randonnée, ni outil d'édition. Avec réseau, il se lance **par un bouton** (décision de Gregory, 23/12/2026), depuis une randonnée ouverte ; sans réseau, en la choisissant dans la liste (`C-21`). Il n'y a pas de guidage (`H-12`). Suivre une randonnée **non enregistrée** : l'application **propose de l'enregistrer** au démarrage ; en cas de refus, la carte peut devenir vide si le réseau se perd (décision de Gregory, 23/12/2026).
- **C-25** **Ajouter un bivouac ou un POI pendant le suivi** (demande de Gregory, 24/12/2026) : un bouton **« + »** à la place du menu ouvre le choix (bivouac, eau, point de vue, danger), puis la création habituelle (`COM-06`), avec ou sans réseau (`C-24`, [hors-ligne.md](hors-ligne.md)). Les fiches restent en lecture, sauf celles de mes points pas encore publics, pour corriger ce qui vient d'être ajouté ; les bivouacs de la trace suivie restent verrouillés (choix à valider).
- **C-21** **Sans réseau, aucune fonction des phases A et B** (demande de Gregory, 23/12/2026) : l'application s'ouvre sur la **liste des randonnées enregistrées** sur l'appareil, chacune avec la carte qui la couvre ; en choisir une ouvre le mode « suivre », avec ses fonctions en lecture (`C-12`). Avec réseau, toutes les fonctions des phases A et B sont présentes.
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne. Lot C1-1 (à valider) : une pastille « Hors ligne » apparaît sur la carte seulement sans réseau, ou quand Traceo ne répond pas ; la toucher ouvre la liste des randonnées enregistrées. Son absence veut dire « en ligne ».

## Mise en œuvre (lot C1-4, 23/12/2026, choix à valider par Gregory)

- **Bouton « Suivre »** (icône de marcheur) dans la barre d'une randonnée ouverte qui a une trace, hors édition, avec un compte. × quitte le suivi ; la randonnée reste ouverte.
- **Disparaissent** pendant le suivi : menu, recherche de lieux, panneau « Sur la carte », autres randonnées, édition, favoris, partage, avis, profils des auteurs. Les filtres du panneau ne comptent plus : tous les POI et bivouacs de la zone visible sont montrés. **Restent** : chiffres, profil, étapes, fiches en lecture, export GPX, fonds de carte.
- **Carte** : elle ne bouge qu'à la demande (bouton de position), pas à chaque pas. Sur téléphone, ses boutons passent au-dessus de la barre.
- **Position sur le profil, km et ligne rouge** : en suivi seulement. Le rouge est une exception voulue par Gregory à « rouge = erreurs et suppressions ».
- **Sens de marche** : au premier point, il est inconnu, et le premier passage est retenu. Il se lit après **30 m** de déplacement (ou deux fois la précision du GPS si c'est plus), car un GPS bouge même à l'arrêt. Une fois connu, il faut reculer d'environ **100 m** pour passer à l'autre passage : revenir un peu en arrière ne fait pas sauter les km. Demi-tour au bout d'un aller-retour : pris en compte aussitôt, à quelques dizaines de mètres près. Après un détour loin de la trace, la dernière place connue sert de repère.
- **Signal perdu ou écran rallumé** : le point devient gris jusqu'à la position suivante.
- **Application relancée** : le suivi reprend au même endroit de la carte. Gardés sur l'appareil : l'identifiant de la randonnée et le dernier kilomètre atteint, jamais la position. Oubliés en quittant le suivi, en ouvrant une autre randonnée ou à la déconnexion, pas si la connexion a expiré.
- Depuis le lot C1-5, « Suivre » propose d'enregistrer la randonnée sur l'appareil ; enregistrée, elle se rouvre sans réseau après un arrêt de l'application ([hors-ligne.md](hors-ligne.md)).

## Explicitement exclu

- Bouton « garder l'écran allumé » (plan C1, validé par Gregory, 23/12/2026).
- Suivi de position en arrière-plan, enregistrement de la trace parcourue (future app iOS).
- Alerte de sortie de trace, instructions de direction, estimation d'arrivée (future app iOS).
