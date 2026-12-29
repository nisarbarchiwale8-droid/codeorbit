// Turns one written lesson into a deck of small cards for the "play" view.
//
// Nothing here calls the AI: the lesson already has sections, examples, key points, worked solutions, practice and a
// quiz, so the deck is built by cutting that text into pieces a student can take in at a glance (about 70 words per
// card) and by giving each kind of piece its own card type. Pure functions, no React, so it can be tested on its own.

import { fixNewlines } from '../../lib/text.js';

const wordCount = (s) => (String(s || '').match(/\S+/g) || []).length;

// Cut text into paragraphs and fenced code blocks, in order. A code block is never cut in half.
export function splitUnits(text) {
  const units = [];
  let para = 0;
  fixNewlines(text).split(/(```[\s\S]*?```)/g).forEach((part, i) => {
    if (i % 2 === 1) { units.push({ code: true, text: part.trim(), para: para++ }); return; }
    part.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).forEach((p) => units.push({ code: false, text: p, para: para++ }));
  });
  return units;
}

// Inline code and inline/display maths. These are lifted out before a paragraph is cut at sentence ends, so a
// "`...`" or "$...$" pair can never be split across two cards, and a full stop inside them is not a sentence end.
const PROTECTED = /(`[^`\n]+`|\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;

function splitSentences(paragraph) {
  const held = [];
  const masked = paragraph.replace(PROTECTED, (m) => { held.push(m); return `\u0000${held.length - 1}\u0000`; });
  const parts = masked.split(/(?<=[.!?])\s+(?=[A-Z"'(\u0000])/).map((s) => s.trim()).filter(Boolean);
  const restore = (s) => s.replace(/\u0000(\d+)\u0000/g, (_, k) => held[Number(k)]);
  return (parts.length ? parts : [masked]).map(restore);
}

// A paragraph that is a bullet list is cut line by line (each line stays a bullet); any other long paragraph is cut
// at sentence ends. `join` says how a piece attaches to the one before it when they land on the same card.
function paragraphPieces(u) {
  const lines = u.text.split('\n').filter((l) => l.trim());
  if (lines.length > 1 && lines.every((l) => /^\s*[-*•]\s+/.test(l))) return lines.map((l) => ({ code: false, text: l, para: u.para, join: '\n' }));
  return splitSentences(u.text).map((s) => ({ code: false, text: s, para: u.para, join: ' ' }));
}

// Cut text into pieces of roughly `max` words, never splitting a code block and keeping a short code block with the
// sentence that introduces it. Returns an array of strings ready for the markup renderer.
export function chunkText(text, max = 70) {
  const units = [];
  for (const u of splitUnits(text)) {
    if (u.code || wordCount(u.text) <= max * 1.4) { units.push(u); continue; }
    units.push(...paragraphPieces(u));
  }

  const chunks = [];
  let cur = null;
  for (const u of units) {
    // Code weighs by its lines (a screenful of code reads slower than the same number of words).
    const weight = u.code ? Math.min(45, u.text.split('\n').length * 3) : wordCount(u.text);
    const limit = u.code ? max * 1.6 : max;
    if (cur && cur.weight + weight > limit) { chunks.push(cur.text); cur = null; }
    if (!cur) { cur = { text: u.text, weight, lastPara: u.para }; continue; }
    cur.text += (u.para === cur.lastPara ? (u.join || ' ') : '\n\n') + u.text;
    cur.weight += weight;
    cur.lastPara = u.para;
  }
  if (cur) chunks.push(cur.text);
  return chunks;
}

// Short separate items (key points, mistakes, summary lines) grouped so no card carries more than ~`max` words.
export function packItems(items, max = 70) {
  const groups = [];
  let cur = [];
  let words = 0;
  for (const item of items) {
    const w = wordCount(item);
    if (cur.length && words + w > max) { groups.push(cur); cur = []; words = 0; }
    cur.push(item);
    words += w;
  }
  if (cur.length) groups.push(cur);
  return groups;
}

// Plain words for the browser's read-aloud voice: no code, no formulas, no markup.
export function plain(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' (a code example is shown on the screen) ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' (a formula is shown on the screen) ')
    .replace(/\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d)/g, ' a formula ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateMinutes(lesson) {
  const words = [lesson.overview, ...lesson.topics.flatMap((t) => [t.explanation, t.example]), ...lesson.workedExamples.flatMap((w) => [w.problem, w.solution])]
    .reduce((n, s) => n + wordCount(s), 0);
  return Math.max(5, Math.round(words / 150) + 3);
}

export function buildCards(lesson, unit) {
  const cards = [];
  const add = (card) => { cards.push({ id: cards.length, ...card }); };

  add({ type: 'intro', title: unit.title, goal: unit.goal, overview: lesson.overview, topics: lesson.topics.map((t) => t.title), minutes: estimateMinutes(lesson) });
  if (lesson.prerequisites.length) add({ type: 'warmup', items: lesson.prerequisites });

  lesson.topics.forEach((t, topic) => {
    const base = { topic, topicTitle: t.title, topics: lesson.topics.length };
    const parts = chunkText(t.explanation);
    parts.forEach((text, k) => add({ type: 'idea', ...base, part: k + 1, parts: parts.length, text }));
    if (t.example) {
      const ex = chunkText(t.example, 90);
      ex.forEach((text, k) => add({ type: 'example', ...base, part: k + 1, parts: ex.length, text }));
    }
    if (t.keyPoints.length) add({ type: 'remember', ...base, points: t.keyPoints });
  });

  lesson.workedExamples.forEach((w, k) => add({ type: 'worked', n: k + 1, total: lesson.workedExamples.length, title: w.title, problem: w.problem, steps: chunkText(w.solution, 45) }));
  packItems(lesson.commonMistakes).forEach((items, k, all) => add({ type: 'trap', part: k + 1, parts: all.length, items }));
  lesson.practice.forEach((p, k) => add({ type: 'practice', n: k + 1, total: lesson.practice.length, problem: p.problem, hint: p.hint, steps: chunkText(p.solution, 45) }));
  if (lesson.summary.length) add({ type: 'recap', points: lesson.summary, quizCount: lesson.quiz.length });

  lesson.quiz.forEach((q, k) => add({ type: 'quiz', q: k, total: lesson.quiz.length, question: q.question, options: q.options }));
  add({ type: 'results' });
  return cards;
}

// What the read-aloud button says for a card.
// The card's own words, without the spoken prefixes ("Question 1.", "Remember.") — what gets translated.
// Code blocks are left out (code is not translated); formulas and line breaks are kept.
function forTranslation(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function translateText(card) {
  const plain = forTranslation;
  switch (card.type) {
    case 'intro': return plain(`${card.title}. ${card.goal || ''} ${card.overview}`);
    case 'warmup': return plain(card.items.join('\n'));
    case 'idea': case 'example': return plain(card.text);
    case 'remember': case 'recap': return plain(card.points.join('\n'));
    case 'worked': return plain(`${card.title || ''}\n${card.problem}`);
    case 'trap': return plain(card.items.join('\n'));
    case 'practice': return plain(card.problem);
    case 'quiz': return plain(`${card.question}\n${card.options.map((o, k) => `${'ABCD'[k]}) ${o}`).join('\n')}`);
    default: return '';
  }
}

export function speakText(card) {
  switch (card.type) {
    case 'intro': return plain(`${card.title}. ${card.goal ? `By the end: ${card.goal}. ` : ''}${card.overview}`);
    case 'warmup': return plain(`Quick warm-up. You should already know: ${card.items.join('. ')}`);
    case 'idea': case 'example': return plain(`${card.topicTitle}. ${card.text}`);
    case 'remember': return plain(`Remember. ${card.points.join('. ')}`);
    case 'worked': return plain(`${card.title || `Example ${card.n}`}. ${card.problem}`);
    case 'trap': return plain(`Mistakes students make. ${card.items.join('. ')}`);
    case 'practice': return plain(`Your turn. ${card.problem}`);
    case 'recap': return plain(`Recap. ${card.points.join('. ')}`);
    case 'quiz': return plain(`Question ${card.q + 1}. ${card.question}. ${card.options.map((o, k) => `Option ${'ABCD'[k]}: ${o}`).join('. ')}`);
    default: return '';
  }
}
