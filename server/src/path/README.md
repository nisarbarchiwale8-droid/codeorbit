# VTU syllabus data (2022 scheme)

`data/vtu-2022/` holds the official VTU syllabus for **CSE** and **AI&ML** (2022 scheme, OBE + CBCS),
parsed from the PDFs published at https://vtu.ac.in/b-e-scheme-syllabus/.

| File | Contents |
|---|---|
| `year1.json` | First-year "CSE stream": Physics/Chemistry groups, fixed + choice courses, 32 parsed course syllabi |
| `cse.json`, `aiml.json` | Semesters 3–8: course list per semester, elective groups, full course records (modules, outcomes, lab programs, textbooks) |
| `sources.json` | Every source PDF: URL, size, SHA-256, fetch date |
| `COVERAGE.md` | What is complete, what is flagged, known gaps. **Read before using the data.** |

The raw PDFs are not committed. To regenerate:

```bash
# 1. download the PDFs listed in sources.json into one folder per group (y1, cse, aiml, common, extra)
# 2. extract text:   pdftotext -layout <file>.pdf txt/<group>-<name>.txt
# 3. node tools/parse-vtu.mjs txt out
# 4. node tools/build-dataset.mjs out/parsed.json <folder-with-pdf-groups> data/vtu-2022
```

`tools/overrides/<CODE>.json` holds hand transcriptions for the few PDFs whose text layer is unusable (currently BCHES102). The builder applies them and marks the record `textQuality: "transcribed"`.

The parser is heuristic (PDF text, not a structured source). Records carry `flags`; do not show a
flagged record to students without a human check.

---

# Study Path (first year)

A student picks their group (Physics/Chemistry) and electives, then studies each course module by module. A module is
taught as a **course of its own**: a plan of lessons from foundations up to advanced extensions, and every lesson is a
full chapter — explanation built from the basics, worked examples, common mistakes, practice problems with solutions,
a summary, a quiz graded on the server, and a place to ask doubts. Programming courses also link into graded coding
practice (Learning Mode). Built for the 2022 and 2023 admission batches (2022 scheme).

| File | Role |
|---|---|
| `catalog.js` | Reads `data/vtu-2022/year1.json`. The plan per group, course records, module titles, and the elective rules ("one now, the other next semester"). Invents nothing. |
| `lessons.js` | Plans and lessons: cache keys, validating what the model returns (including the minimum-length rule), the quiz check, grading, module progress, what a student may see. |
| `practice.js` | Which Learning Mode chapters give practice for which module (C, Python, Java, C++ only). Modules with no entry show "no graded practice yet". |
| `../routes/path.js` | REST routes under `/api/path` (students) and `/api/path/review` (super admins). |
| `../../scripts/pregenerate-path.mjs` | Plans every module and writes every lesson ahead of time, slowly. |

## How a module is taught

1. **The plan.** The first time anyone opens a module, the AI reads the official module text and plans 5–12 lessons
   (`runPathOutline`): `foundation` lessons teach background the syllabus assumes (assuming only class-12 knowledge),
   `core` lessons teach every item of the official text in a sensible order, and 1–3 `advanced` lessons go beyond the
   syllabus (harder problems, applications, GATE/placement-style questions). Advanced lessons are optional.
2. **A lesson.** Opening a lesson writes it in full (`runPathUnit`): 5–8 teaching sections, 3–5 worked examples,
   mistakes students make, 5–8 practice problems with hints and solutions, a summary and a 6-question quiz.
   A lesson with fewer than `MIN_TEACHING_WORDS` words of teaching is rejected and written again — a summary is not a lesson.
   Up to 3 attempts; after a too-short one the next prompt says how short it was and asks for more depth. If every attempt is short
   but at least `MIN_ACCEPTABLE_WORDS`, the longest draft is kept and flagged `short` (a slightly short lesson beats an error).
   Lessons are written **once** and cached; opening one afterwards costs no AI call. AI is used again only for the quiz check
   (once per lesson), a student's doubts, Learning Mode hints, and when a lesson is regenerated or `LESSON_VERSION` is bumped.
   A module with no readable official text is refused: nothing is invented.
3. **The quiz check.** A **second, independent call** answers the quiz blind and lists every option it finds acceptable.
   A question is kept only if that list is exactly the answer key (`applyQuizCheck`). Fewer than 4 surviving questions →
   the lesson is written again. If the check could not run (provider down or rate-limited) the lesson is stored with
   `quizCheck.checked: false` and the check is retried the next time the lesson is opened.
4. Plans and lessons are cached for all students under `courseCode:mN:outline:vVERSION` / `courseCode:mN:uK:vVERSION`.
   **Bump `LESSON_VERSION` whenever a prompt or the lesson shape changes.**
5. A lesson is **passed** when its quiz is passed (70%). A module is **passed** when every foundation and core lesson is passed.
   The quiz answers never leave the server; a failed attempt does not reveal the right options.

LaTeX maths is rendered with KaTeX. Because lessons arrive as JSON, `repairMath` restores `\frac`, `\theta`, `\nabla`
that JSON escaping would otherwise silently turn into control characters.

## Lessons are drafts until a person reviews them

AI-written lessons contained real mistakes when read carefully — wrong worked examples (a result off by 10x, 1 L of water
as 55.5 mmol), invented figures, and a quiz answer that contradicted its own lesson — and some of these passed the AI quiz
check. Maths, Physics and Chemistry need the most care; programming lessons can additionally be checked by compiling their
programs (a manual check of C module 1 compiled all 20 standalone programs). Students see "not yet reviewed by a teacher"
until a platform super admin opens **Study Path → Review lessons** (`/path/review`), compares the lesson with the official
syllabus text, corrects it and marks it reviewed. Students then see "Reviewed by …". Student reports ("Report a mistake")
are listed there first.

## Running it

```bash
# plan every module and write every lesson ahead of time (stop the server first when using the file store)
node server/scripts/pregenerate-path.mjs
node server/scripts/pregenerate-path.mjs --course BPOPS103 --module 3
node server/scripts/pregenerate-path.mjs --dry-run          # plans only, no lessons
```

It can be stopped and restarted: lessons that exist are left alone. Each lesson is one long AI call plus a short checking
call, so writing the whole first year (about 75 modules, several hundred lessons) needs either a lot of patience on a
free-tier provider or a paid key. Measured limits on the free keys used in development: Groq `gpt-oss-120b` allows 200,000 tokens per day
(about 25 lessons including their quiz checks) and Gemini's free tier allowed only 20 requests per day. Tests: `npm test --workspace server`
(`test/path.test.js` for the logic, `test/pathRoutes.test.js` for real HTTP against the routes, including the permissions).

## Known gaps

- Lessons are about 1,200–1,800 words of teaching each (plus examples, practice and a quiz); a module is 5–8 lessons.
  That is the length of a textbook chapter's text, not a full lecture course with videos or lab hardware.
- Courses whose official PDF has no readable module text (Introduction to Web Programming, parts of a few electives) show "no lessons yet".
- Kannada language courses cannot be read from VTU's PDFs.
- Graded practice exists only for the basics of C, Python, Java and C++ (variables, decisions, loops, functions, arrays);
  modules on pointers, structures, files, classes etc. have none yet.
- A 4-option quiz can be brute-forced across retries; it is a learning check, not an exam.
- Years 2–4 (semesters 3–7) are in the dataset but have no screens yet.

## Using a different AI (including a local model)

The app picks AI providers from `server/.env` (see `providerChain()` in `services/ai.js`). Any OpenAI-compatible server can be used
through the "local" slot: set `LOCAL_AI_BASE_URL` to the **full** chat-completions URL (for Ollama,
`http://127.0.0.1:11434/v1/chat/completions`), `LOCAL_AI_MODEL`, and `LOCAL_AI_API_KEY` if the service needs one. A slow model also needs
`LESSON_TIMEOUT_MS` raised (default 90000), and Ollama needs a larger context (`OLLAMA_CONTEXT_LENGTH=12288`) or it silently cuts the prompt.

Measured on an M4 MacBook Air with 16 GB (2026-11-08): Llama 3.1 8B ran at about 17 tokens/second and **failed 3 of 3 lesson attempts** —
about 3 minutes each, replies of roughly 1,250 words (a 120B cloud model wrote about 2,300), and invalid JSON (unescaped quotes inside the
C code samples). Models of 4–8B are not good enough for full-depth lessons, and the larger NVIDIA Nemotron models (Super 120B, Ultra 550B,
even Nano at ~25 GB) do not fit in 16 GB. A local model also cannot serve the live site. A hosted model of 100B or more is the realistic choice.
