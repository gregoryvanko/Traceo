# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-09** Un **visiteur sans compte** peut **tout voir et faire des recherches sur tout** le contenu public : randonnées, bivouacs, avis, profils. Il ne peut **ni créer, ni copier, ni exporter** (décision de Gregory, 12/12/2026). « Créer » couvre aussi les avis et les favoris (validé par Gregory, 12/12/2026). Il ne peut pas non plus rechercher un lieu (`A-02`) ni utiliser le fond vectoriel (`C-09`).
- **B-10** Rechercher des randonnées publiques **et les bivouacs et POI communautaires** par zone sur la carte et par texte (titre, description, nom ; sans tenir compte des accents ni des majuscules, sans tolérance aux fautes de frappe) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Le filtre par difficulté viendra **plus tard**, avec le calcul de la difficulté.
- **B-15** Sur la carte, à partir du zoom 12, les traces **publiques des autres** s'affichent comme les siennes (`A-08`), dans une **autre couleur** (bleu-gris) ; les toucher ouvre leur fiche publique, en lecture (décision de Gregory, 18/12/2026, plan de la phase B). Mise en œuvre (lot B2) : bleu-gris aussi pour les icônes sous le zoom 12 et, chez l'administrateur, pour toutes les randonnées des autres ; mes randonnées passent d'abord dans les limites (200 traces, 500 icônes) ; « Créés par moi » du panneau « Sur la carte » vaut aussi pour les randonnées (validé par Gregory, 22/12/2026).
- **B-16** Les routes de lecture publique sont protégées par une **limite de requêtes par adresse IP** (réponse `429`) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs et POI (avec leurs photos, la randonnée n'en a pas en propre, `A-52`, décision de Gregory, 15/12/2026), avis, auteur, bouton d'export GPX (pour un visiteur, ce bouton l'invite à se connecter, `LP-21`).
  - **Mise en œuvre (lot B2, choix validés par Gregory, 22/12/2026)** : la randonnée publique d'un autre s'ouvre comme les siennes (trace, barre avec profil et chiffres), **en lecture** : pas de crayon, auteur sous le titre. Sa fiche est la **carte des étapes**, complétée en tête par l'auteur, la date de publication et la description ; elle s'ouvre d'elle-même sur iPad et ordinateur, par le bouton de la barre sur téléphone (elle cacherait la trace). L'auteur voit la même en-tête sur sa propre randonnée publique. Toucher un bivouac de la trace, ou le bouton « i » de son étape, ouvre sa fiche et ses photos. Un segment resté « à calculer » s'affiche tel quel : seul l'auteur le recalcule en l'ouvrant. Avis au lot B5, export et reprise au lot B3. API : `GET /api/hikes/:id` avec `author`, `mine`, `canEdit` ; toute modification répond `403 HIKE_READ_ONLY`.

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).
