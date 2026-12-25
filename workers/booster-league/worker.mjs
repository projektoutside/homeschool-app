import { DurableObject } from 'cloudflare:workers';
import { drawPolicy, dealPack, featured } from './draw.mjs';
import { exchange, guestChanges, deliveries, otherWants, playerRequest, prepareTrades, requestedCards, restoreDelivery, syncGuestBinder, tradeInbox, tradeList } from './trades.mjs';
import { alreadyNudged, inbox, updateNudges } from './nudges.mjs';
import { publicPlayer, playerId, summaryOf, nickname } from '../../public/Games/BoosterMath/league-rules.mjs';
import en from '../../public/Games/BoosterMath/tcg-en.json';
import ja from '../../public/Games/BoosterMath/tcg-ja.json';
import { hasFirstInventory } from './first-reset.mjs';
import { startSeason, resetMailbox } from './season.mjs';
import { season } from '../../public/Games/BoosterMath/season.mjs';
import { resetVersion, resetCashCents } from '../../public/Games/BoosterMath/first-reset.mjs';
import { firstId, firstSet } from '../../public/Games/BoosterMath/base-first.mjs';
import { isPack, packStock } from '../../public/Games/BoosterMath/pack-trades.mjs';
import { tradeLimit } from '../../public/Games/BoosterMath/trade-rules.mjs';

const ids = new Map();
const sets = new Set();
const packKey = state => JSON.stringify([...packStock(state,tradeLimit)]);
const english = [...en.sets, firstSet(en.sets.find(set => set.id === 'base1'))];
for (const [catalog,prefix] of [[english,''],[ja.sets,'ja_']])
  for (const set of catalog) {
    const id = prefix + set.id;
    sets.add(id);
    const group = {id, cards:set.cards.map(([num]) => id + '-' + num)};
    for (const card of group.cards) ids.set(card, group);
  }
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const denied = () => json({error:'unauthorized'},401);
const digest = async value => {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
};
const limit = 1_850_000;
const allowed = new Set(['https://las-homeschool-hub.pages.dev','https://localhost','capacitor://localhost']);
export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    const local=env.LOCAL_TEST === '1' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (!allowed.has(origin) && !local) return new Response('Forbidden',{status:403});
    const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin',
      'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':'authorization, content-type, apikey',
      'Access-Control-Max-Age':'3600'};
    if(request.method==='OPTIONS')return new Response(null,{headers,status:204});
    const path=new URL(request.url).pathname;
    if (request.method==='POST' && (!request.headers.get('Content-Type')?.startsWith('application/json') ||
        (!request.headers.has('Content-Length') || Number(request.headers.get('Content-Length'))>limit))) return new Response(null,{status:413,headers});
    if (request.method==='POST' && !local) {
      const {success}=await env.WRITES.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'});
      if (!success) return new Response(null,{status:429,headers});
    }
    const board=env.LEAGUE.getByName('global-v1');
    let response;
    try {
      if(path==='/session' && request.method==='POST') {
        // Never forward the Hub token to the game or store it in the board database.
        const auth=request.headers.get('Authorization')||'';
        const apikey=request.headers.get('apikey')||'';
        if(!auth.startsWith('Bearer ') || !apikey.startsWith('sb_publishable_')) response=denied();
        else {
          const verify=await fetch('https://ypjdkukyarigolncctef.supabase.co/auth/v1/user',{
            headers:{Authorization:auth,apikey},redirect:'manual',signal:AbortSignal.timeout(8000)
          });
          const user=verify.ok && await verify.json();
          if(!user?.id || user.is_anonymous || user.aud!=='authenticated')response=denied();
          else response=json(await board.ticket(await digest('xio:'+user.id)));
        }
      } else response=await board.fetch(request);
    } catch { response=json({error:'unavailable'},503)}
    if(response.status===101)return response;
    const out=new Response(response.body,response);
    for(const [k,v] of Object.entries(headers))out.headers.set(k,v);
    return out;
  }
};

// Older saves only have totals. After the first activity, keep the rank even at a zero balance.
function hasPlayed(summary) {
  return summary.ranked===true || summary.points>0 || (summary.cash>0 && summary.cash!==resetCashCents) || summary.value>0 || !!summary.trophy;
}
const eligible = row => row?.account && hasPlayed(JSON.parse(row.summary));

export class League extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE, name TEXT NOT NULL UNIQUE, summary TEXT NOT NULL, details TEXT NOT NULL, progress TEXT, version INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (ticket TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS guest_pack_repairs (player TEXT PRIMARY KEY, status TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS nudges (id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, sent INTEGER NOT NULL, dismissed INTEGER NOT NULL DEFAULT 0, UNIQUE(sender,recipient))');
    this.sql.exec('CREATE INDEX IF NOT EXISTS nudges_inbox ON nudges(recipient,dismissed,sent)');
    this.ctx.storage.transactionSync(()=>{
      prepareTrades(this.sql);
      startSeason(this.sql);
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  }
  *rankedPlayers() {
    for (const row of this.sql.exec('SELECT id,summary FROM players')) {
      const summary=JSON.parse(row.summary);
      if(hasPlayed(summary))yield {id:row.id,...summaryOf(summary)};
    }
  }
  async ticket(owner) {
    const token=crypto.randomUUID()+crypto.randomUUID();
    const fingerprint=await digest(token);
    const expires=Date.now()+30*60*1000;
    this.sql.exec('DELETE FROM sessions WHERE expires<=?',Date.now());
    this.sql.exec('INSERT INTO sessions VALUES(?,?,?)',fingerprint,owner,expires);
    return {token,expires,scope:owner.slice(0,32)};
  }
  webSocketMessage(socket) { socket.close(1008,'Read only'); }
  webSocketError(socket) { socket.close(1011,'Reconnect'); }
  notify(id) {
    for(const socket of this.ctx.getWebSockets()) {
      try {socket.send(id)}catch {socket.close(1011,'Reconnect')}
    }
  }
  async fetch(request) {
    const path=new URL(request.url).pathname;
    const get=request.method==='GET';
    if(get && path==='/live' && request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
      const [client,server]=Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null,{status:101,webSocket:client});
    }
    if(get && path==='/board'){
      const response=json([...this.rankedPlayers()]);
      response.headers.set('X-Booster-Season',String(season));
      response.headers.set('X-Booster-Rules',`first-reset-v${resetVersion}`);
      return response;
    }
    const id=path.slice(8);
    if(get && path.startsWith('/player/') && playerId(id)){
      const row=this.sql.exec('SELECT summary,details FROM players WHERE id=?',id).toArray()[0];
      return row && hasPlayed(JSON.parse(row.summary)) ? json({id,...JSON.parse(row.details)}) : json({},404);
    }
    const draw=path==='/draw' && request.method==='POST';
    const trades=path==='/trades';
    const nudges=path==='/nudges';
    if(!draw && ((!trades && !nudges && path!=='/me')||(!get && request.method!=='POST')))return json({},404);
    const key=/^(Guest|XiO) ([0-9a-f-]{72})$/.exec(request.headers.get('Authorization')||'');
    if(!key)return denied();
    const account=key[1]==='XiO';
    // Earlier clients must never sync last season's progress, trades or deliveries.
    const accept=request.headers.get('Accept');
    const rules='edition='+resetVersion+'; season='+season;
    const packs=accept==='application/json; packs=1; '+rules;
    if(!packs && accept!=='application/json; '+rules) return json({error:'update'},409);
    const token=await digest(key[2]);
    const payload=!get && await request.json().catch(()=>null);
    const owner=account?this.sql.exec('SELECT owner FROM sessions WHERE ticket=? AND expires>?',token,Date.now()).toArray()[0]?.owner:await digest('guest:'+token);
    if(!owner)return denied();
    if(draw){
      // One rank snapshot for a bounded group of otherwise independent rolls.
      const batch = payload?.packs;
      if (batch !== undefined) {
        if (!Array.isArray(batch) || !batch.length || batch.length > 40 ||
            payload.pack !== undefined || payload.size !== undefined ||
            !batch.every(p=>featured(p?.pack,p?.size))) return json({error:'invalid'},400);
      } else if (!featured(payload?.pack,payload?.size)) return json({error:'invalid'},400);
      const row=this.sql.exec('SELECT summary FROM players WHERE owner=?',owner).toArray()[0];
      if(!row)return denied();
      const summary=JSON.parse(row.summary);
      // Same active population as /board. No client-supplied score, stale rank or saved multiplier.
      const policy=hasPlayed(summary)?drawPolicy(this.rankedPlayers(),summary.value):null;
      if (batch) return json({deals:batch.map(p=>dealPack(p.pack,p.size,policy))});
      return json({cards:dealPack(payload.pack,payload.size,policy)});
    }
    // No awaits between checking the current revision and committing the new save.
    let row=this.sql.exec((trades && get) || nudges
      ? 'SELECT id,summary,progress IS NOT NULL AS account FROM players WHERE owner=?'
      : 'SELECT * FROM players WHERE owner=?',owner).toArray()[0];
    if((trades || nudges) && !row) return denied();
    if(nudges) {
      if(!account) return denied();
      if(get) return json({items:inbox(this.sql,row.id),trades:tradeInbox(this.sql,row.id,packs)});
      const result=updateNudges(this.sql,row,payload,eligible);
      if(result.error) return json({error:result.error},result.status);
      // Only a change notice travels on the public socket. The inbox requires a ticket.
      if(result.changed)this.notify('nudges');
      return json({ok:true});
    }
    if(trades){
      const params=new URL(request.url).searchParams;
      if(get && params.get('inbox')==='1') return json({items:[],trades:tradeInbox(this.sql,row.id,packs)});
      if(get && packs && params.has('desk')) {
        const id=params.get('desk');
        if(!playerId(id))return json({error:'invalid'},400);
        const partner=this.sql.exec(`SELECT details FROM players WHERE id=? AND EXISTS (
          SELECT 1 FROM trade_mail WHERE (maker=? AND recipient=?) OR (maker=? AND recipient=?))`,
          id,row.id,id,id,row.id).toArray()[0];
        return partner?json({id,...JSON.parse(partner.details)}):json({},404);
      }
      if(get && packs && params.get('players')==='1') {
        const people=[];
        for(const player of this.sql.exec('SELECT id,summary FROM players WHERE id<>? ORDER BY name COLLATE NOCASE',row.id))
          people.push({id:player.id,name:nickname(JSON.parse(player.summary))});
        return json({people});
      }
      if(get && params.has('player')){
        const id=params.get('player');
        if(!playerId(id)) return json({error:'invalid'},400);
        const target=this.sql.exec('SELECT id,summary,details,progress,progress IS NOT NULL AS account FROM players WHERE id=?',id).toArray()[0];
        const profile=target && JSON.parse(target.summary);
        if(!profile || (!hasPlayed(profile) && !packs)) return json({},404);
        const name=nickname(profile);
        const nudge=id!==row.id && eligible(row) && eligible(target)
          ? alreadyNudged(this.sql,row.id,id) ? 'sent' : 'ready' : null;
        return json(playerRequest(this.sql,row.id,target,name,nudge,packs,sets));
      }
      if(get && params.get('requested')==='1')
        return json(requestedCards(this.sql,row.id));
      if(get && params.get('wants')==='1') return json(otherWants(this.sql,row.id));
      const result=get ? tradeList(this.sql,row.id,Number(params.get('offset')),packs,params.get('folder'),params.get('gifts')==='1')
        : this.ctx.storage.transactionSync(()=>exchange(this.sql,row,payload,ids,limit,packs?sets:null));
      if(result.error) return json({error:result.error},result.status);
      // Refresh both standings without broadcasting a pair of private trading partners.
      if(!get) this.notify(payload.action==='seen'?'nudges':'trades');
      return json(result);
    }
    if(get && account && row) {
      const restored=this.ctx.storage.transactionSync(()=>restoreDelivery(this.sql,row,ids,limit));
      // A full legacy save must remain accessible so the player can make space.
      if(restored?.ok) {
        row=this.sql.exec('SELECT * FROM players WHERE id=?',row.id).one();
        this.notify('trades');
      }
    }
    const changes=get && row && !account?guestChanges(this.sql,row.id):undefined;
    if(!packs && changes?.some(move=>move.send.some(isPack) || move.receive.some(isPack)))
      return json({error:'update'},409);
    const replies=get && account && row?deliveries(this.sql,row.id,packs):undefined;
    if(get)return json(row?{id:row.id,version:row.version,player:JSON.parse(row.details),
      changes,restartId:JSON.parse(row.summary).restartId,packTrading:packs?!!JSON.parse(row.summary).packTrading:undefined,
      repair:!account && this.sql.exec("SELECT 1 FROM guest_pack_repairs WHERE player=? AND status='pending'",row.id).toArray().length
        ? 'first-opening' : undefined,
      delivery:replies?.at(-1),deliveries:packs?replies:undefined,
      progress:account?JSON.parse(row.progress):null}:{version:0});
    const player=publicPlayer(payload?.player,id=>ids.has(id));
    if(!player || (account && (payload.progress?.version!==1 || !Number.isSafeInteger(payload.progress.revision))))
      return json({error:'invalid'},400);
    const save=account && payload.progress;
    if (save && save.settings?.season!==season) return json({error:'update'},409);
    const restartId=account?save.settings?.restartId:payload.restartId;
    if (restartId!==undefined && !playerId(restartId)) return json({error:'invalid'},400);
    const restricted=save && Array.isArray(save.summons) ? save.summons.filter(p=>p?.pack===firstId) : [];
    if (hasFirstInventory(save,player)) {
      if (save && save.settings?.firstReset!==resetVersion) return json({error:'update'},409);
      if (restricted.some(p=>p.product!=='booster' || p.master || p.paid || !Number.isSafeInteger(p.granted) ||
          p.granted<1 || p.granted!==p.left)) return json({error:'invalid'},400);
    }
    if(account && (JSON.stringify(payload.progress.settings?.wants??[])!==JSON.stringify(player.wants) ||
       player.wants.some(id=>payload.progress.owned?.[id])))return json({error:'invalid'},400);
    if((row?.version??0)!==payload.version)return json({error:'conflict'},409);
    const name=nickname(player).toLowerCase();
    if(row && name!==row.name.toLowerCase() && payload.rename!==true)return json({error:'locked'},400);
    if(this.sql.exec('SELECT 1 FROM players WHERE name=? COLLATE NOCASE AND id<>?',name,row?.id??'').toArray().length)
      return json({error:'taken'},409);
    const publicId=row?.id??crypto.randomUUID().replaceAll('-','');
    const details=JSON.stringify(player);
    const summary=summaryOf(player);
    if(packs)summary.packTrading=true;
    const oldSummary=row && JSON.parse(row.summary);
    const previous=oldSummary?.restartId;
    if(oldSummary?.clearedThrough)summary.clearedThrough=oldSummary.clearedThrough;
    if (previous && !restartId) return json({error:'conflict'},409);
    const restarting=!!row && restartId && previous!==restartId;
    if(restartId)summary.restartId=restartId;
    const wasRanked=!!row && hasPlayed(JSON.parse(row.summary));
    summary.ranked=wasRanked || hasPlayed(summary) || player.slots.some(Boolean) || player.wants.length>0;
    const progress=account?JSON.stringify(payload.progress):null;
    const version=payload.version+1;
    const binder=this.ctx.storage.transactionSync(()=>{
      // A player may abandon their own held offers. Never take items from a partner.
      if(restarting && !account) this.sql.exec('DELETE FROM guest_binders WHERE id=?',publicId);
      const result=account?null:syncGuestBinder(this.sql,publicId,player,payload,packs?sets:null);
      if(result?.error) {
        if(restarting) throw Error('Invalid restart stock');
        return result;
      }
      if(restarting) summary.clearedThrough=resetMailbox(this.sql,publicId,ids,limit);
      if (!account && row && ['applied','review'].includes(payload.repairStatus))
        this.sql.exec("UPDATE guest_pack_repairs SET status=? WHERE player=? AND status='pending'",payload.repairStatus,row.id);
      this.sql.exec('INSERT INTO players VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, summary=excluded.summary, details=excluded.details, progress=excluded.progress, version=excluded.version',
        publicId,owner,name,JSON.stringify(summary),details,progress,version);
      return result;
    });
    if(binder?.error) return json({error:binder.error},binder.status);
    if(restarting) this.notify('trades');
    // Opening or earning a pack can change trade availability without moving a saved card.
    if(summary.ranked && (!wasRanked || row.details!==details || binder?.changed ||
        !!JSON.parse(row.summary).packTrading!==packs ||
        (account && packs && packKey(JSON.parse(row.progress))!==packKey(payload.progress)))) this.notify(publicId);
    if(JSON.stringify(row?JSON.parse(row.details).wants??[]:[])!==JSON.stringify(player.wants))this.notify('wants');
    return json({id:publicId,version});
  }
}
