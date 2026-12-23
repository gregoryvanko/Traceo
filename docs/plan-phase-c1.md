# Traceo : plan de développement de la phase C1 (terrain hors ligne)

> **Version v1.3 du 23/12/2026** (résultat de l'essai sur iPhone), aucun code dans l'application. Réponses de Gregory du 23/12/2026 intégrées (section 4) et reportées dans les specs. Plus aucun point ouvert ; les hypothèses sont en section 7. Établi à partir de `dev` (`5da5085`), des specs `docs/*.md`, de `CLAUDE.md` et de sources externes consultées le 23/12/2026 (section 2).
> Contradictions en section 3, choix en section 4, lots en section 5. Selon la règle de Gregory (18/12/2026), **un choix sans réponse vaut accord** avec l'option recommandée.

## 1. Périmètre

| Domaine | Exigences | Spec |
|---|---|---|
| Fond vectoriel, en ligne et hors ligne | C-08, C-09, C-22, A-04 (quatrième fond), T-03 (attributions) | [hors-ligne.md](hors-ligne.md), [carte.md](carte.md) |
| Mise hors ligne d'une randonnée | C-01 à C-07, C-16 à C-19 | [hors-ligne.md](hors-ligne.md) |
| Mode « suivre une randonnée », position GPS | C-20, C-10, C-11, C-13 | [position-gps.md](position-gps.md) |
| Ouverture et consultation sans réseau | C-21, C-12, C-15 | [position-gps.md](position-gps.md) |
| Export GPX hors ligne | C-14 | [gpx.md](gpx.md) |
| Textes | LP-02 (bloc « hors ligne »), politique de confidentialité, attributions | [landing-page.md](landing-page.md), [confidentialite.md](confidentialite.md) |

### Cas d'usage sur iPhone (précisé par Gregory, 23/12/2026)

Application installée sur l'écran d'accueil :

| | Avec réseau | Sans réseau |
|---|---|---|
| **Fonctions des phases A et B** | Toutes | Aucune |
| **À l'ouverture** | La carte, comme aujourd'hui | La **liste des randonnées enregistrées** sur l'appareil, chacune avec sa carte |
| **Suivre une randonnée** | Par un bouton, depuis une randonnée ouverte | En la choisissant dans cette liste |

**Mode « suivre une randonnée »**, le même avec ou sans réseau : la carte ne montre que la randonnée suivie, les POI et bivouacs de la partie visible, et un point pour la position de l'iPhone. Les autres randonnées et les outils d'édition disparaissent. « Suivre » ne veut toujours pas dire guider (`H-12`).

**Exclu** : modification hors ligne (`H-11`) ; suivi en arrière-plan, enregistrement du parcours, alerte de hors-trace et guidage (future app iOS).

**Déjà en place** : application installable (lot 13) ; position sur demande (`A-03`) ; profil, étapes et statistiques calculés par des modules purs, utilisables sans serveur (`track-stats.js`, `stages.js`).

## 2. Ce qui est possible : vérifications du 23/12/2026

**Conclusion : rien dans les specs C1 n'est rendu impossible**, à condition de garder un fond vectoriel comme seul fond hors ligne. Mais plusieurs points ne se vérifient que sur un vrai iPhone, d'où l'essai proposé en premier lot (Q1).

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
| Fond vectoriel, fichier Protomaps | **Permis**, avec attribution (ODbL), mais pointer directement vers leurs fichiers est déconseillé : il faut déposer sa copie ailleurs. | [Protomaps](https://docs.protomaps.com/basemaps/downloads) |
| Fond vectoriel, OpenFreeMap | **Permis** : 3 000 tuiles et 50 Mo au plus par téléchargement, 4 requêtes à la fois, lancé par l'utilisateur ; une zone plus grande se fait en plusieurs téléchargements. | [Conditions](https://openfreemap.org/tos/) du 19/12/2026, texte exact lu le 23/12/2026 au lot C1-2 |

**OpenFreeMap, essayé le 23/12/2026** dans un navigateur de bureau, pas sur un iPhone :

| Sujet | Constat |
|---|---|
| Accès depuis une page web | **Fonctionne** (CORS ouvert), sans clé ni compte. |
| Affichage dans Leaflet | **Fonctionne** avec `protomaps-leaflet` 5.1.0, à Rixensart et au Mont-Blanc, y compris agrandi au zoom 17. Style à écrire : celui de l'outil ne connaît pas ce format (schéma OpenMapTiles). |
| Zooms, zone | 0 à **14**, monde entier, mis à jour chaque semaine. |
| Ce qui manque | Les **courbes de niveau**, et la **difficulté des sentiers** (échelle CAS / SAC). Les sommets et leurs noms y sont. |
| Adresse des tuiles | Elle contient la date de la version : à relire à chaque téléchargement, jamais écrite en dur. |
| Garantie | **Aucune** : le service peut s'arrêter ou changer sans préavis. Une carte déjà téléchargée reste utilisable. |
| Attribution | OpenFreeMap, OpenMapTiles et OpenStreetMap. |
| Identification | Par l'en-tête `Referer`, que le navigateur envoie seul : ne jamais poser de `Referrer-Policy: no-referrer` sur Traceo. |

Cela confirme la décision du 12/12/2026 : seul le fond vectoriel va hors ligne.

### Afficheur de carte

`protomaps-leaflet`, cité dans les specs, est **en mode maintenance** ; ses auteurs le réservent aux projets existants très liés à Leaflet et conseillent MapLibre pour les autres ([Protomaps](https://docs.protomaps.com/pmtiles/leaflet)). Dernière version : 5.1.0, juin 2025 (npm). Traceo est justement très lié à Leaflet (édition de trace, marqueurs, profil). Voir Q4.

### Relief

Les licences des modèles nationaux (France, Belgique, Espagne, Luxembourg) avaient été vérifiées et n'empêchaient rien. **Sans objet** depuis que les courbes sont abandonnées (Q22) ; le détail reste dans l'historique de ce fichier (version v1.0).

### Taille d'une randonnée hors ligne

Mesuré sur les vraies tuiles d'OpenFreeMap, zooms 0 à 14, pour des carrés :

| Zone | Surface | Tuiles | Transféré | Occupé sur l'appareil |
|---|---|---|---|---|
| Rixensart | environ 16 × 16 km | 198 | 10 Mo | 15 Mo |
| Mont-Blanc | environ 28 × 28 km | 420 | 9 Mo | 14 Mo |
| Bruxelles, cas dense | environ 12 × 12 km | 116 | 17 Mo | 28 Mo |

- Les zooms 0 à 6 pèsent **4,7 Mo** à eux seuls, sur l'appareil, quelle que soit la randonnée. En partant du zoom 7, la vue couvre encore toute une région : je propose de s'en passer (`H-C12`).
- **Simulé**, zone entourée et 200 m autour : une boucle de 60 km sinueux demande environ 120 tuiles ; une très grande boucle de 100 km sans aucun détour, environ 450.
- **Mesuré par la page d'essai** (PR 118, navigateur de bureau, puis même poids sur l'iPhone de Gregory) : randonnée de 65 km en 4 jours autour de Rixensart, zone entourée et 200 m, zooms 7 à 14 : **178 tuiles, 7,7 Mo**, 6 secondes. Les tuiles y sont recompressées avant d'être gardées, ce qui ramène la place occupée au poids transféré.
- **Résultat estimé** : **5 à 15 Mo** pour la plupart des randonnées de 4 jours, sans photos ; davantage en traversant une grande ville. Les 3 000 tuiles ne sont atteintes que vers 80 × 80 km ; les 50 Mo, seulement avec plusieurs centaines de km² de ville dense.

## 3. Contradictions et points flous

| # | Où | Constat | Proposition |
|---|---|---|---|
| X1 | C-01, glossaire | Emporter la randonnée d'un autre passait par la **copie**, retirée le 22/12/2026. | Q2. |
| X2 | C-02, C-12 | « Les POI **de la randonnée** » : les POI ne sont liés à aucune randonnée depuis le lot 8. | Les POI proches de la trace. Q6. |
| X3 | C-03 | « Couloir **le plus fin possible** », décidé en pensant à des tuiles raster lourdes. En vectoriel, un couloir large coûte peu, et un couloir fin gêne qui s'écarte du chemin. | Q5. |
| X4 | C-03 | « Tuiles **jusqu'au zoom 19** » : les données vectorielles s'arrêtent au zoom 15, puis sont agrandies en restant nettes. | Déjà admis dans hors-ligne.md ; reformuler C-03. |
| X5 | H-27, C-08 | Courbes mondiales « ailleurs », alors que le routage ne couvre que quatre pays et que le fond de la planète pèse environ [120 Go](https://docs.protomaps.com/basemaps/downloads). | Q8, puis **réglé** par Q21 et Q22. |
| X6 | C-09, journal | Fond réservé aux connectés, donc servi sous `/api`, dont **chaque appel est journalisé** : des dizaines de lignes par déplacement de carte, gardées 90 jours. | Q9. |
| X7 | C-10, A-03 | C-10 affiche la position **à l'ouverture** ; A-03 et la règle « rien ne s'ouvre à l'arrivée sauf la carte » la montrent sur demande. | Q13. |
| X8 | C-13 | « Point de la trace le plus proche » est **ambigu** sur un aller-retour ou une boucle qui se recoupe : deux kilomètres possibles. | Q14. |
| X9 | C-14 | L'export GPX est fabriqué par le **serveur** ; hors ligne, il faut le faire dans le navigateur. | Q11. |
| X10 | C-07 | Photos lues avec le jeton et jamais gardées par le navigateur pour un connecté (`no-store`). | Les ranger explicitement dans le paquet hors ligne. |
| X11 | Lot 13, démarrage | Le service worker n'intercepte rien ; sans réseau, l'application ne s'ouvre pas. Et `main.js` renvoie à la landing page quand `/auth/me` ne répond pas. | Lot C1-1 : Q10, et ouverture sur les randonnées hors ligne sans réseau. |
| X12 | Confidentialité | Rien sur les données gardées sur l'appareil, ni sur la copie locale d'une randonnée dépubliée ou d'un compte supprimé. | Q3, Q12, lot C1-7. |
| X13 | README §5 | Glossaire : bivouac « personnel ou publié », notion retirée le 18/12/2026. | Corriger avec les specs C1. |
| X14 | Cas d'usage iPhone, C-12 à C-14 | Le mode « suivre » décrit par Gregory ne cite ni le profil, ni les étapes, ni les fiches, ni l'export GPX, tous prévus hors ligne par les specs (critère 2 compris). | Q17. |
| X15 | Cas d'usage iPhone, C-02 | « Tous les POI et bivouacs de la partie visible » contre « à moins de 500 m de la trace » : hors ligne, les points manqueraient au-delà. | Q18. |
| X16 | Q7 et carte directe | Les courbes nationales devaient être servies par le serveur de Gregory, et OpenFreeMap n'a pas de courbes. | **Réglé** par Q22 : pas de courbes. |

## 4. Choix

> Réponses de Gregory du 23/12/2026 : **Q2** précisé, **Q3** et **Q7** tranchés autrement que recommandé, **Q4** confirmé, zone d'essai fixée. **Tous les autres sont validés**, avec l'option recommandée, sauf Q5 et Q6, remplacés ensuite par les **200 m** (Q20), et Q7 et Q8, remplacés par Q21 et Q22. La colonne « Recommandée » garde mon avis d'origine quand la décision s'en écarte.

| # | Question | Options | Recommandée, ou décision |
|---|---|---|---|
| **Q1** | **Commencer par un essai sur ton iPhone ?** | **A** : oui, une page d'essai jetable sur le serveur de dev, avec une zone fixe. **B** : l'essai se fait dans les lots normaux. **C** : pas d'essai. | **Validé : A.** Essai fait le 23/12/2026, zone centrée sur **Rixensart** (décision de Gregory). |
| **Q2** | **Randonnée publique d'un autre** (X1) | **A** : bouton « Rendre disponible hors ligne » sur toute randonnée qu'on peut lire, sans autre condition. **B** : seulement si elle est en favori. **C** : seulement les siennes. | **Tranché** : toute randonnée **publique**, et **mes** randonnées, privées comprises, toujours **choisies une par une** ; rien n'est mis hors ligne automatiquement (un favori non plus). L'administrateur n'emporte pas les randonnées privées des autres (lecture littérale de la réponse). |
| **Q3** | Randonnée emportée, puis **dépubliée ou supprimée** | **A** : la copie de l'appareil reste, avec la mention « n'est plus publique » et sans mise à jour. **B** : elle s'efface au retour du réseau. | **Tranché : B.** J'avais recommandé A. La copie n'est effacée qu'**une fois la randonnée fermée** ; règles sous le tableau. |
| **Q4** | **Afficheur** du fond vectoriel | **A** : `protomaps-leaflet`, simple calque Leaflet, peu d'évolutions à attendre. **B** : MapLibre inséré dans Leaflet par un plugin, plus rapide en principe, plus lourd, polices et icônes à héberger. **C** : remplacer Leaflet par MapLibre. | **Tranché : on garde Leaflet**, donc A. C est écarté. B, qui reste un calque de Leaflet, n'était qu'un repli si le téléphone ramait : l'essai du 23/12/2026 l'écarte. |
| **Q5** | **Largeur du couloir** (X3) | **A** : 500 m de chaque côté. **B** : 250 m. **C** : 1 km. Toujours arrondi à la tuile entière, plus une vue d'ensemble aux petits zooms. | **A**. Selon ma simulation, B retire environ 20 % des tuiles et C en ajoute environ 20 %. **Remplacé par 200 m** (Q20). |
| **Q6** | **POI emportés** (X2) | **A** : ceux à moins de 500 m de la trace, et les bivouacs communautaires de ce couloir. **B** : POI seulement. **C** : aucun. | **A** : un point d'eau ou un bivouac de repli sert surtout sur le terrain. **Remplacé par Q18, puis par les 200 m** (Q20). |
| **Q7** | **Courbes de niveau : par quoi commencer ?** | **A** : Copernicus 30 m partout d'abord, puis les modèles nationaux un pays à la fois. **B** : modèles nationaux tout de suite. **C** : 30 m seulement. | Tranché d'abord : B, puis **annulé le même jour par Q22 : pas de courbes.** |
| **Q8** | **Zone couverte** par le fond (X5) | **A** : France, Belgique, Espagne, Luxembourg et une bande frontalière. **B** : A plus Suisse, Italie, Andorre, Autriche. **C** : le monde (environ 120 Go, sans les courbes). | **A**, comme le routage. Ailleurs, le fond vectoriel est vide et la mise hors ligne refusée avec un message. À élargir si tu marches en Suisse ou en Italie. **Remplacé par Q21** : la carte couvre le monde entier. |
| **Q9** | **Journal des tuiles** (X6) | **A** : ne pas journaliser les tuiles, seulement la mise hors ligne (une activité). **B** : tout journaliser. | **A**, exception à ta règle « tous les appels aux API ». **Sans objet pour les tuiles** depuis que la carte ne passe plus par le serveur ; la mise hors ligne reste une activité. |
| **Q10** | **Mises à jour de l'application** une fois hors ligne | **A** : elle s'ouvre toujours depuis l'appareil ; une nouvelle version se télécharge derrière et un message propose de recharger. **B** : réseau d'abord, copie locale s'il ne répond pas. | **A** : ouverture rapide même avec un réseau faible, et jamais deux versions mélangées. Contrepartie : une nouvelle version n'apparaît qu'après ce rechargement, sur dev aussi. |
| **Q11** | **Export GPX hors ligne** (X9) | **A** : un fichier, toute la randonnée ou une étape ; l'archive ZIP reste en ligne. **B** : tous les formats. | **A**, suffisant pour passer la trace à une montre ou une autre application. Même code que le serveur. |
| **Q12** | **Où et jusqu'à quand** les données restent | **A** : sur iPhone et iPad, seulement dans l'application installée ; effacées à la déconnexion, après confirmation ; gardées si la connexion a simplement expiré. **B** : partout, gardées même après déconnexion. | **A** : protège un appareil partagé et évite l'effacement de Safari après 7 jours. |
| **Q13** | **Position à l'ouverture** (X7) | **A** : affichée d'office si l'autorisation est déjà donnée, sans déplacer la carte ; sinon au premier appui sur le bouton. **B** : demandée dès l'ouverture. | **A** : pas de demande d'autorisation surprise. La position suit ensuite tant que la carte est visible. |
| **Q14** | **Position sur le profil** quand la trace se recoupe (X8) | **A** : le point le plus proche de la dernière position connue ; au départ, le premier passage. **B** : montrer tous les passages possibles. | **A** ; peut se tromper si on ouvre l'application au retour d'un aller-retour. |
| **Q15** | **Garder l'écran allumé** | **A** : rien. **B** : un bouton, éteint par défaut. | **A** : absent des specs, et coûteux en batterie. Facile à ajouter ensuite. |
| **Q16** | **Photos** (C-07) | **A** : case décochée par défaut, avec la taille affichée. **B** : cochée par défaut. | **A** : elles pèseront souvent plus que la carte. |

### Q17 à Q19 : cas d'usage iPhone, tranchés le 23/12/2026

| # | Question | Autre option, écartée | Décision de Gregory |
|---|---|---|---|
| **Q17** | Que garder dans le mode « suivre » sans réseau ? (X14) | La carte, les points et la position seulement. | **Profil, étapes, fiches des points et export GPX sont gardés**, en lecture seule, ouverts à la demande : la carte reste épurée. |
| **Q18** | Quels POI et bivouacs emporter ? (X15) | Seulement à moins de 500 m de la trace. | **Tous ceux de la zone de carte téléchargée**, à la place des 500 m de Q6. Zone comptée en tuiles de zoom 14, soit quelques km autour de la trace. **Remplacé le même jour par 200 m** (Q20). |
| **Q19** | Réseau perdu en suivant une randonnée non enregistrée | Exiger l'enregistrement avant de suivre. | Au démarrage du suivi, Traceo **propose de l'enregistrer**. En cas de refus, ce qui est déjà chargé reste à l'écran, mais la carte peut devenir vide en route. |

### Q20 à Q22 : carte directe et 200 m, tranchés le 23/12/2026

Décision de Gregory : cartes, POI et bivouacs s'arrêtent à **200 m autour de la surface de la randonnée**, et la carte va **directement de la source à l'iPhone**, sans passer par son serveur.

| # | Question | Autres options, écartées | Décision de Gregory |
|---|---|---|---|
| **Q20** | Que veut dire « surface de la randonnée » ? | 200 m de chaque côté de la trace (que je recommandais). | **Toute la zone entourée par la randonnée, plus 200 m.** Utile pour couper à travers une boucle. |
| **Q21** | D'où vient la carte ? | Un fichier Protomaps chez un hébergeur de fichiers. | **OpenFreeMap.** |
| **Q22** | D'où viennent les courbes ? | Modèles nationaux déposés ailleurs ; calcul par l'iPhone. | **Pas de courbes de niveau.** Annule Q7 et le lot C1-3. |

**Ce que cela donne**
- **Zone** (hypothèse `H-C2`) : l'**enveloppe** de la trace, comme un élastique tendu autour, plus 200 m. La règle vaut donc aussi pour une traversée : le creux d'un trajet en arc de cercle est emporté.
- **La carte déborde un peu** : une tuile se télécharge entière, soit environ 1,5 km de côté au zoom 14. Les POI et bivouacs s'arrêtent exactement à la zone ; les bivouacs de la randonnée y sont toujours.
- **Zone trop grande** : au-delà de 3 000 tuiles ou de 50 Mo, Traceo le dit avant de commencer et propose plusieurs téléchargements, chacun lancé par l'utilisateur, comme les conditions le permettent. « Prête hors ligne » n'apparaît qu'une fois tous terminés. Cas rare pour 4 jours de marche.
- **Relief** : sans réseau, il ne se lit plus que sur le **profil**, pas sur la carte. En ligne, OpenTopoMap montre toujours ses courbes.
- **Accès (`C-09`)** : la source est publique. Traceo ne propose ce fond qu'aux connectés, mais ce n'est plus une vraie barrière.
- **Journal (Q9)** : sans objet pour les tuiles, qui ne passent plus par l'API.
- **Confidentialité** : OpenFreeMap voit l'adresse IP et les tuiles demandées, donc la zone de la randonnée. C'est déjà le cas des fonds en ligne actuels avec leurs fournisseurs.

**Point peu clair** : sans courbes, ce fond apporte peu **en ligne** par rapport à OSM. Je le garde dans le choix des fonds, comme décidé le 12/12/2026 (`C-08`), car il permet de voir la carte qu'on emportera.

### Q3 : quand la copie est effacée

Le réseau peut revenir **en pleine marche**, par exemple en traversant un village. Décision de Gregory (23/12/2026) : **on n'efface que lorsque la randonnée est fermée.** Sans réseau, « ouverte » veut dire **suivie** ; la fermer, c'est quitter le mode « suivre ».

| Situation, au retour du réseau | Ce qui se passe |
|---|---|
| La randonnée est **ouverte** à l'écran | Message « n'est plus publique, sera effacée à la fermeture » ; elle reste utilisable, réseau ou non. |
| L'utilisateur la **ferme**, ou en ouvre une autre | Une **confirmation** prévient qu'elle sera effacée ; annuler la garde ouverte (hypothèse à valider). |
| L'application est quittée, tuée par iOS, ou l'écran verrouillé | **Ce n'est pas une fermeture** : l'application retient la randonnée ouverte et la rouvre au lancement suivant, copie intacte. |
| La randonnée est **déjà fermée** | Effacée aussitôt, avec un message (lecture littérale de la décision). **Risque** : une randonnée de plusieurs jours refermée le soir peut disparaître au village suivant. |

On n'efface que si le serveur **répond** que la randonnée n'est plus lisible, jamais sur une erreur réseau, une panne ou une connexion expirée. La déconnexion efface tout, comme prévu en Q12.

## 5. Lots, dans l'ordre proposé

Chaque lot donne une PR vers `dev`. L'essai du 23/12/2026 ne remet aucun lot en cause.

### Lot C1-0 : essai sur iPhone (Q1)
- **Fait le 23/12/2026** sur l'iPhone de Gregory : **tous les critères sont remplis**, Leaflet et `protomaps-leaflet` suffisent (Q4 A). Gregory juge la carte assez lisible pour marcher (sentiers, noms, couleurs) : `style.js` sert de base au style de C1-2.
- Page séparée, non liée dans l'application : environ 20 × 20 km autour de **Rixensart**, fond vectoriel, une trace, la position. Retirée à la fin ; son code reste lisible dans Git (`e518c67`, dossier `public/essai-hors-ligne/`), dont `zone.js` (choix des tuiles) et `style.js`, à reprendre dans C1-2 et C1-3.
- Carte prise chez **OpenFreeMap** par l'iPhone (Q21), pour essayer aussi le téléchargement direct ; demandé au fil de l'essai le 23/12/2026.
- **Ce que l'essai devait dire, et ce qu'il a donné** (iOS 27.2 selon Safari, application installée, écran ×3) :

| Essai | Réussi si | Sinon | Résultat |
|---|---|---|---|
| Mode avion, application fermée puis rouverte | elle s'ouvre, carte complète | la phase est à repenser (app native) | **Réussi** : ouverte hors ligne, 178 tuiles sur 178, carte affichée en 56 ms |
| Zoom et déplacement | fluide à l'usage | essayer MapLibre (Q4 B) | **Réussi** : 58 images/s en général, 54 au pire sur 32 gestes ; plus long blocage 98 ms |
| GPS en mode avion, dehors | position en moins d'une minute environ | l'annoncer dans l'interface, ou revoir C-10 | **Réussi** : 3 s, à ± 10 m (un seul relevé) |
| Écran verrouillé puis rallumé | la position reprend seule | la relancer par un bouton | **Réussi** : reprise seule en 7 s, à ± 16 m (un seul relevé) |
| Partage d'un fichier GPX | s'ouvre dans Fichiers ou une autre application | chercher un autre mode d'export | **Réussi** : partagé hors ligne, et le fichier s'ouvre bien (confirmé par Gregory) |
| Taille | mesurée, comparée aux 10 à 15 Mo mesurés pour une zone voisine | revoir la zone ou les zooms | **7,7 Mo** pour 65 km en 4 jours, téléchargés en 2 s ; stockage protégé accordé par l'iPhone |

- **Limite de cette zone** : elle est peu vallonnée et assez bâtie, donc différente de la montagne. Sans courbes, l'écart d'affichage devrait être plus faible que prévu. La fluidité en montagne, et avec une vraie randonnée affichée (étapes, bivouacs, POI), reste à vérifier en C1-3 et C1-8.
- **Pas de test de conservation après 8 jours** (décision de Gregory, 23/12/2026) : la PWA vise des randonnées de 4 jours au plus, enregistrées la veille et gardées 7 jours au plus (`C-18`). On **ne saura donc pas** si l'iPhone garde les données au-delà ; en échange, l'application vérifie la randonnée à chaque ouverture (`C-19`).

### Lot C1-1 : ouverture sans réseau
> **Développé le 23/12/2026.** Choix à valider par Gregory :
> - « Sans réseau » vaut aussi pour un serveur en panne ou qui ne répond pas en 8 s au démarrage ; la connexion n'est oubliée que si le serveur la refuse.
> - Ouverte sans réseau, l'application complète revient seule dès que Traceo répond (essai toutes les 15 s, écran allumé). Réseau perdu en cours d'usage : on reste sur la carte, une pastille propose la liste (`H-C10`).
> - Nouvelle version : cherchée à l'ouverture, puis au retour à l'écran une fois par heure au plus. « Recharger » enregistre d'abord la trace ; si c'est impossible, rien n'est rechargé. Message fermé : elle s'installe quand Traceo est complètement fermé.
> - Sans compte, sans réseau : la page d'accueil s'ouvre avec un message.
- Service worker qui garde l'application (HTML, JS, CSS, bibliothèques, traductions, icônes) en une version entière (Q10) ; le serveur en fournit la liste et l'empreinte, sans étape de build. Les appels `/api` ne sont jamais gardés par lui.
- Démarrage sans réseau, pour un utilisateur déjà connecté : l'application s'ouvre **directement sur la liste des randonnées enregistrées** (C-21), vide jusqu'au lot C1-5, sans aucune fonction des phases A et B ; indicateur en ligne / hors ligne (C-15).
- *Dépend de* : rien.
- *Testable* : mode avion, l'application s'ouvre ; une nouvelle version s'installe sans mélange.

### Lot C1-2 : fond vectoriel en ligne
> **Développé le 23/12/2026.** Contenu et règles : [carte.md](carte.md), « Fond « Randonnée » ». Choix à valider par Gregory :
> - Nom « Randonnée (OpenFreeMap) » ; OSM standard reste le fond par défaut.
> - Ajouts au style de l'essai : sommets et altitudes, refuges, frontières ; tunnels routiers et quais retirés.
> - Tuiles du **même** zoom que la carte, et non du zoom précédent comme dans l'essai : au zoom 14, la plupart des sentiers forestiers manquaient. Un peu plus de tuiles par écran ; rien ne change pour les tuiles à emporter (zooms 7 à 14).
> - `VECTOR_TILES_URL` est facultative (défaut : OpenFreeMap), et donnée par `GET /api/map`, réservée aux connectés.
> - Textes juridiques complétés dès ce lot, sans attendre C1-7, puisque OpenFreeMap reçoit déjà l'adresse IP.
>
> **Écarts avec le plan** : les conditions exactes confirment les limites du hors ligne (3 000 tuiles, 50 Mo, 4 requêtes) ; elles ajoutent un âge minimal de 18 ans pour celui qui intègre le service. Une ancienne adresse datée de tuiles répond encore (essayé avec une date de 2020) : la relire une fois par ouverture suffit.
- Tuiles OpenFreeMap lues **directement** par le navigateur (Q21), adresse de la source dans une nouvelle variable d'environnement pour pouvoir en changer ; ni fichier de carte ni API de tuiles sur le serveur.
- Quatrième fond proposé aux connectés (C-09), style à écrire, lisible en randonnée (sentiers, eau, forêts, sommets), attributions (T-03).
- *Dépend de* : C1-0 (afficheur).
- *Testable* : critère 4 ; un visiteur ne se voit pas proposer ce fond ; aucune tuile ne passe par le serveur.

### Lot C1-3 : retiré
- C'étaient les courbes de niveau nationales, abandonnées par Q22. Le numéro n'est pas réutilisé, pour ne pas décaler les autres lots.

### Lot C1-4 : suivre une randonnée et position GPS
- **Développé le 23/12/2026** ; choix à valider dans [position-gps.md](position-gps.md). Essai sur un vrai iPhone à faire. La proposition d'enregistrer (Q19) est arrivée avec le lot C1-5.
- Bouton « Suivre » (décision de Gregory, 23/12/2026) sur une randonnée ouverte, la mienne ou une publique ; ouvrir une randonnée en ligne garde l'affichage actuel ; bouton pour quitter le mode. Seules restent la randonnée suivie, la couche des POI et bivouacs de la zone visible, et la position (C-20).
- Position suivie tant que la carte est visible, cercle de précision, bouton de recentrage (C-10, C-11, Q13) ; position sur le profil et « loin de la trace » au-delà de 20 m plus la précision du GPS, avec une ligne rouge pointillée jusqu'au point le plus proche (C-13) ; km parcourus et restants (C-23) ; sens de marche déduit des positions successives (demandes de Gregory, 23/12/2026, qui remplacent les 100 m et complètent Q14).
- Profil, étapes et fiches repliés, ouverts à la demande (Q17). Réseau perdu en chemin : ce qui est chargé reste (Q19). Randonnée suivie retenue d'un lancement à l'autre.
- *Dépend de* : rien ; peut avancer dès l'essai terminé, avec les fonds actuels.
- *Testable* : en ligne, aucune autre randonnée ni outil d'édition dans ce mode ; positions simulées, puis vraie marche.

### Lot C1-5 : mise hors ligne
- **Développé le 23/12/2026** ; choix à valider dans [hors-ligne.md](hors-ligne.md). Essai sur un vrai iPhone à faire.
- Bouton « Rendre disponible hors ligne » sur mes randonnées et sur toute randonnée publique, une par une (C-01, Q2).
- Un appel donne la randonnée complète, les points à emporter (zone entourée et 200 m, Q20), la liste des tuiles et la taille estimée ; l'iPhone télécharge les tuiles **directement à la source**, 4 à la fois au plus, en plusieurs fois si la zone dépasse les limites, avec progression, reprise après coupure, vérification finale et « prête hors ligne » (C-04) ; vérification à chaque ouverture et conseil de revérifier avant le départ (C-19). Mode de stockage persistant demandé.
- Liste des randonnées hors ligne avec espace occupé et suppression (C-05), dans « Mes enregistrements » avec réseau, et seule page d'accueil sans réseau (C-21) ; avertissement et mise à jour si l'original a changé (C-06) ; effacement à la fermeture si elle n'est plus lisible, randonnée ouverte retenue d'un lancement à l'autre (Q3) ; photos au choix (C-07, Q16).
- Choisir une randonnée de la liste ouvre le mode « suivre » du lot C1-4, avec les données de l'appareil, en lecture seule (`H-11`), profil, étapes et fiches compris (Q17). En ligne, lancer « Suivre » sur une randonnée non enregistrée propose de l'enregistrer (Q19).
- Tuiles recompressées (gzip) avant d'être gardées ; après une coupure, seules les manquantes sont redemandées. Choix des tuiles et style repris de la page d'essai.
- **Taille estimée** (C-04) : calculée à partir du nombre de tuiles et d'un poids moyen, donc approximative. J'ai mesuré de 15 Ko (Mont-Blanc) à 250 Ko (Bruxelles) par tuile au zoom 14 : à annoncer comme un ordre de grandeur.
- *Dépend de* : C1-1, C1-2 et C1-4.
- *Testable* : critères 1 et 3 ; coupure en plein téléchargement ; OpenFreeMap en panne, message clair ; zone au-delà des limites ; randonnée d'autrui dépubliée, ouverte puis fermée ; application tuée pendant qu'elle est ouverte ; panne du serveur, qui ne doit rien effacer.

### Lot C1-6 : export GPX hors ligne
- **Développé le 23/12/2026** ; choix à valider dans [gpx.md](gpx.md), `C-14`. Essai sur un vrai iPhone à faire.
- Fabrication du GPX déplacée dans un module commun au serveur et au navigateur, sans changer les fichiers produits ; partage par la feuille de l'iPhone (C-14, Q11).
- *Dépend de* : C1-5.
- *Testable* : critère 2 ; fichier identique à celui du serveur.

### Lot C1-7 : textes
- **Développé le 23/12/2026** : [confidentialite.md](confidentialite.md), [cgu.md](cgu.md), [landing-page.md](landing-page.md). Relecture par Gregory à faire. Versions des deux textes : `2026-12-24`, date de leur publication, à la place des dates provisoires de dev.
- Politique de confidentialité (fournisseur de la carte contacté directement par l'appareil, données gardées sur l'appareil, position jamais envoyée au serveur), attributions, bloc « hors ligne » de la landing page (LP-02), dans les deux langues, nouvelle version des textes.
- *Dépend de* : C1-5.

### Lot C1-8 : recette de fin de phase C1
- Les 5 critères du README §8, sur le vrai iPhone de Gregory, dont une vraie sortie en mode avion.

## 6. Dépendances

```
C1-0 ─┬─ C1-2 ─┐
      ├─ C1-4 ─┼─ C1-5 ─┬─ C1-6 ─┐
C1-1 ─┴────────┘        └─ C1-7 ─┴─ C1-8
```

## 7. Hypothèses

- H-C1 : l'iPhone de Gregory est sous iOS 18.4 ou plus récent (confirmé par l'essai : 27.2), et son serveur est servi en HTTPS, comme aujourd'hui.
- H-C2 : la « zone entourée » est l'enveloppe convexe de toute la trace, sauts compris, plus 200 m.
- H-C3 : le fond en ligne suit les mises à jour d'OpenFreeMap ; une carte déjà téléchargée ne change qu'avec « mettre à jour ».
- H-C4 : la position n'est jamais envoyée au serveur.
- H-C5 : Android et ordinateur profitent du hors ligne, mais seuls iPhone et iPad sont visés par la recette.
- H-C6 : même façon de travailler qu'en phase B (une PR par lot, validation en un message, fusion avec le feu vert de Gregory).
- H-C7 : 4 jours et 7 jours sont un cadre d'usage documenté, pas une limite imposée par l'application (`C-18`).
- H-C8 : « Suivre » est réservé aux utilisateurs connectés.
- H-C9 : sans réseau, si une randonnée était suivie quand l'application s'est arrêtée, elle se rouvre directement ; sinon, c'est la liste.
- H-C10 : quand le réseau revient, on **reste** dans le mode « suivre » ; les fonctions des phases A et B reviennent en le quittant. Une coupure brève pendant une autre action (dessiner une trace, par exemple) ne renvoie pas d'office à la liste : l'application la propose.
- H-C11 : le même fonctionnement vaut sur iPad ; sur ordinateur aussi, sans être visé.
- H-C12 : la carte téléchargée commence au zoom 7 ; en dessous, elle est vide sans réseau.
- H-C13 : « ne pas passer par le serveur » vise la carte ; la trace, les points et les photos viennent toujours de Traceo.

## 8. Biais

- **Biais de prudence** : je mets l'essai en premier parce que je ne peux pas tester sur un vrai iPhone ; un développeur qui en aurait un irait peut-être droit au but.
- **Biais de continuité** : je recommande de garder Leaflet et un afficheur en maintenance, car changer remettrait en cause ce que j'ai déjà construit.
- **Biais de confort** : Rixensart est pratique pour tester, mais ne ressemble pas aux Alpes ou aux Pyrénées, public visé (`H-01`).
- **Biais de documentation** : une partie des constats sur iOS vient de textes anciens (2020) ou non officiels.
- **Biais de simplicité** : plusieurs recommandations (pas d'écran allumé, un seul fichier GPX) visent le moins de code et d'entretien. OpenFreeMap aussi : je privilégie la simplicité sur la garantie de service.
