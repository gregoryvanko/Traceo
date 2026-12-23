# Conditions générales d'utilisation (CGU)

Phase : **A** (les CGU sont acceptées dès l'inscription). Retour à la [vue d'ensemble](README.md).

> **Texte** (lot 13) : `public/legal/terms.fr.html` et `terms.en.html`, rédigé par Claude d'après ce fichier et publié sans bandeau « projet » (décision de Gregory, 17/12/2026) ; relecture juridique encore à faire ; pas de clause de droit applicable (retirée, décision de Gregory, 17/12/2026). Version en vigueur : `CGU_VERSION` dans `server/legal.js`.
>
> **Mise à jour du lot B8** (version `2026-12-22`, acceptée par Gregory le 22/12/2026, sans relecture juridique) : contenus publics, bivouacs communautaires, avis, profil, visiteurs, suppression du compte ; clause des copies retirée.
>
> **Mise à jour du lot C1-7** (version `2026-12-24`, à relire par Gregory, sans relecture juridique) : suivi d'une randonnée et copie sur l'appareil, avec leurs limites (section 4) ; copies gardées par d'autres (section 7) ; fond « Randonnée » (section 9) ; services tiers sans garantie (section 10).
>
> Ce fichier décrit **ce que les CGU doivent contenir et où elles apparaissent**. Ce n'est pas le texte juridique des CGU, qui reste à rédiger et idéalement à faire relire par une personne compétente en droit.

## Exigences

- **CGU-01** Les CGU sont accessibles depuis la landing page et depuis l'application (pied de page ou menu), y compris pour un visiteur sans compte.
- **CGU-02** L'inscription demande d'accepter explicitement les CGU (case à cocher, non cochée par défaut).
- **CGU-03** La date et la version des CGU acceptées sont enregistrées pour chaque utilisateur.
- **CGU-04** Quand les CGU changent, les utilisateurs sont **simplement informés**, sans nouvelle acceptation (décision de Gregory, 12/12/2026). Mise en œuvre (lot 13) : un message dans l'application, une fois par navigateur, avec les liens vers les deux textes.
- **CGU-05** Les CGU sont disponibles en français et en anglais.
- **CGU-06** Les données personnelles (RGPD) sont traitées dans une [politique de confidentialité](confidentialite.md) **séparée** (décision de Gregory, 12/12/2026). Les CGU y renvoient.

## Points à mentionner dans les CGU

- **Bivouacs** : les bivouacs sont proposés par la communauté, non vérifiés ; l'utilisateur doit se renseigner sur les règles locales.
- **Licences** : données cartographiques © contributeurs OpenStreetMap (ODbL), mention obligatoire à l'affichage et dans les exports GPX. Altitudes : fournies par BRouter (Open-Meteo abandonné, décision de Gregory, 15/12/2026) ; les CGU disent seulement « calculés par BRouter » (décision de Gregory, 17/12/2026). Les segments officiels de BRouter utilisent le modèle de terrain SRTM 90 m v4.1 du CGIAR-CSI (README de BRouter), dont la licence (a priori usage non commercial avec citation) reste à vérifier, surtout si Traceo devient payant. Pour **tout ce qu'il envoie**, publié ou privé (traces, textes, bivouacs, avis, photos), l'utilisateur accorde à Traceo une **licence d'utilisation non exclusive, gratuite et sans limite de durée** (décisions de Gregory, 12/12/2026, « au plus simple » ; jugé compatible avec l'ODbL par Gregory).
- **Photos** : l'utilisateur accorde à Traceo une **licence d'utilisation non exclusive, gratuite et sans limite de durée** sur les photos qu'il envoie. Le traitement de leurs métadonnées (dont la localisation GPS) est décrit dans la [politique de confidentialité](confidentialite.md). Formats JPEG et PNG, 10 Mo au maximum. Formulation juridique à faire relire.
- **Ce qui est public** (lot B8) : une randonnée seulement si son auteur la publie, et il peut la rendre privée ; un bivouac ou un POI **automatiquement après un délai réglé par l'administrateur (24 h par défaut, `ADM-16`)**, dont le texte affiche la valeur en vigueur, ensuite les changements passent par l'administrateur ; les avis ; le profil public. Lisible sans compte, partageable par lien, exportable en GPX par les connectés. Les CGU valent aussi sans compte.
- ~~**Copies**~~ : clause retirée, la copie est abandonnée (décision de Gregory, 22/12/2026).
- **Compte supprimé** : ses randonnées publiques, ses bivouacs et POI communautaires et les photos qu'il y a ajoutées sont conservés sous le libellé « Utilisateur supprimé » et seul l'administrateur peut ensuite modifier ou dépublier ces randonnées ; le reste (randonnées privées, points pas encore publics, avis, favoris, profil) est supprimé.
- **Modération** : reportée à plus tard (pas de signalements pour le moment). Les CGU disent que les contenus ne sont pas contrôlés avant d'être publics, que l'administrateur peut modifier, rendre privé ou supprimer un contenu ou un avis sans préavis (`ADM-08`, `ADM-09`, `B-35`), et donnent l'adresse de contact pour signaler un contenu (lot B8).
