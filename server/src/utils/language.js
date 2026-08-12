// Extension -> language id, matching SUPPORTED_LANGUAGES in config.js. Deliberately
// duplicated in client/src/lib/language.js — no shared package exists between the
// two workspaces, and this table is small and stable enough not to warrant one.
const EXTENSION_MAP = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  py: 'python',
  java: 'java',
  c: 'c', h: 'c',
  cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  php: 'php',
  rb: 'ruby',
  sql: 'sql',
  html: 'html', htm: 'html',
  css: 'css',
  json: 'json',
  md: 'markdown', markdown: 'markdown'
};

export function inferLanguageFromPath(path) {
  const match = /\.([A-Za-z0-9]+)$/.exec(path || '');
  if (!match) return 'plaintext';
  return EXTENSION_MAP[match[1].toLowerCase()] || 'plaintext';
}

const LANGUAGE_EXTENSION = {
  javascript: 'js', typescript: 'ts', python: 'py', java: 'java', c: 'c', cpp: 'cpp',
  csharp: 'cs', go: 'go', rust: 'rs', php: 'php', ruby: 'rb', sql: 'sql', html: 'html',
  css: 'css', json: 'json', markdown: 'md', plaintext: 'txt'
};

export function defaultExtensionForLanguage(language) {
  return LANGUAGE_EXTENSION[language] || 'txt';
}
