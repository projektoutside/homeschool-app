export interface ZooCommand {action:'list'|'buy'|'place'; itemId:string; mapId:string}
interface LedgerEvent {
    gameId:string; sessionId:string; eventId:string; points:number; occurredAt:string;
    label:string | null; meta:Record<string, unknown>;
}
interface ZooState {
    totalPoints:number; owned:string[]; discovered:string[]; placements:Record<string,string>;
}
interface Animal {id:string; price:number}
interface ZooMap {id:string}
interface Rules {
    loadInventory():Promise<{animals:Animal[]; maps:ZooMap[]}>;
    applyZoo(state:ZooState, animals:Animal[], maps:ZooMap[], action:string, id:string, map:string):
        ZooState & {accepted:boolean; reason:string|null};
}

export async function guestZooCommand(frameSource:string, profile:string, ledger:LedgerEvent[], balance:number, command:ZooCommand) {
    const base = new URL('zoo/', frameSource);
    if (base.origin !== window.location.origin) throw Error('Unexpected zoo origin');
    const rules:Rules = await import(/* @vite-ignore */ new URL('exhibits.js', base).href);
    const {animals,maps} = await rules.loadInventory();
    const purchases = ledger.filter(e => e.gameId === 'animal-champion' && e.sessionId === 'your-zoo-v1' && e.points < 0);
    const discovered = ledger.filter(e => e.gameId === 'animal-champion' && e.points === 10 && e.eventId.endsWith(':correct'))
        .map(e => String(e.meta.animalId ?? e.meta.animalName ?? '').toLowerCase().replaceAll(' ','-'));
    const {readLegacyPlacements} = await import(/* @vite-ignore */ new URL('wallet.js', base).href);
    const placements:Record<string,string> = await readLegacyPlacements(profile);
    const owned = new Set(purchases.map(e => e.eventId));
    for (const e of purchases) {
        if (typeof e.meta.zoo_map === 'string') placements[e.eventId] = e.meta.zoo_map;
        if (Array.isArray(e.meta.earned_maps)) {
            for (const id of e.meta.earned_maps) if (maps.some(m => m.id === id)) owned.add(id);
        }
    }
    const result = rules.applyZoo({owned:[...owned], discovered:[...new Set(discovered)], placements, totalPoints:balance},
        animals, maps, command.action, command.itemId, command.mapId);
    if (!result.accepted) return {result, ledger};
    const next = [...ledger];
    if (result.totalPoints < balance) next.push({
        gameId:'animal-champion', sessionId:'your-zoo-v1', eventId:command.itemId,
        points:result.totalPoints-balance, label:'Zoo adoption', occurredAt:new Date().toISOString(), meta:{},
    });
    // Keep free maps and exhibit choices in the same persisted write as the guest purchase.
    const anchor = next.find(e => e.gameId === 'animal-champion' && e.sessionId === 'your-zoo-v1' && e.points < 0);
    const earned = maps.filter(m => result.owned.includes(m.id)).map(m => m.id);
    let changed = next.length !== ledger.length;
    for (const [index,e] of next.entries()) {
        if (e.gameId !== 'animal-champion' || e.sessionId !== 'your-zoo-v1' || e.points >= 0) continue;
        const map = result.placements[e.eventId];
        const saveMaps = e === anchor && JSON.stringify(e.meta.earned_maps ?? []) !== JSON.stringify(earned);
        if (saveMaps || (map && map !== e.meta.zoo_map)) {
            next[index] = {...e, meta:{...e.meta, ...(map ? {zoo_map:map} : {}), ...(saveMaps ? {earned_maps:earned} : {})}};
            changed = true;
        }
    }
    return {result, ledger:changed ? next : ledger};
}
