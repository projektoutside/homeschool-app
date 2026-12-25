import { accountScope, signedIn } from './league-connection.mjs';
import { season } from './season.mjs';

// Old tabs can keep writing their own saves, but cannot change this season's game or identity.
const scope = signedIn ? 'xio:' + (accountScope || 'locked') + ':' : '';
const previous = 'booster-math:fresh-start-3:';
export const guestKey = name => 'booster-math:season-' + season + ':' + name;
export const saveKey = name => guestKey(scope + name);

export function playerProfile() {
  try {
    const current = localStorage.getItem(saveKey('player-profile'));
    if (current) return JSON.parse(current);
    const old = JSON.parse(localStorage.getItem(previous + scope + 'player-profile'));
    if (!old) return null;
    const {alias,first,last,tag,id,guest,version} = old;
    return {...(alias ? {alias} : {first,last,tag}),id,guest,version,revision:0};
  } catch { return null; }
}
