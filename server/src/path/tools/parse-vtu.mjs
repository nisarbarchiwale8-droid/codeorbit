// Parse extracted VTU syllabus text (pdftotext -layout) into structured JSON.
// usage: node parse-vtu.mjs <txtDir> <outDir>
// Input files are named  <group>-<pdfname>.txt  (group = y1 | cse | aiml).
import fs from 'node:fs';
import path from 'node:path';

const [txtDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const CODE_RE = /\bB[A-Z]{2,5}\d{3}[A-Za-z]?\b/g;

// ---------- text cleanup ----------
const NOISE = [
  /^\s*\d{1,2}[.\-/]\d{1,2}[.\-/]\d{2,4}\b.*$/,      // dates like 14.09.2023   1
  /^\s*Annexure[- ]?I+\b.*$/i,
  /^\s*JBOS\b.*$/i,
  /^\s*\d{1,3}\s*$/,                                  // lone page numbers
  /^\s*Page\s+\d+\b.*$/i,
  /^\s*(?:MKV-)?TEMPLATE\s+for\b.*$/i,                // "Template for Practical Course … Annexure-V"
  /^\s*IPCC\s*\(\d{2}\.\d{2}\.\d{4}\)\s*$/i,
  /^\s*@#[@#]*[\s\d]*$/,                              // "@# 16032024", "@#@10012025 1"
];
// document stamps glued onto the end/start of a real sentence ("… jointly. @# 16032024 2")
const STAMP = /@#[@#]*\s*\d{0,8}(?:\s+\d{1,2}\b)?/g;
const MODULE_TAIL = /^(.*\S)\s{3,}((?:MODULE|Module)\s*[-–:]?\s*[1-5](?!\d)\s*(?:\(.*\))?\s*)$/;
function cleanLines(lines) {
  const out = [];
  for (const raw of lines) {
    const l = raw.replace(/\f/g, '').replace(/[\uE000-\uF8FF]/g, '').replace(STAMP, ' ').replace(/\s+Annexure-?[IVX]+\s*$/i, '').replace(/\s+$/, '');
    if (NOISE.some((re) => re.test(l))) continue;
    const t = l.match(MODULE_TAIL);
    if (t) { out.push(t[1]); out.push(t[2]); } else out.push(l);
  }
  return out;
}
const squash = (s) => s.replace(/\s+/g, ' ').trim();
function joinParagraph(lines) {
  // join wrapped lines; keep hard breaks before bullets / numbered items
  const out = [];
  for (const raw of lines) {
    const l = raw.trim();
    if (!l) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    out.push(l);
  }
  return out.join('\n').replace(/\n{2,}/g, '\n\n').trim();
}

// ---------- course block splitting ----------
const CODE_LINE = /^\s*(?:\|\s*)?Course\s*Code:?\s+([A-Z0-9][A-Za-z0-9\-/]*)/;

function findCourseStarts(lines) {
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(CODE_LINE);
    if (!m) continue;
    // Skip "Course Code" mentions inside prose (they are followed by a lot of text)
    if (!/^[A-Z0-9]/.test(m[1]) || !/\d/.test(m[1])) continue;
    starts.push({ codeLine: i, rawCode: m[1] });
  }
  return starts;
}

function semesterFromCode(code) {
  const d = code.match(/\d/);
  return d ? Number(d[0]) : null;
}

function parseTitle(lines, codeLine) {
  // 3–8 format: "<Title>   Semester   3" on one of the lines above Course Code
  for (let k = codeLine - 1; k >= Math.max(0, codeLine - 4); k--) {
    const m = lines[k].match(/^\s*(?:\|\s*)?(.*?)\s{2,}Semester(?:\s+\S+)?\s*$/i);
    if (m) {
      let t = squash(m[1]).replace(/^B[A-Z]{2,5}\d{3}[A-Za-z]?\s*[–-]\s*/, '');
      if (t) return t;
    }
  }
  for (let k = codeLine - 1; k >= Math.max(0, codeLine - 4); k--) {
    if (/^\s*SEMESTER\s*[–-]?\s*[IVX0-9]+\s*$/i.test(lines[k])) {
      for (let j = k - 1; j >= Math.max(0, k - 4); j--) {
        const t = squash(lines[j]);
        if (t && /[A-Za-z]{3}/.test(t) && !/^(IPCC|All\s|Template|Annexure)/i.test(t)) return t;
      }
    }
  }
  // year-1 format: "Course Title:   <title>" (+ wrapped continuation line)
  for (let k = codeLine; k >= Math.max(0, codeLine - 6); k--) {
    const m = lines[k].match(/Course\s*Title:?\s*(.*)$/i);
    if (m) {
      let t = m[1].trim();
      const nxt = lines[k + 1] || '';
      if (/^\s{10,}\S/.test(nxt) && !/Course\s*Code/i.test(nxt) && nxt.trim().length < 60) t += ' ' + nxt.trim();
      t = squash(t.replace(/\s{3,}\S.*$/, (x) => x));   // keep first column only
      t = t.split(/\s{3,}/)[0];
      if (t) return t;
    }
  }
  return null;
}

function num(re, text) {
  const m = text.match(re);
  return m ? Number(m[1]) : null;
}

function parseHeader(lines, codeLine) {
  const zone = lines.slice(Math.max(0, codeLine - 4), codeLine + 16).join('\n');
  const ltps = zone.match(/(?:Hours\s*\/?\s*Week[^\n]*?|\(L\s*:\s*T\s*:\s*P(?:\s*:\s*S)?\s*\)\s*)(\d)\s*:\s*(\d)\s*:\s*(\d)(?:\s*:\s*(\d))?/i)
    || zone.match(/\b(\d)\s*:\s*(\d)\s*:\s*(\d)(?:\s*:\s*(\d))?\b/);
  const credits = num(/Credits?\s*[:–-]?\s*0?(\d{1,2})\b/i, zone);
  return {
    cie: num(/CIE\s*Marks\s*:?\s*(\d+)/i, zone),
    see: num(/SEE\s*Marks\s*:?\s*(\d+|-+)/i, zone),
    totalMarks: num(/Total\s*Marks\s*:?\s*(\d+)/i, zone),
    credits,
    ltps: ltps ? { L: +ltps[1], T: +ltps[2], P: +ltps[3], S: ltps[4] != null ? +ltps[4] : 0 } : null,
    examHours: (zone.match(/Exam\s*Hours\s*:?\s*([\d+ ]+)/i) || [])[1]?.trim() || null,
    type: (zone.match(/\b(Integrated|Theory|Practical)\b/i) || [])[1] || null,
  };
}

const MODULE_HEAD = /^\s*(?:MODULE|Module|Unit|UNIT)\s*[-–:]?\s*([1-5])(?!\d)\s*[-–:.]?\s*(.*)$/;
const OUTCOME_HEAD = /^\s*(?:Course|Laboratory)\s*(?:Learning\s*)?Outcomes?\s*(?:\(\s*Course\s*Skill\s*Set\s*\))?\s*[:：]?\s*(?:The\s+students?\s+(?:should|will|shall)\s+be\s+able\s+to\s*[:：]?)?\s*$/i;
const OBJ_HEAD = /^\s*Course\s*(?:Learning\s*)?Objectives?\s*(?:[:：(]|$)/i;
const TLP_HEAD = /^\s*Teaching[- ]?Learning\s*Process/i;
const ASSESS_HEAD = /^\s*Assessment\s*Details|^\s*Continuous\s*Internal\s*Evaluation|^\s*Semester[- ]End\s*Exam/i;
const RESOURCES_HEAD = /^\s*Suggested\s*Learning\s*Resources|^\s*Text\s*Books?\b|^\s*Textbooks?\b|^\s*Reference\s*Books?\b/i;
const PRACTICAL_HEAD = /^\s*(Programming\s*(?:Assignments?|Exercises?)\s*:?\s*$|Programs?\s*List|Descriptions?\s*\(if any\)|PRACTICAL\s*COMPONENT|Practical\s*Component|Laboratory\s*(Component|Experiments|Programs)|List\s*of\s*(Experiments|Programs)|Sl\.?\s*No\.?\s+(Experiments|Programs))/i;

const SEE_NOTE = /\s*Note\s*[:：]?\s*SEE\s+marks[\s\S]*$/i;

// A numbered list ("1 Simulate a calculator", "4. Write a C program ...") where the numbers must
// run 1,2,3,... in order. The ordering rule matters: a program that prints a number pattern has
// lines like "1 2 1" that would otherwise be mistaken for the start of item 1.
function splitNumbered(lines) {
  const items = [];
  let expect = 1;
  for (const l of lines) {
    const s = l.trim();
    if (!s) continue;
    const m = s.match(/^(\d{1,2})\s*[.)]?\s+(\S.*)$/);
    if (m && Number(m[1]) === expect) { items.push(m[2]); expect++; }
    else if (items.length) items[items.length - 1] += ' ' + s;
  }
  const out = [];
  for (const it of items) {
    let rest = it;
    for (;;) {
      const next = out.length + 1;
      const m = rest.match(new RegExp(`\\s${next + 1}\\s*[.)]\\s*(?=[A-Z])`));
      if (!m) break;
      out.push(rest.slice(0, m.index));
      rest = rest.slice(m.index + m[0].length);
    }
    out.push(rest);
  }
  return out.map(squash).filter(Boolean);
}

function sliceBy(lines, startIdx, stopRes) {
  const out = [];
  for (let i = startIdx; i < lines.length; i++) {
    if (i > startIdx && stopRes.some((re) => re.test(lines[i]))) break;
    out.push(lines[i]);
  }
  return out;
}

function parseBlock(allLines, from, to, start) {
  const lines = cleanLines(allLines.slice(from, to));
  // recompute code line within the cleaned block
  const codeLine = lines.findIndex((l) => CODE_LINE.test(l));
  const rawCode = start.rawCode;
  const parts = rawCode.split('/');
  let code = parts[0].replace(/[-–].*$/, '');
  const CODE_FIX = { BETC105D: 'BETCK105D', BICOK07: 'BICOK107', '22KSK17': 'BKSKK107', BKBKK107: 'BKBKK107' };
  const headerCode = code;
  if (CODE_FIX[code]) code = CODE_FIX[code];
  const course = {
    code,
    headerCode: headerCode !== code ? headerCode : undefined,
    altCodes: parts.slice(1),
    title: parseTitle(lines, codeLine),
    semester: semesterFromCode(code),
    ...parseHeader(lines, codeLine),
    objectives: [],
    modules: [],
    outcomes: [],
    practical: null,
    textbooks: [],
    references: [],
    flags: [],
  };

  // objectives
  const oi = lines.findIndex((l, i) => i >= codeLine && OBJ_HEAD.test(l));
  if (oi >= 0) {
    const seg = sliceBy(lines, oi, [TLP_HEAD, MODULE_HEAD, OUTCOME_HEAD, ASSESS_HEAD, PRACTICAL_HEAD, /^\s*(Pedagogy|Teaching)/i, /^\s*(Sl\.?\s*No|Exp\.?\s*No|Program\s*No|Experiment\s*No|S\.?\s*No)\b/i, /^\s*(PART|Part)\s*[-–]?\s*[AB]\b/, /^\s*PRACTICAL/i, /^\s*Laboratory\b/i, /^\s*Programs?\s+to\s+be/i]);
    const text = joinParagraph(seg.slice(1)).split('\n').map((s) => s.replace(/^[\s●•\-\d.]+(?:CLO\s*\d+\.?\s*)?/, '').trim()).filter(Boolean);
    const merged = [];
    for (const t of text) {
      if (/^[a-z]/.test(t) && merged.length) merged[merged.length - 1] += ' ' + t; else merged.push(t);
    }
    course.objectives = merged.slice(0, 12);
    if (merged.length > 12) course.flags.push('objectives-overrun-truncated');
    // objective text that sits on the heading line itself
    const inline = lines[oi].replace(OBJ_HEAD, '').replace(/^[:\s]+/, '').trim();
    if (inline && inline.length > 15) course.objectives.unshift(inline);
  }

  // modules
  const heads = [];
  for (let i = codeLine; i < lines.length; i++) {
    const m = lines[i].match(MODULE_HEAD);
    if (m) heads.push({ i, n: Number(m[1]), rest: m[2] });
  }
  // keep the first heading seen per module number (later duplicates are lab/self-study refs)
  const seen = new Set();
  const uniq = heads.filter((h) => (seen.has(h.n) ? false : (seen.add(h.n), true)));
  for (let k = 0; k < uniq.length; k++) {
    const h = uniq[k];
    const stopAt = [OUTCOME_HEAD, ASSESS_HEAD, RESOURCES_HEAD, PRACTICAL_HEAD, MODULE_HEAD];
    const seg = sliceBy(lines, h.i, stopAt);
    const HOURS_RE = /\(?\s*(?:No\.?\s*of\s*Hours\s*:?\s*\d+|\d+\s*(?:Hours?|hrs?)(?:\s*of\s*Pedagogy)?)\s*\)?/gi;
    let title = squash(h.rest.replace(HOURS_RE, '')).replace(/^[\s:\-–.]+|[\s:\-–.]+$/g, '').trim();
    const body = seg.slice(1);
    const bodyText = joinParagraph(body);
    const hours = num(/(?:No\.?\s*of\s*Hours\s*:?\s*|\(?\s*)(\d{1,2})\s*(?:Hours?|hrs?)?\b/i, (h.rest.match(/(?:No\.?\s*of\s*Hours\s*:?\s*\d+|\d+\s*(?:Hours?|hrs?)(?:\s*of\s*Pedagogy)?)/i) || [''])[0]) ?? num(/\(\s*(\d{1,2})\s*Hours?\s*\)/i, bodyText);
    const rbt = (bodyText.match(/RBT\s*Levels?\s*:?\s*([^\n)]+)/i) || [])[1]?.trim() || null;
    const pedagogy = (bodyText.match(/^\s*Pedagogy\s+(.+)$/im) || [])[1]?.trim() || null;
    const topics = bodyText
      .replace(/\(\s*\d+\s*Hours?\s*\)/gi, '')
      .replace(/^\s*\(?RBT\s*Levels?.*$/gim, '')
      .replace(/^\s*Pedagogy\s+.*$/gim, '')
      .replace(/^\s*Hours\)\s*$/gim, '')
      .trim();
    course.modules.push({ n: h.n, title: title || null, hours, rbt, pedagogy, text: topics });
  }
  course.modules.sort((a, b) => a.n - b.n);

  // outcomes
  const ci = lines.findIndex((l, i) => i > codeLine && OUTCOME_HEAD.test(l) && !/^\s*Course\s*outcomes?\s+(?:are|will)/i.test(l));
  if (ci >= 0) {
    const seg = sliceBy(lines, ci, [ASSESS_HEAD, RESOURCES_HEAD, PRACTICAL_HEAD, MODULE_HEAD, /^\s*Marks\s*Distribution/i, /^\s*Suggested/i]);
    const text = joinParagraph(seg.slice(1));
    const items = [];
    for (const l of text.split('\n')) {
      const s = l.trim();
      if (!s) continue;
      const m = s.match(/^(?:CO\s*)?(\d+)(?:\s*[.):]\s*|\s{1,})(\S.*)$/i);
      const b = s.match(/^[●•▪\-–]\s*(.+)$/);
      if (m) items.push(m[2]);
      else if (b) items.push(b[1]);
      else if (items.length && !/^(At the end|On successful|After|Upon)/i.test(s)) items[items.length - 1] += ' ' + s;
    }
    course.outcomes = items
      .flatMap((it) => it.split(/\s+(?=CO\s*\d+\s*[.:)]?\s+\S)/i))
      .map((it) => it.replace(/^CO\s*\d+\s*[.:)]?\s*/i, ''))
      .map(squash).filter(Boolean);
  }

  // practical component / lab programs
  const pi = lines.findIndex((l, i) => i > codeLine && PRACTICAL_HEAD.test(l));
  if (pi >= 0) {
    const seg = sliceBy(lines, pi, [ASSESS_HEAD, RESOURCES_HEAD, OUTCOME_HEAD, /^\s*Suggested/i]);
    // The lab list is followed (on the same page) by the exam rubric — "Note: SEE
    // marks for the practical course is 50 Marks ..." — which is assessment text,
    // not a program, so it is cut off here.
    const cut = (t) => t.replace(SEE_NOTE, '').trim();
    const text = cut(joinParagraph(seg));
    if (text.length > 40) {
      course.practical = text;
      const programs = splitNumbered(seg.slice(1).map((l) => l).join('\n').replace(SEE_NOTE, '').split('\n'));
      if (programs.length >= 2) course.labPrograms = programs;
    }
  } else if (!course.modules.length) {
    // lab-only courses: programs listed between the teaching-learning block and the outcomes
    const ti = lines.findIndex((l, i) => i > codeLine && TLP_HEAD.test(l));
    if (ti >= 0) {
      const seg = sliceBy(lines, ti, [OUTCOME_HEAD, ASSESS_HEAD, RESOURCES_HEAD]);
      const text = joinParagraph(seg);
      if (text.length > 80) course.practical = text;
    }
  }

  // textbooks / references
  let ri = lines.findIndex((l, i) => i > codeLine && /^\s*Suggested\s*Learning\s*Resources/i.test(l));
  if (ri < 0) ri = lines.findIndex((l, i) => i > codeLine && /^\s*Text\s*Books?\s*[:：]?\s*$/i.test(l));
  if (ri >= 0) {
    const seg = lines.slice(ri);
    const refIdx = seg.findIndex((l, i) => i > 0 && /^\s*Reference\s*Books?\b/i.test(l));
    const webIdx = seg.findIndex((l, i) => i > 0 && /^\s*(Web\s*links|Activity\s*Based|Virtual|Weblinks|e-?Resources|Video)/i.test(l));
    const tbEnd = [refIdx, webIdx].filter((x) => x > 0).sort((a, b) => a - b)[0] ?? seg.length;
    const items = (ls) => {
      const out = [];
      for (const l of ls) {
        const s = l.trim();
        if (!s) continue;
        if (/^(Suggested\s*Learning|Text\s*Books?|Textbooks?|Reference\s*Books?|Books?)\s*:?\s*$/i.test(s)) continue;
        const m = s.match(/^(\d+)[.)]\s*(.*)$/);
        if (m) out.push(m[2]); else if (out.length) out[out.length - 1] += ' ' + s;
      }
      return out.map(squash).filter((x) => x.length > 8);
    };
    course.textbooks = items(seg.slice(0, tbEnd));
    if (refIdx > 0) course.references = items(seg.slice(refIdx, webIdx > refIdx ? webIdx : seg.length));
  }

  return course;
}

// ---------- scheme parsing (which course sits in which semester) ----------
function parseScheme(text) {
  const lines = text.split('\n');
  const sems = {};
  let cur = null;
  const ROMAN = { III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
  for (const l of lines) {
    const hm = l.match(/^\s*(VIII|VII|VI|IV|V|III)\s+SEMESTER\b/i) || l.match(/^\s*SEMESTER\s*[-:]?\s*(VIII|VII|VI|IV|V|III)\b/i);
    if (hm) { cur = ROMAN[hm[1].toUpperCase()]; sems[cur] ||= { rows: [], mentioned: new Set() }; continue; }
    if (!cur) continue;
    const row = l.match(/^\s*\d{1,2}\s+([A-Z]{2,6}(?:-[IVX]+)?)\s+(B[A-Z]{2,5}\d{3}[A-Za-z]?)\b/);
    if (row) sems[cur].rows.push({ category: row[1], code: row[2] });
    for (const c of l.match(CODE_RE) || []) sems[cur].mentioned.add(c);
  }
  return sems;
}

// ---------- main ----------
const files = fs.readdirSync(txtDir).filter((f) => f.endsWith('.txt')).sort();
const result = { y1: [], cse: [], aiml: [], common: [], extra: [] };
const schemeBy = {};
const damaged = [];

for (const f of files) {
  const [group] = f.split('-');
  const name = f.slice(group.length + 1).replace(/\.txt$/, '');
  const text = fs.readFileSync(path.join(txtDir, f), 'utf8');
  if (/sch$|csesch$/i.test(name)) {
    if (group !== 'y1') schemeBy[group] = parseScheme(text);
    continue;
  }
  const all = text.split('\n');
  const starts = findCourseStarts(all);
  for (let s = 0; s < starts.length; s++) {
    const from = Math.max(0, starts[s].codeLine - 5);
    const to = s + 1 < starts.length ? Math.max(starts[s + 1].codeLine - 5, starts[s].codeLine + 1) : all.length;
    const course = parseBlock(all, from, to, starts[s]);
    course.sourceFile = name + '.pdf';
    result[group].push(course);
  }
}

// flags
for (const g of Object.keys(result)) {
  for (const c of result[g]) {
    const theory = c.type !== 'Practical' && !/^B[A-Z]+L/.test(c.code);
    if (!c.title) c.flags.push('no-title');
    if (c.credits == null) c.flags.push('no-credits');
    if (theory && c.modules.length < 5) c.flags.push(`modules=${c.modules.length}`);
    if (!c.outcomes.length) c.flags.push('no-outcomes');
    if (!c.objectives.length) c.flags.push('no-objectives');
    if (!c.textbooks.length) c.flags.push('no-textbooks');
    if (c.modules.some((m) => m.text.length < 40)) c.flags.push('thin-module');
  }
}

fs.writeFileSync(path.join(outDir, 'parsed.json'), JSON.stringify({ result, schemeBy: Object.fromEntries(Object.entries(schemeBy).map(([g, s]) => [g, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { rows: v.rows, mentioned: [...v.mentioned] }]))])) }, null, 1));
console.log('parsed:', Object.fromEntries(Object.entries(result).map(([g, a]) => [g, a.length])));
