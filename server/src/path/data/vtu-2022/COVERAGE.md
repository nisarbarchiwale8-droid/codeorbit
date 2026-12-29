# VTU 2022 scheme — dataset coverage

Fetched 2026-11-06 from the official VTU site (https://vtu.ac.in/b-e-scheme-syllabus/). Raw PDFs are NOT stored in the repo; `sources.json` lists every source URL, size and SHA-256 so each record can be traced back.

Data is parsed automatically from PDF text. "Flags" below mark records that need a human look before they are shown to students.

## CSE — semesters 3–8

| Sem | Courses listed | With syllabus | Fully parsed (5 modules + outcomes) | Needs a look |
|---|---|---|---|---|
| 3 | 15 | 12 | 12 | BCS306A, BCSL305, BSCK307 |
| 4 | 17 | 15 | 15 | BNSK459 |
| 5 | 14 | 10 | 10 | BCS515D |
| 6 | 20 | 14 | 14 | BAI654D |
| 7 | 11 | 10 | 10 | — |
| 8 | 1 | 0 | 0 | — |

## AI&ML — semesters 3–8

| Sem | Courses listed | With syllabus | Fully parsed (5 modules + outcomes) | Needs a look |
|---|---|---|---|---|
| 3 | 17 | 13 | 13 | BCS306A, BCSL305, BSCK307 |
| 4 | 18 | 16 | 15 | BDSL456A, BNSK459 |
| 5 | 15 | 11 | 11 | — |
| 6 | 20 | 15 | 15 | BAI654D |
| 7 | 11 | 10 | 10 | — |
| 8 | 1 | 0 | 0 | — |

## Year 1 (CSE stream)

Courses with a parsed syllabus: 32.

- `BCHES102` Applied Chemistry for CSE Stream — transcribed-from-page-images: proof-read against the official PDF
- `BESCK104C` Introduction to Electronics Communication — no-outcomes
- `BKBKK107` Balake Kannada — objectives-overrun-truncated; kannada-font-glyphs-lost: language course, not extracted
- `BKSKK107` Samskrutika Kannada — objectives-overrun-truncated; modules=0; kannada-font-glyphs-lost: language course, not extracted
- `BPLCK105A` Introduction to Web Programming — thin-module

## Known gaps (not bugs in the import — the source has nothing, or nothing readable)

- **Semester 8** (both branches): NPTEL electives + internship. VTU publishes no syllabus text.
- **Project / internship / mini-project courses** (BCS586, BCS685, BCR786, BCS803 and AI&ML equivalents): no syllabus content.
- **NSS / Physical Education / Yoga / Indian Knowledge System** (non-credit): recorded as listed courses, not parsed.
- **Kannada language courses** (BKSKK107, BKBKK107): PDF font loses the Kannada glyphs; not extracted.
- **BCHES102 Applied Chemistry**: the PDF text layer has no spaces ("Toenablestudents…"), so this record is a hand transcription of the page images (`tools/overrides/BCHES102.json`, `textQuality: "transcribed"`). It still needs a human proof-read against the official PDF.
- **Lab programs** (`labPrograms`) were split out of the course text for integrated courses; a few semester 3-7 records (BCS306A, BCSL305, BCS515D) still carry an unusually long outcome list and are flagged `outcomes-suspicious-count`.
- **BESCK104C Introduction to Electronics Communication**: no course-outcomes section in VTU's document.
- **BAI306D** (AI&ML sem 3 elective) and **BISL657A** (CSE sem 6 skill lab): listed in the scheme, no syllabus found in the downloaded files.
- **Code mismatches inside VTU's own documents** (scheme vs syllabus): e.g. BCSL358A/BCS358A, BALI358D/BAI358D, BETC105D/BETCK105D, BICOK07/BICOK107, BPWSK206/BPWSK106. Matched by number+letter; original header code kept as `headerCode` where it differs.
- Titles missing in VTU's header tables were filled from the official scheme documents (`titleSource: "scheme-document"`).
- 36 course codes appear in both CSE and AI&ML; 4 of them have different module text in the two branches' PDFs (BCS502, BCS503, BCS515C, BCS515D). Kept per branch, not merged. Not yet checked whether the differences are real syllabus changes or PDF-layout noise.

## Newer schemes exist

The documents above state: first-year scheme "effective from the academic year 2022-23"; semester 3–8 scheme "effective from the academic year 2023-24" (as printed in the 5th-semester scheme page). The VTU page also hosts folders `UG2024/` (first year) and `2025syll3to8/` (semesters 3–8) that have NOT been downloaded or read. Which scheme a given student follows depends on their admission year — confirm before showing them this path.
