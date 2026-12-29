// Problems for the mock coding round: short, original, placement-style problems that read stdin and print
// stdout, so the room's test runner (Piston) can check them. Every expected output is verified by a reference
// solution in server/test/placement.test.js, so a test case here can never be wrong.

export const PROBLEMS = [
  {
    id: 'reverse-words', title: 'Reverse the words',
    statement: 'Read one line of text and print its words in reverse order, separated by single spaces. Extra spaces in the input are ignored.',
    input: 'One line of text.', output: 'The words in reverse order.',
    tests: [
      { input: 'hello world\n', expected: 'world hello' },
      { input: 'CodeOrbit is fun\n', expected: 'fun is CodeOrbit' },
      { input: '   lots   of   space   \n', expected: 'space of lots' },
      { input: 'single\n', expected: 'single' },
      { input: 'a b c d e\n', expected: 'e d c b a' }
    ]
  },
  {
    id: 'palindrome', title: 'Palindrome check',
    statement: 'Read one line. Print YES if it reads the same forwards and backwards when you ignore case and every character that is not a letter or digit, otherwise print NO.',
    input: 'One line of text.', output: 'YES or NO.',
    tests: [
      { input: 'Madam\n', expected: 'YES' },
      { input: 'hello\n', expected: 'NO' },
      { input: 'A man, a plan, a canal: Panama\n', expected: 'YES' },
      { input: 'No lemon, no melon\n', expected: 'YES' },
      { input: 'ab12ba\n', expected: 'NO' }
    ]
  },
  {
    id: 'second-largest', title: 'Second largest',
    statement: 'Read n, then n integers on the next line. Print the second largest distinct value, or -1 if there is none.',
    input: 'Line 1: n. Line 2: n integers.', output: 'One integer.',
    tests: [
      { input: '5\n3 9 1 9 7\n', expected: '7' },
      { input: '3\n4 4 4\n', expected: '-1' },
      { input: '2\n-5 -2\n', expected: '-5' },
      { input: '6\n10 20 30 40 50 60\n', expected: '50' },
      { input: '1\n8\n', expected: '-1' }
    ]
  },
  {
    id: 'missing-number', title: 'The missing number',
    statement: 'The numbers 1 to n were written down, but one is missing. Read n, then the other n-1 numbers (in any order) and print the missing one.',
    input: 'Line 1: n (at least 2). Line 2: n-1 distinct integers from 1 to n.', output: 'The missing number.',
    tests: [
      { input: '5\n1 2 4 5\n', expected: '3' },
      { input: '2\n2\n', expected: '1' },
      { input: '6\n6 5 4 3 1\n', expected: '2' },
      { input: '3\n1 2\n', expected: '3' },
      { input: '10\n10 9 8 7 6 5 4 3 2\n', expected: '1' }
    ]
  },
  {
    id: 'brackets', title: 'Balanced brackets',
    statement: 'Read one line made of the characters ( ) [ ] { }. Print YES if every bracket is closed by the right kind in the right order, otherwise NO.',
    input: 'One line of brackets.', output: 'YES or NO.',
    tests: [
      { input: '([]{})\n', expected: 'YES' },
      { input: '([)]\n', expected: 'NO' },
      { input: '((\n', expected: 'NO' },
      { input: '{[()()]}\n', expected: 'YES' },
      { input: ')(\n', expected: 'NO' }
    ]
  },
  {
    id: 'anagram', title: 'Anagrams',
    statement: 'Read two lines. Print YES if they use exactly the same letters the same number of times (ignore spaces and case), otherwise NO.',
    input: 'Two lines of text.', output: 'YES or NO.',
    tests: [
      { input: 'listen\nsilent\n', expected: 'YES' },
      { input: 'abc\nabd\n', expected: 'NO' },
      { input: 'Dormitory\ndirty room\n', expected: 'YES' },
      { input: 'aab\nabb\n', expected: 'NO' },
      { input: 'Astronomer\nMoon starer\n', expected: 'YES' }
    ]
  },
  {
    id: 'char-count', title: 'Count the letters',
    statement: 'Read one word of lowercase letters. For each distinct letter, in alphabetical order, print letter:count, separated by single spaces.',
    input: 'One word (a–z).', output: 'For example a:3 b:1 n:2',
    tests: [
      { input: 'banana\n', expected: 'a:3 b:1 n:2' },
      { input: 'abc\n', expected: 'a:1 b:1 c:1' },
      { input: 'zzzaa\n', expected: 'a:2 z:3' },
      { input: 'mississippi\n', expected: 'i:4 m:1 p:2 s:4' }
    ]
  },
  {
    id: 'fizzbuzz', title: 'FizzBuzz',
    statement: 'Read n and print the numbers 1 to n, one per line — but print Fizz for multiples of 3, Buzz for multiples of 5, and FizzBuzz for multiples of both.',
    input: 'One integer n.', output: 'n lines.',
    tests: [
      { input: '5\n', expected: '1\n2\nFizz\n4\nBuzz' },
      { input: '1\n', expected: '1' },
      { input: '15\n', expected: '1\n2\nFizz\n4\nBuzz\nFizz\n7\n8\nFizz\nBuzz\n11\nFizz\n13\n14\nFizzBuzz' }
    ]
  },
  {
    id: 'transpose', title: 'Transpose a matrix',
    statement: 'Read r and c, then r rows of c integers. Print the transpose: c rows of r integers, numbers separated by single spaces.',
    input: 'Line 1: r c. Then r lines of c integers.', output: 'c lines of r integers.',
    tests: [
      { input: '2 3\n1 2 3\n4 5 6\n', expected: '1 4\n2 5\n3 6' },
      { input: '1 1\n7\n', expected: '7' },
      { input: '3 2\n1 2\n3 4\n5 6\n', expected: '1 3 5\n2 4 6' },
      { input: '1 4\n9 8 7 6\n', expected: '9\n8\n7\n6' }
    ]
  },
  {
    id: 'merge-sorted', title: 'Merge two sorted lists',
    statement: 'Read n and n sorted integers, then m and m sorted integers. Print all n + m numbers in sorted order on one line.',
    input: 'Line 1: n. Line 2: n sorted integers. Line 3: m. Line 4: m sorted integers.', output: 'One line, sorted.',
    tests: [
      { input: '3\n1 4 9\n4\n2 3 10 11\n', expected: '1 2 3 4 9 10 11' },
      { input: '1\n5\n1\n5\n', expected: '5 5' },
      { input: '2\n-3 0\n3\n-4 -1 2\n', expected: '-4 -3 -1 0 2' },
      { input: '4\n1 2 3 4\n2\n5 6\n', expected: '1 2 3 4 5 6' }
    ]
  },
  {
    id: 'max-subarray', title: 'Best run of numbers',
    statement: 'Read n and n integers. Print the largest sum of any non-empty run of consecutive numbers.',
    input: 'Line 1: n. Line 2: n integers.', output: 'One integer.',
    tests: [
      { input: '9\n-2 1 -3 4 -1 2 1 -5 4\n', expected: '6' },
      { input: '1\n-7\n', expected: '-7' },
      { input: '5\n1 2 3 4 5\n', expected: '15' },
      { input: '4\n-1 -2 -3 -4\n', expected: '-1' },
      { input: '6\n2 -1 2 -1 2 -1\n', expected: '4' }
    ]
  },
  {
    id: 'binary-search', title: 'Find the position',
    statement: 'Read n, then n integers in increasing order, then a target. Print the 0-based position of the target, or -1 if it is not there. Try to do it in O(log n).',
    input: 'Line 1: n. Line 2: n sorted integers. Line 3: target.', output: 'One integer.',
    tests: [
      { input: '6\n1 3 5 7 9 11\n7\n', expected: '3' },
      { input: '6\n1 3 5 7 9 11\n4\n', expected: '-1' },
      { input: '1\n42\n42\n', expected: '0' },
      { input: '5\n-10 -3 0 8 20\n-10\n', expected: '0' },
      { input: '5\n-10 -3 0 8 20\n20\n', expected: '4' }
    ]
  }
];

export const CODING_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript'];

const STARTERS = {
  python: { file: 'main.py', code: 'import sys\n\ndata = sys.stdin.read().split("\\n")\n# your code here\n' },
  c: { file: 'main.c', code: '#include <stdio.h>\n\nint main(void) {\n    // read with scanf, print with printf\n    return 0;\n}\n' },
  cpp: { file: 'main.cpp', code: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    // read with cin, print with cout\n    return 0;\n}\n' },
  java: { file: 'Main.java', code: 'import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // your code here\n    }\n}\n' },
  javascript: { file: 'main.js', code: "const lines = require('fs').readFileSync(0, 'utf8').split('\\n');\n// your code here\n" }
};

export function problemFiles(problem, language, minutes = 30) {
  const shown = problem.tests.slice(0, 2);
  const md = [
    `# Mock coding round: ${problem.title}`,
    '',
    `**Time:** give yourself ${minutes} minutes. Talk through your idea out loud as if an interviewer were listening — or invite a friend with the room code to play the interviewer.`,
    '',
    'The AI Copilot is switched off for this round, as in a real test. You own the room, so you can switch it back on afterwards (Admin → AI) to review your solution.',
    '',
    '## Problem', '', problem.statement, '',
    '## Input', '', problem.input, '',
    '## Output', '', problem.output, '',
    '## Examples', '',
    ...shown.flatMap((t, i) => [`Example ${i + 1} input:`, '```', t.input.trimEnd(), '```', `Example ${i + 1} output:`, '```', t.expected, '```', '']),
    '## How to check', '',
    `Write your solution in \`${STARTERS[language].file}\`, press **Run** to try it, then open **Tests** to run all ${problem.tests.length} test cases.`
  ].join('\n');
  return [
    { path: STARTERS[language].file, content: STARTERS[language].code },
    { path: 'PROBLEM.md', content: md }
  ];
}

export function problemTestCases(problem) {
  return problem.tests.map((t, i) => ({ id: `t${i + 1}`, input: t.input, expected: t.expected, description: i < 2 ? `Example ${i + 1}` : `Test ${i + 1}`, createdAt: Date.now() }));
}
