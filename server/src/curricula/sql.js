// SQL doesn't fit the procedural chapter shape the other languages share
// (variables → conditionals → loops → functions → arrays), so it has its own
// syllabus. And a query is only meaningful against data, so every test case
// carries a hidden `prefix` — the CREATE TABLE / INSERT fixture — which the
// grader prepends to the student's query. Each test uses DIFFERENT rows, so a
// query that just hard-codes the expected output can't pass more than one.
// Where a task's correctness depends on ordering, the fixtures insert rows in
// an order that differs from the sorted one, so a missing ORDER BY actually
// fails instead of passing by luck of insertion order.

const products = (rows) =>
  'CREATE TABLE products (id INTEGER, name TEXT, price INTEGER);\n' +
  rows.map(([id, name, price]) => `INSERT INTO products VALUES (${id}, '${name}', ${price});`).join('\n');

const employees = (rows) =>
  'CREATE TABLE employees (id INTEGER, name TEXT, dept TEXT, salary INTEGER);\n' +
  rows.map(([id, name, dept, salary]) => `INSERT INTO employees VALUES (${id}, '${name}', '${dept}', ${salary});`).join('\n');

const students = (rows) =>
  'CREATE TABLE students (id INTEGER, name TEXT, grade INTEGER);\n' +
  rows.map(([id, name, grade]) => `INSERT INTO students VALUES (${id}, '${name}', ${grade});`).join('\n');

// employees(id, name, dept_id) + departments(id, name) — the join tasks.
const staffAndDepts = (depts, emps) =>
  'CREATE TABLE departments (id INTEGER, name TEXT);\n' +
  'CREATE TABLE employees (id INTEGER, name TEXT, dept_id INTEGER);\n' +
  depts.map(([id, name]) => `INSERT INTO departments VALUES (${id}, '${name}');`).join('\n') + '\n' +
  emps.map(([id, name, deptId]) => `INSERT INTO employees VALUES (${id}, '${name}', ${deptId});`).join('\n');

const PRODUCTS_HEADER = `-- Table: products (id INTEGER, name TEXT, price INTEGER)
-- It is already filled with data when your query is graded.
-- Write ONE SELECT statement below, ending with a semicolon.
`;
const EMPLOYEES_HEADER = `-- Table: employees (id INTEGER, name TEXT, dept TEXT, salary INTEGER)
-- It is already filled with data when your query is graded.
-- Write ONE SELECT statement below, ending with a semicolon.
`;

export const sqlCurriculum = {
  language: 'sql',
  title: 'SQL Fundamentals',
  chapters: [
    {
      id: 'select',
      title: '1. SELECT Basics',
      concept: `A query asks a table for rows. \`SELECT name, price FROM products;\` returns those two columns for every row. \`*\` means "every column".

How output is graded here: each result row prints on its own line, with columns separated by a \`|\` character and no header row. So a query returning \`Pen\` and \`2\` shows up as \`Pen|2\`.

Rows come back in no guaranteed order unless you ask for one — add \`ORDER BY id\` whenever a task tells you the order. The \`||\` operator joins text together: \`'a' || 'b'\` is \`ab\`, and numbers are converted to text automatically.`,
      tasks: [
        {
          id: 'sel-cols',
          title: 'Pick Columns',
          prompt: 'Print every product\'s name and price, ordered by id.',
          starterCode: PRODUCTS_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: products([[1, 'Pen', 2], [2, 'Notebook', 5], [3, 'Backpack', 40]]), expected: 'Pen|2\nNotebook|5\nBackpack|40' },
            { id: 't2', input: '', prefix: products([[1, 'Mug', 8]]), expected: 'Mug|8' },
            { id: 't3', input: '', prefix: products([[10, 'Zebra', 3], [2, 'Apple', 9], [7, 'Moon', 1]]), expected: 'Apple|9\nMoon|1\nZebra|3' }
          ]
        },
        {
          id: 'sel-concat',
          title: 'Build a Sentence',
          prompt: 'For each product print one line in the form "<name> costs <price>" — for example "Pen costs 2" — ordered by id.',
          starterCode: PRODUCTS_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: products([[1, 'Pen', 2], [2, 'Notebook', 5]]), expected: 'Pen costs 2\nNotebook costs 5' },
            { id: 't2', input: '', prefix: products([[3, 'Lamp', 25]]), expected: 'Lamp costs 25' },
            { id: 't3', input: '', prefix: products([[2, 'Cup', 4], [1, 'Bowl', 6]]), expected: 'Bowl costs 6\nCup costs 4' }
          ]
        }
      ]
    },
    {
      id: 'where',
      title: '2. Filtering with WHERE',
      concept: `\`WHERE\` keeps only the rows that match a condition: \`SELECT name FROM products WHERE price > 10;\`. Compare with \`=\`, \`<>\`, \`<\`, \`>\`, \`<=\`, \`>=\`; combine conditions with \`AND\` / \`OR\`.

Text values go in single quotes: \`dept = 'Sales'\`. \`LIKE\` matches patterns — \`%\` stands for "any characters", so \`name LIKE 'A%'\` means "starts with A".`,
      tasks: [
        {
          id: 'where-price',
          title: 'Greater Than',
          prompt: 'Print the name of every product that costs MORE than 10, ordered by id.',
          starterCode: PRODUCTS_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: products([[1, 'Pen', 2], [2, 'Desk', 150], [3, 'Lamp', 25], [4, 'Eraser', 1]]), expected: 'Desk\nLamp' },
            { id: 't2', input: '', prefix: products([[1, 'A', 10], [2, 'B', 11]]), expected: 'B' },
            { id: 't3', input: '', prefix: products([[3, 'S', 12], [1, 'Q', 99], [2, 'R', 5]]), expected: 'Q\nS' }
          ]
        },
        {
          id: 'where-and-like',
          title: 'Combine Conditions',
          prompt: 'Print the name of every employee who works in the \'Sales\' department AND whose name starts with the letter A, ordered by id.',
          starterCode: EMPLOYEES_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: employees([[1, 'Alice', 'Sales', 50], [2, 'Bob', 'Sales', 40], [3, 'Anna', 'Eng', 70], [4, 'Andy', 'Sales', 45]]), expected: 'Alice\nAndy' },
            { id: 't2', input: '', prefix: employees([[1, 'Zed', 'Sales', 1], [2, 'Amy', 'Sales', 2], [3, 'Abe', 'Ops', 3]]), expected: 'Amy' },
            { id: 't3', input: '', prefix: employees([[3, 'Arlo', 'Sales', 7], [1, 'Al', 'Sales', 9], [2, 'Ann', 'Sales', 8]]), expected: 'Al\nAnn\nArlo' }
          ]
        }
      ]
    },
    {
      id: 'sorting',
      title: '3. Sorting & Limiting',
      concept: `\`ORDER BY salary DESC\` sorts highest first (\`ASC\`, the default, sorts lowest first). Give several columns to break ties: \`ORDER BY grade DESC, name ASC\` sorts by grade, and any rows with the same grade by name.

\`LIMIT 3\` keeps only the first three rows — so "top 3" means sort first, then limit.`,
      tasks: [
        {
          id: 'order-desc',
          title: 'Top Earners',
          prompt: 'Print the names of the 3 highest-paid employees, highest salary first.',
          starterCode: EMPLOYEES_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: employees([[1, 'Ann', 'X', 50], [2, 'Bo', 'X', 90], [3, 'Cy', 'X', 70], [4, 'Di', 'X', 60], [5, 'Ed', 'X', 80]]), expected: 'Bo\nEd\nCy' },
            { id: 't2', input: '', prefix: employees([[1, 'A', 'X', 10], [2, 'B', 'X', 20], [3, 'C', 'X', 30]]), expected: 'C\nB\nA' },
            { id: 't3', input: '', prefix: employees([[1, 'P', 'X', 5], [2, 'Q', 'X', 15], [3, 'R', 'X', 25], [4, 'S', 'X', 35], [5, 'T', 'X', 45], [6, 'U', 'X', 55]]), expected: 'U\nT\nS' }
          ]
        },
        {
          id: 'order-multi',
          title: 'Break the Ties',
          prompt: 'Print each student as "<name>|<grade>", highest grade first. Students with the same grade must be in alphabetical order by name.',
          starterCode: `-- Table: students (id INTEGER, name TEXT, grade INTEGER)
-- It is already filled with data when your query is graded.
-- Write ONE SELECT statement below, ending with a semicolon.
`,
          testCases: [
            { id: 't1', input: '', prefix: students([[1, 'Cara', 90], [2, 'Ben', 90], [3, 'Dan', 70], [4, 'Abe', 95]]), expected: 'Abe|95\nBen|90\nCara|90\nDan|70' },
            { id: 't2', input: '', prefix: students([[1, 'Zoe', 60], [2, 'Yan', 60], [3, 'Xi', 60]]), expected: 'Xi|60\nYan|60\nZoe|60' },
            { id: 't3', input: '', prefix: students([[1, 'Kim', 88], [2, 'Lee', 91], [3, 'Max', 88], [4, 'Ned', 91]]), expected: 'Lee|91\nNed|91\nKim|88\nMax|88' }
          ]
        }
      ]
    },
    {
      id: 'aggregates',
      title: '4. Aggregates & GROUP BY',
      concept: `Aggregate functions collapse many rows into one value: \`COUNT(*)\` counts rows, \`SUM(col)\` adds them up, \`AVG\`, \`MIN\`, \`MAX\` do what they say. \`SELECT COUNT(*) FROM employees WHERE salary > 50000;\` counts only the matching rows.

\`GROUP BY dept\` makes one result row per distinct \`dept\`, and the aggregates are then computed within each group: \`SELECT dept, SUM(salary) FROM employees GROUP BY dept;\`.

You can sort by an aggregate too: \`ORDER BY SUM(salary) DESC\` puts the group with the biggest total first.`,
      tasks: [
        {
          id: 'agg-count',
          title: 'Count Rows',
          prompt: 'Print how many employees earn MORE than 50000 (a single number).',
          starterCode: EMPLOYEES_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: employees([[1, 'A', 'X', 60000], [2, 'B', 'X', 45000], [3, 'C', 'X', 50000], [4, 'D', 'X', 75000]]), expected: '2' },
            { id: 't2', input: '', prefix: employees([[1, 'A', 'X', 10000], [2, 'B', 'X', 20000]]), expected: '0' },
            { id: 't3', input: '', prefix: employees([[1, 'A', 'X', 51000], [2, 'B', 'X', 52000], [3, 'C', 'X', 53000], [4, 'D', 'X', 54000], [5, 'E', 'X', 10]]), expected: '4' }
          ]
        },
        {
          id: 'agg-group',
          title: 'Group and Sum',
          prompt: 'For each department print "<dept>|<total salary of that department>", with the department that pays the MOST in total first.',
          starterCode: EMPLOYEES_HEADER,
          testCases: [
            { id: 't1', input: '', prefix: employees([[1, 'a', 'Sales', 100], [2, 'b', 'Eng', 200], [3, 'c', 'Sales', 50], [4, 'd', 'Eng', 300], [5, 'e', 'Ops', 10]]), expected: 'Eng|500\nSales|150\nOps|10' },
            { id: 't2', input: '', prefix: employees([[1, 'a', 'HR', 5]]), expected: 'HR|5' },
            { id: 't3', input: '', prefix: employees([[1, 'a', 'B', 1], [2, 'b', 'A', 2], [3, 'c', 'B', 3], [4, 'd', 'A', 4], [5, 'e', 'C', 5], [6, 'f', 'C', 6]]), expected: 'C|11\nA|6\nB|4' }
          ]
        }
      ]
    },
    {
      id: 'joins',
      title: '5. Joins',
      concept: `Real data is split across tables. A \`JOIN\` lines rows up using a shared value: each employee stores a \`dept_id\`, and \`departments.id\` is the matching key.

\`SELECT e.name, d.name FROM employees e JOIN departments d ON e.dept_id = d.id;\` pairs every employee with their department (the short names \`e\` and \`d\` are table aliases — handy when both tables have a \`name\` column).

A plain \`JOIN\` drops rows with no match. \`LEFT JOIN\` keeps every row from the left table even when nothing matches, filling the gaps with NULL — essential for questions like "including departments that have nobody in them". \`COUNT(e.id)\` counts only non-NULL values, which is exactly what makes those zero counts come out right.`,
      tasks: [
        {
          id: 'join-inner',
          title: 'Match Rows',
          prompt: 'Print each employee as "<employee name>|<department name>", ordered by employee name.',
          starterCode: `-- Tables: employees (id INTEGER, name TEXT, dept_id INTEGER)
--         departments (id INTEGER, name TEXT)      -- employees.dept_id matches departments.id
-- They are already filled with data when your query is graded.
-- Write ONE SELECT statement below, ending with a semicolon.
`,
          testCases: [
            { id: 't1', input: '', prefix: staffAndDepts([[1, 'Eng'], [2, 'Sales']], [[1, 'Zed', 1], [2, 'Amy', 2], [3, 'Bob', 1]]), expected: 'Amy|Sales\nBob|Eng\nZed|Eng' },
            { id: 't2', input: '', prefix: staffAndDepts([[7, 'Ops']], [[1, 'Kay', 7]]), expected: 'Kay|Ops' },
            { id: 't3', input: '', prefix: staffAndDepts([[1, 'A'], [2, 'B'], [3, 'C']], [[1, 'Mo', 3], [2, 'Li', 2], [3, 'Ng', 1], [4, 'Ji', 3]]), expected: 'Ji|C\nLi|B\nMo|C\nNg|A' }
          ]
        },
        {
          id: 'join-left-count',
          title: 'Keep the Empty Ones',
          prompt: 'Print each department as "<department name>|<number of employees in it>", INCLUDING departments with no employees (those show 0). Order by department name.',
          starterCode: `-- Tables: employees (id INTEGER, name TEXT, dept_id INTEGER)
--         departments (id INTEGER, name TEXT)      -- employees.dept_id matches departments.id
-- They are already filled with data when your query is graded.
-- Write ONE SELECT statement below, ending with a semicolon.
`,
          testCases: [
            { id: 't1', input: '', prefix: staffAndDepts([[1, 'Eng'], [2, 'Sales'], [3, 'Legal']], [[1, 'Zed', 1], [2, 'Amy', 2], [3, 'Bob', 1]]), expected: 'Eng|2\nLegal|0\nSales|1' },
            { id: 't2', input: '', prefix: staffAndDepts([[1, 'Solo']], []), expected: 'Solo|0' },
            { id: 't3', input: '', prefix: staffAndDepts([[1, 'A'], [2, 'B'], [3, 'C'], [4, 'D']], [[1, 'p', 2], [2, 'q', 2], [3, 'r', 2], [4, 's', 4]]), expected: 'A|0\nB|3\nC|0\nD|1' }
          ]
        }
      ]
    }
  ]
};
