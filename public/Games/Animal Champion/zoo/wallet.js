// The standalone zoo keeps earnings and adoptions in one serialized transaction.
function localTransaction(change, mode = 'readwrite') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('animal-champion-zoo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('wallet');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('wallet', mode);
      const store = tx.objectStore('wallet');
      const read = store.get('standalone');
      let result;
      read.onsuccess = () => {
        const state = read.result ?? { totalPoints: 0, owned: [] };
        result = change(state);
        if (mode === 'readwrite' && result.accepted) store.put(state, 'standalone');
      };
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error ?? Error('Storage unavailable')); };
    };
  });
}

export const earnStandalonePoints = (points) => localTransaction((state) => {
  state.totalPoints += points;
  return { accepted: true };
});

export function zooWallet(action, item) {
  if (window.parent === window) return localTransaction((state) => {
    if (action === 'buy' && !state.owned.includes(item.id)) {
      if (state.totalPoints < item.price) return { ...state, accepted: false, reason: 'insufficient_points' };
      state.totalPoints -= item.price;
      state.owned.push(item.id);
    }
    return { ...state, accepted: true };
  }, action === 'list' ? 'readonly' : 'readwrite');

  const bridge = window.LAHSPointsBridge;
  const ctx = bridge?.getState();
  if (!ctx?.sessionId || !ctx.userId) {
    bridge?.requestContext();
    return Promise.reject(Error('Your points are connecting.'));
  }
  const requestId = crypto.randomUUID();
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
    parent.postMessage({ type: 'ANIMAL_ZOO_REQUEST', gameId: 'animal-champion', action, itemId: item?.id,
      userId: ctx.userId, sessionId: ctx.sessionId, requestId }, location.origin);
  });
}
