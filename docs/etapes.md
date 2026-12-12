# Étapes (jours)

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-40** Découper la randonnée en étapes ; une étape correspond à une journée.
- **A-41** Créer une coupure d'étape en un point de la trace. Par défaut, une coupure d'étape est un bivouac (`H-06`).
- **A-42** Déplacer une coupure le long de la trace ; distances, dénivelés et durées des étapes se mettent à jour.
- **A-43** Nommer une étape et lui ajouter une note.
- **A-44** Afficher la liste des étapes avec leurs statistiques et les mettre en évidence sur la carte et le profil.
- **A-45** Une randonnée d'une journée n'a qu'une étape, sans bivouac.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-06 | Une fin d'étape est par défaut un bivouac, mais peut être autre chose (refuge, gîte, retour au véhicule). | Le besoin parle de bivouacs ; la réalité est souvent mixte. |
