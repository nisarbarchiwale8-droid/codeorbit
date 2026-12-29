import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getYear1Plan, getCourse, getModuleSource, documentCode, validateSelections, selectedCourses, allReferencedCodes, GROUPS
} from '../src/path/catalog.js';
import {
  validateLesson, validateOutline, gradeQuiz, publicLesson, unitKey, outlineKey, moduleSummary, teachingWords, MIN_TEACHING_WORDS, MIN_ACCEPTABLE_WORDS,
  applyQuizCheck, lessonText, repairMath, normalizeMathDelimiters, withRateLimitRetry
} from '../src/path/lessons.js';
import { PRACTICE, practiceFor } from '../src/path/practice.js';
import { AiError } from '../src/services/ai.js';
import { getCurriculum } from '../src/curricula/index.js';

// ---- catalog ----------------------------------------------------------------

test('every course the year-1 plan can show resolves to a syllabus document', () => {
  const unresolved = allReferencedCodes().filter((c) => !documentCode(c));
  assert.deepEqual(unresolved, []);
});

test('both groups give two semesters with fixed courses and the five choices', () => {
  for (const g of GROUPS) {
    const plan = getYear1Plan(g.id);
    assert.equal(plan.semesters.length, 2);
    for (const sem of plan.semesters) {
      assert.equal(sem.fixed.length, 3);
      assert.equal(sem.choices.length, 5);
    }
  }
  assert.equal(getYear1Plan('nope'), null);
});

test('physics group takes Physics in sem 1 and Chemistry in sem 2; chemistry group the reverse', () => {
  const titles = (g, i) => getYear1Plan(g).semesters[i].fixed.map((c) => c.title).join('|');
  assert.match(titles('physics', 0), /Physics/);
  assert.match(titles('physics', 1), /Chemistry/);
  assert.match(titles('chemistry', 0), /Chemistry/);
  assert.match(titles('chemistry', 1), /Physics/);
});

test('a semester-2 code opens the same syllabus as its semester-1 twin', () => {
  assert.equal(documentCode('BCHES202'), 'BCHES102');
  assert.equal(documentCode('BPLCK205B'), 'BPLCK105B');
  assert.equal(documentCode('BENGK206'), 'BENGK106');
  assert.equal(documentCode('NOPE123'), null);
  assert.equal(getCourse('BPLCK205B').title, getCourse('BPLCK105B').title);
});

test('C programming course has 5 outcomes, 12 lab programs and 5 modules with titles', () => {
  const c = getCourse('BPOPS103');
  assert.equal(c.outcomes.length, 5);
  assert.equal(c.labPrograms.length, 12);
  assert.equal(c.modules.length, 5);
  assert.ok(c.modules.every((m) => m.title && m.lessonAvailable));
  assert.ok(c.modules.every((m) => !/^Module \d$/.test(m.title)), 'titles derived from the syllabus text');
});

test('modules with no official text are not offered a lesson', () => {
  const web = getCourse('BPLCK105A');
  assert.ok(web.modules.every((m) => !m.lessonAvailable));
  assert.ok(web.notice);
  assert.equal(getYear1Plan('physics').semesters[0].choices[1].options.find((o) => o.code === 'BPLCK105A').available, false);
});

test('the hand-transcribed Chemistry record is marked as such', () => {
  const c = getCourse('BCHES102');
  assert.equal(c.textQuality, 'transcribed');
  assert.match(c.notice, /transcribed/i);
  assert.equal(c.modules.length, 5);
  assert.match(getModuleSource('BCHES202', 3).syllabus, /Corrosion Chemistry/);
});

function pick(group, overrides = {}) {
  const g = getYear1Plan(group);
  const sel = { sem1: {}, sem2: {} };
  const first = (sem, i) => g.semesters[sem].choices[i];
  // ESC, ETC/PLC, English, Kannada/Constitution, Design/Health — a valid combination
  sel.sem1[first(0, 0).id] = 'BESCK104A'; sel.sem2[first(1, 0).id] = 'BESCK204B';
  sel.sem1[first(0, 1).id] = 'BETCK105H'; sel.sem2[first(1, 1).id] = 'BPLCK205B';
  sel.sem1[first(0, 2).id] = 'BENGK106'; sel.sem2[first(1, 2).id] = 'BPWSK206';
  sel.sem1[first(0, 3).id] = 'BKSKK107'; sel.sem2[first(1, 3).id] = 'BICOK207';
  sel.sem1[first(0, 4).id] = 'BIDTK158'; sel.sem2[first(1, 4).id] = 'BSFHK258';
  for (const [k, v] of Object.entries(overrides)) {
    const [sem, i] = k.split(':');
    sel[sem === '1' ? 'sem1' : 'sem2'][first(sem === '1' ? 0 : 1, Number(i)).id] = v;
  }
  return sel;
}

test('a valid set of electives is accepted for both groups', () => {
  for (const g of GROUPS) {
    const r = validateSelections(g.id, pick(g.id));
    assert.equal(r.ok, true, JSON.stringify(r));
  }
});

test('electives that break the "one now, the other next semester" rules are rejected', () => {
  // ETC both semesters
  assert.equal(validateSelections('physics', pick('physics', { '2:1': 'BETCK205A' })).error, 'pair_rule');
  // same Engineering Science course twice
  assert.equal(validateSelections('physics', pick('physics', { '2:0': 'BESCK204A' })).error, 'repeated_course');
  // English twice
  assert.equal(validateSelections('physics', pick('physics', { '2:2': 'BENGK206' })).error, 'pair_rule');
  // Kannada and Kannada
  assert.equal(validateSelections('physics', pick('physics', { '2:3': 'BKBKK207' })).error, 'pair_rule');
  // Introduction to C is not offered to CSE/ISE at all, so it is simply not a valid option
  assert.equal(validateSelections('physics', pick('physics', { '1:0': 'BESCK104E' })).error, 'missing_choice');
});

test('missing, unknown or malformed selections are rejected', () => {
  assert.equal(validateSelections('nope', {}).error, 'unknown_group');
  assert.equal(validateSelections('physics', null).error, 'invalid_selections');
  const sel = pick('physics');
  const firstId = Object.keys(sel.sem1)[0];
  delete sel.sem1[firstId];
  assert.equal(validateSelections('physics', sel).error, 'missing_choice');
  assert.equal(validateSelections('physics', pick('physics', { '1:2': 'NOT-A-COURSE' })).error, 'missing_choice');
});

test('selectedCourses lists 8 courses per semester for a valid choice set', () => {
  const r = validateSelections('physics', pick('physics'));
  const courses = selectedCourses('physics', r.selections);
  assert.equal(courses.length, 16);
  assert.equal(courses.filter((c) => c.sem === 1).length, 8);
  assert.equal(courses.filter((c) => c.sem === 2).length, 8);
});

// ---- practice mapping -------------------------------------------------------

test('every practice mapping points at a real Learning Mode chapter', () => {
  for (const [code, entry] of Object.entries(PRACTICE)) {
    assert.ok(getCourse(code), `${code} is a year-1 course`);
    const chapterIds = new Set(getCurriculum(entry.language).chapters.map((c) => c.id));
    for (const [n, ids] of Object.entries(entry.modules)) {
      assert.ok(Number(n) >= 1 && Number(n) <= 5);
      for (const id of ids) assert.ok(chapterIds.has(id), `${code} module ${n}: ${entry.language} has no chapter ${id}`);
    }
  }
  assert.equal(practiceFor('BPOPS103', 5), null, 'no graded practice for structures/files yet');
  assert.equal(practiceFor('BPOPS103', 3).chapters.length, 2);
});

// ---- lesson validation and grading -----------------------------------------

const words = (n) => Array.from({ length: n }, (_, i) => `word${i % 17}`).join(' ');

function sampleLesson(over = {}) {
  return {
    overview: 'Pointers hold addresses.',
    prerequisites: ['What a variable is'],
    topics: [
      { title: 'What is a pointer', explanation: 'A pointer stores an address.', example: 'int *p = &x;', keyPoints: ['stores address'] },
      { title: 'Dereferencing', explanation: 'Use * to read the value.', example: '', keyPoints: ['* reads value'] },
      { title: 'Pointer arithmetic', explanation: 'Adding one moves by one element.', example: '', keyPoints: ['steps by element size'] }
    ],
    workedExamples: [
      { title: 'Swap two ints', problem: 'Swap a and b using pointers.', solution: 'Pass their addresses, then use a temporary.' },
      { title: 'Sum an array', problem: 'Add up an array with a pointer.', solution: 'Walk the pointer along the array.' }
    ],
    commonMistakes: ['Using a pointer before giving it an address.', 'Forgetting that an array name decays to a pointer.'],
    practice: [
      { problem: 'What does *p mean?', hint: 'Think of an address.', solution: 'The value stored at the address in p.' },
      { problem: 'What is p + 1?', hint: 'Element size.', solution: 'The address of the next element.' },
      { problem: 'Why initialise a pointer?', hint: 'Garbage.', solution: 'An uninitialised pointer points anywhere.' }
    ],
    summary: ['A pointer holds an address.', 'Dereference with *.'],
    quiz: [0, 1, 2, 3, 0].map((a, i) => ({
      question: `Question ${i}?`, options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`], answerIndex: a, topic: i % 3, why: `Because ${i}.`
    })),
    ...over
  };
}

// the same lesson, with enough teaching text to count as a lesson rather than a summary
const fullLesson = () => sampleLesson({ topics: sampleLesson().topics.map((t) => ({ ...t, explanation: `${t.explanation} ${words(450)}` })) });
const SHORT_OK = { enforceLength: false };

test('a well-formed lesson passes validation and keeps the right answer after shuffling', () => {
  const lesson = validateLesson(sampleLesson(), 'key1', SHORT_OK);
  assert.equal(lesson.topics.length, 3);
  assert.equal(lesson.workedExamples.length, 2);
  assert.equal(lesson.practice.length, 3);
  assert.equal(lesson.quiz.length, 5);
  lesson.quiz.forEach((q, i) => {
    const original = [0, 1, 2, 3, 0][i];
    assert.equal(q.options[q.answerIndex], `${'abcd'[original]}${i}`, 'the correct option text survives the shuffle');
  });
});

test('validation accepts JSON wrapped in code fences and rejects incomplete lessons', () => {
  const fenced = '```json\n' + JSON.stringify(sampleLesson()) + '\n```';
  assert.equal(validateLesson(fenced, 'k', SHORT_OK).quiz.length, 5);
  assert.throws(() => validateLesson('not json at all', 'k', SHORT_OK), { code: 'bad_lesson' });
  assert.throws(() => validateLesson(sampleLesson({ topics: sampleLesson().topics.slice(0, 2) }), 'k', SHORT_OK), { code: 'bad_lesson' }, 'fewer than 3 teaching sections');
  assert.throws(() => validateLesson(sampleLesson({ workedExamples: [] }), 'k', SHORT_OK), { code: 'bad_lesson' });
  assert.throws(() => validateLesson(sampleLesson({ practice: [] }), 'k', SHORT_OK), { code: 'bad_lesson' });
  assert.throws(() => validateLesson(sampleLesson({ summary: [] }), 'k', SHORT_OK), { code: 'bad_lesson' });
  assert.throws(() => validateLesson(sampleLesson({ quiz: [] }), 'k', SHORT_OK), { code: 'bad_lesson' });
  const dupOptions = sampleLesson();
  dupOptions.quiz = dupOptions.quiz.map((q) => ({ ...q, options: ['x', 'x', 'y', 'z'] }));
  assert.throws(() => validateLesson(dupOptions, 'k', SHORT_OK), { code: 'bad_lesson' });
  const badAnswer = sampleLesson();
  badAnswer.quiz = badAnswer.quiz.map((q) => ({ ...q, answerIndex: 9 }));
  assert.throws(() => validateLesson(badAnswer, 'k', SHORT_OK), { code: 'bad_lesson' });
});

test('a summary is not a lesson: too little teaching text is rejected, enough is accepted', () => {
  assert.ok(teachingWords(validateLesson(sampleLesson(), 'k', SHORT_OK)) < MIN_TEACHING_WORDS);
  assert.throws(() => validateLesson(sampleLesson(), 'k'), { code: 'too_short' });
  const long = validateLesson(fullLesson(), 'k');
  assert.ok(teachingWords(long) >= MIN_TEACHING_WORDS);
  // a reviewer may trim a lesson, so the length rule is switched off for their edits
  assert.doesNotThrow(() => validateLesson(sampleLesson(), 'k', { shuffle: false, enforceLength: false }));
});

test('the student-facing lesson has the practice but never the quiz answers or explanations', () => {
  const doc = { status: 'ai-draft', generatedAt: 1, provider: 'x', content: validateLesson(sampleLesson(), 'k', SHORT_OK) };
  const pub = publicLesson(doc);
  assert.equal(pub.practice.length, 3);
  assert.equal(pub.workedExamples.length, 2);
  assert.ok(pub.practice[0].solution, 'practice solutions are shown on request: this practice is not graded');
  assert.ok(!/answerIndex|Because \d/.test(JSON.stringify(pub.quiz)), 'no answer key or explanation in the quiz');
  assert.ok(!/answerIndex/.test(JSON.stringify(pub)));
});

test('grading: pass at 70%, reveal on pass, hide the right option on a failed attempt', () => {
  const doc = { content: validateLesson(sampleLesson(), 'k', SHORT_OK) };
  const correct = doc.content.quiz.map((q) => q.answerIndex);

  const perfect = gradeQuiz(doc, correct);
  assert.equal(perfect.score, 5);
  assert.equal(perfect.passed, true);
  assert.ok(perfect.results.every((r) => r.why && Number.isInteger(r.answerIndex)));

  const four = gradeQuiz(doc, correct.map((a, i) => (i === 0 ? (a + 1) % 4 : a)));
  assert.equal(four.score, 4);
  assert.equal(four.passed, true); // 80% >= 70%

  const three = gradeQuiz(doc, correct.map((a, i) => (i < 2 ? (a + 1) % 4 : a)));
  assert.equal(three.score, 3);
  assert.equal(three.passed, false); // 60% < 70%
  const wrong = three.results.filter((r) => !r.correct);
  assert.equal(wrong.length, 2);
  assert.ok(wrong.every((r) => r.answerIndex === undefined && r.why === null && r.revisit));
});

test('grading rejects the wrong number of answers and treats junk answers as wrong', () => {
  const doc = { content: validateLesson(sampleLesson(), 'k', SHORT_OK) };
  assert.equal(gradeQuiz(doc, [0, 1]), null);
  assert.equal(gradeQuiz(doc, 'x'), null);
  const junk = gradeQuiz(doc, [null, 'a', 99, -1, undefined]);
  assert.equal(junk.score, 0);
  assert.equal(junk.passed, false);
});

// ---- the plan for a module ---------------------------------------------------

const outlineRaw = (units) => ({ units });
const U = (title, level = 'core', covers = ['an item']) => ({ title, level, covers, goal: `Be able to ${title.toLowerCase()}.` });

test('cache keys carry the lesson version and tell plans from lessons', () => {
  assert.match(unitKey('BPOPS103', 2, 3), /^BPOPS103:m2:u3:v\d+$/);
  assert.match(outlineKey('BPOPS103', 2), /^BPOPS103:m2:outline:v\d+$/);
  assert.notEqual(unitKey('BPOPS103', 2, 3), outlineKey('BPOPS103', 2));
});

test('a lesson plan needs several lessons including at least one for the syllabus itself', () => {
  const ok = validateOutline(outlineRaw([U('Number systems', 'foundation', []), U('Variables'), U('Operators'), U('Typecasting'), U('Tricky cases', 'advanced', [])]));
  assert.equal(ok.units.length, 5);
  assert.deepEqual(ok.units.map((u) => u.level), ['foundation', 'core', 'core', 'core', 'advanced']);

  assert.throws(() => validateOutline(outlineRaw([U('One'), U('Two')])), { code: 'bad_outline' }, 'too short to cover a module');
  assert.throws(() => validateOutline(outlineRaw([U('A', 'foundation'), U('B', 'foundation'), U('C', 'advanced'), U('D', 'advanced')])), { code: 'bad_outline' }, 'nothing teaches the syllabus');
  assert.throws(() => validateOutline('not json'), { code: 'bad_lesson' });

  const odd = validateOutline(outlineRaw([{ title: 'X', level: 'expert' }, U('Y'), U('Z'), U('W')]));
  assert.equal(odd.units[0].level, 'core', 'an unknown level becomes core');
  assert.equal(validateOutline('```json\n' + JSON.stringify(outlineRaw([U('a'), U('b'), U('c'), U('d')])) + '\n```').units.length, 4);
});

test('a module is passed when every foundation and core lesson is passed; advanced ones are optional', () => {
  const outline = { content: validateOutline(outlineRaw([U('Basics', 'foundation', []), U('Core one'), U('Core two'), U('Stretch', 'advanced', [])])) };
  const passed = (...us) => Object.fromEntries(us.map((u) => [u, { quizPassed: true }]));

  assert.equal(moduleSummary(null, {}), null, 'no plan yet');
  const none = moduleSummary(outline, {});
  assert.deepEqual([none.unitsTotal, none.requiredTotal, none.requiredPassed, none.passed], [4, 3, 0, false]);
  assert.equal(moduleSummary(outline, passed(1, 2)).passed, false);
  assert.equal(moduleSummary(outline, passed(1, 2, 3)).passed, true, 'the advanced lesson is not needed');
  assert.equal(moduleSummary(outline, passed(2, 3, 4)).passed, false, 'the foundation lesson is needed');
  assert.equal(moduleSummary(outline, { 1: { quizPassed: false }, 2: { quizPassed: true }, 3: { quizPassed: true } }).passed, false);
});

// ---- checking the quiz with a second opinion ---------------------------------

test('quiz check keeps only questions with exactly one acceptable option, and it is the key', () => {
  const content = validateLesson(sampleLesson(), 'k', SHORT_OK);
  const key = content.quiz.map((q) => q.answerIndex);
  const verdicts = [
    { correct: [key[0]] },                       // exactly the key -> kept
    { correct: [(key[1] + 1) % 4] },             // checker disagrees with the key -> dropped
    { correct: [key[2], (key[2] + 1) % 4] },     // two acceptable options (unfair) -> dropped
    { correct: [] },                             // none acceptable -> dropped
    { correct: [key[4]] }                        // kept
  ];
  const out = applyQuizCheck(content, '```json\n' + JSON.stringify(verdicts) + '\n```');
  assert.equal(out.checked, true);
  assert.equal(out.dropped, 3);
  assert.deepEqual(out.content.quiz.map((q) => q.question), [0, 4].map((i) => content.quiz[i].question));
});

test('an unusable quiz check leaves the quiz untouched and says it was not checked', () => {
  const content = validateLesson(sampleLesson(), 'k', SHORT_OK);
  for (const reply of ['not json', '[]', '[{"answer":0}]', '']) {
    const out = applyQuizCheck(content, reply);
    assert.equal(out.checked, false);
    assert.equal(out.content.quiz.length, content.quiz.length);
  }
  assert.match(lessonText(content), /What is a pointer/);
  assert.match(lessonText(content), /Swap two ints/, 'the checker also sees the worked examples');
});

// ---- maths survives the trip through JSON -----------------------------------

// A raw model reply (JSON text) with only the fields under test filled in; everything else is valid filler.
const rawLesson = ({ overview = 'Overview.', explanation = 'Teaching.', keyPoint = 'point', question0 = 'Q1?' } = {}) => String.raw`{
  "overview": "${overview}",
  "prerequisites": [],
  "topics": [
    {"title": "One", "explanation": "${explanation}", "example": "", "keyPoints": ["${keyPoint}"]},
    {"title": "Two", "explanation": "Second.", "example": "", "keyPoints": []},
    {"title": "Three", "explanation": "Third.", "example": "", "keyPoints": []}
  ],
  "workedExamples": [{"title": "a", "problem": "p", "solution": "s"}, {"title": "b", "problem": "p", "solution": "s"}],
  "commonMistakes": ["m1", "m2"],
  "practice": [{"problem": "p", "hint": "h", "solution": "s"}, {"problem": "p", "hint": "h", "solution": "s"}, {"problem": "p", "hint": "h", "solution": "s"}],
  "summary": ["s1", "s2"],
  "quiz": [
    {"question": "${question0}", "options": ["$2x$", "$x$", "$x^2$", "$0$"], "answerIndex": 0, "topic": 0, "why": "Power rule."},
    {"question": "Q2?", "options": ["a", "b", "c", "d"], "answerIndex": 1, "topic": 0, "why": "w"},
    {"question": "Q3?", "options": ["a", "b", "c", "d"], "answerIndex": 2, "topic": 1, "why": "w"}
  ]}`;

test('correctly escaped LaTeX passes through untouched', () => {
  const raw = String.raw`{"t":"Rate $\\frac{dy}{dx}$ and $\\theta$"}`;
  assert.equal(repairMath(JSON.parse(raw).t), String.raw`Rate $\frac{dy}{dx}$ and $\theta$`);
});

test('LaTeX written with single backslashes is repaired, not silently corrupted', () => {
  // \f \t \n \b are JSON escapes, so a reply that forgot to double them parses into control characters
  const raw = String.raw`{"t":"Rate $\frac{dy}{dx}$, angle $\theta$, gradient $\nabla f$, $\beta$ and $\rho$"}`;
  const parsed = JSON.parse(raw).t;
  assert.notEqual(parsed, String.raw`Rate $\frac{dy}{dx}$, angle $\theta$, gradient $\nabla f$, $\beta$ and $\rho$`, 'JSON really did corrupt it');
  assert.equal(repairMath(parsed), String.raw`Rate $\frac{dy}{dx}$, angle $\theta$, gradient $\nabla f$, $\beta$ and $\rho$`);
});

test('repair leaves code blocks and ordinary prose alone', () => {
  const code = 'Run:\n```c\n\tint x = 1;\n```\nand $\theta$';
  assert.ok(repairMath(code).includes('\tint x = 1;'), 'tab inside the code fence is kept');
  const prose = 'It costs $5\nand more $6 in total.';
  assert.equal(repairMath(prose), prose, 'stray dollar signs do not turn line breaks into \\n');
  assert.equal(repairMath('no maths here\n\tat all'), 'no maths here\n\tat all');
});

test('a lesson whose LaTeX has bad or single backslashes still validates, with the formulas intact', () => {
  // \alpha and \sqrt are not JSON escapes at all (would fail to parse); \frac and \theta parse into control characters
  const raw = rawLesson({
    overview: String.raw`Uses $\alpha$ and $\sqrt{2}$.`,
    explanation: String.raw`Slope is $\frac{dy}{dx}$ at angle $\theta$.`,
    keyPoint: String.raw`$\nabla f$ points uphill`,
    question0: String.raw`What is $\frac{d}{dx}x^2$?`
  });
  const lesson = validateLesson(raw, 'seed', SHORT_OK);
  assert.equal(lesson.overview, String.raw`Uses $\alpha$ and $\sqrt{2}$.`);
  assert.equal(lesson.topics[0].explanation, String.raw`Slope is $\frac{dy}{dx}$ at angle $\theta$.`);
  assert.equal(lesson.topics[0].keyPoints[0], String.raw`$\nabla f$ points uphill`);
  assert.equal(lesson.quiz[0].question, String.raw`What is $\frac{d}{dx}x^2$?`);
});

test('correctly doubled backslashes before non-escape letters survive parsing (\\alpha, \\sqrt, \\partial)', () => {
  const lesson = sampleLesson({
    overview: String.raw`Uses $\alpha$, $\sqrt{2}$ and $\frac{\partial f}{\partial x}$.`,
    topics: sampleLesson().topics.map((t, i) => (i === 0 ? { ...t, explanation: String.raw`Angle $\theta$ and sum $\sum_{i=1}^{n} i$.`, keyPoints: [String.raw`$\nabla f$ points uphill`] } : t)),
    quiz: [0, 1, 2].map((i) => ({ question: String.raw`Q${i}: $\int x\,dx$?`, options: ['a', 'b', 'c', 'd'], answerIndex: i, topic: 0, why: 'w' }))
  });
  // JSON.stringify produces the correctly escaped form a well-behaved model would send
  const out = validateLesson(JSON.stringify(lesson, null, 2), 'seed', SHORT_OK);
  assert.equal(out.overview, lesson.overview);
  assert.equal(out.topics[0].explanation, lesson.topics[0].explanation);
  assert.equal(out.topics[0].keyPoints[0], lesson.topics[0].keyPoints[0]);
  assert.equal(out.quiz[1].question, lesson.quiz[1].question);
});

test('backslash-bracket maths delimiters are stored in the dollar form and code is left alone', () => {
  assert.equal(normalizeMathDelimiters(String.raw`Rate \(x^2\) and \[y = mx + c\] here`), 'Rate $x^2$ and $$y = mx + c$$ here');
  const code = 'text \\(a\\)\n```c\nregex = "\\(x\\)";\n```';
  assert.ok(normalizeMathDelimiters(code).includes('regex = "\\(x\\)";'), 'inside a code fence nothing changes');
  assert.equal(normalizeMathDelimiters('no maths at all'), 'no maths at all');
});

// ---- waiting out a rate limit --------------------------------------------------

test('a rate-limited AI call is retried after a wait; other errors and a persistent limit are not hidden', async () => {
  let calls = 0;
  const flaky = async () => { calls++; if (calls < 3) throw new AiError('rate_limited', 'slow down'); return 'ok'; };
  assert.equal(await withRateLimitRetry(flaky, [1, 1]), 'ok');
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(() => withRateLimitRetry(async () => { calls++; throw new AiError('rate_limited', 'still limited'); }, [1, 1]), { code: 'rate_limited' });
  assert.equal(calls, 3, 'tried once, then once per wait');

  calls = 0;
  await assert.rejects(() => withRateLimitRetry(async () => { calls++; throw new AiError('not_configured', 'no key'); }, [1, 1]), { code: 'not_configured' });
  assert.equal(calls, 1, 'a missing key is not retried');
  await assert.rejects(() => withRateLimitRetry(async () => { throw new Error('bug'); }, [1]), /bug/);
});

test('a worked-example title that repeats its own number is cleaned up', () => {
  const lesson = validateLesson(sampleLesson({
    workedExamples: [
      { title: 'Example 1: Storing an integer', problem: 'p', solution: 's' },
      { title: 'Worked Example 2 - Reading a float', problem: 'p', solution: 's' },
      { title: 'Swapping two values', problem: 'p', solution: 's' }
    ]
  }), 'k', { enforceLength: false });
  assert.deepEqual(lesson.workedExamples.map((w) => w.title), ['Storing an integer', 'Reading a float', 'Swapping two values']);
});

test('a too-short lesson is rejected with its word count and the draft, so the best one can be kept', () => {
  let caught;
  try { validateLesson(sampleLesson(), 'k'); } catch (e) { caught = e; }
  assert.equal(caught.code, 'too_short');
  assert.ok(caught.words > 0 && caught.words < MIN_TEACHING_WORDS);
  assert.equal(caught.content.topics.length, 3, 'the whole validated draft is attached');
  assert.ok(MIN_ACCEPTABLE_WORDS < MIN_TEACHING_WORDS);
});
