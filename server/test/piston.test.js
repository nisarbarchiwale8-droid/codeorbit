import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectEntry } from '../src/utils/entrypoint.js';
import { resolveVersion, PistonError } from '../src/services/piston.js';

test('detectEntry prefers package.json main field when present', () => {
  const files = [
    { path: 'package.json', content: JSON.stringify({ main: 'src/server.js' }) },
    { path: 'src/server.js', content: 'console.log(1)' },
    { path: 'src/other.js', content: '// unused' }
  ];
  assert.equal(detectEntry(files), 'src/server.js');
});

test('detectEntry falls back to conventional main/index names', () => {
  const files = [{ path: 'lib/util.py', content: '' }, { path: 'main.py', content: '' }];
  assert.equal(detectEntry(files), 'main.py');
});

test('detectEntry falls back to the first file when nothing else matches', () => {
  const files = [{ path: 'a.txt', content: '' }, { path: 'b.txt', content: '' }];
  assert.equal(detectEntry(files), 'a.txt');
});

test('detectEntry returns null for an empty project', () => {
  assert.equal(detectEntry([]), null);
});

test('resolveVersion matches by language or alias from a fake runtimes list, no real network', async (t) => {
  t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ([
      { language: 'python', version: '3.10.0', aliases: ['py', 'python3'] },
      { language: 'node', version: '20.11.1', aliases: ['javascript', 'js'] }
    ])
  }));

  assert.equal(await resolveVersion('javascript'), '20.11.1');
  assert.equal(await resolveVersion('python'), '3.10.0');
  await assert.rejects(() => resolveVersion('cobol'), PistonError);
});
