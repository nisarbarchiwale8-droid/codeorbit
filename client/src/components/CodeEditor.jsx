import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import * as Y from 'yjs';
import { cursorClass, selectionClass } from '../lib/cursorStyles.js';
import { RemoteCursorWidget } from './RemoteCursorWidget.js';
import { inferLanguageFromPath } from '../lib/language.js';

const MONACO_LANGUAGE_MAP = {
  javascript: 'javascript', typescript: 'typescript', python: 'python', java: 'java',
  c: 'c', cpp: 'cpp', csharp: 'csharp', go: 'go', rust: 'rust', php: 'php', ruby: 'ruby',
  sql: 'sql', html: 'html', css: 'css', json: 'json', markdown: 'markdown', plaintext: 'plaintext'
};

// Binds Monaco's document model to the CRDT replica: local keystrokes become
// CRDT updates, remote updates become editor changes (FR-11..FR-16). Supports
// multiple files: one persistent Monaco model + y-monaco binding per file,
// created lazily on first open and kept alive for the life of the room session
// so undo history, scroll position, and live remote edits to background files
// are never lost — only `editor.setModel()` changes on file switch, nothing is
// destroyed and recreated.
export default function CodeEditor({ doc, emit, on, editable, activePath, myUserId, onReady }) {
  // Monaco's underlying editor loads asynchronously (fetching its worker
  // scripts), so `onMount` can fire before or after `activePath` is first set —
  // there's no guaranteed order. `editorRef` alone can't drive a re-sync because
  // mutating a ref doesn't trigger a re-render/effect-rerun; this state flag
  // lets the sync effect below depend on "the editor has mounted" as well as
  // "which file is active", so it always fires at least once after both are true.
  const [editorReady, setEditorReady] = useState(false);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const modelsRef = useRef(new Map()); // path -> { model, binding }
  const viewStateRef = useRef(new Map()); // path -> editor.saveViewState() result
  const activePathRef = useRef(activePath);
  const widgetsRef = useRef(new Map()); // userId -> RemoteCursorWidget
  const decorationIdsRef = useRef(new Map()); // userId -> decoration ids

  useEffect(() => {
    const off = on('doc:update', ({ update }) => {
      Y.applyUpdate(doc, new Uint8Array(update), 'remote');
    });
    return off;
  }, [doc, on]);

  // Forward local CRDT changes to the server as incremental updates (FR-14).
  // Structure-agnostic: applies regardless of which file's Y.Text changed.
  useEffect(() => {
    function handleUpdate(update, origin) {
      if (origin === 'remote' || origin === 'server') return;
      emit('doc:update', { update: Array.from(update) });
    }
    doc.on('update', handleUpdate);
    return () => doc.off('update', handleUpdate);
  }, [doc, emit]);

  function ensureModel(path) {
    let entry = modelsRef.current.get(path);
    if (entry) return entry;
    const monaco = monacoRef.current;
    const ytext = doc.getMap('files').get(path);
    if (!ytext) return null;
    const model = monaco.editor.createModel('', MONACO_LANGUAGE_MAP[inferLanguageFromPath(path)] || 'plaintext');
    const binding = new MonacoBinding(ytext, model, new Set([editorRef.current]));
    entry = { model, binding };
    modelsRef.current.set(path, entry);
    return entry;
  }

  function disposeModel(path) {
    const entry = modelsRef.current.get(path);
    if (!entry) return;
    entry.binding.destroy();
    entry.model.dispose();
    modelsRef.current.delete(path);
    viewStateRef.current.delete(path);
  }

  function switchTo(path) {
    const editor = editorRef.current;
    if (!editor || !path) return;
    const outgoing = activePathRef.current;
    if (outgoing && outgoing !== path) viewStateRef.current.set(outgoing, editor.saveViewState());

    const entry = ensureModel(path);
    if (!entry) return;
    editor.setModel(entry.model);
    const savedView = viewStateRef.current.get(path);
    if (savedView) editor.restoreViewState(savedView);
    activePathRef.current = path;
  }

  useEffect(() => {
    if (editorRef.current) switchTo(activePath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePath, editorReady]);

  function handleMount(editor, monaco) {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setEditorReady(true);

    let lastSent = 0;
    function sendAwareness() {
      const now = Date.now();
      if (now - lastSent < 120) return; // throttled — awareness is lower priority than doc updates
      lastSent = now;
      const pos = editor.getPosition();
      const sel = editor.getSelection();
      emit('awareness:update', {
        path: activePathRef.current,
        cursor: pos ? { line: pos.lineNumber, column: pos.column } : null,
        selection: sel && !sel.isEmpty()
          ? { startLine: sel.startLineNumber, startCol: sel.startColumn, endLine: sel.endLineNumber, endCol: sel.endColumn }
          : null
      });
    }
    editor.onDidChangeCursorPosition(sendAwareness);
    editor.onDidChangeCursorSelection(sendAwareness);

    const offAwareness = on('awareness:update', (payload) => {
      if (payload.userId === myUserId) return;
      renderRemoteAwareness(editor, monaco, payload);
    });

    // File CRUD elsewhere in the room — dispose any cached model/binding we no
    // longer need. Switching away from a deleted/renamed active file is the
    // parent's responsibility (it owns activePath).
    const offTreeChanged = on('file:treeChanged', ({ action, path, oldPath }) => {
      if (action === 'delete') disposeModel(path);
      if (action === 'rename') {
        disposeModel(oldPath);
        const savedView = viewStateRef.current.get(oldPath);
        if (savedView) { viewStateRef.current.set(path, savedView); viewStateRef.current.delete(oldPath); }
      }
    });

    editor._codeorbitCleanup = () => {
      offAwareness();
      offTreeChanged();
      for (const w of widgetsRef.current.values()) w.dispose();
      widgetsRef.current.clear();
      for (const path of [...modelsRef.current.keys()]) disposeModel(path);
    };

    onReady?.(editor, monaco);
  }

  function renderRemoteAwareness(editor, monaco, { userId, name, color, path, cursor, selection }) {
    // A remote cursor only makes sense rendered against the file it belongs to.
    if (path !== activePathRef.current) {
      const stale = widgetsRef.current.get(userId);
      if (stale) { stale.dispose(); widgetsRef.current.delete(userId); }
      const prevIds = decorationIdsRef.current.get(userId);
      if (prevIds) { editor.getModel()?.deltaDecorations(prevIds, []); decorationIdsRef.current.delete(userId); }
      return;
    }

    let widget = widgetsRef.current.get(userId);
    if (!widget) {
      widget = new RemoteCursorWidget(editor, userId, name, color);
      editor.addContentWidget(widget);
      widgetsRef.current.set(userId, widget);
    }

    const decorations = [];
    if (cursor) {
      widget.setPosition(cursor.line, cursor.column);
      decorations.push({
        range: new monaco.Range(cursor.line, cursor.column, cursor.line, cursor.column + 1),
        options: { className: cursorClass(color), stickiness: 1 }
      });
    }
    if (selection) {
      decorations.push({
        range: new monaco.Range(selection.startLine, selection.startCol, selection.endLine, selection.endCol),
        options: { className: selectionClass(color) }
      });
    }

    const prevIds = decorationIdsRef.current.get(userId) || [];
    const model = editor.getModel();
    const newIds = model ? model.deltaDecorations(prevIds, decorations) : [];
    decorationIdsRef.current.set(userId, newIds);
  }

  useEffect(() => () => {
    editorRef.current?._codeorbitCleanup?.();
  }, []);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly: !editable });
  }, [editable]);

  return (
    <Editor
      height="100%"
      theme="vs-dark"
      onMount={handleMount}
      options={{
        readOnly: !editable,
        minimap: { enabled: true },
        fontSize: 14,
        automaticLayout: true,
        scrollBeyondLastLine: false,
        renderLineHighlight: 'line',
        fixedOverflowWidgets: true
      }}
    />
  );
}
