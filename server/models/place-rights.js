// Bivouacs et POI communautaires (décisions de Gregory, 18/12/2026) : règles communes aux deux
// modèles, ajoutées par le plugin placeRights.
//
//   - un bivouac ou un POI n'appartient à personne : il appartient à la communauté, et on garde
//     seulement son CRÉATEUR (champ creator, renommé depuis owner le 18/12/2026) ;
//   - un bivouac SANS NOM est privé : seul son créateur le voit (l'administrateur aussi). Dès qu'il est
//     NOMMÉ, il devient communautaire, DÉFINITIVEMENT : son nom ne peut plus être vidé (communityAt
//     garde le moment du passage) ;
//   - un POI est toujours communautaire, et son nom est obligatoire ;
//   - toute la communauté (utilisateurs connectés) modifie la fiche d'un point communautaire ; pas
//     d'historique (journal seul), le dernier enregistrement gagne ;
//   - DÉPLACER ou SUPPRIMER un point communautaire est une DEMANDE validée par l'administrateur
//     (server/models/place-request.js). Exceptions : l'administrateur agit directement, et le créateur
//     aussi pendant CREATOR_FREE_MS après la CRÉATION du point (pas après son nommage : décision de
//     Gregory, 18/12/2026, choix 1 de la PR 64). Un bivouac privé reste libre pour son créateur.

export const CREATOR_FREE_MS = 24 * 60 * 60 * 1000;

const isAdmin = (user) => user?.role === 'admin';
const isCreator = (doc, user) => Boolean(user?.id) && doc.creator?.toString() === user.id;

export function placeRights(schema) {
  // Passage en communautaire au premier enregistrement avec un nom (création comprise).
  schema.pre('save', function markCommunity() {
    if (!this.communityAt && this.name) this.communityAt = new Date();
  });

  schema.virtual('isCommunity').get(function isCommunity() {
    return Boolean(this.communityAt);
  });

  // Voir (fiche, carte) : tout point communautaire ; un bivouac privé, son créateur et l'admin.
  schema.methods.canView = function canView(user) {
    return this.isCommunity || isAdmin(user) || isCreator(this, user);
  };

  // Modifier la fiche (nom, textes, attributs, altitude) et ajouter des photos : qui peut la voir.
  schema.methods.canEditSheet = function canEditSheet(user) {
    return Boolean(user) && this.canView(user);
  };

  // Déplacer ou supprimer directement, sans demande à l'administrateur.
  schema.methods.canActDirectly = function canActDirectly(user, now = Date.now()) {
    if (isAdmin(user)) return true;
    if (!isCreator(this, user)) return false;
    if (!this.communityAt) return true;
    return now - (this.createdAt ?? this.communityAt).getTime() < CREATOR_FREE_MS;
  };

  // Créateur affiché sur la fiche : { id, login } ; login null pour un compte supprimé
  // (« Utilisateur supprimé »). logins : Map(id → pseudo).
  schema.methods.creatorJSON = function creatorJSON(logins) {
    const id = this.creator?.toString() ?? null;
    return { id, login: (id && logins?.get(id)) ?? null };
  };
}

// Filtre MongoDB des points qu'un utilisateur voit (bivouacs) : communautaires et les siens.
export function visibleFilter(user) {
  if (isAdmin(user)) return {};
  return { $or: [{ communityAt: { $ne: null } }, { creator: user.id }] };
}
