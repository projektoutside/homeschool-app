import { guestKey, saveKey } from './save-slot.mjs';
import { fresh, migrate, valid, updateDay, savedJourney } from './progress.mjs';
// Read the old on-device game without creating, modifying or linking its identity.
export function deviceGame() {
  return new Promise(resolve=>{
    const open=indexedDB.open(guestKey('progress'),1);
    open.onupgradeneeded=()=>open.transaction.abort();
    open.onerror=open.onblocked=()=>resolve(null);
    open.onsuccess=()=>{
      const db=open.result;
      try {
        const read=db.transaction('progress','readonly').objectStore('progress').get('player');
        read.onerror=()=>resolve(null);
        read.onsuccess=()=>{
          try {
            const s=migrate(read.result);
            resolve(s.revision || s.opened || Object.keys(s.owned).length ? s : null);
          } catch {resolve(null)}
        };
      } catch {resolve(null)}
      finally {db.close()}
    };
  });
}
let connection;
function db() {
  return (connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(saveKey('progress'), 1);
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
    const tx = database.transaction('progress', 'readwrite', { durability: 'strict' }),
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
          const before = state.settings.restartId;
          result = edit(state);
          if (state.settings.restartId && before !== state.settings.restartId) table.delete('recovery');
          state.revision++;
        }
        if (!valid(state)) throw Error('Progress could not be saved.');
        // Keep the v1 record readable in older, still open offline tabs.
        const {journey, ...save}=state;
        save.settings = {...save.settings, journey:savedJourney(journey)};
        // A variable-length job is not a round understood by older builds.
        if (save.session?.style === 'job') {
          save.settings.jobSession = save.session;
          save.session = null;
        }
        // Older tabs reject a reveal containing a sold card the player doesn't own.
        if (save.reveal?.items.some(item => item.tossed && !save.owned[item.id])) {
          save.settings.saleReveal = { opened: save.opened, reveal: save.reveal };
          save.reveal = null;
        }
        table.put(save, 'player');
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve({ state, result, conflict, recovered });
    tx.onabort = () => reject(error || tx.error || Error('Save interrupted.'));
  });
}
