export const cCurriculum = {
  language: 'c',
  title: 'C Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `C variables need a declared type: \`int a;\`. Core types: \`int\`, \`float\`, \`char\`. Read stdin with \`scanf\`:

\`\`\`c
#include <stdio.h>
int a, b;
scanf("%d %d", &a, &b);
\`\`\`

\`scanf\` treats spaces and newlines the same way as separators between values, so it works whether numbers are on one line or several.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `#include <stdio.h>

int main() {
    int a, b;
    scanf("%d %d", &a, &b);
    // your code here
}
`,
          testCases: [
            { id: 't1', input: '3\n4\n', expected: '7' },
            { id: 't2', input: '10\n-5\n', expected: '5' },
            { id: 't3', input: '0\n0\n', expected: '0' }
          ]
        },
        {
          id: 'var-greet', title: 'String Greeting',
          prompt: 'Read a name (single word) from stdin and print "Hello, <name>!"',
          starterCode: `#include <stdio.h>

int main() {
    char name[100];
    scanf("%s", name);
    // your code here
}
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
      concept: `\`if\`/\`else\` branches on a condition. C has no built-in boolean print — you print the string \`"even"\`/\`"odd"\` directly based on the condition, via \`printf\`.`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `#include <stdio.h>

int main() {
    int n;
    scanf("%d", &n);
    // your code here
}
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
          starterCode: `#include <stdio.h>

int main() {
    int a, b, c;
    scanf("%d %d %d", &a, &b, &c);
    // your code here
}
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
      concept: `\`for (int i = 1; i <= n; i++) { ... }\`. Strings in C are just \`char\` arrays ending in \`'\\0'\` — a \`for\` loop like \`for (int i = 0; s[i]; i++)\` walks every character until that terminator.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `#include <stdio.h>

int main() {
    int n;
    scanf("%d", &n);
    // your code here
}
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '15' },
            { id: 't2', input: '1\n', expected: '1' },
            { id: 't3', input: '10\n', expected: '55' }
          ]
        },
        {
          id: 'loop-vowels', title: 'Count Vowels',
          prompt: 'Read a word (single, no spaces) and print how many vowels (a, e, i, o, u — case-insensitive) it contains.',
          starterCode: `#include <stdio.h>
#include <ctype.h>

int main() {
    char s[200];
    scanf("%s", s);
    // your code here
}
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
      concept: `\`long factorial(int n) { ... }\` defines a reusable function above \`main\`. Recursion needs a base case, or it never stops.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a function computing N! (0! is 1), read N, print the result.',
          starterCode: `#include <stdio.h>

long factorial(int n) {
    // your code here
    return 0;
}

int main() {
    int n;
    scanf("%d", &n);
    printf("%ld\\n", factorial(n));
}
`,
          testCases: [
            { id: 't1', input: '5\n', expected: '120' },
            { id: 't2', input: '0\n', expected: '1' },
            { id: 't3', input: '1\n', expected: '1' }
          ]
        },
        {
          id: 'fn-isprime', title: 'Is Prime',
          prompt: 'Write a function checking primality (return 1 for prime, 0 otherwise), read a number, print "prime" or "not prime".',
          starterCode: `#include <stdio.h>

int isPrime(int n) {
    // your code here
    return 0;
}

int main() {
    int n;
    scanf("%d", &n);
    printf("%s\\n", isPrime(n) ? "prime" : "not prime");
}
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
      concept: `C arrays are fixed-size and have no built-in reverse/max — you write the loop yourself. This starter code already parses the comma-separated input into an \`int[]\` array \`nums\` of length \`n\` for you.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated integers (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `#include <stdio.h>

int main() {
    int nums[100];
    int n = 0;
    while (scanf("%d", &nums[n]) == 1) {
        n++;
        if (getchar() != ',') break;
    }
    // your code here — print nums[n-1] down to nums[0], comma-separated
}
`,
          testCases: [
            { id: 't1', input: '1,2,3,4\n', expected: '4,3,2,1' },
            { id: 't2', input: '5\n', expected: '5' }
          ]
        },
        {
          id: 'arr-max', title: 'Find Maximum in Array',
          prompt: 'Read comma-separated integers and print the largest.',
          starterCode: `#include <stdio.h>

int main() {
    int nums[100];
    int n = 0;
    while (scanf("%d", &nums[n]) == 1) {
        n++;
        if (getchar() != ',') break;
    }
    // your code here
}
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
