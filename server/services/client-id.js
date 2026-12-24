// Création rejouée sans doublon : un bivouac ou un POI créé sans réseau attend sur l'appareil, puis est
// envoyé à POST /api/bivouacs ou /api/pois avec un clientId tiré par l'appareil. Si la réponse s'est perdue,
// l'appareil renvoie le même : le serveur rend alors le point déjà créé (200, known: true).

import { ApiError } from '../middleware/errors.js';

const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;

// Champ et index communs aux deux modèles : un clientId est unique par créateur.
export function clientIdField(schema) {
  schema.add({ clientId: { type: String } });
  schema.index({ creator: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });
}

export function readClientId(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !CLIENT_ID.test(value)) throw new ApiError(400, 'INVALID_CLIENT_ID', 'clientId : 8 à 64 lettres, chiffres ou tirets');
  return value;
}

// create() crée et renvoie le document. → { doc, known } ; known : créé par un envoi précédent.
export async function createOnce(Model, { creator, clientId }, create) {
  const find = () => (clientId ? Model.findOne({ creator, clientId }) : null);
  const known = await find();
  if (known) return { doc: known, known: true };
  try {
    return { doc: await create(), known: false };
  } catch (error) {
    // Deux envois en même temps : l'autre a pu passer le premier (index unique, ou règle des 50 m).
    const other = error.code === 11000 || error.code === 'PLACE_TOO_CLOSE' ? await find() : null;
    if (other) return { doc: other, known: true };
    throw error;
  }
}
