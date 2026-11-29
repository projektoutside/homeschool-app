export const WORD_SHOP_REQUEST = 'LAHS_WORD_SHOP_REQUEST';
export const WORD_SHOP_RESULT = 'LAHS_WORD_SHOP_RESULT';
export const WORD_SHOP_SESSION = 'word-shop-v1';

const ITEM_PATTERN = /^(block|border|effect)-[a-z]+$/;
const catalogs = new Map<string, Promise<Map<string, number>>>();

export function loadWordShopPrices(frameSource: string): Promise<Map<string, number>> {
  return loadPrices(new URL('phonics-shop-catalog.json', frameSource), ITEM_PATTERN);
}

export function loadZooPrices(frameSource: string): Promise<Map<string, number>> {
  return loadPrices(new URL('zoo/catalog.json', frameSource), /^[a-z]+(?:-[a-z]+)*$/);
}

function loadPrices(url: URL, itemPattern: RegExp): Promise<Map<string, number>> {
  if (url.origin !== window.location.origin) return Promise.reject(new Error('Unexpected shop origin'));

  let catalog = catalogs.get(url.href);
  if (!catalog) {
    catalog = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error('Shop catalog unavailable');
      const entries: { id: string; price: number }[] = await response.json();
      const prices = new Map<string, number>();
      for (const {id, price} of entries) {
        if (!itemPattern.test(id) || !Number.isSafeInteger(price) || price < 1 || prices.has(id)) {
          throw new Error('Invalid shop catalog');
        }
        prices.set(id, price);
      }
      return prices;
    }).catch((error: unknown) => {
      catalogs.delete(url.href);
      throw error;
    });
    catalogs.set(url.href, catalog);
  }
  return catalog;
}
