// Sets a new password on an existing account, directly in the store — for local
// development when a password has been forgotten. The password is typed at a
// hidden prompt so it never ends up in the command line or shell history.
//
//   node server/scripts/set-password.js you@example.com
//
// With file storage, stop the server first (a running server holds its own
// in-memory copy of db.json and would overwrite the change), then start it again.
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { createStore } from '../src/store/index.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: node server/scripts/set-password.js <email>');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => {
      if (!muted) rl.output.write(s);
      else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
      else rl.output.write('*'.repeat(s.length));
    };
    rl.question(question, (answer) => { rl.close(); resolve(answer); });
    muted = true;
  });
}

const store = await createStore();
const user = await store.findUserByEmail(email);
if (!user) {
  console.error(`[set-password] no user found with email: ${email}`);
  process.exit(1);
}

const password = await askHidden('New password (at least 8 characters): ');
if (password.length < 8) {
  console.error('[set-password] Too short — the app requires at least 8 characters. Nothing changed.');
  process.exit(1);
}
const again = await askHidden('Type it again: ');
if (again !== password) {
  console.error('[set-password] The two entries did not match. Nothing changed.');
  process.exit(1);
}

await store.updatePassword(user.id, await bcrypt.hash(password, 12));
// FileStore debounces disk writes; flush so the change reaches db.json before exit.
store.flush?.();

console.log(`[set-password] Password updated for ${user.email} (role: ${user.platformRole || 'user'}).`);
if (!config.mongoUri) console.log('[set-password] File storage: start the server again so it loads the change.');
process.exit(0);
