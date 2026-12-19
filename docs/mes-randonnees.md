# Mes randonnées

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-70** Lister mes randonnées (titre, distance, D+, nombre d'étapes, date de modification). Le **tri est au choix** : modifiées récemment (par défaut), titre (A → Z) ou distance (la plus longue d'abord), mémorisé dans le navigateur ; une randonnée sans coupure compte « 1 étape » (`A-45`) (décisions de Gregory, 14/12/2026). Une randonnée **encore sans trace** (distance nulle) n'affiche **aucun** nombre d'étapes (l'API renvoie `stageCount: 0`), et l'icône des étapes est un **drapeau**, pour ne plus la confondre avec la tente des bivouacs (décision de Gregory, 18/12/2026).
  - ~~**Filtre « zone visible »**~~ **retiré de l'interface** (demande de Gregory, 19/12/2026 ; le panneau « Sur la carte » montre déjà ce qui est dans la zone visible) ; la liste montre **toujours toutes** mes randonnées et le filtre `?area=` est aussi retiré de l'API (demande de Gregory, 19/12/2026). Ancienne règle (18/12/2026) : une case « Seulement celles de la zone visible » ne garde que les randonnées dont une partie de la trace passe dans la zone visible de la carte (toute la carte, panneau compris, comme la liste des bivouacs et POI) ; la liste suit les déplacements de la carte ; le choix est mémorisé dans le navigateur ; les randonnées sans trace disparaissent tant qu'il est coché. API : `GET /api/hikes?area=ouest,sud,est,nord` (avec le tri). Choix validés par Gregory (18/12/2026).
  - **Barre de la liste** (demande de Gregory, 19/12/2026) : tri, recherche par titre, import GPX et « + » sur **une seule ligne** ; la recherche prend la place libre, le libellé du tri se raccourcit sur téléphone.
- **A-71** Ouvrir, renommer, dupliquer, supprimer une randonnée (avec confirmation). La copie **partage** les bivouacs de l'original, et la suppression **garde** les bivouacs, gérés dans « Mes bivouacs » (`A-55`, décisions de Gregory, 14/12/2026).
- **A-72** Sauvegarde automatique pendant l'édition. Si la même randonnée est modifiée sur deux appareils, **le dernier enregistrement gagne**, sans détection de conflit (décision de Gregory, 13/12/2026).
- **A-73** Consulter et éditer une randonnée sur mobile (iPad, iPhone), en ligne (voir `T-14`). La consultation hors ligne est décrite dans [hors-ligne.md](hors-ligne.md).
- **A-74** *(retirée)* Une randonnée n'a **pas de photos** : les photos ne concernent que les **bivouacs et les POI** (`A-52`) (décision de Gregory, 15/12/2026). Cette exigence remplaçait l'ajout de photos à une randonnée dès la phase A, décidé le 12/12/2026.
