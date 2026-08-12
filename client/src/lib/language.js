// Extension -> language id. Mirrors server/src/utils/language.js — deliberately
// duplicated since no shared package exists between the two workspaces.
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
