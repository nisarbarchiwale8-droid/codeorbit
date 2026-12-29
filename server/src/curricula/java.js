// Piston's entry file is main.java, so the public class must be named `main`
// (lowercase) to match — unusual style, but valid Java (the compiler only
// requires the file name and public class name to match exactly, not that
// either be capitalized). Every task below follows that convention.
export const javaCurriculum = {
  language: 'java',
  title: 'Java Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `Java is statically typed — every variable's type is declared: \`int a = 5;\`. Core primitive types: \`int\`, \`double\`, \`boolean\`. Read stdin with a \`Scanner\`:

\`\`\`java
import java.util.Scanner;
Scanner sc = new Scanner(System.in);
int a = Integer.parseInt(sc.nextLine());
\`\`\`

\`sc.nextLine()\` reads one whole line as text; \`Integer.parseInt(...)\` converts it to an \`int\`.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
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
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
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
      concept: `\`if\`/\`else\` branches on a boolean condition. Use \`==\` for primitive numbers (unlike Strings, where you'd need \`.equals()\` — not needed for these exercises, but worth knowing).`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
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
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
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
      concept: `A \`for\` loop: \`for (int i = 1; i <= n; i++) { ... }\`. To scan a String's characters: \`for (char ch : s.toCharArray()) { ... }\`.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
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
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String s = sc.nextLine().toLowerCase();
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
      title: '4. Functions (Static Methods)',
      concept: `\`static long factorial(int n) { ... }\` defines a reusable static method. Recursion needs a base case and a step that shrinks toward it, or it never terminates.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a method computing N! (0! is 1), read N, print the result.',
          starterCode: `import java.util.Scanner;

public class main {
    static long factorial(int n) {
        // your code here
        return 0;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        System.out.println(factorial(n));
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
          starterCode: `import java.util.Scanner;

public class main {
    static boolean isPrime(int n) {
        // your code here
        return false;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = Integer.parseInt(sc.nextLine().trim());
        System.out.println(isPrime(n) ? "prime" : "not prime");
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
      concept: `\`s.split(",")\` splits a String into a \`String[]\` array. Java arrays have a fixed \`.length\`, no built-in reverse/max — those need a small loop, which is exactly what these tasks practice.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String[] parts = sc.nextLine().trim().split(",");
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
          starterCode: `import java.util.Scanner;

public class main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String[] parts = sc.nextLine().trim().split(",");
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
