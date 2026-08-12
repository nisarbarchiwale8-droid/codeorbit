// Detects which file in a project is the "entry point" — reused by Piston (Run
// button) and, later, app hosting. `files` is [{path, content}].
export function detectEntry(files, { preferredLanguage } = {}) {
  if (files.length === 0) return null;

  const pkgFile = files.find((f) => f.path === 'package.json' || f.path.endsWith('/package.json'));
  if (pkgFile) {
    try {
      const pkg = JSON.parse(pkgFile.content);
      const dir = pkgFile.path.includes('/') ? pkgFile.path.slice(0, pkgFile.path.lastIndexOf('/') + 1) : '';
      const mainPath = pkg.main ? `${dir}${pkg.main}` : null;
      if (mainPath && files.some((f) => f.path === mainPath)) return mainPath;
    } catch {
      // malformed package.json — fall through to convention-based detection
    }
  }

  const conventional = files.find((f) => /(^|\/)(main|index)\.[A-Za-z0-9]+$/.test(f.path));
  if (conventional) return conventional.path;

  if (preferredLanguage) {
    const sameLanguage = files.find((f) => extensionMatchesLanguage(f.path, preferredLanguage));
    if (sameLanguage) return sameLanguage.path;
  }

  return files[0].path;
}

const LANGUAGE_EXTENSIONS = {
  javascript: ['js', 'jsx', 'mjs', 'cjs'], typescript: ['ts', 'tsx'], python: ['py'],
  java: ['java'], c: ['c'], cpp: ['cpp', 'cc', 'cxx'], csharp: ['cs'], go: ['go'],
  rust: ['rs'], php: ['php'], ruby: ['rb']
};

function extensionMatchesLanguage(path, language) {
  const ext = path.split('.').pop().toLowerCase();
  return (LANGUAGE_EXTENSIONS[language] || []).includes(ext);
}
