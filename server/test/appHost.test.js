import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectAppKind } from '../src/services/appHost.js';

test('detectAppKind identifies a Node app from package.json', () => {
  const files = [{ path: 'package.json', content: '{}' }, { path: 'index.js', content: '' }];
  assert.equal(detectAppKind(files), 'node');
});

test('detectAppKind identifies a static site from index.html with no package.json', () => {
  const files = [{ path: 'index.html', content: '<html></html>' }];
  assert.equal(detectAppKind(files), 'static');
});

test('detectAppKind prefers node over static when both are present', () => {
  const files = [{ path: 'package.json', content: '{}' }, { path: 'index.html', content: '' }];
  assert.equal(detectAppKind(files), 'node');
});

test('detectAppKind returns null for an unsupported project', () => {
  const files = [{ path: 'main.py', content: 'print(1)' }];
  assert.equal(detectAppKind(files), null);
});
