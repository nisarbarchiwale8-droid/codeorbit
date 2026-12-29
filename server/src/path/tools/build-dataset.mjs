// Build the final VTU-2022 dataset files from parsed.json.
// usage: node build-dataset.mjs <parsed.json> <pdfRootDir> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const [parsedPath, pdfRoot, outDir] = process.argv.slice(2);
const FETCHED = '2026-11-06';
const parsed = JSON.parse(fs.readFileSync(parsedPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

const BASE = {
  y1: 'https://vtu.ac.in/pdf/2022syll',
  cse: 'https://vtu.ac.in/pdf/2022_3to8',
  aiml: 'https://vtu.ac.in/pdf/2022_3to8',
  common: 'https://vtu.ac.in/pdf/2022common3to8',
  extra: 'https://vtu.ac.in/pdf/2022_3to8',
};
const DIR = { y1: 'vtu-pdfs-y1', cse: 'vtu-pdfs-cse', aiml: 'vtu-pdfs-aiml', common: 'vtu-pdfs-common', extra: 'vtu-pdfs-extra' };

// Titles that VTU's own PDFs omit in the header table; taken from the official scheme documents.
const TITLE_FROM_SCHEME = {
  BESCK104B: 'Introduction to Electrical Engineering',
  BESCK104C: 'Introduction to Electronics Communication',
  BETCK105E: 'Renewable Energy Sources',
  BIDTK158: 'Innovation and Design Thinking',
  BCHES102: 'Applied Chemistry for CSE Stream',
  BKSKK107: 'Samskrutika Kannada',
  BKBKK107: 'Balake Kannada',
  BESK508: 'Environmental Studies',
  BRMK557: 'Research Methodology and IPR',
  BNSK459: 'National Service Scheme (NSS)',
};
const NON_SYLLABUS_TITLES = {
  BCS586: 'Mini Project', BCS685: 'Major Project Phase-I', BCR786: 'Major Project Phase-II', BCS803: 'Internship (Industry/Research)',
  BAI586: 'Mini Project', BAI685: 'Major Project Phase-I', BAI786: 'Major Project Phase-II', BAI803: 'Internship (Industry/Research)',
  BIKS609: 'Indian Knowledge System', BNSK359: 'National Service Scheme (NSS)', BPEK359: 'Physical Education (Sports and Athletics)', BYOK359: 'Yoga',
  BNSK459: 'National Service Scheme (NSS)', BPEK459: 'Physical Education (Sports and Athletics)', BYOK459: 'Yoga',
  BNSK559: 'National Service Scheme (NSS)', BPEK559: 'Physical Education (Sports and Athletics)', BYOK559: 'Yoga',
  BNSK658: 'National Service Scheme (NSS)', BPEK658: 'Physical Education (Sports and Athletics)', BYOK658: 'Yoga',
  BISL657A: '(6th-semester skill lab, CSE) — syllabus not found in the downloaded documents',
  BAI306D: '(3rd-semester elective, AI&ML) — syllabus not found in the downloaded documents',
};
const KANNADA = new Set(['BKSKK107', 'BKBKK107']);

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }

// ---------- provenance ----------
const sources = [];
for (const g of Object.keys(DIR)) {
  const d = path.join(pdfRoot, DIR[g]);
  if (!fs.existsSync(d)) continue;
  for (const f of fs.readdirSync(d).filter((x) => x.endsWith('.pdf')).sort()) {
    const fp = path.join(d, f);
    sources.push({ group: g, file: f, url: `${BASE[g]}/${f}`, bytes: fs.statSync(fp).size, sha256: sha256(fp), fetched: FETCHED });
  }
}
fs.writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sources, null, 1));

// ---------- course cleanup ----------
function finalize(c, group) {
  const rec = { ...c };
  if (!rec.title || /^&|^\?/.test(rec.title) || TITLE_FROM_SCHEME[rec.code]) {
    if (TITLE_FROM_SCHEME[rec.code]) { rec.title = TITLE_FROM_SCHEME[rec.code]; rec.flags = rec.flags.filter((f) => f !== 'no-title'); rec.titleSource = 'scheme-document'; }
  }
  rec.title = rec.title ? rec.title.replace(/\s+/g, ' ').trim() : null;
  rec.sourceUrl = `${BASE[group]}/${rec.sourceFile}`;
  rec.textQuality = 'ok';
  // A record whose PDF text layer is unusable can be replaced by a hand transcription kept in
  // tools/overrides/<CODE>.json. The record says so (textQuality + flag), so it is never mistaken
  // for machine-extracted text: whoever uses it knows a human still has to proof-read it.
  const overridePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'overrides', `${rec.code}.json`);
  if (fs.existsSync(overridePath)) {
    const { _note, ...fields } = JSON.parse(fs.readFileSync(overridePath, 'utf8'));
    Object.assign(rec, fields);
    rec.textQuality = 'transcribed';
    rec.transcriptionNote = _note;
    rec.flags = rec.flags.filter((f) => !/^text-layer-has-no-spaces/.test(f));
    rec.flags.push('transcribed-from-page-images: proof-read against the official PDF');
  } else if (rec.code === 'BCHES102') {
    rec.textQuality = 'damaged';
    rec.flags.push('text-layer-has-no-spaces: re-extract from page images before use');
  }
  // A VTU course has 4-5 course outcomes. A much longer list means something else (lab programs,
  // assessment text) was read as outcomes — worth a human look, so it is flagged, not hidden.
  if (rec.outcomes && rec.outcomes.length > 6) rec.flags.push(`outcomes-suspicious-count: ${rec.outcomes.length}`);
  if (KANNADA.has(rec.code)) {
    rec.textQuality = 'unreadable';
    rec.flags.push('kannada-font-glyphs-lost: language course, not extracted');
    rec.modules = []; rec.objectives = []; rec.outcomes = []; rec.textbooks = []; rec.references = []; rec.practical = null;
  }
  return rec;
}

// ---------- branch datasets ----------
function branchSemesters(branch) {
  const mine = parsed.result[branch].map((c) => finalize(c, branch));
  const common = parsed.result.common.map((c) => finalize(c, 'common'));
  const extra = parsed.result.extra.map((c) => finalize(c, 'extra'));
  // common-folder / circular courses count only if THIS branch's scheme actually lists the code
  const listed = new Set(Object.values(parsed.schemeBy[branch] || {}).flatMap((v) => v.mentioned));
  const usedByBranch = (c) => listed.has(c.code);
  const all = [...mine, ...extra.filter(usedByBranch), ...common.filter(usedByBranch)];
  const byCode = new Map(all.map((c) => [c.code, c]));
  const keyOf = (code) => code.replace(/^[A-Z]+(?=\d)/, '');   // 358A, 306B …
  // number+letter matching only for lettered electives (358A …); un-lettered codes must match exactly
  const haveKey = new Set(all.filter((c) => /\d{3}[A-Z]$/.test(c.code)).map((c) => `${c.semester}:${keyOf(c.code)}`));

  const schemeSems = parsed.schemeBy[branch] || {};
  const sems = {};
  for (let s = 3; s <= 8; s++) sems[s] = { courses: [], notes: [] };

  // courses that have a syllabus block
  for (const c of all) {
    if (!c.semester || c.semester < 3 || c.semester > 8) continue;
    sems[c.semester].courses.push({
      code: c.code, title: c.title, credits: c.credits, syllabus: true,
      category: (schemeSems[c.semester]?.rows || []).find((r) => r.code === c.code)?.category ?? null,
    });
  }
  // scheme-listed courses without a syllabus block (projects, internships, NSS/PE/Yoga, a few gaps)
  for (const [semStr, v] of Object.entries(schemeSems)) {
    const sem = Number(semStr);
    for (const code of v.mentioned) {
      if (/x$/.test(code) || /^B[A-Z]{2}\d{3}[A-D]$/.test(code) && sem === 8) continue;  // group placeholders / NPTEL slots
      if (byCode.has(code) || (/\d{3}[A-Z]$/.test(code) && haveKey.has(`${sem}:${keyOf(code)}`))) continue;
      sems[sem].courses.push({
        code, title: NON_SYLLABUS_TITLES[code] || null, credits: null, syllabus: false,
        category: (v.rows || []).find((r) => r.code === code)?.category ?? null,
      });
    }
  }
  sems[8].notes.push('Semester 8 in the 2022 scheme is NPTEL-based professional/open electives (BCS801x/BCS802x: "BOS will publish courses based on the availability") plus an internship (BCS803). VTU publishes no syllabus text for it.');

  // elective groups: courses sharing a 3-digit number inside one semester
  for (const s of Object.keys(sems)) {
    const groups = {};
    for (const c of sems[s].courses) {
      const n = c.code.match(/(\d{3})([A-Z]?)$/);
      if (!n || !n[2]) continue;
      (groups[n[1]] ||= []).push(c.code);
    }
    sems[s].electiveGroups = Object.entries(groups).filter(([, a]) => a.length > 1).map(([key, options]) => ({ key, options: options.sort() }));
    const inGroup = new Set(sems[s].electiveGroups.flatMap((g) => g.options));
    for (const c of sems[s].courses) c.elective = inGroup.has(c.code);
    sems[s].courses.sort((a, b) => a.code.localeCompare(b.code));
  }
  return { sems, courses: Object.fromEntries(all.filter((c) => c.semester >= 3).map((c) => [c.code, c])) };
}

const summary = {};
for (const branch of ['cse', 'aiml']) {
  const { sems, courses } = branchSemesters(branch);
  const label = branch === 'cse' ? 'B.E. Computer Science and Engineering' : 'B.E. Artificial Intelligence and Machine Learning';
  fs.writeFileSync(path.join(outDir, `${branch}.json`), JSON.stringify({
    program: label, scheme: 'VTU 2022 scheme (OBE + CBCS), semesters 3–8', fetched: FETCHED, semesters: sems, courses,
  }, null, 1));
  summary[branch] = { sems, courses };
}

// ---------- year 1 ----------
const y1Courses = Object.fromEntries(parsed.result.y1.map((c) => {
  const rec = finalize(c, 'y1');
  const SAME_DOC_KEY = { BPWSK206: 'BPWSK106', BCEDK203: 'BCEDK103' };   // PDF header carries the sem-2 twin code; key by the sem-1 code the file is named after
  const key = SAME_DOC_KEY[c.code] || c.code;
  return [key, { ...rec, code: key }];
}));
// codes in the scheme that share one syllabus document with their semester-1 twin
const DOC_OF = { BCHES202: 'BCHES102', BCEDK203: 'BCEDK103', BPHYS202: 'BPHYS102', BPOPS203: 'BPOPS103' };
const choice = (id, label, rule, options) => ({ id, label, rule, options });
const ESC = (n) => ['A', 'B', 'C', 'D'].map((x) => `BESCK${n}${x}`);
const ETC = (n) => 'ABCDEFGHIJ'.split('').map((x) => (x === 'J' ? '22ETC15J' : `BETCK${n}${x}`));
const PLC = (n) => ['A', 'B', 'C', 'D'].map((x) => `BPLCK${n}${x}`);
const year1 = {
  program: 'VTU 2022 scheme — first year, "CSE Stream" (Computer Science & Engineering and allied branches)',
  source: 'https://vtu.ac.in/pdf/2022syll/csesch.pdf',
  note: 'The scheme applies to "CSE/ISE and allied branches". It does not list branch names; confirm with the college that AI&ML follows this stream.',
  documentOf: DOC_OF,
  groups: {
    physics: {
      label: 'Physics group (Physics in sem 1, Chemistry in sem 2)',
      sem1: { fixed: ['BMATS101', 'BPHYS102', 'BPOPS103'], choices: [
        choice('ESC-I', 'Engineering Science Course-I (choose one)', 'CSE/ISE students may not pick BESCK104E (Introduction to C)', ESC('104')),
        choice('ETC-I|PLC-I', 'Emerging Technology Course-I OR Programming Language Course-I (choose one; the other group is taken in sem 2)', 'ETC in sem 1 ⇒ PLC in sem 2, and vice versa', [...ETC('105'), ...PLC('105')]),
        choice('AEC', 'Communicative English OR Professional Writing Skills in English', 'one of the two now, the other in sem 2', ['BENGK106', 'BPWSK106']),
        choice('HSMC', 'Samskrutika Kannada / Balake Kannada OR Indian Constitution', 'one now, the other in sem 2', ['BKSKK107', 'BKBKK107', 'BICOK107']),
        choice('AEC/SDC', 'Innovation and Design Thinking OR Scientific Foundations of Health', 'one now, the other in sem 2', ['BIDTK158', 'BSFHK158']),
      ] },
      sem2: { fixed: ['BMATS201', 'BCHES202', 'BCEDK203'], choices: [
        choice('ESC-II', 'Engineering Science Course-II (choose one)', 'no repeat of the sem-1 ESC course; not BESCK204E for CSE/ISE', ESC('204')),
        choice('PLC-II|ETC-II', 'the group NOT taken in sem 1', 'PLC in sem 2 if ETC was taken in sem 1, and vice versa', [...PLC('205'), ...ETC('205')]),
        choice('AEC', 'the English course not taken in sem 1', '', ['BENGK206', 'BPWSK206']),
        choice('HSMC', 'the course not taken in sem 1', '', ['BKSKK207', 'BKBKK207', 'BICOK207']),
        choice('AEC/SDC', 'the course not taken in sem 1', '', ['BIDTK258', 'BSFHK258']),
      ] },
    },
    chemistry: {
      label: 'Chemistry group (Chemistry in sem 1, Physics in sem 2)',
      sem1: { fixed: ['BMATS101', 'BCHES102', 'BCEDK103'], choices: [
        choice('ESC-I', 'Engineering Science Course-I (choose one)', 'not BESCK104E for CSE/ISE', ESC('104')),
        choice('ETC-I|PLC-I', 'Emerging Technology Course-I OR Programming Language Course-I (choose one)', 'the other group in sem 2', [...ETC('105'), ...PLC('105')]),
        choice('AEC', 'Professional Writing Skills OR Communicative English', '', ['BPWSK106', 'BENGK106']),
        choice('HSMC', 'Indian Constitution OR Kannada', '', ['BICOK107', 'BKSKK107', 'BKBKK107']),
        choice('AEC/SDC', 'Scientific Foundations of Health OR Innovation and Design Thinking', '', ['BSFHK158', 'BIDTK158']),
      ] },
      sem2: { fixed: ['BMATS201', 'BPHYS202', 'BPOPS203'], choices: [
        choice('ESC-II', 'Engineering Science Course-II (choose one)', '', ESC('204')),
        choice('PLC-II|ETC-II', 'the group NOT taken in sem 1', '', [...PLC('205'), ...ETC('205')]),
        choice('AEC', 'the English course not taken in sem 1', '', ['BENGK206', 'BPWSK206']),
        choice('HSMC', 'the course not taken in sem 1', '', ['BKSKK207', 'BKBKK207', 'BICOK207']),
        choice('AEC/SDC', 'the course not taken in sem 1', '', ['BIDTK258', 'BSFHK258']),
      ] },
    },
  },
  courses: y1Courses,
};
fs.writeFileSync(path.join(outDir, 'year1.json'), JSON.stringify(year1, null, 1));

// ---------- coverage report ----------
const L = [];
const pct = (n, d) => (d ? Math.round((100 * n) / d) + '%' : '–');
L.push('# VTU 2022 scheme — dataset coverage', '');
L.push(`Fetched ${FETCHED} from the official VTU site (https://vtu.ac.in/b-e-scheme-syllabus/). Raw PDFs are NOT stored in the repo; \`sources.json\` lists every source URL, size and SHA-256 so each record can be traced back.`, '');
L.push('Data is parsed automatically from PDF text. "Flags" below mark records that need a human look before they are shown to students.', '');
for (const branch of ['cse', 'aiml']) {
  const { sems, courses } = summary[branch];
  L.push(`## ${branch === 'cse' ? 'CSE' : 'AI&ML'} — semesters 3–8`, '', '| Sem | Courses listed | With syllabus | Fully parsed (5 modules + outcomes) | Needs a look |', '|---|---|---|---|---|');
  for (const s of Object.keys(sems)) {
    const cs = sems[s].courses; const withSyl = cs.filter((c) => c.syllabus);
    const full = withSyl.filter((c) => { const r = courses[c.code]; return r && (r.modules.length === 5 || (r.modules.length === 0 && (r.practical || r.type === 'Practical' || /^B[A-Z]+L/.test(r.code)))) && r.outcomes.length; });
    const look = withSyl.filter((c) => courses[c.code]?.flags.some((f) => f !== 'no-textbooks')).map((c) => c.code);
    L.push(`| ${s} | ${cs.length} | ${withSyl.length} | ${full.length} | ${look.join(', ') || '—'} |`);
  }
  L.push('');
}
L.push('## Year 1 (CSE stream)', '', `Courses with a parsed syllabus: ${Object.keys(y1Courses).length}.`, '');
const flagged = Object.values(y1Courses).filter((c) => c.flags.some((f) => f !== 'no-textbooks'));
for (const c of flagged) L.push(`- \`${c.code}\` ${c.title || '(no title)'} — ${c.flags.filter((f) => f !== 'no-textbooks').join('; ')}`);
L.push('', '## Known gaps (not bugs in the import — the source has nothing, or nothing readable)', '');
L.push('- **Semester 8** (both branches): NPTEL electives + internship. VTU publishes no syllabus text.');
L.push('- **Project / internship / mini-project courses** (BCS586, BCS685, BCR786, BCS803 and AI&ML equivalents): no syllabus content.');
L.push('- **NSS / Physical Education / Yoga / Indian Knowledge System** (non-credit): recorded as listed courses, not parsed.');
L.push('- **Kannada language courses** (BKSKK107, BKBKK107): PDF font loses the Kannada glyphs; not extracted.');
L.push('- **BCHES102 Applied Chemistry**: the PDF text layer has no spaces ("Toenablestudents…"), so this record is a hand transcription of the page images (`tools/overrides/BCHES102.json`, `textQuality: "transcribed"`). It still needs a human proof-read against the official PDF.');
L.push('- **Lab programs** (`labPrograms`) were split out of the course text for integrated courses; a few semester 3-7 records (BCS306A, BCSL305, BCS515D) still carry an unusually long outcome list and are flagged `outcomes-suspicious-count`.');
L.push('- **BESCK104C Introduction to Electronics Communication**: no course-outcomes section in VTU\'s document.');
L.push('- **BAI306D** (AI&ML sem 3 elective) and **BISL657A** (CSE sem 6 skill lab): listed in the scheme, no syllabus found in the downloaded files.');
L.push('- **Code mismatches inside VTU\'s own documents** (scheme vs syllabus): e.g. BCSL358A/BCS358A, BALI358D/BAI358D, BETC105D/BETCK105D, BICOK07/BICOK107, BPWSK206/BPWSK106. Matched by number+letter; original header code kept as `headerCode` where it differs.');
L.push('- Titles missing in VTU\'s header tables were filled from the official scheme documents (`titleSource: "scheme-document"`).');
const shared = Object.keys(summary.cse.courses).filter((c) => summary.aiml.courses[c]);
const differ = shared.filter((c) => JSON.stringify(summary.cse.courses[c].modules.map((m) => m.text)) !== JSON.stringify(summary.aiml.courses[c].modules.map((m) => m.text)));
L.push(`- ${shared.length} course codes appear in both CSE and AI&ML; ${differ.length} of them have different module text in the two branches' PDFs (${differ.join(', ') || 'none'}). Kept per branch, not merged. Not yet checked whether the differences are real syllabus changes or PDF-layout noise.`);
L.push('');
L.push('## Newer schemes exist', '', 'The documents above state: first-year scheme "effective from the academic year 2022-23"; semester 3–8 scheme "effective from the academic year 2023-24" (as printed in the 5th-semester scheme page). The VTU page also hosts folders `UG2024/` (first year) and `2025syll3to8/` (semesters 3–8) that have NOT been downloaded or read. Which scheme a given student follows depends on their admission year — confirm before showing them this path.');
fs.writeFileSync(path.join(outDir, 'COVERAGE.md'), L.join('\n') + '\n');

console.log('written to', outDir);
for (const b of ['cse', 'aiml']) console.log(b, Object.fromEntries(Object.entries(summary[b].sems).map(([s, v]) => [s, v.courses.length])));
