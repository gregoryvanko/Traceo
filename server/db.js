// Connexion à MongoDB via Mongoose.

import mongoose from 'mongoose';

// Délai maximal pour joindre MongoDB au démarrage.
const SERVER_SELECTION_TIMEOUT_MS = 10_000;

// Se connecte à MongoDB. Rejette si la base est injoignable dans le délai imparti.
export async function connectDatabase(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

// Vrai si la connexion est ouverte et utilisable.
export function isDatabaseConnected() {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
