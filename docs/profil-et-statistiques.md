# Profil altimétrique et statistiques

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-30** Distance totale et par étape.
- **A-31** Dénivelé positif et négatif, total et par étape.
- **A-32** Profil altimétrique interactif : survoler le profil montre le point correspondant sur la carte, et inversement.
- ~~A-33~~ **Plus tard** : durée estimée de marche et difficulté. Reportées, hors du périmètre actuel (décision de Gregory, 12/12/2026).
- **A-34** Altitudes minimale et maximale.
- **A-35 Source des altitudes** (décision de Gregory, 13/12/2026) : sur un segment routé, les altitudes fournies par BRouter ; sur un segment libre, un GPX importé sans altitude, ou un point isolé (bivouac, `A-51`), l'**API Elevation d'Open-Meteo** (modèle Copernicus GLO-90, maille de 90 m), appelée par le backend. La maille de 90 m lisse le relief : en montagne, le profil est adouci et le dénivelé un peu sous-estimé (accepté). Si le service ne répond pas, le profil est signalé incomplet.

