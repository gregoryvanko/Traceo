# Bivouacs et POI

Phases : **A** (bivouacs personnels, POI), **B** (bivouacs communautaires). Retour à la [vue d'ensemble](README.md).

## Exigences

### Phase A : bivouacs personnels

- **A-50** Placer un bivouac sur la carte. Il n'a pas besoin d'être sur la trace, mais doit en être **proche (100 m)**. Au-delà, un **message d'attention** s'affiche (décision de Gregory, 12/12/2026 ; `H-32`). La règle vaut aussi quand on ajoute un bivouac communautaire à sa randonnée (`B-23`).
- **A-51** Renseigner un bivouac : nom, description, et attributs facultatifs (eau à proximité, abri, terrain plat, capacité en tentes, altitude) (`Q-07`).
- **A-52** Ajouter une ou plusieurs photos à un bivouac (`Q-10`).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit.
- **A-54** Ajouter des POI facultatifs le long de la trace (eau, point de vue, danger…) (`Q-07`).

### Phase B : bivouacs communautaires

- **B-04** Publier un bivouac indépendamment d'une randonnée, pour qu'il apparaisse sur la carte communautaire.
- **B-05** En publiant une randonnée, l'auteur choisit quels bivouacs personnels publier en même temps.
- **B-07** Tout bivouac communautaire affiche l'avertissement : « point proposé par la communauté, non vérifié ; renseignez-vous sur les règles locales ». (La réglementation détaillée reste hors périmètre.)
- **B-12** Afficher sur la carte les bivouacs communautaires de la zone visible, en couche activable.
- **B-14** Fiche publique d'un bivouac : position, attributs, photos, avis, randonnées qui l'utilisent.
- **B-23** Ajouter un bivouac communautaire à sa randonnée en le sélectionnant sur la carte.
- **B-31** Un bivouac affiche la date du dernier avis, pour juger de la fraîcheur de l'information.
- **B-34** À la publication d'un bivouac proche d'un bivouac existant (distance à définir), proposer de rejoindre l'existant plutôt que d'en créer un nouveau.

## Hypothèses, questions et ambiguïtés

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-32 | Le message d'attention ne bloque pas : l'utilisateur peut garder un bivouac à plus de 100 m. La distance est mesurée à vol d'oiseau jusqu'au point le plus proche de la trace. | Un bon emplacement peut demander un détour ; bloquer serait trop strict. |


| Id | Question | Options possibles |
|---|---|---|
| Q-07 | Quels attributs pour un bivouac, quels types de POI ? | Liste fermée (filtrable) ou champs libres (plus souple, moins filtrable). |
| Q-10 | Photos : limite de taille et de nombre, droits d'usage, présence de personnes, géolocalisation EXIF à retirer ? | Impacte stockage, coût et RGPD. |

**Ambiguïté** : le besoin initial parle de *zones* de bivouac, la décision retenue parle de *points*. Cette spec modélise des **points**. Une zone (polygone, ex. « bivouac toléré dans ce vallon ») serait un ajout futur.
