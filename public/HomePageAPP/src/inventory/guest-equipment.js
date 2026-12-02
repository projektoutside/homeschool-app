const prefix = 'lahs.xio.guest-equipment.v1';

function readKeys(kind, category) {
  try {
    const keys = JSON.parse(localStorage.getItem(`${prefix}:${kind}:${category}`) || '[]');
    return Array.isArray(keys) ? [...new Set(keys.filter(key => typeof key === 'string'))] : [];
  } catch {
    return [];
  }
}

function writeKeys(kind, category, keys) {
  try {
    localStorage.setItem(`${prefix}:${kind}:${category}`, JSON.stringify(keys));
  } catch (error) {
    console.warn('[Xio] Guest equipment could not be saved on this device.', error);
  }
}

export const guestEquipment = {
  owned: category => readKeys('owned', category),
  equipped: category => readKeys('equipped', category),
  add(category, key, limit) {
    const owned = readKeys('owned', category);
    if (!owned.includes(key)) writeKeys('owned', category, [...owned, key].slice(-limit));
  },
  equip(category, keys) {
    writeKeys('equipped', category, keys);
  },
};
