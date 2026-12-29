// Plans every first-year module and writes (and quiz-checks) every lesson in those plans, ahead of time, slowly.
//
// A module is taught as a plan of lessons (foundations -> the syllabus -> optional advanced lessons) and each lesson
// is a full chapter. They are cached once for all students, so there is no reason for a student to be the one who
// waits for the AI — or for a burst of first-time opens to hit a rate limit. Run this once after deploying, and again
// whenever LESSON_VERSION is bumped.
//
//   node scripts/pregenerate-path.mjs                          every module that has readable syllabus text
//   node scripts/pregenerate-path.mjs --course BPOPS103
//   node scripts/pregenerate-path.mjs --course BPOPS103 --module 3
//   node scripts/pregenerate-path.mjs --no-advanced            skip the optional advanced lessons
//   node scripts/pregenerate-path.mjs --delay 30               seconds to wait after each new lesson (default 15)
//   node scripts/pregenerate-path.mjs --dry-run                plan the modules only, write no lessons
//
// It can be stopped and started again at any time: lessons that already exist are left alone.
// With the file store (no MONGODB_URI) stop the server first: the file store belongs to one process,
// and two processes writing server/data/db.json would overwrite each other.
//
// Writing a lesson costs one long AI call plus a short checking call. Free-tier providers limit tokens per
// minute and per day, so the whole catalogue needs either a lot of patience or a paid key.
import { createStore } from '../src/store/index.js';
import { allReferencedCodes, documentCode, getCourse } from '../src/path/catalog.js';
import { getOrCreateOutline, getOrCreateUnit, teachingWords } from '../src/path/lessons.js';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const has = (name) => args.includes(`--${name}`);
const only = flag('course', null);
const onlyModule = flag('module', null) ? Number(flag('module')) : null;
const delaySec = Number(flag('delay', 15));
const skipAdvanced = has('no-advanced');
const dryRun = has('dry-run');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const docCodes = [...new Set(allReferencedCodes().map(documentCode).filter(Boolean))]
  .filter((c) => !only || c === only || documentCode(only) === c);

const modules = [];
for (const code of docCodes) {
  for (const m of getCourse(code).modules) {
    if (m.lessonAvailable && (!onlyModule || m.n === onlyModule)) modules.push({ code, n: m.n, title: m.title });
  }
}
console.log(`${modules.length} modules across ${docCodes.length} courses${dryRun ? ' (dry run: plans only)' : ''}\n`);

const store = await createStore();
const unchecked = [];
let planned = 0, written = 0, kept = 0, failed = 0, words = 0;

// Retries a step a few times; a rate limit gets a long wait (limits last about a minute), anything else a short one.
async function attempt(label, step) {
  for (let i = 1; i <= 3; i++) {
    try {
      return await step();
    } catch (err) {
      const wait = err.code === 'rate_limited' ? 65 : 10;
      console.log(`${label}: attempt ${i} failed (${err.code || 'error'}: ${String(err.message).slice(0, 100)}) — ${i < 3 ? `retrying in ${wait}s` : 'giving up'}`);
      if (i < 3) await sleep(wait * 1000);
    }
  }
  failed++;
  return null;
}

for (const [mi, mod] of modules.entries()) {
  const tag = `[module ${mi + 1}/${modules.length}] ${mod.code} module ${mod.n}`;
  const outlined = await attempt(tag, () => getOrCreateOutline(store, mod.code, mod.n));
  if (!outlined) continue;
  if (outlined.created) { planned++; await sleep(delaySec * 1000); }
  const units = outlined.doc.content.units;
  console.log(`${tag} — ${mod.title}: ${units.length} lessons (${outlined.created ? 'planned now' : 'plan already there'})`);
  if (dryRun) { units.forEach((u, i) => console.log(`     ${i + 1}. [${u.level}] ${u.title}`)); continue; }

  for (const [ui, unit] of units.entries()) {
    if (skipAdvanced && unit.level === 'advanced') continue;
    const label = `     lesson ${ui + 1}/${units.length} [${unit.level}] ${unit.title.slice(0, 60)}`;
    const res = await attempt(label, () => getOrCreateUnit(store, mod.code, mod.n, ui + 1));
    if (!res) continue;
    const q = res.doc.quizCheck;
    const w = teachingWords(res.doc.content);
    console.log(`${label}: ${res.created ? 'written' : 'already there'} · ${w} words · ${res.doc.content.quiz.length} questions · quiz ${q?.checked ? `checked (${q.dropped} dropped)` : 'NOT checked yet'}`);
    if (q && q.checked === false) unchecked.push({ code: mod.code, n: mod.n, u: ui + 1 });
    if (res.created) { written++; words += w; await sleep(delaySec * 1000); } else kept++;
  }
}

// A second pass for lessons stored before their quiz could be checked (opening a lesson re-tries the check).
if (unchecked.length) {
  console.log(`\nRe-checking ${unchecked.length} lessons whose quiz was not checked…`);
  await sleep(65_000);
  for (const job of unchecked) {
    try {
      const { doc } = await getOrCreateUnit(store, job.code, job.n, job.u);
      console.log(`${job.code} module ${job.n} lesson ${job.u}: quiz ${doc.quizCheck?.checked ? 'checked' : 'still NOT checked'}`);
    } catch (err) {
      console.log(`${job.code} module ${job.n} lesson ${job.u}: ${err.code || 'error'}`);
    }
    await sleep(delaySec * 1000);
  }
}

console.log(`\nDone: ${planned} modules planned, ${written} lessons written (about ${words.toLocaleString()} words of teaching), ${kept} already there, ${failed} failed.`);
await sleep(1000); // let the file store's delayed write reach the disk
process.exit(failed ? 1 : 0);
