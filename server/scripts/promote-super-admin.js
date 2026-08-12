// Bootstraps the very first super admin. Promoting via the API
// (POST /api/admin/users/:id/promote) requires already being a super admin,
// so this one-off script — run manually, once, by whoever operates the
// server — talks to the store directly instead. Run it again later for any
// further account; there's no harm in re-running.
//
//   node server/scripts/promote-super-admin.js you@example.com
import { config } from '../src/config.js';
import { createStore } from '../src/store/index.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/promote-super-admin.js <email>');
  process.exit(1);
}

const store = await createStore();
const user = await store.findUserByEmail(email);
if (!user) {
  console.error(`[promote-super-admin] no user found with email: ${email}`);
  process.exit(1);
}

await store.setPlatformRole(user.id, 'super_admin');

// FileStore debounces disk writes by 300ms and this script exits right after
// — without an explicit flush, process.exit() would race that debounce and
// the write would never reach disk. MongoStore has no such gap (every write
// already hits the database directly), so store.flush is only defined for
// FileStore.
store.flush?.();

console.log(`[promote-super-admin] ${user.email} (${user.id}) is now a super_admin.`);

// File storage loads the whole db.json into memory once at boot and never
// re-reads it — an already-running server holds its own in-memory copy and
// won't see this change until it's restarted. MongoDB has no such gap: every
// request reads fresh from the database, so a running server picks this up
// immediately.
if (!config.mongoUri) {
  console.log('[promote-super-admin] Using file storage — restart the server for this to take effect.');
}
process.exit(0);
