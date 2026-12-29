// The AI sometimes writes a line break inside a lesson as the two characters "\" and "n" instead of a real newline,
// so a numbered answer shows up as "1. Monitor ... results).\n2. Keyboard ...". This turns those back into line breaks
// in ordinary prose. Code (fenced or inline) and maths are left alone: "\n" in a C string is correct, and so are the
// LaTeX commands \neq, \nabla and \nu (the lookahead keeps any "\n" that continues as a word).
const LEAVE_ALONE = /(```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/g;

export function fixNewlines(text) {
  const s = String(text ?? '');
  if (!s.includes('\\n')) return s;
  return s
    .split(LEAVE_ALONE)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/\\n(?![a-zA-Z])/g, '\n')))
    .join('');
}
