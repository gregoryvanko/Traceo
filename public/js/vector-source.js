// Tuiles du fond vectoriel (lot C1-2, C-22) : téléchargées directement de leur source (OpenFreeMap) par
// le navigateur, jamais par le serveur de Traceo, qui donne seulement l'adresse de la source
// (GET /api/map, variable VECTOR_TILES_URL).
//
// L'adresse des tuiles contient la date de leur version : elle est lue dans la description de la source
// (TileJSON) une fois par ouverture de l'application, jamais écrite en dur. Sans DOM, testé par node:test.

// Adresse des tuiles, {z}/{x}/{y}, lue dans la description de la source.
export async function readTileTemplate(getSourceUrl, fetchImpl = (...args) => fetch(...args)) {
  const response = await fetchImpl(await getSourceUrl());
  if (!response.ok) throw new Error(`Fond vectoriel : ${response.status}`);
  const url = (await response.json())?.tiles?.[0];
  if (typeof url !== 'string' || !['{z}', '{x}', '{y}'].every((part) => url.includes(part))) throw new Error('Fond vectoriel : source illisible');
  return url;
}

// device : carte gardée sur l'appareil (lot C1-5), { readTile(z, x, y) → ArrayBuffer ou undefined, isOnline() } :
// lue d'abord ; ce qui lui manque vient de la source, s'il y a du réseau.
// getSourceUrl() : adresse du TileJSON ; rejette si elle est inconnue.
// onError() : source injoignable ; dit une seule fois, jusqu'à la prochaine réussite (onBack).
// Renvoie une source lisible par protomaps-leaflet (getZxy), avec failed : des tuiles ont manqué.
export function createVectorSource({ getSourceUrl, device = null, onError = () => {}, onBack = () => {}, fetchImpl = (...args) => fetch(...args) }) {
  let template = null; // promesse de l'adresse des tuiles, {z}/{x}/{y}
  let failed = false;

  function tileTemplate() {
    if (!template) {
      const reading = readTileTemplate(getSourceUrl, fetchImpl);
      template = reading;
      // Un échec n'est pas gardé : la prochaine tuile demandée réessaie.
      reading.catch(() => { if (template === reading) template = null; });
    }
    return template;
  }

  return {
    async getZxy(z, x, y, signal) {
      try {
        const local = await device?.readTile(z, x, y);
        if (local) return local.byteLength ? { data: local } : undefined;
        // Hors de la zone gardée, sans réseau : vide, et redemandée à son retour.
        if (device && !device.isOnline()) throw new Error('Fond vectoriel : hors ligne');
        const url = (await tileTemplate()).replace('{z}', z).replace('{x}', x).replace('{y}', y);
        const response = await fetchImpl(url, { signal });
        if (response.status === 404 || response.status === 204) return undefined; // rien à cet endroit
        if (!response.ok) throw new Error(`Fond vectoriel : ${response.status}`);
        const data = await response.arrayBuffer();
        if (failed) {
          failed = false;
          onBack();
        }
        return data.byteLength ? { data } : undefined;
      } catch (error) {
        // Tuile abandonnée parce que le zoom a changé : pas une panne.
        if (error?.name !== 'AbortError' && !failed) {
          failed = true;
          if (!device) onError();
        }
        throw error;
      }
    },
    get failed() {
      return failed;
    },
  };
}
