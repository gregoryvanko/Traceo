# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-09** Un **visiteur sans compte** peut **tout voir et faire des recherches sur tout** le contenu public : randonnées, bivouacs, avis, profils. Il ne peut **ni créer, ni copier, ni exporter** (décision de Gregory, 12/12/2026). « Créer » couvre aussi les avis et les favoris (validé par Gregory, 12/12/2026). Il ne peut pas non plus rechercher un lieu (`A-02`) ni utiliser le fond vectoriel (`C-09`).
  - Mise en œuvre (lot B7, 22/12/2026) : seules des routes `GET` sont ouvertes sans compte (liste `VISITOR_ROUTES` de `server/middleware/auth.js`), et chacune ne renvoie que du contenu public ; tout le reste répond `401`. **120 appels par minute et par adresse IP** au plus pour les visiteurs, puis `429 TOO_MANY_REQUESTS` (Q15 du plan de la phase B) ; les personnes derrière une même adresse partagent cette limite.
  - Limite connue : l'export GPX est refusé à un visiteur, mais la trace complète est forcément envoyée à son navigateur pour l'afficher. Une personne technicienne peut donc la récupérer.
- **B-10** Rechercher des randonnées publiques **et les bivouacs et POI communautaires** par zone sur la carte et par texte (titre, description, nom ; sans tenir compte des accents ni des majuscules, sans tolérance aux fautes de frappe) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Le filtre par difficulté viendra **plus tard**, avec le calcul de la difficulté.
- **B-15** Sur la carte, à partir du zoom 12, les traces **publiques des autres** s'affichent comme les siennes (`A-08`), dans une **autre couleur** (bleu-gris) ; les toucher ouvre leur fiche publique, en lecture (décision de Gregory, 18/12/2026, plan de la phase B). Mise en œuvre (lot B2) : bleu-gris aussi pour les icônes sous le zoom 12 et, chez l'administrateur, pour toutes les randonnées des autres ; mes randonnées passent d'abord dans les limites (200 traces, 500 icônes) ; « Créés par moi » du panneau « Sur la carte » vaut aussi pour les randonnées (validé par Gregory, 22/12/2026).
- **B-16** Les routes de lecture publique sont protégées par une **limite de requêtes par adresse IP** (réponse `429`) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs et POI (avec leurs photos, la randonnée n'en a pas en propre, `A-52`, décision de Gregory, 15/12/2026), avis, auteur, bouton d'export GPX (pour un visiteur, ce bouton l'invite à se connecter, `LP-21`).
  - **Mise en œuvre (lot B2, choix validés par Gregory, 22/12/2026)** : la randonnée publique d'un autre s'ouvre comme les siennes (trace, barre minimale), **en lecture** : pas de crayon, auteur sous le titre. Sa fiche est la **carte des étapes**, complétée en tête par l'auteur, la date de publication et la description ; elle s'ouvre par le bouton de la barre, sur tous les écrans (demande de Gregory, 23/12/2026 : barre minimale à l'ouverture ; avant, elle s'ouvrait d'elle-même sur iPad et ordinateur). L'auteur voit la même en-tête sur sa propre randonnée publique. Toucher un bivouac de la trace, ou le bouton « i » de son étape, ouvre sa fiche et ses photos. Un segment resté « à calculer » s'affiche tel quel : seul l'auteur le recalcule en l'ouvrant. Avis au lot B5, export et favoris au lot B3 (`B-22`, `B-41`). API : `GET /api/hikes/:id` avec `author`, `mine`, `canEdit` ; toute modification répond `403 HIKE_READ_ONLY`.

## Mise en œuvre de la recherche (lot B4)

Choix validés par Gregory (22/12/2026).

- **Écran** : page « Rechercher », en verre dépoli comme « Mes enregistrements », ouverte par le menu hamburger seulement : plus de loupe sur la carte (demande de Gregory, 23/12/2026). La recherche de **lieux** (`A-02`) reste à part, en haut au centre. Deux onglets : randonnées ; bivouacs et POI.
- **Contenu** : les randonnées publiques, les miennes comprises (« par moi »), et les bivouacs et POI communautaires. Jamais une randonnée privée ni un point de moins de 24 h, même pour l'administrateur.
- **Texte** : cherché à la validation, dans le titre et la description d'une randonnée, dans le **nom seulement** d'un bivouac ou d'un POI. **Tous** les mots saisis doivent être présents, **même en partie**, n'importe où dans un mot : « alcon » trouve « balcons » (demande de Gregory, 22/12/2026). Accents et majuscules sont ignorés. Mise en œuvre par expressions régulières, sans index texte (il ne cherche que des mots entiers) : MongoDB relit tous les textes publics à chaque recherche, à revoir si le contenu devient très gros.
- **Zone** : case « Seulement dans la zone visible de la carte », décochée au départ, pour les deux onglets. Une randonnée compte si sa trace passe dans la zone.
- **Filtres** (`B-11`, randonnées seulement, repliés derrière un bouton) : étapes, distance (km) et D+ en minimum et maximum, bornes comprises ; « Avec bivouac ». « Note moyenne » minimale (2, 3, 4 ou 4,5 et plus, lot B5) : une randonnée sans avis n'y répond jamais (validé par Gregory, 22/12/2026).
- **Ordre** : avec un texte, d'abord les titres ou noms dont un mot **commence** par ce qui est saisi, puis ceux qui le contiennent ailleurs, puis les descriptions ; sinon les plus récents. Sans aucun critère, tout le contenu public s'affiche. 50 résultats par page, 1 000 au plus.
- **Aucun résultat** : l'onglet des randonnées rappelle que seules les publiques sont cherchées : « Aucune randonnée publique pour l'instant. » sans critère, « Aucune randonnée publique ne correspond. » avec un texte, un filtre ou la zone (choix de Gregory, 23/12/2026, plutôt qu'ajouter ses randonnées privées aux résultats).
- **Toucher un résultat** ferme la page et ouvre la randonnée, cadrée sur sa trace, ou la fiche du point, carte centrée dessus. Les critères sont gardés jusqu'à la déconnexion ; les résultats sont rechargés à chaque ouverture.
- API : `GET /api/search?kind=hikes|places&q=&bbox=&stages=&distance=&ascent=&bivouacs=1&rating=&page=` (bornes « min,max », distance et D+ en mètres ; `400 INVALID_SEARCH`, `INVALID_FILTER`), ouverte aux visiteurs depuis le lot B7.

## Filtres du panneau « Sur la carte »

- **B-17** Le panneau de gauche filtre aussi les randonnées par **distance, D+ et étapes, minimum et maximum**, sur la carte comme dans la liste (demande de Gregory, 22/12/2026). Ces filtres ne servent que pour les randonnées : ils sont **masqués** quand la sorte choisie est bivouacs ou un type de POI (décision de Gregory, 22/12/2026).
  - Choix validés par Gregory (22/12/2026) : avec « Tout », ils restent visibles, sans effet sur les bivouacs et POI ; section repliée au départ ; ils valent aussi pour mes propres randonnées, jamais pour celle qui est ouverte ; gardés dans le navigateur comme les filtres existants, avec une **pastille bleue** sur le bouton du panneau tant qu'ils cachent peut-être des randonnées ; indépendants de ceux de la page « Rechercher ».
  - API : `GET /api/hikes?bbox=` accepte `stages`, `distance` et `ascent`, comme la recherche (`server/routes/hike-filters.js`).
- Le texte qui explique ce que montre le panneau n'est plus affiché en permanence : il s'ouvre par une icône **« ? » à côté du titre**, au survol de la souris ou au toucher (iPad, iPhone), comme l'aide des étapes (demande de Gregory, 23/12/2026).

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).
