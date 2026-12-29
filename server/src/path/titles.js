// Course titles in the VTU dataset mix CAPITALS and Title Case, sometimes within one title
// ("OBJECT ORIENTED PROGRAMMING with C++"). Words in capitals are re-cased; everything else is kept.
const SMALL = new Set(['and', 'of', 'for', 'with', 'in', 'to', 'the', 'a', 'an', 'using', 'on']);
const SPECIAL = { JAVA: 'Java', DEVOPS: 'DevOps', REACT: 'React', IOT: 'IoT' };
const KEEP = new Set(['AI', 'IT', 'UI/UX', 'MERN', 'DBMS', 'IPR', 'CSE', 'R', 'II', 'C', 'C++', 'PHP', 'NSS', 'UHV', 'NLP', 'ML', 'MLOps', 'LaTeX', 'E-Waste']);

export function niceTitle(t) {
  if (!t) return t;
  return t.replace(/\s+/g, ' ').trim().split(' ').map((w, i) => {
    // Brackets and trailing punctuation are kept around the word: "(CSE)" stays "(CSE)", "(IOT)" becomes "(IoT)".
    const [, pre, core, post] = w.match(/^([(["']*)(.*?)([)\]"',.:;]*)$/);
    if (SPECIAL[core]) return pre + SPECIAL[core] + post;
    if (KEEP.has(core) || core !== core.toUpperCase() || !/[A-Z]{2}/.test(core)) return w;
    const lower = core.toLowerCase();
    if (i > 0 && SMALL.has(lower)) return pre + lower + post;
    return pre + lower.charAt(0).toUpperCase() + lower.slice(1) + post;
  }).join(' ');
}
