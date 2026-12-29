export const goCurriculum = {
  language: 'go',
  title: 'Go Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `Go variables are declared with \`var a int\` or inferred with \`a := 5\`. Read stdin with \`fmt.Scan\`:

\`\`\`go
var a, b int
fmt.Scan(&a, &b)
\`\`\`

\`fmt.Scan\` treats spaces and newlines the same way between values.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `package main

import "fmt"

func main() {
    var a, b int
    fmt.Scan(&a, &b)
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
          prompt: 'Read a name from stdin and print "Hello, <name>!"',
          starterCode: `package main

import "fmt"

func main() {
    var name string
    fmt.Scan(&name)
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
      concept: `Go's \`if\` needs no parentheses: \`if n % 2 == 0 { ... } else { ... }\`. There's no ternary operator — write the full if/else.`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `package main

import "fmt"

func main() {
    var n int
    fmt.Scan(&n)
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
          starterCode: `package main

import "fmt"

func main() {
    var a, b, c int
    fmt.Scan(&a, &b, &c)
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
      concept: `Go only has \`for\` (no \`while\` keyword): \`for i := 1; i <= n; i++ { ... }\`. \`for _, ch := range s { ... }\` walks every character (rune) of a string.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `package main

import "fmt"

func main() {
    var n int
    fmt.Scan(&n)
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
          prompt: 'Read a word and print how many vowels (a, e, i, o, u — case-insensitive) it contains.',
          starterCode: `package main

import (
    "fmt"
    "strings"
)

func main() {
    var s string
    fmt.Scan(&s)
    s = strings.ToLower(s)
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
      concept: `\`func factorial(n int) int64 { ... }\` declares a function with its return type after the parameter list. Recursion needs a base case, or it never stops.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a function computing N! (0! is 1), read N, print the result.',
          starterCode: `package main

import "fmt"

func factorial(n int) int64 {
    // your code here
    return 0
}

func main() {
    var n int
    fmt.Scan(&n)
    fmt.Println(factorial(n))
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
          prompt: 'Write a function checking primality, read a number, print "prime" or "not prime".',
          starterCode: `package main

import "fmt"

func isPrime(n int) bool {
    // your code here
    return false
}

func main() {
    var n int
    fmt.Scan(&n)
    if isPrime(n) {
        fmt.Println("prime")
    } else {
        fmt.Println("not prime")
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
      title: '5. Arrays (Slices)',
      concept: `\`strings.Split(line, ",")\` splits text into a \`[]string\` slice. Go has no built-in reverse/max for slices — a small loop does it, which is exactly what these tasks practice.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `package main

import (
    "bufio"
    "fmt"
    "os"
    "strings"
)

func main() {
    reader := bufio.NewReader(os.Stdin)
    line, _ := reader.ReadString('\\n')
    parts := strings.Split(strings.TrimSpace(line), ",")
    // your code here — reverse "parts" and print it comma-separated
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
          starterCode: `package main

import (
    "bufio"
    "fmt"
    "os"
    "strconv"
    "strings"
)

func main() {
    reader := bufio.NewReader(os.Stdin)
    line, _ := reader.ReadString('\\n')
    parts := strings.Split(strings.TrimSpace(line), ",")
    nums := make([]int, len(parts))
    for i, p := range parts {
        nums[i], _ = strconv.Atoi(p)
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
