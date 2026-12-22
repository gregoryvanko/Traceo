// Bivouacs et POI communautaires (décisions de Gregory, 18/12/2026, puis règle simplifiée du même jour,
// 13 h 35) : règles communes aux deux modèles, ajoutées par le plugin placeRights.
//
//   - un bivouac ou un POI n'appartient à personne : il appartient à la communauté, et on garde
//     seulement son CRÉATEUR (champ creator, renommé depuis owner le 18/12/2026) ;
//   - un bivouac comme un POI a TOUJOURS UN NOM ;
//   - pendant CREATOR_FREE_MS (24 h) après sa création, le point n'est visible QUE de son créateur (et
//     de l'admin ; et de qui l'a repris dans sa randonnée en traçant ou à l'import, N7), marqué d'un
//     sablier ; le créateur le modifie, le déplace, le supprime librement ;
//   - ensuite il est COMMUNAUTAIRE (communityAt = création + 24 h, posé à la création) : tout le
//     monde le voit ; TOUTE modification de la fiche, tout déplacement et toute suppression passent par
//     une DEMANDE validée par l'administrateur (server/models/place-request.js) ; l'administrateur agit
//     toujours directement. Ajouter une photo reste libre (N3).

export const CREATOR_FREE_MS = 24 * 60 * 60 * 1000;

const isAdmin = (user) => user?.role === 'admin';
const isCreator = (doc, user) => Boolean(user?.id) && doc.creator?.toString() === user.id;

export function placeRights(schema) {
  // Passage en communautaire 24 h après la création, fixé une fois pour toutes.
  schema.pre('validate', function setCommunityAt() {
    if (this.communityAt) return;
    if (!this.createdAt) this.createdAt = new Date(); // gardée par les timestamps de Mongoose
    this.communityAt = new Date(this.createdAt.getTime() + CREATOR_FREE_MS);
  });

  schema.virtual('isCommunity').get(function isCommunity() {
    return Boolean(this.communityAt) && this.communityAt.getTime() <= Date.now();
  });

  // Voir (fiche, carte) : tout point communautaire ; pendant ses 24 h, son créateur et l'admin.
  // Une randonnée qui l'utilise le rend aussi visible de son auteur : vérifié par les routes (N7).
  schema.methods.canView = function canView(user) {
    return this.isCommunity || isAdmin(user) || isCreator(this, user);
  };

  // Modifier la fiche, déplacer ou supprimer directement, sans demande à l'administrateur.
  schema.methods.canActDirectly = function canActDirectly(user) {
    if (isAdmin(user)) return true;
    return isCreator(this, user) && !this.isCommunity;
  };
  schema.methods.canEditSheet = schema.methods.canActDirectly;

  // Créateur affiché sur la fiche : { id, login } ; login null pour un compte supprimé
  // (« Utilisateur supprimé »). logins : Map(id → pseudo).
  schema.methods.creatorJSON = function creatorJSON(logins) {
    const id = this.creator?.toString() ?? null;
    return { id, login: (id && logins?.get(id)) ?? null };
  };
}

// Filtre MongoDB des points communautaires (à cet instant).
export const communityFilter = () => ({ communityAt: { $lte: new Date() } });
// … et des points encore dans leurs 24 h.
export const pendingFilter = () => ({ communityAt: { $gt: new Date() } });

// Filtre MongoDB des points qu'un utilisateur voit : communautaires, les siens, et extraIds (points
// repris dans ses randonnées). Tous pour l'admin ; communautaires seulement pour un visiteur (lot B7).
export function visibleFilter(user, extraIds = []) {
  if (isAdmin(user)) return {};
  if (!user?.id) return communityFilter();
  const or = [communityFilter(), { creator: user.id }];
  if (extraIds.length) or.push({ _id: { $in: extraIds } });
  return { $or: or };
}
