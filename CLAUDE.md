# Traceo

Web app PWA pour planifier des randonnées multi-jours avec bivouacs. Les specs fonctionnelles sont dans `docs/` : une par fonctionnalité, index dans `docs/README.md`.

## Spécifications techniques

> Préférences exprimées par Gregory le 12/12/2026.

| Domaine | Règle |
|---|---|
| **Serveur** | Node.js. Un framework serveur Node (ex. Express, Fastify) est **autorisé**. |
| **Front (navigateur)** | **Vanilla JavaScript, sans framework** (pas de React, Vue, Angular, Svelte…). La règle « pas de framework » ne vaut **que pour le front**. |
| **Carte (front)** | **Leaflet** ; les **plugins Leaflet** sont autorisés (décisions de Gregory, 12/12/2026). |
| **Profil altimétrique (front)** | Une **petite bibliothèque de graphiques** est acceptée (sans choix de bibliothèque à ce stade). |
| **Base de données** | MongoDB. |

### Points non tranchés (à confirmer par Gregory)

- **Outillage front** : un bundler ou une étape de build est-il accepté, ou le JS doit-il être servi tel quel (modules ES natifs) ?
- **Langage** : JavaScript uniquement, ou TypeScript accepté (côté serveur et/ou front) ?
- **MongoDB** : hébergé (service managé) ou auto-hébergé ? Accès via le driver officiel ou via un ODM (ex. Mongoose) ?

## Façon de travailler

- Documentation et échanges en français.
- Expliciter hypothèses, biais et ambiguïtés ; proposer 2 ou 3 options avec leurs compromis plutôt que trancher à la place de Gregory.
