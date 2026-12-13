# Étapes (jours)

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-40** Découper la randonnée en étapes ; une étape correspond à une journée.
- **A-41** Créer une coupure d'étape en un point de la trace. Une étape se termine **soit par un bivouac**, **soit par un simple point de fin, sans attribut** (refuge, gîte, retour au véhicule…) (décision de Gregory, 13/12/2026). Par défaut, une coupure d'étape est un bivouac, **créé sur la trace au point de coupure** puis déplaçable (décision de Gregory, 13/12/2026). Un point de fin n'est pas un bivouac (il n'est pas exporté comme tel en GPX).
- **A-42** Déplacer une coupure le long de la trace ; distances et dénivelés des étapes se mettent à jour.
- **A-43** Nommer une étape et lui ajouter une note.
- **A-44** Afficher la liste des étapes avec leurs statistiques et les mettre en évidence sur la carte et le profil.
- **A-45** Une randonnée d'une journée n'a qu'une étape, sans bivouac.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-06 | **Décidé** (13/12/2026) : une fin d'étape est un bivouac ou un simple point de fin sans attribut (refuge, gîte, retour au véhicule). Voir `A-41`. | Le besoin parle de bivouacs ; la réalité est souvent mixte. |
