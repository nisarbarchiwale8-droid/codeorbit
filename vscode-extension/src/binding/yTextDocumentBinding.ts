import * as vscode from 'vscode';
import * as Y from 'yjs';
import { yDeltaToEditInstructions, YDeltaOp, TextEditInstruction } from './deltaTranslation';

const SAVE_DEBOUNCE_MS = 400;

function toRange(document: vscode.TextDocument, instr: TextEditInstruction): vscode.Range {
  return new vscode.Range(document.positionAt(instr.startOffset), document.positionAt(instr.endOffset));
}

// One binding per open codeorbit:// document, created on open and disposed on
// close (bindingRegistry.ts). VS Code gives every visible editor/pane on the
// same URI the same TextDocument instance, so a single binding automatically
// covers all panes — only the awareness-decoration layer needs to iterate
// visibleTextEditors.
export class YTextDocumentBinding implements vscode.Disposable {
  private readonly origin = Symbol('codeorbit-local-edit');
  private applyingRemote = false;
  // Y.Text.observe fires synchronously, but applying an edit to VS Code is
  // async — this queue serializes remote-edit application so two back-to-back
  // remote updates can't compute positions against a stale document.
  private queue: Promise<void> = Promise.resolve();
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly observeHandler = (event: Y.YTextEvent, transaction: Y.Transaction) =>
    this.handleRemoteChange(event, transaction);

  constructor(
    private readonly document: vscode.TextDocument,
    private readonly ytext: Y.Text,
    private readonly output: vscode.OutputChannel
  ) {
    this.ytext.observe(this.observeHandler);
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.uri.toString() === this.document.uri.toString()) this.handleLocalChange(e);
      })
    );
  }

  private handleLocalChange(event: vscode.TextDocumentChangeEvent): void {
    // Guards against both loop sources: (1) our own programmatic remote-edit
    // application firing this same event, and (2) genuinely no-op events.
    if (this.applyingRemote || event.contentChanges.length === 0) return;
    const doc = this.ytext.doc;
    if (!doc) return;
    // VS Code documents multiple simultaneous changes as ordered
    // furthest-in-document-first, so applying each by its own rangeOffset
    // directly, in the given array order, inside one transaction is correct
    // without extra offset bookkeeping.
    doc.transact(() => {
      for (const change of event.contentChanges) {
        if (change.rangeLength > 0) this.ytext.delete(change.rangeOffset, change.rangeLength);
        if (change.text.length > 0) this.ytext.insert(change.rangeOffset, change.text);
      }
    }, this.origin);
    this.scheduleSave();
  }

  private handleRemoteChange(event: Y.YTextEvent, transaction: Y.Transaction): void {
    if (transaction.origin === this.origin) return; // our own edit, already reflected locally — not a remote change
    const delta = event.delta as YDeltaOp[];
    this.queue = this.queue.then(() => this.applyDelta(delta));
  }

  private async applyDelta(delta: YDeltaOp[]): Promise<void> {
    if (this.disposed) return;
    const instructions = yDeltaToEditInstructions(delta);
    if (instructions.length === 0) return;

    this.applyingRemote = true;
    try {
      const editor = vscode.window.visibleTextEditors.find(
        (e) => e.document.uri.toString() === this.document.uri.toString()
      );
      if (editor) {
        // undoStopBefore/After: false groups consecutive remote edits into the
        // current undo step rather than each becoming its own step — this
        // reduces (but, per VS Code's public API, cannot fully eliminate) the
        // chance a local Ctrl+Z reverts a remote peer's change instead of the
        // local user's own last edit. A documented, accepted trade-off (the
        // same one VS Code's own Live Share has historically had to accept),
        // not silently papered over.
        await editor.edit(
          (builder) => {
            for (const instr of instructions) this.applyInstruction(builder, instr);
          },
          { undoStopBefore: false, undoStopAfter: false }
        );
      } else {
        // No visible editor for this document (open only via the
        // FileSystemProvider, not in a visible tab) — WorkspaceEdit has no
        // undo-stop suppression option, so this path does create its own
        // undo entry; accepted since there's no visible editor to disrupt.
        const edit = new vscode.WorkspaceEdit();
        for (const instr of instructions) this.applyInstructionToWorkspaceEdit(edit, instr);
        await vscode.workspace.applyEdit(edit);
      }
    } catch (err) {
      this.output.appendLine(`[codeorbit] failed to apply remote edit to ${this.document.uri}: ${(err as Error).message}`);
    } finally {
      this.applyingRemote = false;
      this.scheduleSave();
    }
  }

  private applyInstruction(builder: vscode.TextEditorEdit, instr: TextEditInstruction): void {
    if (instr.startOffset === instr.endOffset) {
      builder.insert(this.document.positionAt(instr.startOffset), instr.insertText);
    } else if (instr.insertText === '') {
      builder.delete(toRange(this.document, instr));
    } else {
      builder.replace(toRange(this.document, instr), instr.insertText);
    }
  }

  private applyInstructionToWorkspaceEdit(edit: vscode.WorkspaceEdit, instr: TextEditInstruction): void {
    if (instr.startOffset === instr.endOffset) {
      edit.insert(this.document.uri, this.document.positionAt(instr.startOffset), instr.insertText);
    } else if (instr.insertText === '') {
      edit.delete(this.document.uri, toRange(this.document, instr));
    } else {
      edit.replace(this.document.uri, toRange(this.document, instr), instr.insertText);
    }
  }

  // CodeOrbit has no "unsaved changes" concept — every keystroke is already
  // live-synced/persisted server-side on its own cadence. Without this, VS
  // Code would mark the tab dirty on every remote peer's keystroke too and
  // wrongly prompt "Save changes?" on close. Debounced document.save() clears
  // the flag via the FileSystemProvider's no-op writeFile for existing files.
  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.document.save(), SAVE_DEBOUNCE_MS);
  }

  dispose(): void {
    this.disposed = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.ytext.unobserve(this.observeHandler);
    for (const d of this.disposables) d.dispose();
  }
}
