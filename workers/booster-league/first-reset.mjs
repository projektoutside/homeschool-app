import { firstId } from '../../public/Games/BoosterMath/base-first.mjs';
import { resetVersion, resetCashCents, firstCard, firstItem, clearFirstSlots, resetFirst, retireRounds } from '../../public/Games/BoosterMath/first-reset.mjs';
import { firstQuotes } from '../../public/Games/BoosterMath/base-first-prices.mjs';
import { deliver } from './trades.mjs';

const keep = id => !firstItem(id);
const price = id => Math.round((firstQuotes.get(id)?.entries[0][1] ?? 0) * 100);

export function hasFirstInventory(save, player) {
  const stacks = list => Array.isArray(list) && list.some(row => row?.pack === firstId);
  return player.slots.some(firstCard) || firstCard(player.trophy) || !!save && (
    Object.keys(save.owned ?? {}).some(firstCard) || Object.keys(save.settings?.dexHistory ?? {}).some(firstCard) ||
    Object.keys(save.settings?.newCards ?? {}).some(firstCard) ||
    (Array.isArray(save.settings?.binderCards) && save.settings.binderCards.some(firstCard)) ||
    (Array.isArray(save.favorites) && save.favorites.some(firstCard)) || firstCard(save.settings?.trophyCard) ||
    save.settings?.saleReveal?.reveal?.pack === firstId || stacks(save.summons) || stacks(save.journey?.packLog) || save.reveal?.pack === firstId ||
    (Array.isArray(save.packs) && save.packs.some(p => p?.id === firstId)) ||
    (Array.isArray(save.settings?.completedSets) && save.settings.completedSets.includes(firstId)));
}

function cleanMove(move) {
  // Keep even empty receipts so a guest who already applied one never replays earlier moves.
  for (const key of ['send','receive','holo']) if (move[key]) move[key] = move[key].filter(keep);
  if (move.restore) move.restore = move.restore.filter(item => keep(item.id));
  return move;
}

function cleanPlayer(sql, row, resetCash) {
  const player = JSON.parse(row.details), summary = JSON.parse(row.summary);
  const save = JSON.parse(row.progress);
  const copies = new Map();
  if (save?.owned && save.settings) {
    for (const [id, stack] of Object.entries(save.owned)) if (firstCard(id)) copies.set(id, stack.count);
    retireRounds(save);
    resetFirst(save);
  } else if (!save) {
    // Guests keep private copies locally. The next device sync reprices the entire collection.
    for (const id of [...player.slots, player.trophy]) if (firstCard(id)) copies.set(id, 1);
    const binder = sql.exec('SELECT * FROM guest_binders WHERE id=?',row.id).toArray()[0];
    if (binder) {
      const stock = JSON.parse(binder.spares);
      for (const [id,n] of stock) if (firstCard(id)) copies.set(id,n);
      sql.exec('UPDATE guest_binders SET spares=?,changes=? WHERE id=?',
        JSON.stringify(stock.filter(([id]) => keep(id))),
        JSON.stringify(JSON.parse(binder.changes).map(cleanMove)), row.id);
    }
  }
  for (const [id,n] of copies) player.value = Math.max(0,player.value - price(id) * n);
  player.slots = clearFirstSlots(player.slots);
  if (resetCash) {
    player.cash = summary.cash = resetCashCents;
    if (save?.journey && save.journey.cashCents !== resetCashCents) throw Error('Incomplete cash reset');
  }
  if (firstCard(player.trophy)) Object.assign(player,{trophy:null,price:0});
  Object.assign(summary,{value:player.value,trophy:player.trophy,price:player.price});
  if (hasFirstInventory(save,player)) throw Error('Incomplete 1st Edition reset');
  // Local saves run the identical migration. A version bump here would discard offline play.
  sql.exec('UPDATE players SET details=?,summary=?,progress=? WHERE id=?',
    JSON.stringify(player),JSON.stringify(summary),save ? JSON.stringify(save) : null,row.id);
}

function retireOffer(sql, offer, catalog, limit) {
  if (offer.filled === 0 || (!offer.delivery && [1,2].includes(offer.filled))) {
    const returning = offer.filled !== 1;
    const side = returning ? 'give' : 'want';
    const items = JSON.parse(offer[side]);
    const remaining = items.filter(keep);
    if (remaining.length) {
      const maker = sql.exec('SELECT * FROM players WHERE id=?',offer.maker).one();
      const prices = JSON.parse(offer.prices ?? '[0,0]');
      const index = returning ? 0 : 1;
      for (const id of items) prices[index] = Math.max(0, prices[index] - price(id));
      const held = JSON.parse(offer.held ?? '[]').filter(item => keep(item.id));
      const result = deliver(sql,maker,{...offer,[side]:JSON.stringify(remaining),
        prices:JSON.stringify(prices),held:JSON.stringify(held)},returning,
        new Date().toISOString().slice(0,10),catalog,limit);
      if (!result.ok) throw Error('Could not return unrelated trade items');
    }
  }
  // Retain the original exchange privately. Only its unaffected delivery may sync.
  const {delivery} = sql.exec('SELECT delivery FROM trade_mail WHERE id=?',offer.id).one();
  const receipt = delivery && JSON.stringify({...cleanMove(JSON.parse(delivery)),seen:1});
  sql.exec('UPDATE trade_mail SET packs=2,filled=?,delivery=? WHERE id=?',offer.filled || 3,receipt,offer.id);
}

// Called in a single transaction with schema setup. Restarting the worker cannot repeat the wipe.
export function resetLeague(sql,catalog,limit) {
  sql.exec('CREATE TABLE IF NOT EXISTS league_repairs (name TEXT PRIMARY KEY)');
  const marker = `first-reset-v${resetVersion}`;
  if (sql.exec('SELECT 1 FROM league_repairs WHERE name=?',marker).toArray().length) return;
  const resetCash = !sql.exec("SELECT 1 FROM league_repairs WHERE name='first-reset-v3'").toArray().length;
  const players = sql.exec('SELECT id FROM players').toArray();
  for (const {id} of players)
    cleanPlayer(sql,sql.exec('SELECT id,details,summary,progress FROM players WHERE id=?',id).one(),resetCash);
  const offers = sql.exec("SELECT * FROM trade_mail WHERE packs<=1 AND (give LIKE '%base1st%' OR want LIKE '%base1st%')").toArray();
  for (const offer of offers) retireOffer(sql,offer,catalog,limit);
  const stale = sql.exec("SELECT 1 FROM guest_binders WHERE spares LIKE '%base1st%' OR changes LIKE '%base1st%' LIMIT 1").toArray();
  const open = sql.exec("SELECT 1 FROM trade_mail WHERE filled=0 AND (give LIKE '%base1st%' OR want LIKE '%base1st%') LIMIT 1").toArray();
  if (stale.length || open.length) throw Error('Incomplete 1st Edition transfer reset');
  sql.exec('INSERT INTO league_repairs VALUES(?)',marker);
}
