// Career tracks for CS-stream engineering students, the interest quiz that suggests one, and the
// skills each track needs. This is guidance, not data: no salaries, demand figures or company
// claims live here. Numbers about jobs are only ever shown from sourced, dated entries that a
// person adds (see routes/career.js, "facts").
//
// `match` is a case-insensitive pattern tested against VTU course titles (data/vtu-2022) to find
// the courses and electives that fit the track. It only reads titles; it never invents courses.

export const TRACKS = [
  {
    id: 'software',
    name: 'Software Development',
    tagline: 'Build the core of products; the classic placement path at product companies.',
    roles: ['Software engineer', 'Backend developer', 'SDE intern'],
    what: 'You turn problems into correct, fast code: data structures, algorithms, clean design and teamwork on large codebases.',
    match: /algorithm|data structures|object oriented|software engineering|database management|operating systems|computer networks|discrete mathematical|graph theory|theory of computation|principles of programming|c programming|programming using c|c\+\+|java\b|introduction to python programming|\bgit\b|unix system programming/i,
    languages: ['c', 'cpp', 'java', 'python'],
    skills: ['prog-basics', 'oop', 'dsa', 'algorithms', 'sql', 'os', 'networks', 'git', 'system-design'],
    nptel: ['Data Structures and Algorithms', 'Programming in Java', 'Design and Analysis of Algorithms', 'Database Management Systems'],
    own: {
      1: ['Get very comfortable in one language (C, then Java or Python).', 'Solve 2–3 small problems a week: loops, arrays, strings.'],
      2: ['Data structures in depth: arrays, linked lists, stacks, queues, trees, graphs.', 'Start a regular problem-solving habit by topic.', 'Learn Git and put your code on GitHub.'],
      3: ['Algorithms: sorting, searching, recursion, greedy, dynamic programming.', 'Build one real project with a database and a team.', 'Revise OS, DBMS and networks — interviews ask them.'],
      4: ['Mock interviews and timed coding rounds.', 'Basics of system design: caching, load balancing, databases.', 'Internship or a project you can explain end to end.']
    }
  },
  {
    id: 'web',
    name: 'Web & App Development',
    tagline: 'Websites and mobile apps that people actually use.',
    roles: ['Frontend developer', 'Full-stack developer', 'Mobile app developer'],
    what: 'You build what users see and touch, and the servers behind it: pages, APIs, databases, deployment.',
    match: /\bweb\b|react|mern|mobile application|flutter|ui\/ux|php|advanced java|mongodb|javascript|object oriented programming with java/i,
    languages: ['javascript', 'java', 'php', 'sql'],
    skills: ['html-css', 'javascript', 'react', 'backend', 'sql', 'rest-api', 'git', 'deployment', 'ui-ux'],
    nptel: ['Modern Application Development', 'Programming in Java', 'Database Management Systems', 'Human–Computer Interaction'],
    own: {
      1: ['HTML and CSS: build and publish a personal page.', 'JavaScript basics: variables, functions, the DOM.'],
      2: ['A frontend framework (React) and a backend (Node/Express or Java).', 'SQL and one NoSQL database.', 'Git, GitHub and deploying a small app.'],
      3: ['A full-stack project with login, a database and an API.', 'UI/UX basics: layouts, accessibility, responsive design.', 'Optional: a mobile app (Flutter or Android).'],
      4: ['Polish 2–3 portfolio projects with live links.', 'Testing, performance and security basics for web apps.', 'Internship or freelance work you can show.']
    }
  },
  {
    id: 'aiml',
    name: 'AI & Machine Learning',
    tagline: 'Programs that learn from data — vision, language, prediction.',
    roles: ['ML engineer', 'AI engineer', 'Research intern'],
    what: 'You prepare data, train and evaluate models, and put them into real use. Strong maths and Python help.',
    match: /artificial intelligence|machine learning|deep learning|natural language|computer vision|generative ai|human-centred ai|reinforcement|information retrieval|public policy for ai|mathematics|python/i,
    languages: ['python'],
    skills: ['python', 'maths', 'stats', 'pandas', 'ml', 'dl', 'nlp-cv', 'git'],
    nptel: ['Introduction to Machine Learning', 'Deep Learning', 'Natural Language Processing', 'Probability and Statistics'],
    own: {
      1: ['Python well: lists, dictionaries, functions, files.', 'Take the maths courses seriously — matrices and calculus come back in ML.'],
      2: ['Probability and statistics.', 'NumPy and Pandas on real datasets.', 'Your first ML models with scikit-learn.'],
      3: ['Deep learning basics (neural networks, CNNs).', 'One applied project: images, text or prediction.', 'Read model evaluation carefully: overfitting, validation, metrics.'],
      4: ['A specialisation: NLP, computer vision or generative AI.', 'Deploy a model behind an API.', 'Research or industry internship; write up your results.']
    }
  },
  {
    id: 'data',
    name: 'Data Science & Analytics',
    tagline: 'Find answers in data and explain them with charts.',
    roles: ['Data analyst', 'Business analyst', 'Data engineer'],
    what: 'You collect, clean and query data, find patterns, and present them so others can decide.',
    match: /data analytics|data visuali[sz]ation|data science|exploratory data|big data|business analytics|data engineering|time series|social network analysis|database|dbms|mongodb|r programming|\bscala\b|julia|excel|mathematics|python/i,
    languages: ['python', 'sql'],
    skills: ['python', 'sql', 'stats', 'excel', 'pandas', 'viz', 'big-data', 'dashboards', 'git'],
    nptel: ['Python for Data Science', 'Data Analytics with Python', 'Probability and Statistics', 'Database Management Systems'],
    own: {
      1: ['Excel properly: formulas, pivot tables, charts.', 'Python basics.'],
      2: ['SQL — joins, grouping, window functions.', 'Statistics: averages, spread, distributions, testing.', 'Pandas for cleaning and analysis.'],
      3: ['Visualisation (Matplotlib, a BI tool such as Power BI or Tableau).', 'Two analysis projects on public datasets, written up clearly.', 'Big data basics (Spark).'],
      4: ['A dashboard project that answers a real question.', 'Data engineering basics: pipelines, scheduling.', 'Internship; practise explaining findings to non-technical people.']
    }
  },
  {
    id: 'cloud',
    name: 'Cloud & DevOps',
    tagline: 'Keep software running reliably for many users.',
    roles: ['DevOps engineer', 'Cloud engineer', 'Site reliability engineer'],
    what: 'You automate building, testing and deploying software, and run it on cloud servers that stay up.',
    match: /devops|cloud|distributed systems|\bgit\b|unix|parallel computing|capacity planning|green it|mlops|operating systems|computer networks/i,
    languages: ['python', 'go'],
    skills: ['linux', 'networks', 'git', 'scripting', 'docker', 'ci-cd', 'cloud-platform', 'kubernetes'],
    nptel: ['Cloud Computing', 'Computer Networks and Internet Protocol', 'Introduction to Operating Systems'],
    own: {
      1: ['Use Linux daily: the terminal, files, permissions.', 'One scripting language (Python or Bash).'],
      2: ['Networking basics: IP, DNS, HTTP, ports.', 'Git in depth.', 'Docker: package and run an app in a container.'],
      3: ['CI/CD: test and deploy automatically on every push.', 'One cloud platform\'s free tier (AWS, Azure or GCP).', 'Monitoring and logs.'],
      4: ['Kubernetes basics.', 'Infrastructure as code (for example Terraform).', 'A cloud certification\'s foundation level, if it fits your plan.']
    }
  },
  {
    id: 'security',
    name: 'Cybersecurity',
    tagline: 'Find weaknesses before attackers do.',
    roles: ['Security analyst', 'Penetration tester', 'SOC engineer'],
    what: 'You understand how systems and networks work well enough to find, explain and fix how they break.',
    match: /security|blockchain|computer networks|cyber|privacy|cryptograph/i,
    languages: ['python', 'c'],
    skills: ['networks', 'linux', 'python', 'web-security', 'crypto', 'os', 'ctf', 'cyber'],
    nptel: ['Cryptography and Network Security', 'Computer Networks and Internet Protocol', 'Ethical Hacking'],
    own: {
      1: ['Linux and the terminal.', 'Python for small tools and scripts.'],
      2: ['Networking in depth: TCP/IP, DNS, HTTP, Wireshark.', 'How the web works and the common web attacks (OWASP Top 10).'],
      3: ['Capture-the-flag (CTF) practice on legal training platforms.', 'Cryptography basics.', 'Operating-system internals and permissions.'],
      4: ['Pick a side: offensive (testing) or defensive (monitoring, response).', 'Cloud security basics.', 'Learn the law and ethics — only ever test systems you are allowed to.']
    }
  },
  {
    id: 'systems',
    name: 'Embedded Systems & IoT',
    tagline: 'Code that runs on devices, sensors and hardware.',
    roles: ['Embedded software engineer', 'IoT developer', 'Firmware engineer'],
    what: 'You write efficient code close to the hardware: microcontrollers, sensors, operating systems and devices.',
    match: /microcontroller|operating systems|unix|compiler|parallel|digital design|computer organization|file structures|principles of programming languages|embedded|internet of things|\biot\b|electronics|electrical|c programming|programming using c|c\+\+/i,
    languages: ['c', 'cpp', 'rust'],
    skills: ['c', 'electronics', 'microcontrollers', 'embedded-c', 'os', 'linux', 'iot', 'rtos'],
    nptel: ['Embedded Systems Design', 'Introduction to Internet of Things', 'Microprocessors and Microcontrollers'],
    own: {
      1: ['C very well, including pointers and bit operations.', 'Basic electronics: voltage, current, simple circuits.'],
      2: ['An Arduino or ESP32 project with a sensor.', 'Computer organisation and how memory works.'],
      3: ['Embedded C on a microcontroller; serial, I2C, SPI.', 'Operating-system concepts; try an RTOS.', 'An IoT project that sends sensor data to the cloud.'],
      4: ['Linux on a single-board computer (for example Raspberry Pi).', 'Debugging tools and reading datasheets.', 'Internship at a hardware or automotive company.']
    }
  }
];

export const TRACK_IDS = TRACKS.map((t) => t.id);
export const trackById = (id) => TRACKS.find((t) => t.id === id) || null;

// ---- skills -------------------------------------------------------------------------------------
// `evidence` says what in CodeOrbit can verify the skill:
//   learn: { languages, chapters } — Learning Mode chapters mastered in any of these languages
//   path:  { courses, lessons }    — Study Path lessons passed in any of these first-year courses
// A skill with no evidence rule can only be marked by the student ("I've learned this").
export const SKILLS = {
  'prog-basics': { label: 'Programming basics (variables, loops, functions)', evidence: { learn: { languages: '*', chapters: 3 }, path: { courses: ['BPOPS103', 'BESCK104E', 'BPLCK105A', 'BPLCK105B', 'BPLCK105C', 'BPLCK105D'], lessons: 3 } } },
  c: { label: 'C programming', evidence: { learn: { languages: ['c'], chapters: 3 }, path: { courses: ['BPOPS103', 'BESCK104E'], lessons: 3 } } },
  python: { label: 'Python', evidence: { learn: { languages: ['python'], chapters: 3 }, path: { courses: ['BPLCK105B'], lessons: 3 } } },
  oop: { label: 'Object-oriented programming (Java or C++)', evidence: { learn: { languages: ['java', 'cpp'], chapters: 3 }, path: { courses: ['BPLCK105C', 'BPLCK105D', 'BCS306A', 'BCS306B'], lessons: 3 } } },
  javascript: { label: 'JavaScript', evidence: { learn: { languages: ['javascript'], chapters: 3 }, path: { courses: ['BPLCK105A'], lessons: 3 } } },
  'html-css': { label: 'HTML & CSS', evidence: { path: { courses: ['BPLCK105A'], lessons: 2 } } },
  sql: { label: 'SQL and databases', evidence: { learn: { languages: ['sql'], chapters: 3 }, path: { courses: ['BCS403', 'BCS755A'], lessons: 4 } } },
  maths: { label: 'Engineering maths (calculus, matrices)', evidence: { path: { courses: ['BMATS101', 'BMATS201'], lessons: 4 } } },
  electronics: { label: 'Basic electronics', evidence: { path: { courses: ['BESCK104C', 'BESCK104B', '22ETC15J'], lessons: 3 } } },
  iot: { label: 'Internet of Things', evidence: { path: { courses: ['BETCK105H'], lessons: 3 } } },
  cyber: { label: 'Cyber security basics', evidence: { path: { courses: ['BETCK105I'], lessons: 3 } } },
  dsa: { label: 'Data structures', evidence: { path: { courses: ['BCS304', 'BCS654A'], lessons: 4 } } },
  algorithms: { label: 'Algorithms & problem solving', evidence: { path: { courses: ['BCS401', 'BCS755B'], lessons: 4 } } },
  os: { label: 'Operating systems', evidence: { path: { courses: ['BCS303', 'BCS654B'], lessons: 4 } } },
  networks: { label: 'Computer networks', evidence: { path: { courses: ['BCS502'], lessons: 4 } } },
  git: { label: 'Git & GitHub', evidence: { path: { courses: ['BCS358C'], lessons: 3 } } },
  'system-design': { label: 'System design basics' },
  react: { label: 'A frontend framework (React)' },
  backend: { label: 'A backend (Node/Express or Java)' },
  'rest-api': { label: 'REST APIs' },
  deployment: { label: 'Deploying an app' },
  'ui-ux': { label: 'UI/UX basics' },
  stats: { label: 'Probability & statistics', evidence: { path: { courses: ['BCS301', 'BAI515E', 'BAI613D'], lessons: 4 } } },
  pandas: { label: 'NumPy & Pandas' },
  ml: { label: 'Machine learning algorithms', evidence: { path: { courses: ['BCS602', 'BAI602', 'BAI702'], lessons: 4 } } },
  dl: { label: 'Deep learning', evidence: { path: { courses: ['BCS714A', 'BAI701'], lessons: 4 } } },
  'nlp-cv': { label: 'NLP or computer vision', evidence: { path: { courses: ['BCS714B', 'BAI601', 'BCS613B', 'BAI515A'], lessons: 4 } } },
  excel: { label: 'Excel (formulas, pivots, charts)' },
  viz: { label: 'Data visualisation', evidence: { path: { courses: ['BCS358D'], lessons: 3 } } },
  'big-data': { label: 'Big data basics (Spark)', evidence: { path: { courses: ['BCS714D'], lessons: 4 } } },
  dashboards: { label: 'Dashboards (Power BI / Tableau)' },
  linux: { label: 'Linux & the terminal', evidence: { path: { courses: ['BCS515C'], lessons: 4 } } },
  scripting: { label: 'Scripting (Python or Bash)' },
  docker: { label: 'Docker & containers' },
  'ci-cd': { label: 'CI/CD pipelines' },
  'cloud-platform': { label: 'A cloud platform (AWS/Azure/GCP)', evidence: { path: { courses: ['BIS613D'], lessons: 4 } } },
  kubernetes: { label: 'Kubernetes basics' },
  'web-security': { label: 'Web security (OWASP Top 10)' },
  crypto: { label: 'Cryptography basics', evidence: { path: { courses: ['BCR701', 'BAD703'], lessons: 4 } } },
  ctf: { label: 'CTF practice' },
  microcontrollers: { label: 'Microcontrollers', evidence: { path: { courses: ['BCS402'], lessons: 4 } } },
  'embedded-c': { label: 'Embedded C', evidence: { path: { courses: ['BCS402'], lessons: 4 } } },
  rtos: { label: 'Real-time operating systems' }
};

// ---- the interest quiz --------------------------------------------------------------------------
// Each option adds weight to one or more tracks. Plain-language, no right answers.
export const QUESTIONS = [
  {
    id: 'build', text: 'Which would you most enjoy building?',
    options: [
      { id: 'a', text: 'A website or mobile app lots of people use', tracks: { web: 2 } },
      { id: 'b', text: 'A program that learns to recognise faces or text', tracks: { aiml: 2 } },
      { id: 'c', text: 'A dashboard that finds patterns in numbers', tracks: { data: 2 } },
      { id: 'd', text: 'A system that keeps running for millions of users', tracks: { cloud: 2 } },
      { id: 'e', text: 'A way to stop hackers getting in', tracks: { security: 2 } },
      { id: 'f', text: 'A small device — a robot, a sensor, a smart gadget', tracks: { systems: 2 } },
      { id: 'g', text: 'A fast solution to a tricky puzzle', tracks: { software: 2 } }
    ]
  },
  {
    id: 'team', text: 'In a team project, which job would you grab first?',
    options: [
      { id: 'a', text: 'Designing how the screens look and feel', tracks: { web: 2 } },
      { id: 'b', text: 'Training and testing the model', tracks: { aiml: 2 } },
      { id: 'c', text: 'Cleaning the data and making charts', tracks: { data: 2 } },
      { id: 'd', text: 'Setting up servers, deployment and automation', tracks: { cloud: 2 } },
      { id: 'e', text: 'Testing it for weak spots', tracks: { security: 2 } },
      { id: 'f', text: 'Wiring up the hardware', tracks: { systems: 2 } },
      { id: 'g', text: 'Writing the core logic and making it fast', tracks: { software: 2 } }
    ]
  },
  {
    id: 'maths', text: 'How do you feel about maths — probability, matrices, statistics?',
    options: [
      { id: 'a', text: 'I enjoy it', tracks: { aiml: 2, data: 2 } },
      { id: 'b', text: 'It\'s fine when it\'s useful', tracks: { aiml: 1, data: 1, software: 1 } },
      { id: 'c', text: 'I\'d rather avoid it', tracks: { web: 1, cloud: 1, security: 1 } }
    ]
  },
  {
    id: 'subject', text: 'Which subject have you liked most so far?',
    options: [
      { id: 'a', text: 'Programming / coding', tracks: { software: 2, web: 1 } },
      { id: 'b', text: 'Mathematics', tracks: { aiml: 1, data: 2 } },
      { id: 'c', text: 'Electronics, electrical or physics', tracks: { systems: 2 } },
      { id: 'd', text: 'Computers, the internet and networks', tracks: { cloud: 1, security: 2 } }
    ]
  },
  {
    id: 'broken', text: 'An app is slow or broken. What do you want to know first?',
    options: [
      { id: 'a', text: 'How it\'s built inside, and why it fails', tracks: { systems: 1, software: 1 } },
      { id: 'b', text: 'What the server, network or logs say', tracks: { cloud: 2, security: 1 } },
      { id: 'c', text: 'How the screens could be better', tracks: { web: 2 } },
      { id: 'd', text: 'What data it collects and what that shows', tracks: { data: 1, security: 1, aiml: 1 } }
    ]
  },
  {
    id: 'day', text: 'Which sounds like a good day at work?',
    options: [
      { id: 'a', text: 'Shipping a new feature that users can see', tracks: { web: 2 } },
      { id: 'b', text: 'An experiment where the model finally works', tracks: { aiml: 2 } },
      { id: 'c', text: 'Explaining a finding to a manager with a chart', tracks: { data: 2 } },
      { id: 'd', text: 'Automating something that used to take hours', tracks: { cloud: 2 } },
      { id: 'e', text: 'Finding a security bug before attackers do', tracks: { security: 2 } },
      { id: 'f', text: 'Getting a device to work in the real world', tracks: { systems: 2 } },
      { id: 'g', text: 'Cracking a hard algorithm problem', tracks: { software: 2 } }
    ]
  },
  {
    id: 'learn', text: 'How do you like to learn?',
    options: [
      { id: 'a', text: 'By building something visible quickly', tracks: { web: 2 } },
      { id: 'b', text: 'By understanding the theory deeply', tracks: { aiml: 1, software: 1 } },
      { id: 'c', text: 'By taking things apart to see how they work', tracks: { security: 1, systems: 2 } },
      { id: 'd', text: 'By trying tools and following setups', tracks: { cloud: 2, data: 1 } }
    ]
  },
  {
    id: 'job', text: 'What matters most to you in a first job?',
    options: [
      { id: 'a', text: 'Product companies with tough coding interviews', tracks: { software: 2 } },
      { id: 'b', text: 'Working on the newest technology, like AI', tracks: { aiml: 2 } },
      { id: 'c', text: 'Many kinds of companies, from startups to banks', tracks: { web: 1, data: 1, cloud: 1, security: 1 } },
      { id: 'd', text: 'Working close to hardware and devices', tracks: { systems: 2 } }
    ]
  }
];

export const BRANCHES = [
  { id: 'cse', label: 'Computer Science & Engineering (CSE)' },
  { id: 'aiml', label: 'Artificial Intelligence & Machine Learning (AI&ML)' }
];

// Learning Mode languages and the tracks practice in them counts toward.
export const LANGUAGE_TRACKS = {
  python: ['aiml', 'data', 'software'],
  javascript: ['web'],
  java: ['software', 'web'],
  c: ['systems', 'software'],
  cpp: ['software', 'systems'],
  sql: ['data', 'web'],
  go: ['cloud'],
  rust: ['systems'],
  csharp: ['software'],
  php: ['web'],
  ruby: ['web']
};
