interface Animal {id: string; price: number; habitat: string; visitors: number}
interface ZooMap {id: string; price: number; species: string[]; threshold: number}
interface Inventory {
    loadInventory(): Promise<{animals: Animal[], maps: ZooMap[]}>;
    attendance(animals: Animal[]): number;
    canPlace(owned: string[], animal: string, map: string, maps: ZooMap[]): boolean;
}
type LocalPlacements = (profile: string, owned: string[], maps: ZooMap[], animal?: string, map?: string) =>
    Promise<{accepted: boolean; placements?: Record<string, string>}>;

export async function openZooCatalog(frameSource: string) {
    const base = new URL('zoo/', frameSource);
    if (base.origin !== window.location.origin) throw Error('Unexpected zoo origin');
    const rules: Inventory = await import(/* @vite-ignore */ new URL('exhibits.js', base).href);
    const {localPlacements}: {localPlacements: LocalPlacements} =
        await import(/* @vite-ignore */ new URL('wallet.js', base).href);
    const {animals, maps} = await rules.loadInventory();
    const prices = new Map([...animals, ...maps].map(item => [item.id, item.price]));
    return {animals, maps, prices, attendance:rules.attendance, canPlace:rules.canPlace, localPlacements};
}
