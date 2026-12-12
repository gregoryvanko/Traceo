# Bivouacs et POI

Phases : **A** (bivouacs personnels, POI), **B** (bivouacs communautaires). Retour à la [vue d'ensemble](README.md).

## Exigences

### Phase A : bivouacs personnels

- **A-50** Placer un bivouac sur la carte. Il n'a pas besoin d'être sur la trace, mais doit en être **proche (100 m)**. Au-delà, un **message d'attention** s'affiche, **sans bloquer** : l'utilisateur peut garder le bivouac. La distance est mesurée à vol d'oiseau jusqu'au point le plus proche de la trace (décisions de Gregory, 12/12/2026). La règle vaut aussi quand on ajoute un bivouac communautaire à sa randonnée (`B-23`).
- **A-51** Renseigner un bivouac : nom, description, une **liste fermée d'attributs** et un champ libre **« remarques »** (décision de Gregory, 12/12/2026). Attributs :
  - eau à proximité ;
  - abri ;
  - terrain plat ;
  - capacité en tentes ;
  - altitude (`H-33`).
  Les attributs de la liste servent aux filtres de recherche ; les remarques ne sont pas filtrables.
- **A-52** Ajouter une ou plusieurs photos à un bivouac (`Q-10`).
- **A-53** En phase A, les bivouacs sont **privés** : seul leur auteur les voit.
- **A-54** Ajouter des POI facultatifs le long de la trace, choisis dans une **liste fermée** de trois types : **eau, point de vue, danger**, avec un champ libre « remarques » (décision de Gregory, 12/12/2026 ; `H-34`).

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
| H-33 | L'altitude est calculée automatiquement à partir de la position ; les autres attributs sont saisis : oui / non / inconnu pour eau, abri et terrain plat, un nombre pour la capacité. | « Inconnu » évite de forcer une réponse fausse. |
| H-34 | La liste des types de POI se limite à ces trois types pour l'instant ; d'autres pourront être ajoutés plus tard. | La liste initiale se terminait par « … ». |


| Id | Question | Options possibles |
|---|---|---|
| Q-10 | Photos : limite de taille et de nombre, droits d'usage, présence de personnes, géolocalisation EXIF à retirer ? | Impacte stockage, coût et RGPD. |

**Ambiguïté** : le besoin initial parle de *zones* de bivouac, la décision retenue parle de *points*. Cette spec modélise des **points**. Une zone (polygone, ex. « bivouac toléré dans ce vallon ») serait un ajout futur.
