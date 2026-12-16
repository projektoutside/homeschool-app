import { fresh, migrate, valid, updateDay } from './progress.mjs';
let connection;
function db() {
  return (connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('booster-math', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('progress');
    request.onerror = () => {
      connection = null;
      reject(request.error);
    };
    request.onsuccess = () => resolve(request.result);
  }));
}
export async function transaction(edit, revision) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('progress', 'readwrite'),
      table = tx.objectStore('progress'),
      request = table.get('player');
    let state,
      error,
      result,
      conflict = false,
      recovered = false;
    request.onsuccess = () => {
      try {
        if (request.result === undefined) state = fresh();
        else {
          try {
            state = migrate(request.result);
          } catch {
            table.put(request.result, 'recovery');
            state = fresh();
            recovered = true;
          }
        }
        if (revision !== undefined && state.revision !== revision)
          conflict = true;
        updateDay(state);
        if (edit && !conflict) {
          result = edit(state);
          state.revision++;
        }
        if (!valid(state)) throw Error('Progress could not be saved.');
        // Keep the v1 record readable in older, still open offline tabs.
        const {journey, ...save}=state;
        // Older tabs reject a non-null last result without a collectible.
        const savedJourney = journey.last?.drop === null
          ? { ...journey, last: null, lastScore: journey.last }
          : journey;
        table.put({...save,settings:{...save.settings,journey:savedJourney}}, 'player');
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve({ state, result, conflict, recovered });
    tx.onabort = () => reject(error || tx.error || Error('Save interrupted.'));
  });
}
