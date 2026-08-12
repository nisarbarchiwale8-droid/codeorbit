// Runs in the renderer's isolated world before the page's own scripts.
// Two jobs: (1) transparently upgrade the standard Notification API to
// native OS notifications when running inside the desktop app, so the web
// client needs no CodeOrbit-specific code to benefit; (2) expose a tiny,
// explicit bridge for anything that does want to know it's in the desktop
// shell (e.g. to hide a "install the app" prompt).

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('codeorbitDesktop', {
  isDesktop: true,
  platform: process.platform,
  notify: (title, body) => ipcRenderer.send('codeorbit:notify', { title, body }),
});

// Patch the page's own `Notification` constructor so existing (or future)
// `new Notification('...')` calls in the client route through the native
// OS notification centre instead of the browser's in-page implementation,
// which Electron either suppresses or renders inconsistently.
window.addEventListener('DOMContentLoaded', () => {
  class NativeNotification {
    constructor(title, options = {}) {
      ipcRenderer.send('codeorbit:notify', { title, body: options.body || '' });
    }
    static requestPermission() {
      return Promise.resolve('granted');
    }
    static get permission() {
      return 'granted';
    }
  }
  try {
    Object.defineProperty(window, 'Notification', {
      value: NativeNotification,
      writable: false,
      configurable: true,
    });
  } catch {
    // If the page already froze window.Notification, native notifications
    // are still reachable directly via window.codeorbitDesktop.notify().
  }
});
