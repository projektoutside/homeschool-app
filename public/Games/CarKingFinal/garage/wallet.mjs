import { localGarage, loadCatalog } from './model.mjs';
const standalone = window === window.parent,
    localKey = 'car-king.standalone.wallet.v1';
export const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    'garage-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const awaiting = new Map();
window.addEventListener('message', (event) => {
    if (
        event.source !== parent ||
        event.origin !== location.origin ||
        event.data?.type !== 'CAR_KING_GARAGE_RESULT'
    )
        return;
    const entry = awaiting.get(event.data.requestId),
        ctx = window.LAHSPointsBridge?.getState();
    if (
        !entry ||
        !ctx ||
        entry.session !== ctx.sessionId ||
        entry.user !== ctx.userId ||
        event.data.userId !== entry.user ||
        event.data.sessionId !== entry.session
    )
        return;
    clearTimeout(entry.timer);
    awaiting.delete(event.data.requestId);
    if (event.data.error) entry.reject(Error(event.data.error));
    else entry.resolve(event.data.result);
});
export async function garageAction(action, data = {}) {
    const command = { action, id: uid(), ...data, catalogRevision: '2' };
    if (standalone) return localGarage(localKey, await loadCatalog(), command);
    const bridge = window.LAHSPointsBridge,
        ctx = bridge?.getState();
    if (!ctx?.sessionId || !ctx.userId) {
        bridge?.requestContext();
        throw Error('Wallet is connecting. Try again in a moment.');
    }
    const requestId = uid();
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            awaiting.delete(requestId);
            reject(Error('Wallet timed out. Reopen the garage to check your save.'));
        }, 10000);
        awaiting.set(requestId, { resolve, reject, timer, user: ctx.userId, session: ctx.sessionId });
        parent.postMessage(
            {
                type: 'CAR_KING_GARAGE',
                gameId: 'math-car-king',
                requestId,
                sessionId: ctx.sessionId,
                userId: ctx.userId,
                command,
            },
            location.origin,
        );
    });
}
