// One-time setup for a MongoDB Atlas database (the Render deployment's storage),
// run from your own computer:
//
//   node server/scripts/atlas-setup.js                      copy cached lessons only
//   node server/scripts/atlas-setup.js you@example.com      ...and make that account super admin
//
// It asks for the Atlas connection string at a hidden prompt, so the string never
// lands in the command line, shell history or any file. Then it:
//   1. copies the Study Path lessons already written on this computer
//      (server/data/db.json) into Atlas, so the live site doesn't have to ask the
//      AI to write them again (lessons already in Atlas are left alone);
//   2. if an email is given, promotes that account to super admin. Register that
//      account on the live site first; this only changes its role.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const email = process.argv[2] || '';

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => {
      if (!muted) rl.output.write(s);
      else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
      else rl.output.write('*');
    };
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
    muted = true;
  });
}

const uri = await askHidden('Paste the MongoDB Atlas connection string (hidden): ');
if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
  console.error('[atlas-setup] That does not look like a MongoDB connection string (it should start with mongodb+srv://). Nothing changed.');
  process.exit(1);
}
// Set before the app's config module is first imported, so it picks this up.
process.env.MONGODB_URI = uri;
const { MongoStore } = await import('../src/store/mongoStore.js');
const store = new MongoStore(uri);
try {
  await store.init();
} catch (err) {
  console.error(`[atlas-setup] Could not connect: ${err.message}`);
  console.error('[atlas-setup] Check the password in the string, and that Atlas → Network Access allows 0.0.0.0/0.');
  process.exit(1);
}

const dbFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/db.json');
if (fs.existsSync(dbFile)) {
  const lessons = JSON.parse(fs.readFileSync(dbFile, 'utf8')).pathLessons || {};
  let copied = 0;
  let skipped = 0;
  for (const [key, doc] of Object.entries(lessons)) {
    if (await store.getPathLesson(key)) { skipped += 1; continue; }
    await store.putPathLesson(key, doc);
    copied += 1;
  }
  console.log(`[atlas-setup] Study Path lessons: ${copied} copied, ${skipped} already in Atlas.`);
} else {
  console.log('[atlas-setup] No local server/data/db.json — no lessons to copy.');
}

if (email) {
  const user = await store.findUserByEmail(email);
  if (!user) {
    console.error(`[atlas-setup] No account with email ${email} in Atlas yet. Register it on the live site first, then run this again.`);
    process.exit(1);
  }
  await store.setPlatformRole(user.id, 'super_admin');
  console.log(`[atlas-setup] ${user.email} is now a super admin.`);
}
process.exit(0);
