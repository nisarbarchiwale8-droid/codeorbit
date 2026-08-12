// Deliberately vscode-free (no `import * as vscode`) so this — the trickiest
// piece of the whole extension — can be unit-tested with plain node:test
// rather than only inside a real Extension Development Host.

export interface YDeltaOp {
  retain?: number;
  insert?: string;
  delete?: number;
}

export interface TextEditInstruction {
  startOffset: number;
  endOffset: number; // exclusive; equals startOffset for a pure insert
  insertText: string;
}

// Converts a Y.Text delta (retain/insert/delete ops, relative to the
// *pre-event* document) into an ordered list of {startOffset, endOffset,
// insertText} instructions expressed against that same pre-event document's
// offsets. `retain` and `delete` advance the walking cursor; `insert` does
// not, since inserted text isn't part of the original document — this is the
// standard Yjs-delta-to-text-edit algorithm (the same one y-monaco/y-codemirror
// implement internally for their own editor bindings).
export function yDeltaToEditInstructions(delta: YDeltaOp[]): TextEditInstruction[] {
  const edits: TextEditInstruction[] = [];
  let cursor = 0;
  for (const op of delta) {
    if (op.retain) {
      cursor += op.retain;
    } else if (typeof op.insert === 'string') {
      edits.push({ startOffset: cursor, endOffset: cursor, insertText: op.insert });
    } else if (typeof op.delete === 'number') {
      edits.push({ startOffset: cursor, endOffset: cursor + op.delete, insertText: '' });
      cursor += op.delete;
    }
  }
  return edits;
}
