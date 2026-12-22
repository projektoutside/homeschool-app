import { nickname, playerId } from '../../public/Games/BoosterMath/league-rules.mjs';

const hour = 3600000;
const day = 24 * hour;

export function inbox(sql, recipient) {
  const rows = sql.exec(`SELECT n.id,n.sender,p.summary FROM nudges n JOIN players p ON n.sender=p.id
    WHERE n.recipient=? AND n.dismissed=0 AND n.sent>? ORDER BY n.sent DESC LIMIT 20`,
    recipient, Date.now()-day).toArray();
  return rows.map(({id,sender,summary}) => ({id,sender,name:nickname(JSON.parse(summary))}));
}

export function alreadyNudged(sql, sender, recipient, now=Date.now()) {
  // Dismissing an invite doesn't let the sender resend or reveal whether it was read.
  return !!sql.exec('SELECT 1 FROM nudges WHERE sender=? AND recipient=? AND sent>?',
    sender,recipient,now-day).toArray().length;
}

export function updateNudges(sql, viewer, payload, eligible) {
  const invalid={error:'invalid',status:400};
  if(!payload || Object.keys(payload).length!==2 || !playerId(payload.id)) return invalid;
  const {id,action}=payload;
  if(action==='dismiss') {
    const changed=sql.exec('UPDATE nudges SET dismissed=1 WHERE id=? AND recipient=? AND dismissed=0',id,viewer.id);
    return {changed:changed.rowsWritten>0};
  }
  if(action!=='send' || id===viewer.id) return invalid;
  if(!eligible(viewer) || !eligible(sql.exec('SELECT id,summary,progress IS NOT NULL AS account FROM players WHERE id=?',id).toArray()[0]))
    return {error:'unavailable',status:403};
  const now=Date.now();
  if(alreadyNudged(sql,viewer.id,id,now)) return {error:'sent',status:409};
  if(sql.exec('SELECT count(*) AS n FROM nudges WHERE sender=? AND sent>?',viewer.id,now-hour).one().n>=5)
    return {error:'limit',status:429};
  sql.exec('DELETE FROM nudges WHERE sent<=?',now-day);
  sql.exec('INSERT INTO nudges(id,sender,recipient,sent) VALUES(?,?,?,?)',
    crypto.randomUUID().replaceAll('-',''),viewer.id,id,now);
  return {changed:true};
}
