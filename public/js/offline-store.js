// Randonnées gardées sur l'appareil (lot C1-5), dans IndexedDB. Un « paquet » par mise hors ligne : ses
// données dans « packs », ses tuiles et ses photos dans « files », une entrée chacune, sous la clé du paquet.
// Une mise à jour remplit un nouveau paquet : l'ancien reste utilisable jusqu'au bout.

const DB_NAME = 'traceo-offline';

const result = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = () => reject(tx.error);
  tx.onerror = () => reject(tx.error);
});

const filesOf = (key) => IDBKeyRange.bound(`${key}/`, `${key}/\uffff`);

export function createOfflineStore() {
  let opening = null;

  function open() {
    if (!opening) {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('packs', { keyPath: 'key' });
        request.result.createObjectStore('files');
      };
      opening = result(request);
      opening.then((db) => { db.onclose = () => { opening = null; }; }, () => { opening = null; });
    }
    return opening;
  }

  // Safari coupe parfois la base quand l'application revient à l'écran : rouverte, une seule fois.
  async function run(work) {
    try {
      return await work(await open());
    } catch (error) {
      if (error?.name === 'QuotaExceededError') throw error;
      opening?.then((db) => db.close(), () => {});
      opening = null;
      return work(await open());
    }
  }

  function write(stores, change) {
    return run((db) => {
      const tx = db.transaction(stores, 'readwrite');
      change(tx);
      return finished(tx);
    });
  }

  return {
    listPacks: () => run((db) => result(db.transaction('packs').objectStore('packs').getAll())),
    putPack: (pack) => write('packs', (tx) => tx.objectStore('packs').put(pack)),
    deletePack: (key) => write(['packs', 'files'], (tx) => {
      tx.objectStore('packs').delete(key);
      tx.objectStore('files').delete(filesOf(key));
    }),
    clear: () => write(['packs', 'files'], (tx) => {
      tx.objectStore('packs').clear();
      tx.objectStore('files').clear();
    }),
    // path : « tile/z/x/y » ou « photo/id/taille ». data : ArrayBuffer.
    putFile: (key, path, data) => write('files', (tx) => tx.objectStore('files').put(data, `${key}/${path}`)),
    getFile: (key, path) => run((db) => result(db.transaction('files').objectStore('files').get(`${key}/${path}`))),
    deleteFile: (key, path) => write('files', (tx) => tx.objectStore('files').delete(`${key}/${path}`)),
    async listFiles(key) {
      const keys = await run((db) => result(db.transaction('files').objectStore('files').getAllKeys(filesOf(key))));
      return keys.map((k) => k.slice(key.length + 1));
    },
    // Contrôle (C-19) : chaque fichier est relu, pas seulement compté.
    measure: (key) => run((db) => new Promise((resolve, reject) => {
      const found = { count: 0, bytes: 0 };
      const request = db.transaction('files').objectStore('files').openCursor(filesOf(key));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(found);
          return;
        }
        found.count += 1;
        found.bytes += cursor.value.byteLength;
        cursor.continue();
      };
    })),
  };
}
