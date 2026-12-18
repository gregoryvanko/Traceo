# Découverte et recherche

Phase : **B**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **B-09** Un **visiteur sans compte** peut **tout voir et faire des recherches sur tout** le contenu public : randonnées, bivouacs, avis, profils. Il ne peut **ni créer, ni copier, ni exporter** (décision de Gregory, 12/12/2026). « Créer » couvre aussi les avis et les favoris (validé par Gregory, 12/12/2026). Il ne peut pas non plus rechercher un lieu (`A-02`) ni utiliser le fond vectoriel (`C-09`).
- **B-10** Rechercher des randonnées publiques **et les bivouacs et POI communautaires** par zone sur la carte et par texte (titre, description, nom ; sans tenir compte des accents ni des majuscules, sans tolérance aux fautes de frappe) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-11** Filtrer par nombre de jours, distance, dénivelé, présence de bivouacs, note moyenne. Le filtre par difficulté viendra **plus tard**, avec le calcul de la difficulté.
- **B-15** Sur la carte, à partir du zoom 12, les traces **publiques des autres** s'affichent comme les siennes (`A-08`), dans une **autre couleur** (bleu-gris) ; les toucher ouvre leur fiche publique, en lecture (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-16** Les routes de lecture publique sont protégées par une **limite de requêtes par adresse IP** (réponse `429`) (décision de Gregory, 18/12/2026, plan de la phase B).
- **B-13** Fiche publique d'une randonnée : carte, profil, étapes, bivouacs et POI (avec leurs photos, la randonnée n'en a pas en propre, `A-52`, décision de Gregory, 15/12/2026), avis, auteur, bouton d'export GPX (pour un visiteur, ce bouton l'invite à se connecter, `LP-21`).

La couche des bivouacs communautaires (`B-12`) et leur fiche (`B-14`) sont dans [bivouacs.md](bivouacs.md).
