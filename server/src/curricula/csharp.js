export const csharpCurriculum = {
  language: 'csharp',
  title: 'C# Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `C# variables need a declared type: \`int a;\`. Read stdin with \`Console.ReadLine()\`, which returns one full line as text — convert it with \`int.Parse(...)\`.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `using System;

class main {
    static void Main() {
        int a = int.Parse(Console.ReadLine());
        int b = int.Parse(Console.ReadLine());
        // your code here
    }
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
          prompt: 'Read a name from stdin and print "Hello, <name>!"',
          starterCode: `using System;

class main {
    static void Main() {
        string name = Console.ReadLine();
        // your code here
    }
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
      concept: `\`if\`/\`else\` branches on a boolean. \`condition ? "even" : "odd"\` is the ternary operator — a compact way to pick one of two values.`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `using System;

class main {
    static void Main() {
        int n = int.Parse(Console.ReadLine().Trim());
        // your code here
    }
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
          starterCode: `using System;

class main {
    static void Main() {
        int a = int.Parse(Console.ReadLine());
        int b = int.Parse(Console.ReadLine());
        int c = int.Parse(Console.ReadLine());
        // your code here
    }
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
      concept: `\`for (int i = 1; i <= n; i++) { ... }\`. \`foreach (char ch in s) { ... }\` walks every character of a string.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `using System;

class main {
    static void Main() {
        int n = int.Parse(Console.ReadLine().Trim());
        // your code here
    }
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
          prompt: 'Read a word and print how many vowels (a, e, i, o, u — case-insensitive) it contains.',
          starterCode: `using System;

class main {
    static void Main() {
        string s = Console.ReadLine().ToLower();
        // your code here
    }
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
      concept: `\`static long Factorial(int n) { ... }\` defines a reusable method. Recursion needs a base case, or it never stops.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a method computing N! (0! is 1), read N, print the result.',
          starterCode: `using System;

class main {
    static long Factorial(int n) {
        // your code here
        return 0;
    }

    static void Main() {
        int n = int.Parse(Console.ReadLine().Trim());
        Console.WriteLine(Factorial(n));
    }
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
          prompt: 'Write a method checking primality, read a number, print "prime" or "not prime".',
          starterCode: `using System;

class main {
    static bool IsPrime(int n) {
        // your code here
        return false;
    }

    static void Main() {
        int n = int.Parse(Console.ReadLine().Trim());
        Console.WriteLine(IsPrime(n) ? "prime" : "not prime");
    }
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
      concept: `\`s.Split(',')\` splits a string into a \`string[]\`. \`Array.Reverse(arr)\` reverses one in place; LINQ's \`.Max()\` (needs \`using System.Linq;\`) finds the largest value directly.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `using System;

class main {
    static void Main() {
        var parts = Console.ReadLine().Trim().Split(',');
        // your code here
    }
}
`,
          testCases: [
            { id: 't1', input: '1,2,3,4\n', expected: '4,3,2,1' },
            { id: 't2', input: '5\n', expected: '5' }
          ]
        },
        {
          id: 'arr-max', title: 'Find Maximum in Array',
          prompt: 'Read comma-separated numbers and print the largest.',
          starterCode: `using System;
using System.Linq;

class main {
    static void Main() {
        var nums = Console.ReadLine().Trim().Split(',').Select(int.Parse);
        // your code here
    }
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
