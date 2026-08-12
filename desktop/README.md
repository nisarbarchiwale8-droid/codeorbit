# CodeOrbit Desktop

A native desktop shell around the CodeOrbit web client — same editor, same server, same account. It doesn't reimplement anything; it points an Electron window at the web client and adds the things a browser tab can't give you:

- A real dock/taskbar icon and app window, independent of your browser
- A menu-bar app menu (New Window, Reload, DevTools, zoom, fullscreen)
- A system tray icon for quick reopen/reload/quit without hunting for the window
- Native OS notifications — any `new Notification(...)` the web client raises becomes a real notification centre alert instead of an in-tab banner, with no client-side code changes required
- External links (GitHub export URLs, hosted-app links) open in your actual default browser instead of inside the app

## Running it

**Dev** (point at the Vite dev server; run `npm run dev` at the repo root first so the server + client are up):

```bash
npm run dev:desktop
```

**Against a production build** (serves from the same origin as `npm start`, port 4000):

```bash
npm run build            # builds client/dist
npm start                # starts the server on :4000, in another terminal
npm run start:desktop    # opens the desktop window
```

**Against a deployed instance** (e.g. your EC2 deployment), skip the local server entirely:

```bash
CODEORBIT_URL=https://your-deployment-host npm run start --workspace desktop
```

## Packaging an installer

```bash
npm run build:desktop
```

Produces a `.dmg`/`.AppImage`/etc. under `desktop/release/` via `electron-builder`, using the config in `desktop/package.json`. Note: unsigned macOS builds will show a Gatekeeper warning on other people's machines — code-signing needs an Apple Developer account, which is a separate manual step outside this repo.

## Files

- `main.js` — the Electron main process: window, tray, menu, and the notification bridge.
- `preload.js` — runs in the renderer before the page's own scripts; upgrades `window.Notification` to route through the native bridge.
- `assets/icon.png` — app icon.
