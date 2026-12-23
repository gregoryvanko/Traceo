# Profil altimétrique et statistiques

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-30** Distance totale et par étape.
- **A-31** Dénivelé positif et négatif, total et par étape.
- **A-32** Profil altimétrique interactif : survoler le profil montre le point correspondant sur la carte, et inversement. Au doigt : toucher ou glisser sur le profil, toucher la trace. Hors mode édition seulement pour la trace (en édition, toucher la trace sert à insérer un point, A-23).
- **A-37 Affichage** (décision de Gregory, 15/12/2026, option B des maquettes) : le profil et les chiffres (distance, D+, D-, altitudes min et max) sont **dans la barre de la randonnée ouverte**, au-dessus du titre et des outils ; les **chiffres sont toujours visibles** dès que la randonnée a une trace, en mode édition aussi (demande de Gregory, 23/12/2026) ; un **bouton icône** (« profil ») montre ou cache le graphique. **Chaque randonnée ouverte l'est en barre minimale** (chiffres, fermer, titre, étapes, profil, crayon), graphique caché ; le choix n'est plus mémorisé d'une randonnée à l'autre (demande de Gregory, 23/12/2026, qui remplace « affiché par défaut » du 15/12/2026). Le profil reste visible en mode édition et se met à jour à chaque modification.
- ~~A-33~~ **Plus tard** : durée estimée de marche et difficulté. Reportées, hors du périmètre actuel (décision de Gregory, 12/12/2026).
- **A-34** Altitudes minimale et maximale.
- **A-35 Source des altitudes** (décision de Gregory, 15/12/2026, qui remplace celle du 13/12 : plus d'Open-Meteo, une API externe en moins) : **BRouter seul**. Un segment routé garde les altitudes fournies par BRouter. Un point sans altitude (segment en ligne droite, segment en attente de calcul, GPX importé sans altitude) prend une altitude **interpolée linéairement**, selon la distance, entre l'altitude connue juste avant et celle juste après ; des points sans altitude au début de la trace prennent l'altitude du premier point connu, à la fin celle du dernier. Une ligne droite ignore donc le relief réel entre ses deux extrémités (D+ sous-estimé, accepté). Une trace **sans aucune altitude** (que des lignes droites) n'a **pas de profil** et son D+ / D- vaut 0. Les altitudes interpolées ne sont pas enregistrées, elles sont recalculées.
- **A-36 Calcul du D+ et du D-** (décision de Gregory, 15/12/2026) : une variation d'altitude n'est comptée qu'une fois qu'elle atteint **5 m** depuis le dernier point retenu, pour ne pas additionner les micro-variations du modèle de terrain. Même règle pour la randonnée entière et pour chaque étape.

