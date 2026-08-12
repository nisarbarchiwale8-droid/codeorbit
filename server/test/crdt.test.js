import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';

// FR-11/FR-12: concurrent edits from independent replicas must converge to an
// identical final state with no update silently lost.
test('two concurrent Yjs replicas converge after exchanging updates', () => {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const textA = docA.getText('monaco');
  const textB = docB.getText('monaco');

  textA.insert(0, 'hello ');
  const updateA = Y.encodeStateAsUpdate(docA);

  textB.insert(0, 'world');
  const updateB = Y.encodeStateAsUpdate(docB);

  Y.applyUpdate(docB, updateA);
  Y.applyUpdate(docA, updateB);

  assert.equal(textA.toString(), textB.toString());
  assert.ok(textA.toString().includes('hello') && textA.toString().includes('world'));
});

test('incremental updates are proportional to the change, not the document size', () => {
  const doc = new Y.Doc();
  const text = doc.getText('monaco');
  text.insert(0, 'x'.repeat(5000));
  Y.encodeStateAsUpdate(doc); // drain initial state

  const before = Y.encodeStateVector(doc);
  text.insert(0, 'y');
  const diff = Y.encodeStateAsUpdate(doc, before);
  assert.ok(diff.length < 200); // a 1-character insert stays tiny regardless of doc size
});
