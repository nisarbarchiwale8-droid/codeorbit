const { test } = require('node:test');
const assert = require('node:assert/strict');
const { yDeltaToEditInstructions } = require('../out/binding/deltaTranslation.js');

// Exercised directly against Yjs's own delta shape (retain/insert/delete),
// same convention as the server's withTouchedPaths tests — no vscode API
// needed since this module is deliberately kept vscode-free.

test('a pure insert produces a single zero-width instruction at the insert point', () => {
  const edits = yDeltaToEditInstructions([{ retain: 5 }, { insert: 'hello' }]);
  assert.deepEqual(edits, [{ startOffset: 5, endOffset: 5, insertText: 'hello' }]);
});

test('a pure delete produces a single instruction spanning the deleted range', () => {
  const edits = yDeltaToEditInstructions([{ retain: 3 }, { delete: 4 }]);
  assert.deepEqual(edits, [{ startOffset: 3, endOffset: 7, insertText: '' }]);
});

test('insert does not advance the cursor, but retain and delete do', () => {
  // "0123456789" -> delete chars 2-4 ("23") [cursor moves to 4, same as a retain
  // would], then insert "X" at the post-delete cursor position (4) — the insert
  // itself doesn't further advance the cursor, but the delete before it already did.
  const edits = yDeltaToEditInstructions([{ retain: 2 }, { delete: 2 }, { insert: 'X' }]);
  assert.deepEqual(edits, [
    { startOffset: 2, endOffset: 4, insertText: '' },
    { startOffset: 4, endOffset: 4, insertText: 'X' }
  ]);
});

test('multiple edits in one delta are each computed against the pre-edit offsets', () => {
  const edits = yDeltaToEditInstructions([
    { insert: 'A' },
    { retain: 3 },
    { delete: 1 },
    { retain: 2 },
    { insert: 'B' }
  ]);
  assert.deepEqual(edits, [
    { startOffset: 0, endOffset: 0, insertText: 'A' },
    { startOffset: 3, endOffset: 4, insertText: '' },
    { startOffset: 6, endOffset: 6, insertText: 'B' }
  ]);
});

test('an empty delta produces no instructions', () => {
  assert.deepEqual(yDeltaToEditInstructions([]), []);
});

test('a delta with only retains produces no instructions', () => {
  assert.deepEqual(yDeltaToEditInstructions([{ retain: 10 }]), []);
});
