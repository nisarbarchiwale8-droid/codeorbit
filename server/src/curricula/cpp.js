export const cppCurriculum = {
  language: 'cpp',
  title: 'C++ Fundamentals',
  chapters: [
    {
      id: 'variables',
      title: '1. Variables & Types',
      concept: `C++ variables need a declared type: \`int a;\`. Read stdin with \`cin\`:

\`\`\`cpp
#include <iostream>
using namespace std;
int a, b;
cin >> a >> b;
\`\`\`

\`cin >>\` skips whitespace/newlines automatically between values.`,
      tasks: [
        {
          id: 'var-sum', title: 'Add Two Numbers',
          prompt: 'Read two integers from stdin, one per line, and print their sum.',
          starterCode: `#include <iostream>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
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
          prompt: 'Read a name (single word) and print "Hello, <name>!"',
          starterCode: `#include <iostream>
using namespace std;

int main() {
    string name;
    cin >> name;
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
      concept: `\`if\`/\`else\` branches on a condition. \`cout << (condition ? "even" : "odd")\` is a compact way to print one of two strings based on a boolean.`,
      tasks: [
        {
          id: 'cond-evenodd', title: 'Even or Odd',
          prompt: 'Read one integer and print "even" or "odd".',
          starterCode: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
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
          starterCode: `#include <iostream>
using namespace std;

int main() {
    int a, b, c;
    cin >> a >> b >> c;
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
      concept: `\`for (int i = 1; i <= n; i++) { ... }\`. A \`std::string\` supports range-based iteration directly: \`for (char ch : s) { ... }\`.`,
      tasks: [
        {
          id: 'loop-sumN', title: 'Sum 1 to N',
          prompt: 'Read N and print the sum of 1 through N inclusive.',
          starterCode: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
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
          starterCode: `#include <iostream>
#include <cctype>
using namespace std;

int main() {
    string s;
    cin >> s;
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
      concept: `\`long factorial(int n) { ... }\` above \`main\` defines a reusable function. Recursion needs a base case, or it never stops.`,
      tasks: [
        {
          id: 'fn-factorial', title: 'Factorial',
          prompt: 'Write a function computing N! (0! is 1), read N, print the result.',
          starterCode: `#include <iostream>
using namespace std;

long factorial(int n) {
    // your code here
    return 0;
}

int main() {
    int n;
    cin >> n;
    cout << factorial(n) << endl;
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
          starterCode: `#include <iostream>
using namespace std;

bool isPrime(int n) {
    // your code here
    return false;
}

int main() {
    int n;
    cin >> n;
    cout << (isPrime(n) ? "prime" : "not prime") << endl;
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
      title: '5. Arrays (Vectors)',
      concept: `\`std::vector<int>\` is a dynamically-sized array. \`std::reverse(v.begin(), v.end())\` reverses one in place; \`*max_element(v.begin(), v.end())\` finds the largest value — both from \`<algorithm>\`.`,
      tasks: [
        {
          id: 'arr-reverse', title: 'Reverse Array',
          prompt: 'Read comma-separated values (e.g. "1,2,3,4") and print them reversed, comma-separated.',
          starterCode: `#include <iostream>
#include <sstream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    string line;
    getline(cin, line);
    stringstream ss(line);
    vector<string> parts;
    string item;
    while (getline(ss, item, ',')) parts.push_back(item);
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
          starterCode: `#include <iostream>
#include <sstream>
#include <vector>
using namespace std;

int main() {
    string line;
    getline(cin, line);
    stringstream ss(line);
    vector<int> nums;
    string item;
    while (getline(ss, item, ',')) nums.push_back(stoi(item));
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
