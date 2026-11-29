import { applyZoo, loadInventory } from './exhibits.js';

// Read and write each local zoo using one IndexedDB transaction.
function localTransaction(change, mode = 'readwrite', key = 'standalone') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('animal-champion-zoo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wallet');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('wallet', mode);
      const store = tx.objectStore('wallet');
      const read = store.get(key);
      let result;
      read.onsuccess = () => {
        const state = read.result ?? { totalPoints: 0, owned: [] };
        result = change(state);
        if (mode === 'readwrite' && result.accepted) store.put(state, key);
      };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error ?? Error('Storage unavailable')); };
    };
  });
}

export const earnStandalonePoints = (points, animalId) => localTransaction((state) => {
  state.totalPoints += points;
  if (animalId) {
    state.discovered ??= [];
    if (!state.discovered.includes(animalId)) state.discovered.push(animalId);
  }
  return { accepted: true };
});

export function readLegacyPlacements(profile) {
  return localTransaction(state => state.placements ?? {}, 'readonly', 'placements/' + profile);
}

export async function zooWallet(action, item, options = {}) {
  const requestId = options.requestId ?? crypto.randomUUID();
  const command = {action, itemId:item?.id, mapId:options.mapId, copyId:options.copyId, quantity:options.quantity ?? 1, requestId};
  if (window.parent === window) {
    const {animals, maps} = await loadInventory();
    return localTransaction(state => applyZoo(state, animals, maps, command));
  }


  const bridge = window.LAHSPointsBridge;
  const ctx = bridge?.getState();
  if (!ctx?.sessionId || !ctx.userId) {
    bridge?.requestContext();
    return Promise.reject(Error('Your points are connecting.'));
  }
  return new Promise((resolve, reject) => {
    function finish(callback, value) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      callback(value);
    }
    function receive(event) {
      const data = event.data;
      if (event.source !== parent || event.origin !== location.origin || data?.type !== 'ANIMAL_ZOO_RESULT'
        || data.requestId !== requestId || data.sessionId !== ctx.sessionId || data.userId !== ctx.userId) return;
      const current = bridge.getState();
      if (current.sessionId !== ctx.sessionId || current.userId !== ctx.userId) {
        finish(reject, Error('Your profile changed. Reopen Your Zoo.'));
      } else {
        finish(resolve, data);
      }
    }
    const timer = setTimeout(() => finish(reject, Error('The wallet timed out. Reload your zoo to check your points.')), 8000);
    window.addEventListener('message', receive);
    parent.postMessage({ type: 'ANIMAL_ZOO_REQUEST', gameId: 'animal-champion', ...command,
      userId: ctx.userId, sessionId: ctx.sessionId }, location.origin);
  });
}
