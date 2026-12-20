import { supabase } from '../lib/supabase';

export async function issueBoosterTicket(frame: HTMLIFrameElement, userId: string, nonce: string) {
    const source = frame.contentWindow;
    if (!source || !supabase || !/^[a-f0-9-]{36}$/.test(nonce)) return;
    const validFrame = () => {
        try {
            return frame.isConnected && source === frame.contentWindow &&
                source.location.origin === location.origin &&
                /\/Games\/BoosterMath\/(index\.html)?$/.test(source.location.pathname) &&
                source.location.hash === '#xio';
        } catch { return false; }
    };
    if (!validFrame()) return;
    const endpoint = 'https://xio-booster-league.xatori.workers.dev';
    let ticket = null;
    try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user.id !== userId || !validFrame()) throw Error('Signed out');
        const response = await fetch(endpoint + '/session', {
            method: 'POST', body: '{}', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + session.access_token,
                apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
        });
        if (response.ok) ticket = await response.json();
    } catch { /* The game keeps account saves locked until login succeeds. */ }
    if (validFrame()) source.postMessage({ type: 'BOOSTER_TICKET', nonce, ticket }, location.origin);
}
