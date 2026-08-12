// npm's tarball packing sometimes strips the executable bit from node-pty's
// prebuilt `spawn-helper` binary (a real failure encountered and fixed while
// building the integrated-terminal feature — node-pty's own JS entry point
// imports fine either way, so terminalConfigured() silently reports "working"
// while every actual spawn fails with a low-level "posix_spawnp failed").
// Windows uses conpty.node instead and has no separate exec helper, so this
// is a no-op there. Safe to run even if node-pty isn't installed at all.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform === 'win32') process.exit(0);

const here = path.dirname(fileURLToPath(import.meta.url));
const candidateRoots = [
  path.resolve(here, '../node_modules/node-pty/prebuilds'),
  path.resolve(here, '../../node_modules/node-pty/prebuilds') // hoisted under npm workspaces
];

for (const root of candidateRoots) {
  if (!fs.existsSync(root)) continue;
  for (const platformDir of fs.readdirSync(root)) {
    const helperPath = path.join(root, platformDir, 'spawn-helper');
    if (fs.existsSync(helperPath)) {
      fs.chmodSync(helperPath, 0o755);
      console.log(`[postinstall] ensured spawn-helper is executable: ${helperPath}`);
    }
  }
}
