export const phpCurriculum = {
  language: 'php',
  title: 'PHP Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `PHP variables start with \`$\`: \`$a = 5;\`, no declared type needed. Read stdin with:

\`\`\`php
$lines = explode("\\n", trim(file_get_contents("php://stdin")));
\`\`\`

\`$lines[0]\`, \`$lines[1]\`, ... are the input lines as text — use \`(int)\` to convert to a number.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `<?php
$lines = explode("\\n", trim(file_get_contents("php://stdin")));
// your code here
`,
          testCases: [
            { id: 't1', input: '3\n4\n', expected: '7' },
            { id: 't2', input: '10\n-5\n', expected: '5' },
            { id: 't3', input: '0\n0\n', expected: '0' }
          ]
        },
        {
          id: 'var-greet', title: 'String Greeting',
          prompt: 'Read a name from stdin and print "Hello, <name>!"',
          starterCode: `<?php
$name = trim(file_get_contents("php://stdin"));
// your code here
`,
          testCases: [
            { id: 't1', input: 'Alice\n', expected: 'Hello, Alice!' },
            { id: 't2', input: 'Bob\n', expected: 'Hello, Bob!' }
          ]
        }
      ]
    },
    {
      id: 'conditionals',
      title: '2. Conditionals',
      concept: `\`if\`/\`else\` branches on a condition. \`condition ? "even" : "odd"\` is the ternary operator — a compact way to pick one of two values.`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `<?php
$n = (int)trim(file_get_contents("php://stdin"));
// your code here
`,
          testCases: [
            { id: 't1', input: '4\n', expected: 'even' },
            { id: 't2', input: '7\n', expected: 'odd' },
            { id: 't3', input: '0\n', expected: 'even' }
          ]
        },
        {
          id: 'cond-max3', title: 'Max of Three',
          prompt: 'Read three integers, one per line, and print the largest.',
          starterCode: `<?php
$lines = explode("\\n", trim(file_get_contents("php://stdin")));
$nums = array_map('intval', $lines);
// your code here
`,
          testCases: [
            { id: 't1', input: '3\n7\n5\n', expected: '7' },
            { id: 't2', input: '-1\n-5\n-3\n', expected: '-1' },
            { id: 't3', input: '10\n10\n10\n', expected: '10' }
          ]
        }
      ]
    },
    {
      id: 'loops',
      title: '3. Loops',
      concept: `\`for ($i = 1; $i <= $n; $i++) { ... }\`. \`$s[$i]\` indexes a single character of a string; \`strlen($s)\` gives its length.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `<?php
$n = (int)trim(file_get_contents("php://stdin"));
// your code here
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '15' },
            { id: 't2', input: '1\n', expected: '1' },
            { id: 't3', input: '10\n', expected: '55' }
          ]
        },
        {
          id: 'loop-vowels', title: 'Count Vowels',
          prompt: 'Read a word and print how many vowels (a, e, i, o, u — case-insensitive) it contains.',
          starterCode: `<?php
$s = strtolower(trim(file_get_contents("php://stdin")));
// your code here
`,
          testCases: [
            { id: 't1', input: 'hello\n', expected: '2' },
            { id: 't2', input: 'javascript\n', expected: '3' },
            { id: 't3', input: 'xyz\n', expected: '0' }
          ]
        }
      ]
    },
    {
      id: 'functions',
      title: '4. Functions',
      concept: `\`function factorial($n) { ... }\` defines a reusable function. Recursion needs a base case, or it never stops.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a function computing N! (0! is 1), read N, print the result.',
          starterCode: `<?php
function factorial($n) {
    // your code here
}

$n = (int)trim(file_get_contents("php://stdin"));
echo factorial($n), "\\n";
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '120' },
            { id: 't2', input: '0\n', expected: '1' },
            { id: 't3', input: '1\n', expected: '1' }
          ]
        },
        {
          id: 'fn-isprime', title: 'Is Prime',
          prompt: 'Write a function checking primality, read a number, print "prime" or "not prime".',
          starterCode: `<?php
function isPrime($n) {
    // your code here
}

$n = (int)trim(file_get_contents("php://stdin"));
echo (isPrime($n) ? "prime" : "not prime"), "\\n";
`,
          testCases: [
            { id: 't1', input: '7\n', expected: 'prime' },
            { id: 't2', input: '8\n', expected: 'not prime' },
            { id: 't3', input: '2\n', expected: 'prime' },
            { id: 't4', input: '1\n', expected: 'not prime' }
          ]
        }
      ]
    },
    {
      id: 'arrays',
      title: '5. Arrays',
      concept: `\`explode(",", $s)\` splits a string into an array. \`array_reverse($arr)\` returns a reversed copy; \`max($arr)\` finds the largest element directly — no loop needed.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `<?php
$parts = explode(",", trim(file_get_contents("php://stdin")));
// your code here
`,
          testCases: [
            { id: 't1', input: '1,2,3,4\n', expected: '4,3,2,1' },
            { id: 't2', input: '5\n', expected: '5' }
          ]
        },
        {
          id: 'arr-max', title: 'Find Maximum in Array',
          prompt: 'Read comma-separated numbers and print the largest.',
          starterCode: `<?php
$nums = array_map('intval', explode(",", trim(file_get_contents("php://stdin"))));
// your code here
`,
          testCases: [
            { id: 't1', input: '3,7,2,9,4\n', expected: '9' },
            { id: 't2', input: '-1,-5,-2\n', expected: '-1' }
          ]
        }
      ]
    }
  ]
};
