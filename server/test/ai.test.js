import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRateLimited } from '../src/services/ai.js';

test('rate limiter allows up to the configured cap then blocks', () => {
  const key = `test-${Date.now()}-${Math.random()}`;
  const now = Date.now();
  for (let i = 0; i < 5; i++) {
    assert.equal(isRateLimited(key, 5, now), false, `request ${i} should be allowed`);
  }
  assert.equal(isRateLimited(key, 5, now), true);
});

test('rate limiter window resets after 60 seconds', () => {
  const key = `test-window-${Date.now()}-${Math.random()}`;
  const t0 = Date.now();
  for (let i = 0; i < 3; i++) isRateLimited(key, 3, t0);
  assert.equal(isRateLimited(key, 3, t0), true);
  assert.equal(isRateLimited(key, 3, t0 + 61_000), false);
});
