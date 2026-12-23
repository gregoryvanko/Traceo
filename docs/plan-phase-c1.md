# Traceo : plan de développement de la phase C1 (terrain hors ligne)

> **Projet v0.1 du 23/12/2026**, aucun code. Établi à partir de `dev` (`5da5085`), des specs `docs/*.md`, de `CLAUDE.md` et de sources externes consultées le 23/12/2026 (section 2).
> Contradictions en section 3, choix en section 4, lots en section 5. Selon la règle de Gregory (18/12/2026), **un choix sans réponse vaut accord** avec l'option recommandée. Les specs seront mises à jour après ses réponses, dans cette même PR.

## 1. Périmètre

| Domaine | Exigences | Spec |
|---|---|---|
| Fond vectoriel avec courbes de niveau, en ligne et hors ligne | C-08, C-09, A-04 (quatrième fond), T-03 (attributions) | [hors-ligne.md](hors-ligne.md), [carte.md](carte.md) |
| Mise hors ligne d'une randonnée | C-01 à C-07 | [hors-ligne.md](hors-ligne.md) |
| Position GPS | C-10, C-11, C-13 | [position-gps.md](position-gps.md) |
| Consultation sur le terrain | C-12, C-15 | [position-gps.md](position-gps.md) |
| Export GPX hors ligne | C-14 | [gpx.md](gpx.md) |
| Textes | LP-02 (bloc « hors ligne »), politique de confidentialité, attributions | [landing-page.md](landing-page.md), [confidentialite.md](confidentialite.md) |

**Exclu** : modification hors ligne (`H-11`) ; suivi en arrière-plan, enregistrement du parcours, alerte de hors-trace et guidage (future app iOS).

**Déjà en place** : application installable (lot 13) ; position sur demande (`A-03`) ; profil, étapes et statistiques calculés par des modules purs, utilisables sans serveur (`track-stats.js`, `stages.js`).

## 2. Ce qui est possible : vérifications du 23/12/2026

**Conclusion : rien dans les specs C1 n'est rendu impossible**, à condition de garder le fond vectoriel auto-hébergé comme seul fond hors ligne. Mais plusieurs points ne se vérifient que sur un vrai iPhone, d'où l'essai proposé en premier lot (Q1).

### iPhone et iPad

| Sujet | Constat | Conséquence |
|---|---|---|
| Espace | Une application installée a le même quota que Safari, jusqu'à environ 60 % du disque ([WebKit](https://webkit.org/?p=14403), [MDN](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). | Pas une limite pour quelques dizaines de Mo par randonnée. |
| Effacement après 7 jours | Il vise Safari. Une application de l'écran d'accueil a son propre compteur, et Apple dit ne pas s'attendre à ce que ses données soient effacées ([WebKit](https://webkit.org/?p=10218), texte de 2020). | Mise hors ligne réservée à l'**application installée** sur iPhone et iPad (Q12). |
| Effacement par manque de place | Reste possible : tout le contenu du site part d'un bloc. Le mode « persistant » en protège ; WebKit l'accorde selon des critères comme l'installation sur l'écran d'accueil ([WebKit](https://webkit.org/?p=14403)). | Demander ce mode, et vérifier à chaque ouverture que la randonnée est toujours complète. Aucune garantie absolue. |
| Stockage séparé | Les données de l'application installée sont séparées de celles de Safari ([progressivewebapps.com](https://progressivewebapps.com/platforms/ios-safari/), source non officielle). | Se connecter et télécharger **dans** l'application installée. |
| GPS écran éteint | **Impossible** : la norme réserve les mises à jour de position aux pages visibles ([W3C](https://w3.org/TR/geolocation-API/), 22/12/2026). | Conforme aux specs, qui excluent l'arrière-plan. La position revient quand on rallume l'écran. |
| Garder l'écran allumé | Fonctionne dans une application installée depuis iOS 18.4 ([WebKit, bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)). | Possible, au prix de la batterie (Q15). |

### Fonds de carte

| Fond | Hors ligne | Source |
|---|---|---|
| OSM standard | **Interdit**, y compris un bouton « télécharger pour le hors ligne ». | [Politique OSMF](https://operations.osmfoundation.org/policies/tiles/) |
| Esri World Imagery | **Interdit** pour Traceo : hors ligne seulement par les paquets d'Esri dans un logiciel Esri, collecte systématique des tuiles interdite. | [Résumé Esri, 21/04/2025](https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf) |
| OpenTopoMap | **Non tranché** : le [wiki OSM](https://wiki.openstreetmap.org/wiki/OpenTopoMap) n'en dit rien, et je n'ai pas pu lire la page de conditions d'opentopomap.org. À considérer comme interdit sans accord écrit. | wiki |
| Fond vectoriel (données OSM, fichier Protomaps) | **Permis**, avec attribution (ODbL). | [Protomaps](https://docs.protomaps.com/basemaps/downloads) |

Cela confirme la décision du 12/12/2026 : seul le fond vectoriel va hors ligne.

### Afficheur de carte

`protomaps-leaflet`, cité dans les specs, est **en mode maintenance** ; ses auteurs le réservent aux projets existants très liés à Leaflet et conseillent MapLibre pour les autres ([Protomaps](https://docs.protomaps.com/pmtiles/leaflet)). Dernière version : 5.1.0, juin 2025 (npm). Traceo est justement très lié à Leaflet (édition de trace, marqueurs, profil). Voir Q4.

### Relief

| Zone | Source | Licence constatée |
|---|---|---|
| France | RGE ALTI de l'IGN, ou ses [courbes de niveau déjà calculées](https://www.data.gouv.fr/datasets/courbes-de-niveau-4) | Courbes : Licence Ouverte 2.0. **À vérifier** : leur écart (10 m ?) et la licence du modèle lui-même. |
| Espagne | [MDT05 du CNIG](https://datos.gob.es/es/catalogo/e00125901-spaignmdt05), 5 m | CC BY 4.0 |
| Luxembourg | [Modèle de terrain](https://data.public.lu/fr/datasets/digital-terrain-model-high-dem-resolution/), relevé de 2017 | CC0 |
| Wallonie | MNT 2021-2022 du SPW | **À vérifier** : les [conditions « type C »](https://geoportail.wallonie.be/files/PDF/Conditions%20d'utilisation%20Type%20C.pdf) permettent la redistribution avec mention de la source, mais je n'ai pas confirmé qu'elles couvrent ce modèle, et elles interdisent de « modifier les données » : des courbes calculées en sont-elles une modification ? |
| Flandre | Digitaal Hoogtemodel Vlaanderen II | **À vérifier** : pages de licence inaccessibles d'ici. |
| Ailleurs | [Copernicus GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM), 30 m | Gratuit, mention imposée. C'est un modèle de **surface** : il inclut arbres et bâtiments, donc les courbes sont faussées en forêt. |

### Taille d'une randonnée hors ligne

- **Mesuré** : courbes tous les 10 m calculées sur 25 tuiles de zoom 14 par région, à partir d'un modèle à 30 m : 8 Ko par tuile en moyenne dans les Alpes (17 au plus), 1 Ko en Ardenne (4 au plus). Le format est proche de celui des tuiles, pas identique ; un modèle plus fin donnera des courbes plus lourdes.
- **Simulé** : 60 km sinueux avec 500 m de chaque côté demandent environ 250 tuiles, du zoom 0 au zoom 15 ; davantage si la trace est rectiligne.
- **Supposé, pas mesuré** : 20 à 60 Ko par tuile OSM (le site des fichiers Protomaps n'est pas accessible depuis mon environnement).
- **Résultat** : environ **5 à 25 Mo** pour 3 jours et 60 km, sans photos, contre 250 à 700 Mo estimés en raster. L'essai donnera le vrai chiffre.

## 3. Contradictions et points flous

| # | Où | Constat | Proposition |
|---|---|---|---|
| X1 | C-01, glossaire | Emporter la randonnée d'un autre passait par la **copie**, retirée le 22/12/2026. | Q2. |
| X2 | C-02, C-12 | « Les POI **de la randonnée** » : les POI ne sont liés à aucune randonnée depuis le lot 8. | Les POI proches de la trace. Q6. |
| X3 | C-03 | « Couloir **le plus fin possible** », décidé en pensant à des tuiles raster lourdes. En vectoriel, un couloir large coûte peu, et un couloir fin gêne qui s'écarte du chemin. | Q5. |
| X4 | C-03 | « Tuiles **jusqu'au zoom 19** » : les données vectorielles s'arrêtent au zoom 15, puis sont agrandies en restant nettes. | Déjà admis dans hors-ligne.md ; reformuler C-03. |
| X5 | H-27, C-08 | Courbes mondiales « ailleurs », alors que le routage ne couvre que quatre pays et que le fond de la planète pèse environ [120 Go](https://docs.protomaps.com/basemaps/downloads). | Q8. |
| X6 | C-09, journal | Fond réservé aux connectés, donc servi sous `/api`, dont **chaque appel est journalisé** : des dizaines de lignes par déplacement de carte, gardées 90 jours. | Q9. |
| X7 | C-10, A-03 | C-10 affiche la position **à l'ouverture** ; A-03 et la règle « rien ne s'ouvre à l'arrivée sauf la carte » la montrent sur demande. | Q13. |
| X8 | C-13 | « Point de la trace le plus proche » est **ambigu** sur un aller-retour ou une boucle qui se recoupe : deux kilomètres possibles. | Q14. |
| X9 | C-14 | L'export GPX est fabriqué par le **serveur** ; hors ligne, il faut le faire dans le navigateur. | Q11. |
| X10 | C-07 | Photos lues avec le jeton et jamais gardées par le navigateur pour un connecté (`no-store`). | Les ranger explicitement dans le paquet hors ligne. |
| X11 | Lot 13, démarrage | Le service worker n'intercepte rien ; sans réseau, l'application ne s'ouvre pas. Et `main.js` renvoie à la landing page quand `/auth/me` ne répond pas. | Lot C1-1 : Q10, et ouverture sur les randonnées hors ligne sans réseau. |
| X12 | Confidentialité | Rien sur les données gardées sur l'appareil, ni sur la copie locale d'une randonnée dépubliée ou d'un compte supprimé. | Q3, Q12, lot C1-7. |
| X13 | README §5 | Glossaire : bivouac « personnel ou publié », notion retirée le 18/12/2026. | Corriger avec les specs C1. |

## 4. Choix

| # | Question | Options | Recommandée |
|---|---|---|---|
| **Q1** | **Commencer par un essai sur ton iPhone ?** | **A** : oui, une page d'essai jetable sur le serveur de dev, avec une zone fixe. **B** : l'essai se fait dans les lots normaux. **C** : pas d'essai. | **A**. Il répond à ce que la documentation ne dit pas (fluidité, conservation réelle, GPS en mode avion) avant de construire dessus. Coût : du code jeté. |
| **Q2** | **Randonnée publique d'un autre** (X1) | **A** : bouton « Rendre disponible hors ligne » sur toute randonnée qu'on peut lire, sans autre condition. **B** : seulement si elle est en favori. **C** : seulement les siennes. | **A**, le plus simple : un seul bouton, une seule règle. B ajoute une étape sans bénéfice. Réservé aux connectés. |
| **Q3** | Randonnée emportée, puis **dépubliée ou supprimée** | **A** : la copie de l'appareil reste, avec la mention « n'est plus publique » et sans mise à jour. **B** : elle s'efface au retour du réseau. | **A** : perdre sa carte en pleine randonnée est pire. Contrepartie : l'auteur ne peut pas la reprendre (déjà vrai d'un GPX exporté). |
| **Q4** | **Afficheur** du fond vectoriel | **A** : `protomaps-leaflet`, simple calque Leaflet, peu d'évolutions à attendre. **B** : MapLibre inséré dans Leaflet par un plugin, plus rapide en principe, plus lourd, polices et icônes à héberger. **C** : remplacer Leaflet par MapLibre. | **A**, à confirmer par l'essai ; **B** si le téléphone rame. C ferait refaire l'éditeur de trace. |
| **Q5** | **Largeur du couloir** (X3) | **A** : 500 m de chaque côté. **B** : 250 m. **C** : 1 km. Toujours arrondi à la tuile entière, plus une vue d'ensemble aux petits zooms. | **A**. Selon ma simulation, B retire environ 20 % des tuiles et C en ajoute environ 20 %. |
| **Q6** | **POI emportés** (X2) | **A** : ceux à moins de 500 m de la trace, et les bivouacs communautaires de ce couloir. **B** : POI seulement. **C** : aucun. | **A** : un point d'eau ou un bivouac de repli sert surtout sur le terrain. |
| **Q7** | **Courbes de niveau : par quoi commencer ?** | **A** : Copernicus 30 m partout d'abord, puis les modèles nationaux un pays à la fois (lot C1-6). **B** : modèles nationaux tout de suite. **C** : 30 m seulement. | **A** : tout le reste avance sans attendre de gros téléchargements et des licences à vérifier. Contrepartie : courbes provisoires faussées en forêt. Ta décision sur les modèles nationaux est gardée. |
| **Q8** | **Zone couverte** par le fond (X5) | **A** : France, Belgique, Espagne, Luxembourg et une bande frontalière. **B** : A plus Suisse, Italie, Andorre, Autriche. **C** : le monde (environ 120 Go, sans les courbes). | **A**, comme le routage. Ailleurs, le fond vectoriel est vide et la mise hors ligne refusée avec un message. À élargir si tu marches en Suisse ou en Italie. |
| **Q9** | **Journal des tuiles** (X6) | **A** : ne pas journaliser les tuiles, seulement la mise hors ligne (une activité). **B** : tout journaliser. | **A**, exception à ta règle « tous les appels aux API ». |
| **Q10** | **Mises à jour de l'application** une fois hors ligne | **A** : elle s'ouvre toujours depuis l'appareil ; une nouvelle version se télécharge derrière et un message propose de recharger. **B** : réseau d'abord, copie locale s'il ne répond pas. | **A** : ouverture rapide même avec un réseau faible, et jamais deux versions mélangées. Contrepartie : une nouvelle version n'apparaît qu'après ce rechargement, sur dev aussi. |
| **Q11** | **Export GPX hors ligne** (X9) | **A** : un fichier, toute la randonnée ou une étape ; l'archive ZIP reste en ligne. **B** : tous les formats. | **A**, suffisant pour passer la trace à une montre ou une autre application. Même code que le serveur. |
| **Q12** | **Où et jusqu'à quand** les données restent | **A** : sur iPhone et iPad, seulement dans l'application installée ; effacées à la déconnexion, après confirmation ; gardées si la connexion a simplement expiré. **B** : partout, gardées même après déconnexion. | **A** : protège un appareil partagé et évite l'effacement de Safari après 7 jours. |
| **Q13** | **Position à l'ouverture** (X7) | **A** : affichée d'office si l'autorisation est déjà donnée, sans déplacer la carte ; sinon au premier appui sur le bouton. **B** : demandée dès l'ouverture. | **A** : pas de demande d'autorisation surprise. La position suit ensuite tant que la carte est visible. |
| **Q14** | **Position sur le profil** quand la trace se recoupe (X8) | **A** : le point le plus proche de la dernière position connue ; au départ, le premier passage. **B** : montrer tous les passages possibles. | **A** ; peut se tromper si on ouvre l'application au retour d'un aller-retour. |
| **Q15** | **Garder l'écran allumé** | **A** : rien. **B** : un bouton, éteint par défaut. | **A** : absent des specs, et coûteux en batterie. Facile à ajouter ensuite. |
| **Q16** | **Photos** (C-07) | **A** : case décochée par défaut, avec la taille affichée. **B** : cochée par défaut. | **A** : elles pèseront souvent plus que la carte. |

## 5. Lots, dans l'ordre proposé

Chaque lot donne une PR vers `dev`. **Les lots C1-2 et suivants sont provisoires jusqu'au résultat de l'essai.**

### Lot C1-0 : essai sur iPhone (Q1)
- Page séparée, non liée dans l'application : une zone d'environ 20 × 20 km choisie par Gregory, fond vectoriel et courbes, une trace, la position. Retirée à la fin.
- À préparer : un extrait du fichier Protomaps. Mon environnement n'a pas accès à leur site ; soit Gregory l'autorise, soit il lance une commande sur son serveur.
- **Ce que l'essai doit dire** :

| Essai | Réussi si | Sinon |
|---|---|---|
| Mode avion, application fermée puis rouverte | elle s'ouvre, carte complète | la phase est à repenser (app native) |
| Zoom et déplacement | fluide à l'usage | essayer MapLibre (Q4 B) |
| GPS en mode avion, dehors | position en moins d'une minute environ | l'annoncer dans l'interface, ou revoir C-10 |
| Écran verrouillé puis rallumé | la position reprend seule | la relancer par un bouton |
| Rouverture après 8 jours ou plus sans usage | tout est encore là | avertir et vérifier avant chaque départ |
| Partage d'un fichier GPX | s'ouvre dans Fichiers ou une autre application | chercher un autre mode d'export |
| Taille | mesurée, comparée aux 5 à 25 Mo | revoir Q5 |

- L'attente des 8 jours ne bloque pas C1-1, utile dans tous les cas.

### Lot C1-1 : ouverture sans réseau
- Service worker qui garde l'application (HTML, JS, CSS, bibliothèques, traductions, icônes) en une version entière (Q10) ; le serveur en fournit la liste et l'empreinte, sans étape de build. Les appels `/api` ne sont jamais gardés par lui.
- Démarrage sans réseau : l'application s'ouvre pour un utilisateur déjà connecté ; indicateur en ligne / hors ligne (C-15) ; actions impossibles désactivées avec un message.
- *Dépend de* : rien.
- *Testable* : mode avion, l'application s'ouvre ; une nouvelle version s'installe sans mélange.

### Lot C1-2 : fond vectoriel en ligne
- Script de préparation (extrait OSM de la zone Q8, courbes Q7), fichiers dans un dossier du serveur monté dans le container, chemin dans une nouvelle variable d'environnement.
- API des tuiles réservée aux connectés (C-09) et hors journal (Q9). Quatrième fond dans le choix des fonds, style lisible en randonnée (sentiers, eau, altitudes sur les courbes), attributions (T-03).
- *Dépend de* : C1-0 (afficheur).
- *Testable* : critère 4 ; un visiteur reçoit `401` et ne voit pas ce fond.

### Lot C1-3 : mise hors ligne et consultation
- Un appel donne la randonnée complète, les points du couloir (Q6), la liste des tuiles et la taille ; téléchargement avec progression, reprise après coupure, vérification finale et « prête hors ligne » (C-04). Mode de stockage persistant demandé.
- Liste des randonnées hors ligne avec espace occupé et suppression (C-05), dans « Mes enregistrements » ; avertissement et mise à jour si l'original a changé (C-06, Q3) ; photos au choix (C-07, Q16).
- Consultation sans réseau : carte, étapes, bivouacs, POI, fiches, profil (C-12), en lecture seule (`H-11`).
- *Dépend de* : C1-1, C1-2.
- *Testable* : critère 1 sans la position, critère 3 ; coupure en plein téléchargement ; randonnée d'autrui dépubliée.

### Lot C1-4 : position GPS
- Position suivie tant que la carte est visible, cercle de précision, bouton de recentrage (C-10, C-11, Q13) ; position sur le profil, « loin de la trace » au-delà de 100 m, sans alerte (C-13, Q14).
- *Dépend de* : rien ; peut avancer en parallèle dès l'essai terminé.
- *Testable* : positions simulées, puis vraie marche.

### Lot C1-5 : export GPX hors ligne
- Fabrication du GPX déplacée dans un module commun au serveur et au navigateur, sans changer les fichiers produits ; partage par la feuille de l'iPhone (C-14, Q11).
- *Dépend de* : C1-3.
- *Testable* : critère 2 ; fichier identique à celui du serveur.

### Lot C1-6 : courbes nationales
- Un pays à la fois, une PR chacun : licence, téléchargement, conversion, raccord aux frontières, attribution. Ordre proposé : France, Espagne, Luxembourg, Belgique (licences à éclaircir).
- Les calculs lourds se font sur le serveur de Gregory : **espace et durée à mesurer** sur un petit territoire avant de lancer un pays.
- *Dépend de* : C1-2. Ne bloque pas les autres lots.

### Lot C1-7 : textes
- Politique de confidentialité (données gardées sur l'appareil, position jamais envoyée au serveur), attributions, bloc « hors ligne » de la landing page (LP-02), dans les deux langues, nouvelle version des textes.
- *Dépend de* : C1-3, C1-4.

### Lot C1-8 : recette de fin de phase C1
- Les 4 critères du README §8, sur le vrai iPhone de Gregory, dont une vraie sortie en mode avion.

## 6. Dépendances

```
C1-0 ─┬─ C1-2 ─┬─ C1-3 ─┬─ C1-5 ─┐
C1-1 ─┼────────┘        ├─ C1-7 ─┴─ C1-8
      └─ C1-4 ──────────┘
         C1-2 ─── C1-6 (un pays à la fois, sans bloquer la recette)
```

## 7. Hypothèses

- H-C1 : l'iPhone de Gregory est sous iOS 18.4 ou plus récent, et son serveur est servi en HTTPS, comme aujourd'hui.
- H-C2 : le serveur a quelques dizaines de Go libres pour le fond et les courbes (chiffre non mesuré).
- H-C3 : le fond est rafraîchi à la main, de temps en temps ; une carte déjà téléchargée ne change qu'avec « mettre à jour ».
- H-C4 : la position n'est jamais envoyée au serveur.
- H-C5 : Android et ordinateur profitent du hors ligne, mais seuls iPhone et iPad sont visés par la recette.
- H-C6 : même façon de travailler qu'en phase B (une PR par lot, validation en un message, fusion avec le feu vert de Gregory).

## 8. Biais

- **Biais de prudence** : je mets l'essai en premier parce que je ne peux pas tester sur un vrai iPhone ; un développeur qui en aurait un irait peut-être droit au but.
- **Biais de continuité** : je recommande de garder Leaflet et un afficheur en maintenance, car changer remettrait en cause ce que j'ai déjà construit.
- **Biais de documentation** : une partie des constats sur iOS vient de textes anciens (2020) ou non officiels.
- **Biais de simplicité** : plusieurs recommandations (pas d'écran allumé, un seul fichier GPX, quatre pays) visent le moins de code et d'entretien.
