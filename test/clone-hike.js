// Aide des tests : une seconde randonnée au même contenu, donc aux mêmes bivouacs, posée directement en
// base. L'API ne copie plus de randonnée (décision de Gregory, 22/12/2026), mais un bivouac peut toujours
// servir à plusieurs. owner : son auteur (défaut : celui de l'original).

import { Hike } from '../server/models/hike.js';

export async function cloneHike(id, owner) {
  const { _id, createdAt, updatedAt, __v, ...data } = (await Hike.findById(id)).toObject();
  const copy = await Hike.create({ ...data, owner: owner ?? data.owner, visibility: 'private', publishedAt: null });
  return { id: copy._id.toString() };
}
