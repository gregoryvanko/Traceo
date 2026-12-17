# Politique de confidentialité

Phase : **A** (elle s'applique dès l'inscription). Retour à la [vue d'ensemble](README.md).

> **Texte** (lot 13) : `public/legal/privacy.fr.html` et `privacy.en.html`, rédigé par Claude, publié sans bandeau « projet » (décision de Gregory, 17/12/2026), relecture juridique encore à faire. Version en vigueur : `PRIVACY_VERSION` dans `server/legal.js`. Contact : variable `CONTACT_EMAIL`.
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
  - randonnées, bivouacs, avis, favoris, photos ;
  - logs : appels au serveur, activités et erreurs, avec l'**adresse IP** et le **navigateur** (User-Agent) de l'appel (décision de Gregory, 13/12/2026 : à mentionner explicitement dans le texte de la politique de confidentialité) ; le corps des requêtes n'est pas enregistré.
- **Photos et localisation** : **toutes** les métadonnées des photos sont retirées à l'envoi, **localisation GPS comprise** (décision de Gregory, 16/12/2026). Aucune position n'est donc conservée dans les photos. Aucun avertissement n'est affiché à l'envoi.
- **Qui voit quoi** : les contenus publics sont visibles par tout le monde, visiteurs compris ; un contenu privé n'est visible par aucun autre utilisateur, mais l'**administrateur peut le consulter**.
- **Durées de conservation** :
  - logs : effacés après 90 jours (durée configurable), et immédiatement à la suppression du compte concerné ; la suppression elle-même reste journalisée sans donnée personnelle ;
  - compte : jusqu'à sa suppression ;
  - jeton de connexion : expire après 30 jours sans utilisation (durée configurable).
- **Suppression du compte** (par l'utilisateur ou par l'administrateur) : pseudo, e-mail, mot de passe, jetons, favoris, profil, avis, contenus privés (avec leurs photos) et logs sont supprimés. Les **randonnées publiées** et les **bivouacs publiés** sont **conservés**, affichés sous le libellé « Utilisateur supprimé », et restent modifiables par l'administrateur seul. Les copies faites par d'autres utilisateurs leur appartiennent et sont conservées.
- **Droits de l'utilisateur** : accès et export de ses données, suppression du compte, et les autres droits prévus par le RGPD.
- **Services tiers** :
  - recherche de lieux : le texte recherché est envoyé à OpenRouteService par le serveur de Traceo (pas directement par le navigateur) ;
  - envoi des e-mails : service SMTP configuré par l'éditeur ;
  - routage, base de données et fond vectoriel : hébergés sur le serveur de l'éditeur ;
  - fonds de carte en ligne (OSM, OpenTopoMap, Esri) : chargés directement par le navigateur, qui envoie donc son adresse IP à ces fournisseurs (ajouté au lot 13).
- **Stockage dans le navigateur** : jeton de connexion, langue, réglages d'affichage ; ni cookie publicitaire ni mesure d'audience (ajouté au lot 13).

