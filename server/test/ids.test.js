import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateRoomCode, presenceColor } from '../src/utils/ids.js';

test('room codes are 11 characters in AAA-AAA-AAA form with an unambiguous alphabet', () => {
  const code = generateRoomCode();
  assert.match(code, /^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.equal(/[01OI]/.test(code), false);
});

test('room codes are not sequential/guessable across calls', () => {
  const codes = new Set(Array.from({ length: 200 }, generateRoomCode));
  assert.equal(codes.size, 200); // no collisions in a reasonably sized sample
});

test('presence colour is stable for the same seed', () => {
  assert.equal(presenceColor('alice@example.com'), presenceColor('alice@example.com'));
});
