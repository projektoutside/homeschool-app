// Keep preset names readable for players who joined before custom nicknames.
const firstWords = 'Sunny Lucky Brave Wild Turbo Sky Star Cozy Mega Fire Aqua Nova Moon Swift Mint Gold Blue Ruby Coral Lime Storm Happy Frost Spark Bold Super Cool Solar Wind Glow Jade Lava'.split(' ');
const lastWords = 'Fox Tiger Panda Ace Wolf Bear Shark Owl Koala Duck Lion Hawk Orca Bat Lynx Otter Finch Bee Pup Bunny Seal Squid Cat Comet Bolt Cloud Kite Cub Gecko Raven Leaf Scout'.split(' ');
export const propKeys = ['figure', 'zapdos', 'squirtle', 'bulbasaur'];
export const wallKeys = ['studio','cosmos','lagoon','sunset'];
export const nickname = ({alias, first, last, tag}) => alias ?? (firstWords[first] + ' ' + lastWords[last] + (tag || ''));
export const cleanAlias = value => value.normalize('NFKC').trim().replace(/\s+/gu,' ');
export function validAlias(value) {
  return typeof value==='string' && value.length<=20 && cleanAlias(value)===value &&
    /^[\p{L}\p{N}\p{M}\p{Extended_Pictographic} _.'\u2019-]+$/u.test(value) &&
    /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(value) &&
    value.replace(/[^\p{N}]/gu,'').length<7 && !/\.[a-z]{2,}(?:\s|$)/i.test(value);
}
export const playerId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
export const wantLimit = 4;
export const validWants = (ids, known) => Array.isArray(ids) && ids.length<=wantLimit &&
  new Set(ids).size===ids.length && ids.every(id=>typeof id==='string' && known(id));
const int = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export function validName(n) {
  if (!object(n)) return false;
  if (Object.hasOwn(n,'alias')) return validAlias(n.alias);
  return int(n.first, firstWords.length-1) && int(n.last,lastWords.length-1) && int(n.tag,99);
}
export function summaryOf(data) {
  if (!validName(data)) return null;
  const {first,last,tag,trophy,price,cash,value,points} = data;
  if (![price,cash,value,points].every(n=>int(n,Number.MAX_SAFE_INTEGER))) return null;
  const name=data.alias?{alias:data.alias}:{first,last,tag};
  return {...name,trophy,price,cash,value,points};
}
export function publicPlayer(data, knownCard) {
  const stats = summaryOf(data);
  if (!stats || (stats.trophy !== null && !knownCard(stats.trophy))) return null;
  const {wall, slots, items, wants=[]} = data;
  if (!wallKeys.includes(wall) || !Array.isArray(slots) || slots.length > 50000 ||
      !slots.every(id=>id===null || knownCard(id)) || !object(items) ||
      !validWants(wants,knownCard) || wants.some(id=>slots.includes(id) || id===stats.trophy)) return null;
  const filtered = {};
  for (const key of propKeys) {
    if (!Object.hasOwn(items,key)) continue;
    const pos=items[key];
    if (!object(pos)) return null;
    const {x,y,size,order}=pos;
    if (![x,y].every(n=>n===undefined || (Number.isFinite(n) && n>=0 && n<=1)) ||
        !Number.isFinite(size) || size < .75 || size > 1.3 || !int(order,2000)) return null;
    filtered[key]={x,y,size,order};
  }
  return {...stats,wall,items:filtered,slots,wants};
}
