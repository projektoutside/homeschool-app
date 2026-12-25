import { accountScope, signedIn } from './league-connection.mjs';
import { season } from './season.mjs';

// Old tabs can keep writing their own saves, but cannot change this season's game or identity.
const scope = signedIn ? 'xio:' + (accountScope || 'locked') + ':' : '';
const seasonKey = (number, name) => 'booster-math:season-' + number + ':' + name;
export const guestKey = name => seasonKey(season, name);
export const saveKey = name => guestKey(scope + name);

export function playerProfile() {
  try {
    const current = localStorage.getItem(saveKey('player-profile'));
    if (current) return JSON.parse(current);
    // A returning guest may have skipped a season. Keep identity only, never progress or pending moves.
    const name = scope + 'player-profile';
    let saved;
    for (let n = season - 1; n > 0 && !saved; n--)
      saved = localStorage.getItem(seasonKey(n, name));
    const old = JSON.parse(saved || localStorage.getItem('booster-math:fresh-start-3:' + name));
    if (!old) return null;
    const {alias,first,last,tag,id,guest,version} = old;
    return {...(alias ? {alias} : {first,last,tag}),id,guest,version,revision:0};
  } catch { return null; }
}
