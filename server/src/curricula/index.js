import { javascriptCurriculum } from './javascript.js';
import { pythonCurriculum } from './python.js';
import { javaCurriculum } from './java.js';
import { cCurriculum } from './c.js';
import { cppCurriculum } from './cpp.js';
import { csharpCurriculum } from './csharp.js';
import { goCurriculum } from './go.js';
import { rustCurriculum } from './rust.js';
import { phpCurriculum } from './php.js';
import { rubyCurriculum } from './ruby.js';
import { sqlCurriculum } from './sql.js';

// Adding a new language's curriculum is just adding one more file like
// javascript.js and registering it here — the rest of Learning Mode (grading,
// progress tracking, the tutor AI, the teacher toggle) is language-agnostic.
// SQL has its own chapter structure (SELECT / WHERE / sorting / aggregates /
// joins) rather than the procedural one the others share, and its test cases
// carry a hidden `prefix` fixture — see sql.js.
const CURRICULA = {
  javascript: javascriptCurriculum,
  python: pythonCurriculum,
  java: javaCurriculum,
  c: cCurriculum,
  cpp: cppCurriculum,
  csharp: csharpCurriculum,
  go: goCurriculum,
  rust: rustCurriculum,
  php: phpCurriculum,
  ruby: rubyCurriculum,
  sql: sqlCurriculum
};

export function listAvailableLanguages() {
  return Object.keys(CURRICULA);
}

export function getCurriculum(language) {
  return CURRICULA[language] || null;
}

export function getChapter(language, chapterId) {
  const curriculum = getCurriculum(language);
  return curriculum?.chapters.find((c) => c.id === chapterId) || null;
}

export function getTask(language, chapterId, taskId) {
  const chapter = getChapter(language, chapterId);
  return chapter?.tasks.find((t) => t.id === taskId) || null;
}

// The first chapter/task a student with no progress yet should see.
export function firstChapterAndTask(language) {
  const curriculum = getCurriculum(language);
  const chapter = curriculum?.chapters[0];
  const task = chapter?.tasks[0];
  return chapter && task ? { chapterId: chapter.id, taskId: task.id } : null;
}

// Where a student should be pointed next: the first task, in syllabus order,
// they haven't passed yet — or null if they've passed every one. Deliberately
// NOT "the task after the one just finished": that version sent a student's
// progress pointer backward whenever they revisited and re-passed an earlier
// task, and skipped ahead past tasks they'd cleared out of order.
export function firstUnpassedTask(language, passedTaskIds) {
  const curriculum = getCurriculum(language);
  if (!curriculum) return null;
  for (const chapter of curriculum.chapters) {
    for (const task of chapter.tasks) {
      if (!passedTaskIds.includes(task.id)) return { chapterId: chapter.id, taskId: task.id };
    }
  }
  return null;
}

// The first chapter is always open; every later one opens only once the one
// right before it is mastered. Centralised here because every Learning Mode
// handler that touches a chapter (view, submit, hint, explain) has to enforce
// the same rule — enforcing it only on "view" meant a raw socket call could
// still submit and master a locked chapter out of order.
export function isChapterUnlocked(language, chapterId, masteredChapters) {
  const curriculum = getCurriculum(language);
  if (!curriculum) return false;
  const idx = curriculum.chapters.findIndex((c) => c.id === chapterId);
  if (idx === -1) return false;
  return idx === 0 || (masteredChapters || []).includes(curriculum.chapters[idx - 1].id);
}

// A chapter is mastered once every one of its tasks has passed grading.
export function isChapterComplete(language, chapterId, passedTaskIds) {
  const chapter = getChapter(language, chapterId);
  if (!chapter) return false;
  return chapter.tasks.every((t) => passedTaskIds.includes(t.id));
}
