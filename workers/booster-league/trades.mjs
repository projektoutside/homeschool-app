import { addTradeCards, tradeStock, countsOf, hasSpares, lastCopies, removeTradeCards, restorePockets, tradeCards, tradeLimit, validTrade, tradePageSize } from '../../public/Games/BoosterMath/trade-rules.mjs';
import { hasPacks, isGift, isPack, validPack } from '../../public/Games/BoosterMath/pack-trades.mjs';
import { nickname, playerId } from '../../public/Games/BoosterMath/league-rules.mjs';
import { firstItem } from '../../public/Games/BoosterMath/first-reset.mjs';
import { rewardGift } from '../../public/Games/BoosterMath/energy.mjs';

const unpack = ({id,give,want}) => ({id,give:JSON.parse(give),want:JSON.parse(want)});
const invalid = { error: 'invalid', status: 400 };
const closed = { error: 'closed', status: 409 };
const unavailable = { error:'binder', status:409 };

// Preserve older public holds while adding automatic delivery to existing databases.
export function prepareTrades(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, maker TEXT NOT NULL UNIQUE, give TEXT NOT NULL, want TEXT NOT NULL, filled INTEGER NOT NULL, recipient TEXT)');
  const fields=sql.exec('PRAGMA table_info(trades)').toArray().map(column=>column.name);
  for(const field of ['recipient','prices','delivery','held'])
    if(!fields.includes(field)) sql.exec('ALTER TABLE trades ADD COLUMN '+field+' TEXT');
  if(!fields.includes('packs')) sql.exec('ALTER TABLE trades ADD COLUMN packs INTEGER NOT NULL DEFAULT 0');
  // A separate table removes the old unique-maker constraint without dropping
  // held items. The constructor wraps the copy and schema change in one transaction.
  if(!sql.exec('PRAGMA table_info(trade_mail)').toArray().length) {
    sql.exec(`CREATE TABLE trade_mail (id TEXT PRIMARY KEY, maker TEXT NOT NULL, give TEXT NOT NULL,
      want TEXT NOT NULL, filled INTEGER NOT NULL, recipient TEXT, prices TEXT, delivery TEXT,
      held TEXT, packs INTEGER NOT NULL DEFAULT 0, created INTEGER, finished INTEGER)`);
    sql.exec(`INSERT INTO trade_mail(id,maker,give,want,filled,recipient,prices,delivery,held,packs)
      SELECT id,maker,give,want,filled,recipient,prices,delivery,held,packs FROM trades ORDER BY rowid`);
    sql.exec('CREATE INDEX mail_recipient ON trade_mail(recipient,filled)');
    sql.exec('CREATE INDEX mail_sender ON trade_mail(maker,filled)');
  }
  sql.exec("CREATE TABLE IF NOT EXISTS guest_binders (id TEXT PRIMARY KEY, spares TEXT NOT NULL, changes TEXT NOT NULL DEFAULT '[]')");
}

// Guest games stay on the device. Keep only advertised stock and unacknowledged moves.
function guestBinder(sql,id) {
  const row=sql.exec('SELECT spares,changes FROM guest_binders WHERE id=?',id).toArray()[0];
  return {spares:row?new Map(JSON.parse(row.spares)):new Map(),changes:row?JSON.parse(row.changes):[]};
}

export function guestChanges(sql,id) {
  const row=sql.exec('SELECT changes FROM guest_binders WHERE id=?',id).toArray()[0];
  return row?JSON.parse(row.changes):[];
}

export function syncGuestBinder(sql,id,player,{spares,receipt,packs=[]},sets) {
  const previous=sql.exec('SELECT spares,changes FROM guest_binders WHERE id=?',id).toArray()[0];
  const pending=previous?JSON.parse(previous.changes):[];
  if(pending.length && (spares===undefined || receipt!==pending.at(-1).id))
    return {error:'conflict',status:409};
  // A pre-trading client has no way to confirm which copies are still available.
  if(spares===undefined) {
    sql.exec("UPDATE guest_binders SET spares='[]' WHERE id=?",id);
    return {changed:!!previous && previous.spares!=='[]'};
  }
  const visible=new Set(player.slots);
  visible.delete(null);
  visible.delete(player.trophy);
  if(!Array.isArray(spares) || spares.length>visible.size || !spares.every(entry=>
    Array.isArray(entry) && entry.length===2 && visible.delete(entry[0]) &&
    Number.isInteger(entry[1]) && entry[1]>=1 && entry[1]<=tradeLimit)) return invalid;
  if(!Array.isArray(packs) || packs.length>(sets?.size??0)*3)return invalid;
  const seen=new Set();
  for(const entry of packs) {
    if(!Array.isArray(entry) || entry.length!==2)return invalid;
    const [key,count]=entry;
    if(!validPack(key,set=>sets.has(set)) || seen.has(key) ||
        !Number.isInteger(count) || count<1 || count>tradeLimit)return invalid;
    seen.add(key);
  }
  const encoded=JSON.stringify([...spares,...packs]);
  sql.exec('INSERT OR REPLACE INTO guest_binders(id,spares) VALUES(?,?)',id,encoded);
  return {changed:encoded!==(previous?.spares??'[]')};
}

// 0 pending, 1 accepted, 2 declined, 3 canceled, 4 instantly delivered gift.
// In a trade the sender gets the automatic delivery. For a direct gift it is the recipient.
const deliveryOwner='((maker=? AND filled<>4) OR (recipient=? AND filled=4))';
const unreadGift="filled=4 AND json_extract(delivery,'$.seen') IS NULL";
function sent(row) {
  return {...unpack(row),recipient:row.recipient,name:row.summary?nickname(JSON.parse(row.summary)):null,
    filled:row.filled===1,declined:row.filled===2,delivery:JSON.parse(row.delivery),created:row.created};
}
const fromSender = `SELECT t.*,p.summary FROM trade_mail t LEFT JOIN players p ON p.id=t.recipient
  WHERE t.maker=? AND t.packs<=? AND t.filled<>4`;
function sentRequest(sql,maker,packs=true) {
  const row=sql.exec(fromSender+' AND t.filled<>3 ORDER BY (t.filled=0) DESC,t.rowid DESC LIMIT 1',
    maker,Number(packs)).toArray()[0];
  return row?sent(row):null;
}

export function deliveries(sql, viewer, packs) {
  const rows=sql.exec(`SELECT id,give,want,filled,delivery,packs FROM trade_mail
    WHERE ${deliveryOwner} AND delivery IS NOT NULL AND packs<=?
    ORDER BY json_extract(delivery,'$.version') DESC LIMIT 100`,viewer,viewer,packs?2:0).toArray();
  return rows.reverse().map(row=>({...JSON.parse(row.delivery),id:row.id,cards:JSON.parse(row.filled===1?row.want:row.give).filter(id=>row.packs!==2 || !firstItem(id))}));
}

export function tradeInbox(sql, viewer, packs) {
  const {count}=sql.exec('SELECT count(*) AS count FROM trade_mail WHERE recipient=? AND filled=0 AND packs<=?',viewer,Number(packs)).one();
  const first=count && sql.exec(`SELECT t.id,t.maker,t.want,p.summary FROM trade_mail t JOIN players p ON p.id=t.maker
    WHERE t.recipient=? AND t.filled=0 AND t.packs<=? ORDER BY t.rowid DESC LIMIT 1`,viewer,Number(packs)).one();
  const row=sql.exec(fromSender+` AND t.delivery IS NOT NULL AND json_extract(t.delivery,'$.seen') IS NULL
    ORDER BY t.finished DESC,t.rowid DESC LIMIT 1`, viewer,Number(packs)).toArray()[0];
  const mine=row && sent(row);
  const {version}=sql.exec(`SELECT max(json_extract(delivery,'$.version')) AS version FROM trade_mail WHERE ${deliveryOwner} AND packs<=?`,viewer,viewer,Number(packs)).one();
  const gift=packs && sql.exec(`SELECT t.id,t.maker,t.give,p.summary,count(*) OVER() AS total FROM trade_mail t
    JOIN players p ON p.id=t.maker WHERE t.recipient=? AND ${unreadGift} ORDER BY t.rowid DESC LIMIT 1`,viewer).toArray()[0];
  return {count,first:first?{id:first.id,sender:first.maker,name:nickname(JSON.parse(first.summary)),...(first.want==='[]' && {gift:true})}:null,
    gift:gift?{id:gift.id,sender:gift.maker,name:nickname(JSON.parse(gift.summary)),packs:JSON.parse(gift.give),count:gift.total}:undefined,
    deliveryVersion:version??undefined,
    reply:mine?{id:mine.id,recipient:mine.recipient,name:mine.name,declined:mine.declined,
      ...(hasPacks(mine) && {packs:true,gift:isGift(mine)})}:null};
}

export function requestedCards(sql, viewer) {
  return sql.exec(`SELECT DISTINCT card.value AS id FROM trade_mail t, json_each(t.want) card
    WHERE t.filled=0 AND t.recipient=? AND card.value NOT LIKE 'pack:%'`, viewer).toArray().map(row=>row.id);
}

export function otherWants(sql, viewer) {
  return sql.exec(`SELECT DISTINCT card.value AS id FROM players p, json_each(p.details,'$.wants') card
    WHERE p.id<>?`,viewer).toArray().map(row=>row.id);
}

// Expose only selectable prints and unopened packs, capped at four of each kind.
function selectable(sql,row, s=JSON.parse(row.progress)) {
  if(row.progress===null) return guestBinder(sql,row.id).spares;
  if(!s?.owned || !Array.isArray(s.settings?.binderCards) || !Array.isArray(s.favorites) ||
     (s.reveal && !Array.isArray(s.reveal.items))) return new Map();
  const visible=new Set(JSON.parse(row.details).slots);
  const cards=tradeStock(s);
  for(const id of cards.keys()) if(!isPack(id) && !visible.has(id)) cards.delete(id);
  return cards;
}

export function playerRequest(sql, viewer, target, name, nudge, packs, sets) {
  const own=sql.exec(fromSender+' AND t.recipient=? AND t.filled=0 ORDER BY t.rowid DESC LIMIT ?',
    viewer,Number(packs),target.id,tradePageSize).toArray().map(sent);
  const mine=own[0]??sentRequest(sql,viewer);
  const incoming=sql.exec('SELECT * FROM trade_mail WHERE maker=? AND recipient=? AND filled=0 AND packs<=? ORDER BY rowid DESC LIMIT ?',target.id,viewer,Number(packs),tradePageSize).toArray();
  const row=incoming[0];
  const busy=!packs && !!mine && !mine.delivery;
  const stock=viewer!==target.id && !busy?[...selectable(sql,target)]:[];
  return {id:target.id,name,nudge,sent:own,offers:incoming.map(o=>({...unpack(o),name,sender:target.id})),offer:row?{...unpack(row),name}:null,
    mine:mine && (packs || !hasPacks(mine)) && (mine.recipient===target.id || viewer===target.id)?mine:null,
    busy,cards:stock.filter(([id])=>!isPack(id)),
    packs:packs?stock.filter(([id])=>validPack(id,set=>sets.has(set))):undefined};
}

export function tradeList(sql, viewer, offset, packs, folder, gifts=false) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1e7) return invalid;
  if(folder && packs) {
    const incoming=gifts?`(filled=0 OR (${unreadGift}))`:'filled=0';
    const counts=sql.exec(`SELECT count(*) FILTER(WHERE recipient=? AND ${incoming}) AS inbox,
      count(*) FILTER(WHERE maker=? AND filled=0) AS sent,
      count(*) FILTER(WHERE maker=? AND filled<>4 AND delivery IS NOT NULL AND json_extract(delivery,'$.seen') IS NULL) AS unread
      FROM trade_mail WHERE recipient=? OR maker=?`,viewer,viewer,viewer,viewer,viewer).one();
    if(folder==='sent') {
      const rows=sql.exec(fromSender+' AND t.filled=0 ORDER BY t.rowid DESC LIMIT ? OFFSET ?',
        viewer,1,tradePageSize+1,offset).toArray();
      return {counts,offers:[],sent:rows.slice(0,tradePageSize).map(sent),more:rows.length>tradePageSize};
    }
    if(folder==='history') {
      const rows=sql.exec(`SELECT t.*,p.summary FROM trade_mail t LEFT JOIN players p
        ON p.id=CASE WHEN t.maker=? THEN t.recipient ELSE t.maker END
        WHERE (t.maker=? OR t.recipient=?) AND t.filled<>0 AND t.packs<=1
        AND t.rowid>COALESCE((SELECT json_extract(summary,'$.clearedThrough') FROM players WHERE id=?),0)
        ORDER BY t.finished DESC,t.rowid DESC LIMIT ? OFFSET ?`,viewer,viewer,viewer,viewer,tradePageSize+1,offset).toArray();
      return {counts,offers:[],sent:[],history:rows.slice(0,tradePageSize).map(o=>({...unpack(o),
        own:o.maker===viewer,other:o.maker===viewer?o.recipient:o.maker,name:o.summary?nickname(JSON.parse(o.summary)):'Player',
        status:o.filled===4?1:o.filled,instant:o.filled===4,finished:o.finished,
        unread:(o.filled===4?o.recipient:o.maker)===viewer && !!o.delivery && !JSON.parse(o.delivery).seen})),
        more:rows.length>tradePageSize};
    }
    if(folder!=='inbox')return invalid;
    const rows=sql.exec(`SELECT t.*,p.summary FROM trade_mail t JOIN players p ON p.id=t.maker
      WHERE ${incoming} AND t.recipient=? ORDER BY t.rowid DESC LIMIT ? OFFSET ?`,viewer,tradePageSize+1,offset).toArray();
    return {counts,offers:rows.slice(0,tradePageSize).map(o=>({...unpack(o),sender:o.maker,instant:o.filled===4,
      name:nickname(JSON.parse(o.summary)),created:o.created})),sent:[],more:rows.length>tradePageSize};
  }
  const rows=sql.exec(`SELECT t.id,t.maker,t.give,t.want,p.summary FROM trade_mail t JOIN players p ON p.id=t.maker
    WHERE t.filled=0 AND t.recipient=? AND t.packs<=? ORDER BY t.rowid DESC LIMIT ? OFFSET ?`,
    viewer,Number(packs),tradePageSize+1,offset).toArray();
  return {mine:sentRequest(sql,viewer,packs),offers:rows.slice(0,tradePageSize).map(o=>({...unpack(o),sender:o.maker,name:nickname(JSON.parse(o.summary))})),
    more:rows.length>tradePageSize};
}

// Prepare both saves before any writes. The caller commits the whole exchange in one transaction.
function guestSave(sql,row,send,receive,value,day,deliveryId,extras,last=[]) {
  const {spares,changes}=guestBinder(sql,row.id);
  // Pending guest moves must be acknowledged before spending again. Offline replies append in order.
  if(changes.length && !deliveryId) return {error:'conflict',status:409};
  if(!hasSpares(spares,send)) return {error:'protected',status:409};
  const player=JSON.parse(row.details);
  const counts=countsOf(send);
  if(!Array.isArray(last) || last.length>counts.size || !last.every(c=>
    c && !isPack(c.id) && counts.has(c.id) && counts.get(c.id)===spares.get(c.id) && counts.delete(c.id) &&
    Number.isInteger(c.slot) && c.slot>=0 && player.slots[c.slot]===c.id && typeof c.holo==='boolean' &&
    typeof c.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(c.date)))return invalid;
  last=last.map(({id,holo,slot,date})=>({id,holo,slot,date}));
  for(const {slot} of last)player.slots[slot]=null;
  restorePockets(player.slots,extras.restore);
  player.value=value;
  player.wants=(player.wants??[]).filter(id=>!receive.includes(id));
  for(const id of send) {
    const left=spares.get(id)-1;
    if(left) spares.set(id,left);
    else spares.delete(id);
  }
  changes.push({id:deliveryId ?? crypto.randomUUID().replaceAll('-',''),send,receive,day,...extras});
  const version=row.version+1;
  return {version,changes,last,write(sql) {
    sql.exec('INSERT OR REPLACE INTO guest_binders(id,spares,changes) VALUES(?,?,?)',row.id,JSON.stringify([...spares]),JSON.stringify(changes));
    sql.exec("UPDATE players SET summary=json_set(summary,'$.value',?),details=?,version=? WHERE id=?",
      value,JSON.stringify(player),version,row.id);
  }};
}

function updatedSave(sql, row, send, receive, value, day, catalog, limit, deliveryId, extras={}, guestLast) {
  if(!Number.isSafeInteger(value) || value<0) return invalid;
  if(row.progress===null) return guestSave(sql,row,send,receive,value,day,deliveryId,extras,guestLast);
  const progress=JSON.parse(row.progress);
  if (!progress?.owned || !progress.settings?.dexHistory ||
      !Array.isArray(progress.settings.completedSets) || !Array.isArray(progress.settings.binderCards) ||
      !Array.isArray(progress.favorites) || !Number.isSafeInteger(progress.revision) || progress.revision>=1e9)
    return invalid;
  if (send.length && !hasSpares(selectable(sql,row,progress),send)) return {error:'protected',status:409};
  const last=lastCopies(progress,send);
  try {
    removeTradeCards(progress,send);
    addTradeCards(progress,receive,day,id=>catalog.get(id),extras);
    if(extras.giftReward)rewardGift(progress.journey);
  }
  catch { return invalid }
  if(deliveryId) progress.settings.lastTradeDelivery=deliveryId;
  progress.revision++;
  const player={...JSON.parse(row.details),value};
  player.wants=(player.wants??[]).filter(id=>!receive.includes(id));
  for(const {id} of last) {
    const index=player.slots.indexOf(id);
    if(index!==-1)player.slots[index]=null;
  }
  restorePockets(player.slots,extras.restore);
  const summary={...JSON.parse(row.summary),value,ranked:true};
  const version=row.version+1;
  if(new TextEncoder().encode(JSON.stringify({version,player,progress})).length>limit)
    return {error:'full',status:409};
  return {version,progress,last,write(sql) {
    sql.exec('UPDATE players SET summary=?,details=?,progress=?,version=? WHERE id=?',
      JSON.stringify(summary),JSON.stringify(player),JSON.stringify(progress),version,row.id);
  }};
}

const finishes=last=>last.filter(c=>c.holo).map(c=>c.id);
export function deliver(sql, maker, offer, declined, day, catalog, limit, incoming=[]) {
  const {give,want}=unpack(offer);
  const prices=JSON.parse(offer.prices ?? '[0,0]');
  // Use the sender's estimates from posting, never a price supplied by the recipient.
  const value=JSON.parse(maker.details).value+prices[declined?0:1];
  const held=JSON.parse(offer.held??'[]');
  const extras=declined?{restore:held,holo:finishes(held)}:{holo:finishes(incoming)};
  const save=updatedSave(sql,maker,[],declined?give:want,value,day,catalog,limit,offer.id,extras);
  if(save.error) return save;
  save.write(sql);
  sql.exec('UPDATE trade_mail SET filled=?,delivery=?,finished=? WHERE id=?',
    declined?2:1,JSON.stringify({version:save.version,day,...extras}),Date.now(),offer.id);
  return {ok:true};
}

// Settle an unclaimed reply from the previous game on the owner's next login.
export function restoreDelivery(sql, row, catalog, limit) {
  const offer=sql.exec('SELECT * FROM trade_mail WHERE maker=? AND filled IN (1,2) AND delivery IS NULL',row.id).toArray()[0];
  if(!offer) return null;
  return deliver(sql,row,offer,offer.filled===2,new Date().toISOString().slice(0,10),catalog,limit);
}

export function exchange(sql, row, payload, catalog, limit, sets) {
  if (!payload) return invalid;
  const {action,give,want,value,recipient,id}=payload;
  if(action==='seen') {
    if(!playerId(id))return invalid;
    const change=sql.exec(`UPDATE trade_mail SET delivery=json_set(delivery,'$.seen',1) WHERE id=? AND ${deliveryOwner} AND delivery IS NOT NULL`,id,row.id,row.id);
    return change.rowsWritten ? {ok:true} : closed;
  }
  if (!validTrade(payload,id=>catalog.has(id),set=>sets?.has(set))) return invalid;
  const packs=hasPacks(payload);
  const offered=JSON.stringify(give), requested=JSON.stringify(want);
  const day=new Date().toISOString().slice(0,10);
  if(action==='gift') {
    if(!sets || !isGift(payload) || !playerId(recipient) || recipient===row.id ||
        (payload.prices!==undefined && JSON.stringify(payload.prices)!=='[0,0]'))return invalid;
    if(payload.version!==row.version)return {error:'conflict',status:409};
    const target=sql.exec('SELECT * FROM players WHERE id=?',recipient).toArray()[0];
    if(!target)return unavailable;
    const giftId=crypto.randomUUID().replaceAll('-','');
    const sender=updatedSave(sql,row,give,[],JSON.parse(row.details).value,day,catalog,limit,undefined,{giftReward:true});
    if(sender.error)return sender;
    const receiver=updatedSave(sql,target,[],give,JSON.parse(target.details).value,day,catalog,limit,giftId);
    if(receiver.error)return receiver;
    const now=Date.now();
    sender.write(sql);
    receiver.write(sql);
    sql.exec(`INSERT INTO trade_mail(id,maker,give,want,filled,recipient,delivery,packs,created,finished)
      VALUES(?,?,?,'[]',4,?,?,1,?,?)`,giftId,row.id,offered,recipient,JSON.stringify({version:receiver.version,day}),now,now);
    return {version:sender.version,progress:sender.progress,changes:sender.changes};
  }
  let offer;
  if(action==='post') {
    // Older builds promise that a gift can be withdrawn. Never convert one
    // into a permanent transfer without the new confirmation screen.
    if(isGift(payload) || !playerId(recipient) || recipient===row.id) return invalid;
    if(!sets && sql.exec('SELECT 1 FROM trade_mail WHERE maker=? AND filled<>3 AND delivery IS NULL LIMIT 1',row.id).toArray().length) return closed;
    const target=sql.exec('SELECT id,progress,details,summary FROM players WHERE id=?',recipient).toArray()[0];
    if(!target || (!sets && !JSON.parse(target.summary).ranked) ||
        !hasSpares(selectable(sql,target),want)) return unavailable;
  } else {
    if(!playerId(id)) return invalid;
    offer=sql.exec('SELECT * FROM trade_mail WHERE id=? AND filled=0',id).toArray()[0];
    if(!offer || offer.give!==offered || offer.want!==requested) return closed;
    if(action==='accept' || action==='decline') {
      if(row.id!==offer.recipient) return closed;
    } else if(action!=='cancel' || row.id!==offer.maker || (offer.recipient && !sets && !isGift(payload))) return closed;
  }

  let save;
  if(action!=='decline') {
    if(payload.version!==row.version) return {error:'conflict',status:409};
    const {send,receive}=tradeCards(action,payload);
    const held=JSON.parse(offer?.held??'[]');
    const extras=action==='post'?{}:{holo:finishes(held),...(action==='cancel'?{restore:held}:{})};
    save=updatedSave(sql,row,send,receive,value,day,catalog,limit,undefined,extras,payload.last);
    if(save.error) return save;
  }
  if(action==='post') {
    const prices=payload.prices ?? [0,0];
    if(!Array.isArray(prices) || prices.length!==2 || !prices.every(n=>Number.isSafeInteger(n) && n>=0 && Number.isSafeInteger(value+n))) return invalid;
    if((give.every(isPack) && prices[0]) || (want.every(isPack) && prices[1]))return invalid;
    sql.exec('INSERT INTO trade_mail(id,maker,give,want,filled,recipient,prices,held,packs,created) VALUES(?,?,?,?,0,?,?,?,?,?)',
      crypto.randomUUID().replaceAll('-',''),row.id,offered,requested,recipient,JSON.stringify(prices),JSON.stringify(save.last),Number(packs),Date.now());
  } else if(action==='cancel') {
    sql.exec('UPDATE trade_mail SET filled=3,finished=? WHERE id=?',Date.now(),id);
  } else {
    const sender=sql.exec('SELECT * FROM players WHERE id=?',offer.maker).one();
    const result=deliver(sql,sender,offer,action==='decline',day,catalog,limit,save?.last);
    if(result.error) return result;
  }
  save?.write(sql);
  return save?{version:save.version,progress:save.progress,changes:save.changes}:{ok:true};
}
