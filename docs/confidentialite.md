# Politique de confidentialité

Phase : **A** (elle s'applique dès l'inscription). Retour à la [vue d'ensemble](README.md).

> **Texte** (lot 13) : `public/legal/privacy.fr.html` et `privacy.en.html`, rédigé par Claude, publié sans bandeau « projet » (décision de Gregory, 17/12/2026), relecture juridique encore à faire. Version en vigueur : `PRIVACY_VERSION` dans `server/legal.js`. Contact : variable `CONTACT_EMAIL`.
>
> **Mise à jour du lot B8** (version `2026-12-22`, acceptée par Gregory le 22/12/2026, sans relecture juridique) : contenus publics, profil, visiteurs, avis, favoris, demandes, suppression du compte.
>
> **Mise à jour du lot C1-7** (version `2026-12-24`, à relire par Gregory, sans relecture juridique) : voir « Phase C1 » plus bas.
>
> Document **séparé des CGU**, comme c'est l'usage pour le RGPD (décision de Gregory, 12/12/2026). Ce fichier décrit **ce que la politique doit contenir**. Ce n'est pas le texte juridique final, qui reste à rédiger et idéalement à faire relire par une personne compétente en droit.

## Exigences

- **PC-01** La politique de confidentialité est accessible depuis la landing page, depuis l'application et depuis le formulaire d'inscription, y compris pour un visiteur sans compte.
- **PC-02** Elle est disponible en français et en anglais, comme l'interface.
- **PC-03** Quand elle change, les utilisateurs sont **simplement informés**, sans nouvelle acceptation (même règle que les [CGU](cgu.md)).

## Points à mentionner

- **Responsable du traitement** : **Gregory**, éditeur de Traceo, avec un moyen de le contacter (validé).
- **Données collectées et pourquoi** :
  - pseudo, adresse e-mail (obligatoire et vérifiée, sert à la réinitialisation du mot de passe, jamais affichée publiquement), mot de passe stocké haché ;
  - randonnées, bivouacs, POI, avis, photos, favoris, demandes à l'administrateur ;
  - logs : appels au serveur, activités et erreurs, avec l'**adresse IP** et le **navigateur** (User-Agent) de l'appel (décision de Gregory, 13/12/2026 : à mentionner explicitement dans le texte de la politique de confidentialité) ; le corps des requêtes n'est pas enregistré, mais l'adresse demandée l'est, donc le texte cherché, la zone de carte ou le pseudo d'un profil consulté (précisé au lot B8) ;
  - visiteurs sans compte : même journal, et adresse IP comptée en mémoire pour limiter les appels (lot B7).
- **Photos et localisation** : **toutes** les métadonnées des photos sont retirées à l'envoi, **localisation GPS comprise** (décision de Gregory, 16/12/2026). Aucune position n'est donc conservée dans les photos. Aucun avertissement n'est affiché à l'envoi.
- **Qui voit quoi** : les randonnées publiques, les bivouacs et POI communautaires (après le délai réglé par l'administrateur, 24 h par défaut, `ADM-16`) avec leurs photos, les avis et le profil public (pseudo, mois d'inscription, contenus publics ; non masquable) sont visibles par tout le monde, visiteurs compris ; les moteurs de recherche sont priés de ne pas les référencer ; une randonnée privée n'est visible par aucun autre utilisateur, mais l'**administrateur peut la consulter**. Les favoris sont privés.
- **Durées de conservation** :
  - logs : effacés après la durée réglée par l'administrateur (90 jours par défaut, `ADM-07`), affichée en vigueur dans le texte, et immédiatement à la suppression du compte concerné ; la suppression elle-même reste journalisée sans donnée personnelle ;
  - compte : jusqu'à sa suppression ;
  - photo vue par un visiteur : 5 minutes au plus dans son navigateur ;
  - jeton de connexion : expire après 30 jours sans utilisation (durée configurable).
- **Suppression du compte** (par l'utilisateur ou par l'administrateur) : pseudo, e-mail, mot de passe, jetons, profil, avis, favoris, randonnées privées, bivouacs et POI pas encore publics (avec leurs photos) et logs sont supprimés. Les **randonnées publiques**, les **bivouacs et POI communautaires**, les photos ajoutées à des points communautaires et les demandes en attente sont **conservés**, sous le libellé « Utilisateur supprimé ». Limite connue : le pseudo peut rester jusqu'à 90 jours dans les logs d'autres utilisateurs qui ont consulté le profil (`/api/users/<pseudo>`) ; la politique le dit, sans effacer ces traces (option A, décision de Gregory, 22/12/2026).
- **Droits de l'utilisateur** : accès et export de ses données, suppression du compte, et les autres droits prévus par le RGPD.
- **Services tiers** :
  - recherche de lieux : le texte recherché est envoyé à OpenRouteService par le serveur de Traceo (pas directement par le navigateur) ;
  - envoi des e-mails : service SMTP configuré par l'éditeur ;
  - routage et base de données : hébergés sur le serveur de l'éditeur ;
  - fonds de carte en ligne (OSM, OpenTopoMap, Esri, et OpenFreeMap depuis le lot C1-2) : chargés directement par le navigateur, qui envoie donc son adresse IP à ces fournisseurs (ajouté au lot 13).
- **Phase C1** (lots C1-2, C1-4 et C1-7) :
  - randonnées gardées sur l'appareil : contenu de la copie, non chiffrée, et cas où elle est effacée (`C-06`, `C-16`) ; supprimer son compte ne l'efface que sur l'appareil utilisé ;
  - copies gardées par **d'autres** d'une randonnée publique, effacées seulement à leur retour avec du réseau, une fois la randonnée fermée ;
  - position GPS jamais envoyée ni enregistrée (`C-10`) ; mais une carte **centrée** sur elle fait connaître la zone affichée au fournisseur du fond et au journal de Traceo, et reste la dernière vue du navigateur ;
  - OpenFreeMap, contacté directement par l'appareil, voit l'adresse IP et la zone de la randonnée enregistrée (`C-22`) ;
  - identifiant interne, pseudo et rôle gardés dans le navigateur pour l'ouverture sans réseau.
- **Points créés sans réseau** (`C-24`, version `2026-12-26`, à relire par Gregory) : fiche et position gardées dans le navigateur jusqu'à l'envoi.
- **Stockage dans le navigateur** : jeton de connexion, langue, réglages d'affichage ; ni cookie publicitaire ni mesure d'audience (ajouté au lot 13).

