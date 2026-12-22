import { canTrade, tradeCards, validTrade, tradePageSize } from '../../public/Games/BoosterMath/trade-rules.mjs';
import { nickname, playerId } from '../../public/Games/BoosterMath/league-rules.mjs';

const unpack = ({id,give,want}) => ({id,give:JSON.parse(give),want:JSON.parse(want)});
const invalid = { error: 'invalid', status: 400 };
const closed = { error: 'closed', status: 409 };

// An owner can have matches beyond the first page of the trade board.
export function requestedCards(sql, viewer) {
  return sql.exec(`SELECT DISTINCT card.value AS id FROM trades t, json_each(t.want) card
    WHERE t.filled=0 AND t.maker<>?`, viewer).toArray().map(row=>row.id);
}

export function playerRequest(sql, id, name) {
  const open=sql.exec('SELECT id,give,want FROM trades WHERE maker=? AND filled=0',id).toArray()[0];
  return open ? {...unpack(open),name} : null;
}

export function tradeList(sql, maker, offset) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1e7) return invalid;
  const mine = sql.exec('SELECT id,give,want,filled FROM trades WHERE maker=?', maker).toArray()[0];
  const rows = sql.exec(`SELECT t.id,t.give,t.want,p.summary FROM trades t
    JOIN players p ON t.maker=p.id WHERE t.filled=0 AND t.maker<>?
    ORDER BY t.rowid DESC LIMIT ? OFFSET ?`, maker, tradePageSize + 1, offset).toArray();
  const offers = rows.slice(0, tradePageSize).map(row =>
    ({...unpack(row),name:nickname(JSON.parse(row.summary))}));
  return { mine:mine ? {...unpack(mine),filled:!!mine.filled} : null, offers, more:rows.length > tradePageSize };
}

// The offer holds the posted cards. Acceptance replaces them with the requested
// cards, without overwriting a different player's possibly offline game.
export function exchange(sql, row, payload, catalog, limit) {
  if (!payload || payload.version !== row.version) return {error:'conflict',status:409};
  const {action, give, want, value} = payload;
  if (!validTrade(payload,id=>catalog.has(id)) ||
      !Number.isSafeInteger(value) || value < 0) return invalid;
  const offered=JSON.stringify(give), requested=JSON.stringify(want);
  let id = payload.id;
  if (action === 'post') {
    if (sql.exec('SELECT 1 FROM trades WHERE maker=?',row.id).toArray().length) return closed;
    id = crypto.randomUUID().replaceAll('-','');
  } else {
    if (!playerId(id) || !['accept','cancel','collect'].includes(action)) return invalid;
    const offer = sql.exec('SELECT * FROM trades WHERE id=?',id).toArray()[0];
    if (!offer || offer.give !== offered || offer.want !== requested) return closed;
    const mine = offer.maker === row.id;
    if (action === 'accept' ? mine : !mine) return closed;
    if (action === 'collect' ? !offer.filled : offer.filled) return closed;
  }
  const progress = JSON.parse(row.progress);
  const {send,receive} = tradeCards(action, payload);
  if (!progress?.owned || !progress.settings?.dexHistory || !Array.isArray(progress.settings.completedSets) ||
      !Array.isArray(progress.settings.binderCards) || !Array.isArray(progress.favorites) ||
      !Number.isSafeInteger(progress.revision) || progress.revision >= 1e9) return invalid;
  if (!canTrade(progress,send)) return {error:'protected',status:409};
  for (const card of send) progress.owned[card].count--;
  for (const card of receive) {
    const stack = progress.owned[card] ??= {count:0,date:new Date().toISOString().slice(0,10)};
    if (!Number.isSafeInteger(stack.count) || stack.count < 0 || stack.count >= 1e9) return invalid;
    stack.count++;
    delete progress.settings.dexHistory[card];
    const set = catalog.get(card);
    if (!progress.settings.completedSets.includes(set.id) &&
        set.cards.every(card => progress.owned[card] || progress.settings.dexHistory[card]))
      progress.settings.completedSets.push(set.id);
  }
  progress.revision++;
  // Like /me, the public value uses the player's local price list. It never buys a card.
  const summary = {...JSON.parse(row.summary), value, ranked:true};
  const player = {...JSON.parse(row.details), value};
  const version = row.version + 1;
  if (new TextEncoder().encode(JSON.stringify({version,player,progress})).length > limit)
    return {error:'full',status:409};

  if (action === 'post') sql.exec('INSERT INTO trades VALUES(?,?,?,?,0)',id,row.id,offered,requested);
  else if (action === 'accept') sql.exec('UPDATE trades SET filled=1 WHERE id=?',id);
  else sql.exec('DELETE FROM trades WHERE id=?',id);
  sql.exec('UPDATE players SET summary=?,details=?,progress=?,version=? WHERE id=?',
    JSON.stringify(summary),JSON.stringify(player),JSON.stringify(progress),version,row.id);
  return {version,progress};
}
