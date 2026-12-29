import { getCurriculum } from '../curricula/index.js';
import { getModuleSource } from './catalog.js';

// Which Learning Mode chapters give graded coding practice for which module of
// a first-year programming course. Learning Mode's curricula cover the basics
// (variables, decisions, loops, functions, arrays) in each language — not every
// module of every VTU course — so a module that has no entry here honestly
// shows "no graded practice yet" instead of pretending.
export const PRACTICE = {
  // Principles of Programming using C. Modules 4 (strings, pointers) and 5 (structures, files) have no graded tasks yet.
  BPOPS103: { language: 'c', modules: { 1: ['variables'], 2: ['conditionals', 'loops'], 3: ['functions', 'arrays'] } },
  // Introduction to Python Programming
  BPLCK105B: { language: 'python', modules: { 1: ['variables', 'conditionals', 'loops', 'functions'], 2: ['arrays'] } },
  // Basics of Java Programming
  BPLCK105C: { language: 'java', modules: { 1: ['variables', 'arrays'], 2: ['conditionals', 'loops'] } },
  // Introduction to C++ Programming
  BPLCK105D: { language: 'cpp', modules: { 1: ['variables'], 2: ['functions'] } }
};

// Semester 3–8 courses taught in a language Learning Mode covers. Their modules are matched to Learning Mode
// chapters by what the official module text actually covers (the patterns below), so a module only links to
// practice on a topic it teaches.
export const AUTO_PRACTICE = {
  BCS304: 'c', BCSL305: 'c', // Data Structures (C)
  BCS306A: 'java', BCS306B: 'cpp', // OOP with Java / C++
  BDS306B: 'python', // Python for Data Science
  BCS403: 'sql', // DBMS
  BAI358D: 'php' // PHP Programming
};
const CHAPTER_TOPICS = {
  variables: /data types?|variables|operators|constants|primitive types/i,
  conditionals: /if[- ]else|\bif statement|switch|decision[- ]making|conditional|selection statements?/i,
  loops: /\bloops?\b|iteration|looping|while loop|for loop|do[- ]while/i,
  functions: /\bfunctions?\b|\bmethods?\b|recursion/i,
  arrays: /\barrays?\b|\bstrings?\b/i,
  select: /\bselect\b|\bqueries\b|\bquery\b|\bSQL\b/i,
  where: /\bwhere\b|\bpredicates?\b/i,
  sorting: /order by|sorting/i,
  aggregates: /aggregate|group by|having/i,
  joins: /\bjoins?\b/i
};

function autoChapters(docCode, n) {
  const language = AUTO_PRACTICE[docCode];
  const text = getModuleSource(docCode, n)?.syllabus || '';
  if (!language || !text) return null;
  const curriculum = getCurriculum(language);
  const ids = (curriculum?.chapters || []).map((c) => c.id).filter((id) => CHAPTER_TOPICS[id]?.test(text));
  return ids.length ? { language, modules: { [n]: ids } } : null;
}

const LANGUAGE_LABEL = { c: 'C', python: 'Python', java: 'Java', cpp: 'C++', sql: 'SQL', php: 'PHP' };
export const languageLabel = (language) => LANGUAGE_LABEL[language] || language;

export function practiceFor(docCode, n) {
  const entry = PRACTICE[docCode] || autoChapters(docCode, Number(n));
  const chapterIds = entry?.modules?.[n];
  if (!entry || !chapterIds) return null;
  const curriculum = getCurriculum(entry.language);
  const chapters = chapterIds
    .map((id) => curriculum?.chapters.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => ({ id: c.id, title: c.title, tasks: c.tasks.length }));
  return chapters.length ? { language: entry.language, languageLabel: languageLabel(entry.language), chapters } : null;
}

export function practiceLanguage(docCode) {
  return PRACTICE[docCode]?.language || AUTO_PRACTICE[docCode] || null;
}
