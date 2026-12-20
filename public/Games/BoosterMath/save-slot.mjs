// One fresh start with Play build 41 and the matching web release. Keep this slot across future updates.
// Older tabs can still write to their own slot without touching the new game.
import { accountScope, signedIn } from './league-connection.mjs';
export const guestKey = name => 'booster-math:fresh-start-3:' + name;
const prefix = guestKey('') + (signedIn ? 'xio:' + (accountScope || 'locked') + ':' : '');
export const saveKey = name => prefix + name;
