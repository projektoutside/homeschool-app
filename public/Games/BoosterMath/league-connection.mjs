// Only XiO's same-origin launcher can issue a short-lived game ticket.
// The Hub access token stays out of this frame, the URL, and exported saves.
const local = typeof location !== 'undefined' && ['127.0.0.1','localhost'].includes(location.hostname)
  && location.protocol === 'http:' && location.port;
export const endpoint = local ? 'http://127.0.0.1:8796' : 'https://xio-booster-league.xatori.workers.dev';
export const signedIn = typeof window !== 'undefined' && window.parent!==window && location.hash==='#xio';
function askHub() {
  return new Promise(resolve=>{
    const nonce=crypto.randomUUID();
    const timer=setTimeout(()=>finish(null),13000);
    function finish(value) {
      clearTimeout(timer);
      removeEventListener('message',receive);
      resolve(value);
    }
    function receive(event){
      if(event.source!==parent || event.origin!==location.origin || event.data?.type!=='BOOSTER_TICKET' || event.data.nonce!==nonce)return;
      const t=event.data.ticket;
      finish(t && /^[0-9a-f]{32}$/.test(t.scope) && /^[a-f0-9-]{72}$/.test(t.token) && t.expires>Date.now()?t:null);
    }
    addEventListener('message',receive);
    parent.postMessage({type:'BOOSTER_LOGIN',nonce},location.origin);
  });
}
let ticket=signedIn?await askHub():null;
export const accountScope=ticket?.scope;
export async function request(path, {method='GET', body, guest, keepalive=false, timeout=9000}={}) {
  const headers={};
  if(path==='/me'||path==='/draw'||path==='/trades'||path.startsWith('/trades?')){
    if(signedIn){
      if(!ticket || ticket.expires<Date.now()+30000){
        // Optional pack draws must not pause gameplay waiting for a new sign-in ticket.
        if(path==='/draw')throw Error('Ticket expired');
        const next=await askHub();
        if(!next || next.scope!==accountScope)throw Error('Sign in again');
        ticket=next;
      }
      headers.Authorization='XiO '+ticket.token;
    }else headers.Authorization='Guest '+guest;
  }
  if(body)headers['Content-Type']='application/json';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const response=await fetch(endpoint+path,{method,headers,body,signal:controller.signal,keepalive,
      credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error'});
    if(response.status===401)ticket=null;
    if(!response.ok)throw Error((await response.json().catch(()=>null))?.error||'Unavailable');
    return await response.json();
  }finally{clearTimeout(timer)}
}
