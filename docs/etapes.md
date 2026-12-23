# Étapes (jours)

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-40** Découper la randonnée en étapes ; une étape correspond à une journée.
- **A-41** Créer une coupure d'étape en un point de la trace. **Une coupure est un point de passage** qui porte un arrêt (décision de Gregory, 15/12/2026) : le menu de **tout point** (du milieu comme le dernier) propose **trois états** : bivouac, fin d'étape sans bivouac, point simple (décision de Gregory, 15/12/2026). Seuls les arrêts des points du milieu coupent la randonnée ; sur le dernier point, l'arrêt dit comment finit la dernière étape (« convertir en bivouac » / « revenir en point final »). Pendant le tracé, toucher un de **ses bivouacs** affiché sur la carte l'ajoute **directement à la fin** de la trace : il devient le point final, puis un point intermédiaire si l'on continue (décision de Gregory, 15/12/2026). Une étape se termine **soit par un bivouac**, **soit par un simple point de fin, sans attribut** (refuge, gîte, retour au véhicule…) (décision de Gregory, 13/12/2026). Convertir un point en bivouac **crée le bivouac à la position du point** ; déplacer le point déplace le bivouac (décision de Gregory, 13/12/2026, précisée le 15/12/2026). Un point de fin n'est pas un bivouac (il n'est pas exporté comme tel en GPX).
- **A-42** Déplacer une coupure : on déplace son point de passage (les deux segments voisins sont recalculés par BRouter) ; distances et dénivelés des étapes se mettent à jour (décision de Gregory, 15/12/2026, qui remplace « le long de la trace »).
- **A-43** Nommer une étape et lui ajouter une note. Le nom de l'étape (« Étape N » par défaut, décision de Gregory, 15/12/2026) et celui de son bivouac sont **deux noms séparés** : le bivouac est partagé entre randonnées, l'étape non (décision de Gregory, 15/12/2026).
- **A-44** Afficher la liste des étapes avec leurs statistiques et les mettre en évidence sur la carte et le profil. La liste est dans le **panneau** (tiroir sur téléphone), ouvert par un bouton de la barre de la randonnée (décision de Gregory, 15/12/2026), icône **« i »** depuis le 23/12/2026 (la liste numérotée n'était pas claire). Dans cette carte, les boutons d'action et le « ? » sont **sous le titre** de la randonnée, qui garde toute la largeur ; la **description** est affichée pour toute randonnée, privée comprise, et un bouton ouvre la modification du **titre et de la description**, visible seulement de qui peut les modifier (demandes de Gregory, 23/12/2026).
- **A-45** Une randonnée d'une journée n'a qu'une étape, sans bivouac.
- **A-47** Supprimer une étape entière depuis la liste des étapes (corbeille, après confirmation ; demande de Gregory, 18/12/2026). Absente quand il n'y a qu'une étape. Première étape : la randonnée part de sa fin, qui garde son bivouac (bivouac de la veille). Dernière : la randonnée s'arrête à la fin de l'étape précédente. Étape du milieu : un **saut** relie la fin de l'étape précédente au point de fin de l'étape supprimée, qui redevient un point simple ; l'étape suivante commence par ce saut. Un saut (transport…) est une ligne droite en tirets qui ne compte **ni dans la distance ni dans le D+ / D-** (décision de Gregory, 18/12/2026) ; à l'export GPX, il sépare deux `trkseg` ; le menu d'un point ou d'un segment change tout segment en saut, ou un saut en segment routé ou libre (par exemple pour commencer une nouvelle étape par un transport, décision de Gregory, 18/12/2026). Un bivouac retiré est supprimé s'il ne sert à aucune autre randonnée (règle du lot 7). Annulable par ↶ en mode édition.

- **A-46** Bivouacs dans la trace (décisions de Gregory, 15/12/2026) :
  - seul le **propriétaire** d'un bivouac le déplace ; sinon son point est verrouillé. L'**administrateur** a tous les droits ;
  - le déplacer le déplace **pour toutes les randonnées** qui l'utilisent, les siennes comme celles d'autres utilisateurs qui l'ont intégré, **sans question** ; les autres randonnées le rejoignent à leur prochaine ouverture (décision de Gregory, 15/12/2026, qui remplace la question du même jour) ;
  - un point bivouac qui redevient simple (ou qui est supprimé) **supprime le bivouac si aucune autre randonnée ne l'utilise**, même s'il porte un nom ou des informations ; sinon il est gardé (décision de Gregory, 15/12/2026). Annuler après l'enregistrement recrée un bivouac à cet endroit, mais sans ses informations.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-06 | **Décidé** (13/12/2026) : une fin d'étape est un bivouac ou un simple point de fin sans attribut (refuge, gîte, retour au véhicule). Voir `A-41`. | Le besoin parle de bivouacs ; la réalité est souvent mixte. |
