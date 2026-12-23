// Bivouacs et POI communautaires (décisions de Gregory, 18/12/2026, puis règle simplifiée du même jour,
// 13 h 35) : règles communes aux deux modèles, ajoutées par le plugin placeRights.
//
//   - un bivouac ou un POI n'appartient à personne : il appartient à la communauté, et on garde
//     seulement son CRÉATEUR (champ creator, renommé depuis owner le 18/12/2026) ;
//   - un bivouac comme un POI a TOUJOURS UN NOM ;
//   - pendant le délai réglé par l'administrateur (placeDelayHours, 24 h par défaut, ADM-16 ; ailleurs
//     dans le code, « 24 h » désigne ce délai) après sa création, le point n'est visible QUE de son
//     créateur (et de l'admin ; et de qui l'a repris dans sa randonnée en traçant ou à l'import, N7),
//     marqué d'un sablier ; le créateur le modifie, le déplace, le supprime librement ;
//   - ensuite il est COMMUNAUTAIRE (communityAt = création + délai, posé à la création, recalculé
//     par applyPlaceDelay si l'administrateur change le délai avant cette date) : tout le
//     monde le voit ; TOUTE modification de la fiche, tout déplacement et toute suppression passent par
//     une DEMANDE validée par l'administrateur (server/models/place-request.js) ; l'administrateur agit
//     toujours directement. Ajouter une photo reste libre (N3).

import { loadAppSettings, HOUR_MS } from './app-settings.js';

const isAdmin = (user) => user?.role === 'admin';
const isCreator = (doc, user) => Boolean(user?.id) && doc.creator?.toString() === user.id;

export function placeRights(schema) {
  // Date de passage en communautaire, fixée à la création.
  schema.pre('validate', async function setCommunityAt() {
    if (this.communityAt) return;
    if (!this.createdAt) this.createdAt = new Date(); // gardée par les timestamps de Mongoose
    const { placeDelayHours } = await loadAppSettings();
    this.communityAt = new Date(this.createdAt.getTime() + placeDelayHours * HOUR_MS);
  });

  schema.virtual('isCommunity').get(function isCommunity() {
    return Boolean(this.communityAt) && this.communityAt.getTime() <= Date.now();
  });

  // Voir (fiche, carte) : tout point communautaire ; pendant ce délai, son créateur et l'admin.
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
// … et des points encore dans leur délai.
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

// Nouveau délai (ADM-16) : un point déjà communautaire le reste ; les autres suivent le nouveau délai,
// toujours compté depuis leur création (décision de Gregory, 23/12/2026). Un point plus vieux que le
// nouveau délai devient donc communautaire aussitôt. → nombre de points devenus communautaires.
export async function applyPlaceDelay(models, hours) {
  const now = new Date();
  const pending = { communityAt: { $gt: now } };
  const communityAt = { $add: ['$createdAt', hours * HOUR_MS] };
  let published = 0;
  for (const model of models) {
    published += await model.countDocuments({ ...pending, createdAt: { $lte: new Date(now.getTime() - hours * HOUR_MS) } });
    await model.updateMany(pending, [{ $set: { communityAt } }], { timestamps: false, updatePipeline: true });
  }
  return published;
}
