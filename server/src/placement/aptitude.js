import crypto from 'node:crypto';

// Aptitude topics that campus placement tests commonly cover. Question sets are written by the AI once per
// topic, then a second, blind AI pass answers them; only questions where it agrees with the key are kept
// (the same check lesson quizzes use). They are still labelled as unreviewed AI questions.

export const APTITUDE = [
  { group: 'Quantitative', topics: [
    ['percentages', 'Percentages', 'Percentage change, percentage of a quantity, successive percentage changes.'],
    ['profit-loss', 'Profit & loss', 'Cost price, selling price, profit and loss percentage, discounts and marked price.'],
    ['ratio', 'Ratio & proportion', 'Ratios, proportions, dividing amounts in a ratio, mixtures.'],
    ['averages', 'Averages', 'Mean of a set, change in average when items are added or removed, weighted averages.'],
    ['time-work', 'Time & work', 'Work done by people or pipes together, efficiency, days to finish a job.'],
    ['speed', 'Time, speed & distance', 'Average speed, relative speed, trains crossing objects, boats and streams.'],
    ['interest', 'Simple & compound interest', 'Simple interest, compound interest yearly and half-yearly, difference between them.'],
    ['perm-comb', 'Permutations & combinations', 'Arrangements and selections, with and without repetition, simple counting.'],
    ['probability', 'Probability', 'Coins, dice, cards and balls in a bag; simple and combined events.'],
    ['numbers', 'Number system', 'Divisibility, HCF and LCM, remainders, unit digits.']
  ] },
  { group: 'Logical reasoning', topics: [
    ['series', 'Number series', 'Find the next or missing number in a series.'],
    ['coding', 'Coding–decoding', 'Letter and number codes: find the rule and apply it.'],
    ['blood-relations', 'Blood relations', 'Work out how two people are related from statements.'],
    ['directions', 'Directions', 'Distance and direction after a sequence of turns and walks.'],
    ['syllogisms', 'Syllogisms', 'Which conclusions follow from given statements.'],
    ['seating', 'Seating arrangement', 'Linear and circular arrangements from clues.']
  ] },
  { group: 'Verbal ability', topics: [
    ['synonyms', 'Synonyms & antonyms', 'Choose the word closest or opposite in meaning.'],
    ['sentence-correction', 'Sentence correction', 'Find or fix the grammatical error in a sentence.'],
    ['fill-blanks', 'Fill in the blanks', 'Choose the word or phrase that best completes a sentence.'],
    ['para-jumbles', 'Para jumbles', 'Put jumbled sentences into a logical order.']
  ] }
];

export const APTITUDE_TOPICS = new Map(APTITUDE.flatMap((g) => g.topics.map(([id, title, description]) => [id, { id, title, description, group: g.group }])));
export const APTITUDE_MIN_KEPT = 5;

// The AI often puts the right answer in the same place; shuffle each question's options (seeded, so a set is stable).
function shuffle(options, answerIndex, seed) {
  const order = options.map((_, i) => i);
  const h = crypto.createHash('sha256').update(seed).digest();
  for (let i = order.length - 1; i > 0; i--) {
    const j = h[i] % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { options: order.map((i) => options[i]), answerIndex: order.indexOf(answerIndex) };
}

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function cleanAptitude(raw, seed) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  raw.forEach((q, i) => {
    const options = Array.isArray(q?.options) ? q.options.map((o) => str(String(o), 200)) : [];
    const answerIndex = Number(q?.answerIndex);
    const question = str(q?.question, 600);
    if (question.length < 8 || options.length !== 4 || options.some((o) => !o) || new Set(options).size !== 4) return;
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) return;
    out.push({ question, ...shuffle(options, answerIndex, `${seed}:${i}`), why: str(q?.why, 600) });
  });
  return out.length ? out : null;
}

export function gradeAptitude(questions, answers) {
  if (!Array.isArray(answers) || answers.length !== questions.length) return null;
  const results = questions.map((q, i) => ({ correct: answers[i] === q.answerIndex, answerIndex: q.answerIndex, why: q.why }));
  const score = results.filter((r) => r.correct).length;
  return { score, total: questions.length, percent: Math.round((score / questions.length) * 100), results };
}
