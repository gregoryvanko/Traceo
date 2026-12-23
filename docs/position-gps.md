# Position GPS et consultation sur le terrain

Phases : **A** (`A-03`), **C1**. Retour à la [vue d'ensemble](README.md). **Pas de guidage.**

## Exigences

- `A-03` (centrer la carte sur sa position) est décrit dans [carte.md](carte.md).
- **C-10** À l'ouverture, la position GPS s'affiche sur la carte **si l'autorisation est déjà donnée**, sans déplacer la carte ; sinon, au premier appui sur le bouton. Elle est suivie tant que la carte est visible, avec un indicateur de précision (plan C1, validé par Gregory, 23/12/2026). Écran éteint, elle s'arrête : limite du web. Elle n'est jamais envoyée au serveur.
- **C-11** Un bouton recentre la carte sur la position.
- **C-12** La consultation hors ligne offre : carte, trace avec étapes colorées, bivouacs, POI (`C-02`), fiches des étapes et des bivouacs, profil altimétrique. Tout est en **lecture seule** ; profil, étapes, fiches et export GPX sont repliés et **ouverts à la demande** (décision de Gregory, 23/12/2026).
- **C-13** La **position de l'utilisateur est affichée sur le profil altimétrique**, au point de la trace le plus proche (décision de Gregory, 12/12/2026). Au-delà d'une distance de la trace (ex. 100 m, réglable), la position n'est plus placée sur le profil et un texte neutre « loin de la trace » s'affiche, **sans alerte** (validé par Gregory, 12/12/2026). L'alerte de hors-trace reste hors périmètre. Quand la trace se recoupe ou revient sur ses pas, on retient le point le plus proche de la **dernière position connue** (au départ, le premier passage) (plan C1, validé par Gregory, 23/12/2026).
- **C-20** **Mode « suivre une randonnée »** (demande de Gregory, 23/12/2026), identique avec et sans réseau : la carte ne contient que la **randonnée suivie**, les **POI et bivouacs de la partie visible** et la **position GPS**. Ni autre randonnée, ni outil d'édition. Avec réseau, il se lance **par un bouton** (décision de Gregory, 23/12/2026), depuis une randonnée ouverte ; sans réseau, en la choisissant dans la liste (`C-21`). Il n'y a pas de guidage (`H-12`). Suivre une randonnée **non enregistrée** : l'application **propose de l'enregistrer** au démarrage ; en cas de refus, la carte peut devenir vide si le réseau se perd (décision de Gregory, 23/12/2026).
- **C-21** **Sans réseau, aucune fonction des phases A et B** (demande de Gregory, 23/12/2026) : l'application s'ouvre sur la **liste des randonnées enregistrées** sur l'appareil, chacune avec la carte qui la couvre ; en choisir une ouvre le mode « suivre », avec ses fonctions en lecture (`C-12`). Avec réseau, toutes les fonctions des phases A et B sont présentes.
- **C-15** Un indicateur montre l'état : en ligne / hors ligne / randonnée non disponible hors ligne. Lot C1-1 (à valider) : une pastille « Hors ligne » apparaît sur la carte seulement sans réseau, ou quand Traceo ne répond pas ; la toucher ouvre la liste des randonnées enregistrées. Son absence veut dire « en ligne ».

## Mise en œuvre (lot C1-4, 23/12/2026, choix à valider par Gregory)

- **Bouton « Suivre »** (icône de marcheur) dans la barre d'une randonnée ouverte qui a une trace, hors édition, avec un compte. × quitte le suivi ; la randonnée reste ouverte.
- **Disparaissent** pendant le suivi : menu, recherche de lieux, panneau « Sur la carte », autres randonnées, édition, favoris, partage, avis, profils des auteurs. Les filtres du panneau ne comptent plus : tous les POI et bivouacs de la zone visible sont montrés. **Restent** : chiffres, profil, étapes, fiches en lecture, export GPX, fonds de carte.
- **Carte** : elle ne bouge qu'à la demande (bouton de position), pas à chaque pas. Sur téléphone, ses boutons passent au-dessus de la barre.
- **Position sur le profil et « loin de la trace »** : en suivi seulement, dans le profil ouvert. Seuil : 100 m (constante du code).
- **Trace qui se recoupe** : à quelques dizaines de mètres près, le passage situé devant l'emporte, pour repartir dans le bon sens au bout d'un aller-retour.
- **Signal perdu ou écran rallumé** : le point devient gris jusqu'à la position suivante.
- **Application relancée** : le suivi reprend au même endroit de la carte. Gardés sur l'appareil : l'identifiant de la randonnée et le dernier kilomètre atteint, jamais la position. Oubliés en quittant le suivi, en ouvrant une autre randonnée ou à la déconnexion, pas si la connexion a expiré.
- **Pas encore** : la proposition d'enregistrer la randonnée au démarrage du suivi arrive avec l'enregistrement lui-même (lot C1-5). D'ici là, une application relancée sans réseau ne peut pas rouvrir la randonnée suivie : elle revient avec le réseau.

## Explicitement exclu

- Bouton « garder l'écran allumé » (plan C1, validé par Gregory, 23/12/2026).
- Suivi de position en arrière-plan, enregistrement de la trace parcourue (future app iOS).
- Alerte de sortie de trace, instructions de direction, estimation d'arrivée (future app iOS).
