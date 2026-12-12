# Traceo

Web app PWA pour planifier des randonnées multi-jours avec bivouacs. Les specs fonctionnelles sont dans `docs/`.

## Spécifications techniques

> Préférences exprimées par Gregory le 12/12/2026.

| Domaine | Règle |
|---|---|
| **Serveur** | Node.js. Un framework serveur Node (ex. Express, Fastify) est **autorisé**. |
| **Front (navigateur)** | **Vanilla JavaScript, sans framework** (pas de React, Vue, Angular, Svelte…). La règle « pas de framework » ne vaut **que pour le front**. |
| **Base de données** | MongoDB. |

### Points non tranchés (à confirmer par Gregory)

- **Bibliothèques front** : une bibliothèque ciblée (ex. bibliothèque de carte comme Leaflet ou MapLibre, ou un graphe pour le profil altimétrique) compte-t-elle comme un « framework » ? Une carte interactive et un cache de tuiles hors ligne en pur vanilla représentent beaucoup de travail.
- **Outillage front** : un bundler ou une étape de build est-il accepté, ou le JS doit-il être servi tel quel (modules ES natifs) ?
- **Langage** : JavaScript uniquement, ou TypeScript accepté (côté serveur et/ou front) ?
- **MongoDB** : hébergé (service managé) ou auto-hébergé ? Accès via le driver officiel ou via un ODM (ex. Mongoose) ?

## Façon de travailler

- Documentation et échanges en français.
- Expliciter hypothèses, biais et ambiguïtés ; proposer 2 ou 3 options avec leurs compromis plutôt que trancher à la place de Gregory.
