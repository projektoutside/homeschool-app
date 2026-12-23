import { binderSpares, hasSpares, tradeCards, validTrade, tradePageSize } from '../../public/Games/BoosterMath/trade-rules.mjs';
import { nickname, playerId } from '../../public/Games/BoosterMath/league-rules.mjs';

const unpack = ({id,give,want}) => ({id,give:JSON.parse(give),want:JSON.parse(want)});
const invalid = { error: 'invalid', status: 400 };
const closed = { error: 'closed', status: 409 };
const unavailable = { error:'binder', status:409 };

// Preserve older public holds for the maker to cancel or collect. New requests are private.
export function prepareTrades(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, maker TEXT NOT NULL UNIQUE, give TEXT NOT NULL, want TEXT NOT NULL, filled INTEGER NOT NULL, recipient TEXT)');
  if (!sql.exec('PRAGMA table_info(trades)').toArray().some(column=>column.name==='recipient'))
    sql.exec('ALTER TABLE trades ADD COLUMN recipient TEXT');
  sql.exec('CREATE INDEX IF NOT EXISTS trade_inbox ON trades(recipient,filled)');
}

// The existing filled column stores 0 pending, 1 accepted or 2 declined.
function sentRequest(sql, maker) {
  const row=sql.exec(`SELECT t.*,p.summary FROM trades t LEFT JOIN players p ON p.id=t.recipient
    WHERE t.maker=?`,maker).toArray()[0];
  return row ? {...unpack(row),recipient:row.recipient,name:row.summary?nickname(JSON.parse(row.summary)):null,
    filled:row.filled===1,declined:row.filled===2} : null;
}

export function tradeInbox(sql, viewer) {
  const {count}=sql.exec('SELECT count(*) AS count FROM trades WHERE recipient=? AND filled=0',viewer).one();
  const first=count && sql.exec(`SELECT t.id,p.summary FROM trades t JOIN players p ON p.id=t.maker
    WHERE t.recipient=? AND t.filled=0 ORDER BY t.rowid DESC LIMIT 1`,viewer).one();
  const mine=sentRequest(sql,viewer);
  return {count,first:first?{id:first.id,name:nickname(JSON.parse(first.summary))}:null,
    reply:mine && (mine.filled || mine.declined)?{id:mine.id,name:mine.name,declined:mine.declined}:null};
}

export function requestedCards(sql, viewer) {
  return sql.exec(`SELECT DISTINCT card.value AS id FROM trades t, json_each(t.want) card
    WHERE t.filled=0 AND t.recipient=?`, viewer).toArray().map(row=>row.id);
}

// Expose only selectable saved prints, capped at four copies, never the private collection.
function selectable(row, s=JSON.parse(row.progress)) {
  if(!s?.owned || !Array.isArray(s.settings?.binderCards) || !Array.isArray(s.favorites) ||
     (s.reveal && !Array.isArray(s.reveal.items))) return new Map();
  const visible=new Set(JSON.parse(row.details).slots);
  const cards=binderSpares(s);
  for(const id of cards.keys()) if(!visible.has(id)) cards.delete(id);
  return cards;
}

export function playerRequest(sql, viewer, target, name, nudge) {
  const mine=sentRequest(sql,viewer);
  const row=sql.exec('SELECT * FROM trades WHERE maker=? AND recipient=? AND filled=0',target.id,viewer).toArray()[0];
  return {id:target.id,name,nudge,offer:row?{...unpack(row),name}:null,
    mine:mine && (mine.recipient===target.id || viewer===target.id)?mine:null,
    busy:!!mine,cards:nudge && !mine?[...selectable(target)]:[]};
}

export function tradeList(sql, viewer, offset) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1e7) return invalid;
  const rows=sql.exec(`SELECT t.id,t.give,t.want,p.summary FROM trades t JOIN players p ON p.id=t.maker
    WHERE t.filled=0 AND t.recipient=? ORDER BY t.rowid DESC LIMIT ? OFFSET ?`,
    viewer,tradePageSize+1,offset).toArray();
  return {mine:sentRequest(sql,viewer),offers:rows.slice(0,tradePageSize).map(o=>({...unpack(o),name:nickname(JSON.parse(o.summary))})),
    more:rows.length>tradePageSize};
}

// Only the acting player writes their own save. Declined offers wait safely for the sender to reclaim.
export function exchange(sql, row, payload, catalog, limit) {
  if (!payload) return invalid;
  const {action,give,want,value,recipient}=payload;
  if (!validTrade(payload,id=>catalog.has(id))) return invalid;
  const offered=JSON.stringify(give), requested=JSON.stringify(want);
  let id=payload.id;
  if(action==='post') {
    if(!playerId(recipient) || recipient===row.id) return invalid;
    if(sql.exec('SELECT 1 FROM trades WHERE maker=?',row.id).toArray().length) return closed;
    const target=sql.exec('SELECT progress,details,summary FROM players WHERE id=? AND progress IS NOT NULL',recipient).toArray()[0];
    if(!target || !JSON.parse(target.summary).ranked || !hasSpares(selectable(target),want)) return unavailable;
    id=crypto.randomUUID().replaceAll('-','');
  } else {
    if(!playerId(id)) return invalid;
    const offer=sql.exec('SELECT * FROM trades WHERE id=?',id).toArray()[0];
    if(!offer || offer.give!==offered || offer.want!==requested) return closed;
    if(action==='accept' || action==='decline') {
      if(row.id!==offer.recipient || offer.filled!==0) return closed;
      if(action==='decline') {
        sql.exec('UPDATE trades SET filled=2 WHERE id=?',id);
        return {ok:true};
      }
    } else {
      if(row.id!==offer.maker) return closed;
      if(action==='cancel' && (offer.recipient || offer.filled!==0)) return closed;
      if(action==='collect' && offer.filled!==1) return closed;
      if(action==='return' && offer.filled!==2) return closed;
      if(!['cancel','collect','return'].includes(action)) return invalid;
    }
  }
  if(payload.version!==row.version) return {error:'conflict',status:409};
  if(!Number.isSafeInteger(value) || value<0) return invalid;
  const progress = JSON.parse(row.progress);
  const {send,receive} = tradeCards(action, payload);
  if (!progress?.owned || !progress.settings?.dexHistory || !Array.isArray(progress.settings.completedSets) ||
      !Array.isArray(progress.settings.binderCards) || !Array.isArray(progress.favorites) ||
      !Number.isSafeInteger(progress.revision) || progress.revision >= 1e9) return invalid;
  if (send.length && !hasSpares(selectable(row,progress),send)) return {error:'protected',status:409};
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

  if (action === 'post') sql.exec('INSERT INTO trades(id,maker,give,want,filled,recipient) VALUES(?,?,?,?,0,?)',id,row.id,offered,requested,recipient);
  else if (action === 'accept') sql.exec('UPDATE trades SET filled=1 WHERE id=?',id);
  else sql.exec('DELETE FROM trades WHERE id=?',id);
  sql.exec('UPDATE players SET summary=?,details=?,progress=?,version=? WHERE id=?',
    JSON.stringify(summary),JSON.stringify(player),JSON.stringify(progress),version,row.id);
  return {version,progress};
}
