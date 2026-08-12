import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { withTouchedPaths } from '../src/realtime/state.js';

// withTouchedPaths diffs file content length before/after a mutation to produce
// aggregate {added, removed} character counts per path — exercised directly
// against a real Y.Doc, same convention as multifile.test.js.

function makeLr() {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getMap('files').set('main.js', new Y.Text('const x = 1;'));
    doc.getArray('fileOrder').push(['main.js']);
  });
  return { doc };
}

test('withTouchedPaths reports added chars when editing an existing file', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {
    lr.doc.getMap('files').get('main.js').insert(12, ' // comment');
  });
  assert.deepEqual(effects.get('main.js'), { added: 11, removed: 0 });
});

test('withTouchedPaths reports a new file as fully added', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {
    const text = new Y.Text('def hello(): pass');
    lr.doc.getMap('files').set('lib/util.py', text);
    lr.doc.getArray('fileOrder').push(['lib/util.py']);
  });
  assert.deepEqual(effects.get('lib/util.py'), { added: 17, removed: 0 }); // "def hello(): pass".length === 17
  assert.equal(effects.has('main.js'), false); // untouched file has no entry
});

test('withTouchedPaths reports a deleted file as fully removed', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {
    lr.doc.getMap('files').delete('main.js');
    lr.doc.getArray('fileOrder').delete(0, 1);
  });
  assert.deepEqual(effects.get('main.js'), { added: 0, removed: 12 });
});

test('withTouchedPaths diffs on final content, not gross operation size — a common trailing ";" is not double-counted', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {
    const ytext = lr.doc.getMap('files').get('main.js');
    ytext.delete(0, ytext.length);
    ytext.insert(0, 'let y = 2;'); // "const x = 1;" -> "let y = 2;": shares only the trailing ";"
  });
  assert.deepEqual(effects.get('main.js'), { added: 9, removed: 11 });
});

test('withTouchedPaths does not undercount a same-length replacement to zero', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {
    const ytext = lr.doc.getMap('files').get('main.js');
    ytext.delete(6, 1); // "const x = 1;" -> replace "x" with "y", same total length
    ytext.insert(6, 'y');
  });
  assert.deepEqual(effects.get('main.js'), { added: 1, removed: 1 }); // net length diff would wrongly report {0, 0}
});

test('withTouchedPaths returns an empty map when nothing changes', () => {
  const lr = makeLr();
  const effects = withTouchedPaths(lr, () => {});
  assert.equal(effects.size, 0);
});
