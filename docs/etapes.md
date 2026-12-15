# Étapes (jours)

Phase : **A**. Retour à la [vue d'ensemble](README.md).

## Exigences

- **A-40** Découper la randonnée en étapes ; une étape correspond à une journée.
- **A-41** Créer une coupure d'étape en un point de la trace. **Une coupure est un point de passage** qui porte un arrêt (décision de Gregory, 15/12/2026) : le menu de **tout point** (du milieu comme le dernier) propose **trois états** : bivouac, fin d'étape sans bivouac, point simple (décision de Gregory, 15/12/2026). Seuls les arrêts des points du milieu coupent la randonnée ; sur le dernier point, l'arrêt dit comment finit la dernière étape (« convertir en bivouac » / « revenir en point final »). Pendant le tracé, toucher un de **ses bivouacs** affiché sur la carte l'ajoute **directement à la fin** de la trace : il devient le point final, puis un point intermédiaire si l'on continue (décision de Gregory, 15/12/2026). Une étape se termine **soit par un bivouac**, **soit par un simple point de fin, sans attribut** (refuge, gîte, retour au véhicule…) (décision de Gregory, 13/12/2026). Convertir un point en bivouac **crée le bivouac à la position du point** ; déplacer le point déplace le bivouac (décision de Gregory, 13/12/2026, précisée le 15/12/2026). Un point de fin n'est pas un bivouac (il n'est pas exporté comme tel en GPX).
- **A-42** Déplacer une coupure : on déplace son point de passage (les deux segments voisins sont recalculés par BRouter) ; distances et dénivelés des étapes se mettent à jour (décision de Gregory, 15/12/2026, qui remplace « le long de la trace »).
- **A-43** Nommer une étape et lui ajouter une note. Le nom de l'étape (« Étape N » par défaut, décision de Gregory, 15/12/2026) et celui de son bivouac sont **deux noms séparés** : le bivouac est partagé entre randonnées, l'étape non (décision de Gregory, 15/12/2026).
- **A-44** Afficher la liste des étapes avec leurs statistiques et les mettre en évidence sur la carte et le profil. La liste est dans le **panneau** (tiroir sur téléphone), ouvert par un bouton « liste numérotée » de la barre de la randonnée (décision de Gregory, 15/12/2026).
- **A-47** Créer une **nouvelle étape** depuis le panneau des étapes (bouton « + », demande de Gregory, 15/12/2026) : on saisit d'abord son nom et sa note, puis le **prochain point ajouté à la fin** (toucher la carte, réticule ou un de ses bivouacs) est le **départ** de cette étape. La trace **n'est pas continue** (décision de Gregory, 15/12/2026) : entre la fin de l'étape précédente et ce départ, il y a un **saut** (segment de mode `gap`), sans chemin, qui n'ajoute **aucune distance** ; le profil montre une **marche d'altitude**, qui ne compte ni dans le D+ ni dans le D-. Le point qui terminait la trace devient une **fin d'étape sans bivouac** s'il n'avait pas déjà un arrêt (décision de Gregory, 15/12/2026). Sur la carte, le saut est un fin pointillé gris, **en mode édition seulement** (décision de Gregory, 15/12/2026) ; le toucher en mode édition propose de **relier** les deux étapes (par les sentiers ou en ligne droite). Un saut coupe toujours la randonnée, même si le point d'avant n'a pas d'arrêt ; un arrêt sur le départ d'après un saut ne coupe pas (comme sur le départ de la randonnée). Supprimer un point voisin d'un saut garde le saut. Une seule annulation défait le tout. Bouton inactif tant que la trace a moins de deux points ; quitter le mode édition annule l'attente. À prévoir à l'export GPX (lot 10) : pas de trait entre deux étapes séparées par un saut.
- **A-45** Une randonnée d'une journée n'a qu'une étape, sans bivouac.

- **A-46** Bivouacs dans la trace (décisions de Gregory, 15/12/2026) :
  - seul le **propriétaire** d'un bivouac le déplace ; sinon son point est verrouillé. L'**administrateur** a tous les droits ;
  - le déplacer le déplace **pour toutes les randonnées** qui l'utilisent, les siennes comme celles d'autres utilisateurs qui l'ont intégré, **sans question** ; les autres randonnées le rejoignent à leur prochaine ouverture (décision de Gregory, 15/12/2026, qui remplace la question du même jour) ;
  - un point bivouac qui redevient simple (ou qui est supprimé) **supprime le bivouac si aucune autre randonnée ne l'utilise**, même s'il porte un nom ou des informations ; sinon il est gardé (décision de Gregory, 15/12/2026). Annuler après l'enregistrement recrée un bivouac à cet endroit, mais sans ses informations.

## Hypothèses

| Id | Hypothèse | Pourquoi elle compte |
|---|---|---|
| H-06 | **Décidé** (13/12/2026) : une fin d'étape est un bivouac ou un simple point de fin sans attribut (refuge, gîte, retour au véhicule). Voir `A-41`. | Le besoin parle de bivouacs ; la réalité est souvent mixte. |
