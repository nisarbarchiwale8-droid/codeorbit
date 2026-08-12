// Dynamically registers one CSS class per distinct presence colour so remote
// cursors/selections can be styled without inline styles on Monaco decorations.
let styleEl = null;
const registered = new Set();

function sheet() {
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.setAttribute('data-codeorbit', 'cursor-styles');
    document.head.appendChild(styleEl);
  }
  return styleEl.sheet;
}

function slug(color) {
  return color.replace('#', '');
}

export function cursorClass(color) {
  const key = slug(color);
  const cls = `remote-cursor-${key}`;
  if (!registered.has(cls)) {
    sheet().insertRule(
      `.${cls} { border-left: 2px solid ${color}; margin-left: -1px; }`,
      sheet().cssRules.length
    );
    registered.add(cls);
  }
  return cls;
}

export function selectionClass(color) {
  const key = slug(color);
  const cls = `remote-selection-${key}`;
  if (!registered.has(cls)) {
    sheet().insertRule(
      `.${cls} { background-color: ${color}33; }`,
      sheet().cssRules.length
    );
    registered.add(cls);
  }
  return cls;
}

export function labelStyle(color) {
  return {
    background: color, color: '#0f172a', fontSize: '11px', fontWeight: 600,
    padding: '1px 6px', borderRadius: '4px 4px 4px 0', whiteSpace: 'nowrap',
    transform: 'translateY(-100%)', pointerEvents: 'none'
  };
}
