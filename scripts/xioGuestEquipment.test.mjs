import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guestEquipment } from '../public/HomePageAPP/src/inventory/guest-equipment.js';

test('guest awards and equipped slots survive a fresh read, with separate category limits', () => {
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  try {
    for (const wing of ['first', 'second', 'first', 'moon-moth-wings']) guestEquipment.add('wingSet', wing, 2);
    guestEquipment.add('headWear', 'floating-star-crown', 1);
    guestEquipment.equip('wingSet', ['moon-moth-wings']);
    guestEquipment.equip('headWear', ['floating-star-crown']);
    assert.deepEqual(guestEquipment.owned('wingSet'), ['second', 'moon-moth-wings']);
    assert.deepEqual(guestEquipment.equipped('wingSet'), ['moon-moth-wings']);
    guestEquipment.equip('wingSet', []);
    assert.deepEqual(guestEquipment.equipped('wingSet'), []);
    assert.deepEqual(guestEquipment.owned('headWear'), ['floating-star-crown']);
    assert.deepEqual(guestEquipment.equipped('headWear'), ['floating-star-crown']);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
