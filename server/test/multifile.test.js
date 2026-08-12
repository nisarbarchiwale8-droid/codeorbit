import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';

// Mirrors the server's files Y.Map + fileOrder Y.Array shape from state.js,
// exercised directly against Yjs rather than through the socket layer.

test('two replicas converge on the same multi-file project after exchanging updates', () => {
  const docA = new Y.Doc();
  const docB = new Y.Doc();

  docA.transact(() => {
    const text = new Y.Text('console.log(1)');
    docA.getMap('files').set('main.js', text);
    docA.getArray('fileOrder').push(['main.js']);
  });
  const updateA = Y.encodeStateAsUpdate(docA);
  Y.applyUpdate(docB, updateA);

  docB.transact(() => {
    const text = new Y.Text('def hello(): pass');
    docB.getMap('files').set('lib/util.py', text);
    docB.getArray('fileOrder').push(['lib/util.py']);
  });
  const updateB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docA, updateB);

  assert.equal(docA.getMap('files').size, 2);
  assert.equal(docB.getMap('files').size, 2);
  assert.deepEqual(docA.getArray('fileOrder').toArray(), docB.getArray('fileOrder').toArray());
  assert.equal(docA.getMap('files').get('lib/util.py').toString(), 'def hello(): pass');
});

// Yjs shared types cannot be re-parented once integrated into a document —
// attempting `filesMap.set(newKey, filesMap.get(oldKey))` does not fail with a
// clean, synchronously-catchable error; it corrupts internal Yjs state and
// crashes asynchronously (Cannot read properties of null (reading 'forEach')),
// which is not reliably assertable and must never be attempted in real code.
// The only safe rename is to copy the string content into a brand-new Y.Text,
// which is what gateway.js's file:rename handler does — exercised below.
test('rename copies content into a fresh Y.Text rather than moving the existing one', () => {
  const doc = new Y.Doc();
  doc.transact(() => {
    doc.getMap('files').set('old.js', new Y.Text('const x = 1;'));
    doc.getArray('fileOrder').push(['old.js']);
  });

  const filesMap = doc.getMap('files');
  const content = filesMap.get('old.js').toString();

  doc.transact(() => {
    filesMap.set('new.js', new Y.Text(content));
    filesMap.delete('old.js');
    const order = doc.getArray('fileOrder');
    const idx = order.toArray().indexOf('old.js');
    order.delete(idx, 1);
    order.insert(idx, ['new.js']);
  });

  assert.equal(filesMap.has('old.js'), false);
  assert.equal(filesMap.get('new.js').toString(), 'const x = 1;');
  assert.deepEqual(doc.getArray('fileOrder').toArray(), ['new.js']);
});

test('a project always retains at least one file (isOnlyFile invariant)', () => {
  function isOnlyFile(order, path) {
    return order.length <= 1 && order[0] === path;
  }
  assert.equal(isOnlyFile(['main.js'], 'main.js'), true);
  assert.equal(isOnlyFile(['main.js', 'util.js'], 'main.js'), false);
  assert.equal(isOnlyFile([], 'main.js'), false);
});
