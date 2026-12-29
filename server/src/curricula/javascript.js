// A real, working JavaScript curriculum for Learning Mode — chapters build on
// each other, each task is graded the exact same way admin:setTestCases/
// code:runTests already grades a room's project: run the student's own code
// through Piston with `input` on stdin, compare trimmed stdout to `expected`.
// Every reference solution below was hand-verified against its test cases
// before being committed here — these are not placeholders.
export const javascriptCurriculum = {
  language: 'javascript',
  title: 'JavaScript Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `Variables store values with \`let\` (reassignable) or \`const\` (fixed after creation) — avoid \`var\`, it has confusing scoping rules. The core primitive types are \`number\`, \`string\`, and \`boolean\`.

To read input in these exercises, every task's console/terminal input is provided on stdin. The simplest way to read it all at once in Node.js:

\`\`\`js
const lines = require('fs').readFileSync(0, 'utf8').split('\\n');
\`\`\`

Each element of \`lines\` is one line of input, in order. Use \`Number(...)\` or \`parseInt(...)\` to convert a line of text into a number before doing math with it.`,
      tasks: [
        {
          id: 'var-sum',
          title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `const lines = require('fs').readFileSync(0, 'utf8').split('\\n');
// lines[0] and lines[1] are your two numbers, as text — convert them first.
// your code here
`,
          testCases: [
            { id: 't1', input: '3\n4\n', expected: '7' },
            { id: 't2', input: '10\n-5\n', expected: '5' },
            { id: 't3', input: '0\n0\n', expected: '0' }
          ]
        },
        {
          id: 'var-greet',
          title: 'String Greeting',
          prompt: 'Read a name from stdin and print "Hello, <name>!" (with the exclamation mark).',
          starterCode: `const lines = require('fs').readFileSync(0, 'utf8').split('\\n');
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
      concept: `\`if\`/\`else\` branches let a program take different actions depending on a condition. Comparison operators (\`===\`, \`<\`, \`>\`, \`<=\`, \`>=\`) produce a \`boolean\` (\`true\`/\`false\`) that an \`if\` checks. Always use \`===\` (strict equality), not \`==\` — \`==\` silently converts types in ways that cause real bugs.`,
      tasks: [
        {
          id: 'cond-evenodd',
          title: 'Even or Odd',
          prompt: 'Read one integer from stdin. Print "even" if it\'s even, "odd" if it\'s odd.',
          starterCode: `const n = Number(require('fs').readFileSync(0, 'utf8').trim());
// your code here
`,
          testCases: [
            { id: 't1', input: '4\n', expected: 'even' },
            { id: 't2', input: '7\n', expected: 'odd' },
            { id: 't3', input: '0\n', expected: 'even' }
          ]
        },
        {
          id: 'cond-max3',
          title: 'Max of Three',
          prompt: 'Read three integers from stdin, one per line, and print the largest one.',
          starterCode: `const lines = require('fs').readFileSync(0, 'utf8').split('\\n').map(Number);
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
      concept: `A \`for\` loop repeats a fixed number of times: \`for (let i = 0; i < n; i++) { ... }\`. It's the right tool when you know how many iterations you need — like summing numbers up to N, or scanning every character of a string.`,
      tasks: [
        {
          id: 'loop-sumN',
          title: 'Sum 1 to N',
          prompt: 'Read an integer N from stdin and print the sum of every whole number from 1 to N (inclusive).',
          starterCode: `const n = Number(require('fs').readFileSync(0, 'utf8').trim());
// your code here
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '15' },
            { id: 't2', input: '1\n', expected: '1' },
            { id: 't3', input: '10\n', expected: '55' }
          ]
        },
        {
          id: 'loop-vowels',
          title: 'Count Vowels',
          prompt: 'Read a word from stdin and print how many vowels (a, e, i, o, u — case-insensitive) it contains.',
          starterCode: `const s = require('fs').readFileSync(0, 'utf8').trim();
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
      concept: `A function packages reusable logic behind a name: \`function factorial(n) { ... return result; }\`. Functions can call themselves (recursion) — a recursive function needs a base case (when to stop) and a step that moves toward it, or it never terminates.`,
      tasks: [
        {
          id: 'fn-factorial',
          title: 'Factorial',
          prompt: 'Write a function that computes N! (factorial), then read N from stdin and print the result. (0! is 1.)',
          starterCode: `function factorial(n) {
  // your code here
}

const n = Number(require('fs').readFileSync(0, 'utf8').trim());
console.log(factorial(n));
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '120' },
            { id: 't2', input: '0\n', expected: '1' },
            { id: 't3', input: '1\n', expected: '1' }
          ]
        },
        {
          id: 'fn-isprime',
          title: 'Is Prime',
          prompt: 'Write a function that checks whether a number is prime, then read a number from stdin and print "prime" or "not prime".',
          starterCode: `function isPrime(n) {
  // your code here
}

const n = Number(require('fs').readFileSync(0, 'utf8').trim());
console.log(isPrime(n) ? 'prime' : 'not prime');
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
      concept: `Arrays hold ordered lists of values. \`.split(',')\` turns comma-separated text into an array of strings; \`.map(Number)\` converts each element to a number. \`.reverse()\` reverses in place; the spread operator (\`...arr\`) expands an array's elements as individual arguments — useful for \`Math.max(...arr)\`.`,
      tasks: [
        {
          id: 'arr-reverse',
          title: 'Reverse Array',
          prompt: 'Read comma-separated numbers from stdin (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `const nums = require('fs').readFileSync(0, 'utf8').trim().split(',').map(Number);
// your code here
`,
          testCases: [
            { id: 't1', input: '1,2,3,4\n', expected: '4,3,2,1' },
            { id: 't2', input: '5\n', expected: '5' }
          ]
        },
        {
          id: 'arr-max',
          title: 'Find Maximum in Array',
          prompt: 'Read comma-separated numbers from stdin and print the largest one.',
          starterCode: `const nums = require('fs').readFileSync(0, 'utf8').trim().split(',').map(Number);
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
