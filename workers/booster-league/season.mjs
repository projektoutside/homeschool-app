import { deliver } from './trades.mjs';
import { fresh, season, startingCash } from '../../public/Games/BoosterMath/season.mjs';
import { summaryOf } from '../../public/Games/BoosterMath/league-rules.mjs';

// Run inside the league's startup transaction, once per season. Keep owners, names and sessions.
export function startSeason(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS league_repairs (name TEXT PRIMARY KEY)');
  const marker = 'season-' + season;
  if (sql.exec('SELECT 1 FROM league_repairs WHERE name=?',marker).toArray().length) return;
  const players = sql.exec('SELECT id,summary,progress IS NOT NULL AS account FROM players').toArray();
  for (const {id,summary,account} of players) {
    const old = JSON.parse(summary);
    const stats = summaryOf({...old, price:0, cash:startingCash, value:0, points:0, trophy:null});
    if (!stats) throw Error('Invalid player identity');
    const details = {...stats,wall:'studio',items:{},slots:[],wants:[]};
    sql.exec('UPDATE players SET summary=?,details=?,progress=?,version=version+1 WHERE id=?',
      JSON.stringify({...stats,ranked:!!old.ranked,packTrading:!!old.packTrading}),
      JSON.stringify(details),account ? JSON.stringify(fresh()) : null,id);
  }
  for (const table of ['trades','trade_mail','guest_binders','guest_pack_repairs','nudges'])
    sql.exec('DELETE FROM '+table);
  sql.exec('INSERT INTO league_repairs VALUES(?)',marker);
}

// Keep the other player's receipts and return their outstanding offers before hiding history.
export function resetMailbox(sql,id,catalog,limit) {
  const day=new Date().toISOString().slice(0,10);
  for (const offer of sql.exec('SELECT * FROM trade_mail WHERE recipient=? AND filled=0',id).toArray()) {
    const maker=sql.exec('SELECT * FROM players WHERE id=?',offer.maker).one();
    if (!deliver(sql,maker,offer,true,day,catalog,limit).ok) throw Error('Could not return held items');
  }
  sql.exec('UPDATE trade_mail SET filled=3,finished=? WHERE maker=? AND filled=0',Date.now(),id);
  sql.exec(`UPDATE trade_mail SET delivery=json_set(delivery,'$.seen',1)
    WHERE delivery IS NOT NULL AND ((maker=? AND filled<>4) OR (recipient=? AND filled=4))`,id,id);
  sql.exec('DELETE FROM nudges WHERE recipient=? OR sender=?',id,id);
  return sql.exec('SELECT COALESCE(MAX(rowid),0) AS last FROM trade_mail').one().last;
}
