import { labelStyle } from '../lib/cursorStyles.js';

// A Monaco content widget rendering one remote participant's name tag above
// their cursor. Kept as a plain class since Monaco widgets are not React components.
export class RemoteCursorWidget {
  constructor(editor, userId, name, color) {
    this.editor = editor;
    this.id = `remote-cursor-widget-${userId}`;
    this.position = null;
    this.node = document.createElement('div');
    Object.assign(this.node.style, labelStyle(color));
    this.node.textContent = name;
  }

  getId() { return this.id; }
  getDomNode() { return this.node; }
  getPosition() {
    if (!this.position) return null;
    return {
      position: this.position,
      preference: [1 /* monaco.editor.ContentWidgetPositionPreference.ABOVE */]
    };
  }

  setPosition(lineNumber, column) {
    this.position = { lineNumber, column };
    this.editor.layoutContentWidget(this);
  }

  dispose() {
    this.editor.removeContentWidget(this);
  }
}
