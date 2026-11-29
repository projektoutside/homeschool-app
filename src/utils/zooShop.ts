export interface ZooCommand {action:'list'|'buy'|'place'|'remove'; itemId:string; mapId:string; copyId:string; quantity:number; requestId:string}
interface LedgerEvent {
    gameId:string; sessionId:string; eventId:string; points:number; occurredAt:string;
    label:string | null; meta:Record<string, unknown>;
}
interface ZooCopy {key:string; species:string; number:number; price:number; map:string|null; removed?:boolean}
interface ZooState {
    totalPoints:number; owned:string[]; discovered:string[]; copies:ZooCopy[];
}
interface Animal {id:string; price:number}
interface ZooMap {id:string}
interface Rules {
    loadInventory():Promise<{animals:Animal[]; maps:ZooMap[]}>;
    applyZoo(state:ZooState, animals:Animal[], maps:ZooMap[], command:ZooCommand):
        ZooState & {accepted:boolean; reason:string|null};
}

export async function guestZooCommand(frameSource:string, profile:string, ledger:LedgerEvent[], balance:number, command:ZooCommand) {
    const base = new URL('zoo/', frameSource);
    if (base.origin !== window.location.origin) throw Error('Unexpected zoo origin');
    const rules:Rules = await import(/* @vite-ignore */ new URL('exhibits.js', base).href);
    const {animals,maps} = await rules.loadInventory();
    const purchases = ledger.filter(e => e.gameId === 'animal-champion' && ['your-zoo-v1','your-zoo-v2'].includes(e.sessionId) && e.points < 0);
    const discovered = ledger.filter(e => e.gameId === 'animal-champion' && e.points === 10 && e.eventId.endsWith(':correct'))
        .map(e => String(e.meta.animalId ?? e.meta.animalName ?? '').toLowerCase().replaceAll(' ','-'));
    const {readLegacyPlacements} = await import(/* @vite-ignore */ new URL('wallet.js', base).href);
    const legacy = await readLegacyPlacements(profile);
    const owned = new Set<string>();
    const copies:ZooCopy[] = [];
    const records = new Map<string,LedgerEvent>();
    for (const event of purchases) {
        if (maps.some(m => m.id === event.eventId)) owned.add(event.eventId);
        if (Array.isArray(event.meta.earned_maps)) for (const id of event.meta.earned_maps) if (maps.some(m => m.id === id)) owned.add(id);
        const old = event.sessionId === 'your-zoo-v1';
        const species = old ? event.eventId : String(event.meta.species);
        if (!animals.some(a => a.id === species)) continue;
        const key = old ? 'legacy-'+species : event.eventId;
        const map = typeof event.meta.zoo_map === 'string' ? event.meta.zoo_map : old ? legacy[species] ?? 'home' : null;
        copies.push({key, species, number:old ? 1 : Number(event.meta.number), price:-event.points, map, removed:event.meta.removed === true});
        records.set(key,event);
    }
    const result = rules.applyZoo({owned:[...owned], discovered:[...new Set(discovered)], copies, totalPoints:balance}, animals, maps, command);
    if (!result.accepted) return {result,ledger};
    const updates = new Map<LedgerEvent,LedgerEvent>();
    const additions:LedgerEvent[] = [];
    const timestamp = new Date().toISOString();
    const anchor = result.copies[0];
    for (const copy of result.copies) {
        const event = records.get(copy.key);
        const meta = {...event?.meta, species:copy.species, number:copy.number, zoo_map:copy.map,
            removed:Boolean(copy.removed), ...(copy === anchor ? {earned_maps:result.owned} : {})};
        if (!event) additions.push({gameId:'animal-champion',sessionId:'your-zoo-v2',eventId:copy.key,
            label:'Zoo adoption',points:-copy.price,occurredAt:timestamp,meta});
        else if (JSON.stringify(event.meta) !== JSON.stringify(meta)) updates.set(event,{...event,meta});
    }
    if (result.totalPoints > balance) additions.push({gameId:'animal-champion',sessionId:'your-zoo-v2',
        eventId:'sale/'+command.copyId,points:result.totalPoints-balance,label:'Zoo animal trade',occurredAt:timestamp,meta:{}});
    const next = updates.size || additions.length ? [...ledger.map(e=>updates.get(e) ?? e),...additions] : ledger;
    return {result,ledger:next};
}
