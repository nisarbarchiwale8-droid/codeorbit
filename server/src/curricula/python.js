export const pythonCurriculum = {
  language: 'python',
  title: 'Python Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `Python variables need no declared type — \`a = 5\` just works. Core types are \`int\`, \`float\`, \`str\`, and \`bool\`. To read stdin here, use:

\`\`\`python
import sys
lines = sys.stdin.read().split('\\n')
\`\`\`

Each element of \`lines\` is one line of input. Use \`int(...)\` to convert text to a whole number.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `import sys
lines = sys.stdin.read().split('\\n')
# your code here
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
          starterCode: `import sys
lines = sys.stdin.read().split('\\n')
# your code here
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
      concept: `\`if\`/\`elif\`/\`else\` branch on a condition. Python has no braces — indentation defines the block. Use \`==\` to compare values (Python doesn't have a separate strict-equality operator like JS).`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer from stdin. Print "even" or "odd".',
          starterCode: `import sys
n = int(sys.stdin.read().strip())
# your code here
`,
          testCases: [
            { id: 't1', input: '4\n', expected: 'even' },
            { id: 't2', input: '7\n', expected: 'odd' },
            { id: 't3', input: '0\n', expected: 'even' }
          ]
        },
        {
          id: 'cond-max3', title: 'Max of Three',
          prompt: 'Read three integers from stdin, one per line, and print the largest.',
          starterCode: `import sys
lines = sys.stdin.read().split('\\n')
# your code here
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
      concept: `\`for i in range(1, n + 1):\` repeats with \`i\` taking each value from 1 up to (and including) n — \`range\`'s upper bound is exclusive, which is why it needs \`n + 1\`. Iterating over a string's characters is just \`for ch in s:\`.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read an integer N and print the sum of 1 through N inclusive.',
          starterCode: `import sys
n = int(sys.stdin.read().strip())
# your code here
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
          starterCode: `import sys
s = sys.stdin.read().strip()
# your code here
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
      concept: `\`def factorial(n):\` defines a function. A recursive function calls itself — always needs a base case that stops the recursion, and a step that moves toward it.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a function computing N! (0! is 1), read N from stdin, print the result.',
          starterCode: `import sys

def factorial(n):
    # your code here
    pass

n = int(sys.stdin.read().strip())
print(factorial(n))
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
          starterCode: `import sys

def is_prime(n):
    # your code here
    pass

n = int(sys.stdin.read().strip())
print('prime' if is_prime(n) else 'not prime')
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
      title: '5. Arrays (Lists)',
      concept: `Python's array type is the \`list\`. \`s.split(',')\` splits text into a list of strings; \`list.reverse()\` reverses in place; \`max(some_list)\` finds the largest element directly — no loop needed.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `import sys
nums = sys.stdin.read().strip().split(',')
# your code here
`,
          testCases: [
            { id: 't1', input: '1,2,3,4\n', expected: '4,3,2,1' },
            { id: 't2', input: '5\n', expected: '5' }
          ]
        },
        {
          id: 'arr-max', title: 'Find Maximum in Array',
          prompt: 'Read comma-separated numbers and print the largest.',
          starterCode: `import sys
nums = [int(x) for x in sys.stdin.read().strip().split(',')]
# your code here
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
