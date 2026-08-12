import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { isValidFilePath } from '../utils/sanitize.js';

const execFileAsync = promisify(execFile);

export class GitHubError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'nothing_to_export' | 'git_failed' | 'push_rejected'
  }
}

function scratchDirFor(roomId) {
  return path.join(config.dataDir, 'git-export', roomId);
}

// Strips a token out of any string before it can reach a log line or an API
// error response — git's own error output sometimes echoes the full remote
// URL (embedded token included) back on failure.
function redact(text, token) {
  return token ? text.split(token).join('«redacted»') : text;
}

async function runGit(args, cwd, { env = {}, token } = {}) {
  try {
    return await execFileAsync('git', args, { cwd, env: { ...process.env, ...env } });
  } catch (err) {
    const message = redact(err.stderr || err.message, token);
    throw new GitHubError('git_failed', `git ${args[0]} failed: ${message}`);
  }
}

// Writes exactly the added/modified files and removes exactly the removed
// ones — deliberately not a full-directory wipe+rewrite (unlike
// appHost.js's writeFilesToDir), since that would destroy .git between commits.
function applyDiffToDir(dir, files, diff) {
  const contentByPath = new Map(files.map((f) => [f.path, f.content]));
  for (const p of [...diff.added, ...diff.modified]) {
    if (!isValidFilePath(p)) continue;
    const fullPath = path.join(dir, p);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, contentByPath.get(p), 'utf8');
  }
  for (const p of diff.removed) {
    if (!isValidFilePath(p)) continue;
    fs.rmSync(path.join(dir, p), { force: true });
  }
}

function authorEmail(userId) {
  if (userId === 'ai-copilot') return 'ai-copilot@codeorbit.local';
  if (!userId) return 'history@codeorbit.local';
  return `${userId}@codeorbit.local`; // never a real email in a potentially-public repo
}

// Runs the full commit-history construction + push for one export. `commits`
// is gitExport.js's planCommits() output — each {files, diff, message,
// authorName, authorUserId, at}. Builds a fresh local repo from scratch every
// time (an export regenerates history from current replay-log state, it
// doesn't try to reconcile with a previous export's commits) and pushes with
// a plain (non-forced) push — if the remote branch already has unrelated
// history, this fails cleanly rather than silently overwriting someone else's
// work; the caller decides whether to retry with force.
export async function exportRoomToGitHub(roomId, commits, { owner, repo, defaultBranch = 'main', token, force = false }) {
  if (commits.length === 0) {
    throw new GitHubError('nothing_to_export', 'This room has no recorded history to export yet.');
  }

  const dir = scratchDirFor(roomId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  await runGit(['init', '-b', defaultBranch], dir);
  await runGit(['config', 'user.name', 'CodeOrbit Export'], dir);
  await runGit(['config', 'user.email', 'export@codeorbit.local'], dir);

  let committed = 0;
  for (const commit of commits) {
    applyDiffToDir(dir, commit.files, commit.diff);
    const { added, modified, removed } = commit.diff;
    if (added.length === 0 && modified.length === 0 && removed.length === 0) continue; // nothing changed at this point — skip an empty commit

    await runGit(['add', '-A'], dir);
    const isoDate = new Date(commit.at).toISOString();
    await runGit(['commit', '-m', commit.message], dir, {
      env: {
        GIT_AUTHOR_NAME: commit.authorName, GIT_AUTHOR_EMAIL: authorEmail(commit.authorUserId), GIT_AUTHOR_DATE: isoDate,
        GIT_COMMITTER_NAME: commit.authorName, GIT_COMMITTER_EMAIL: authorEmail(commit.authorUserId), GIT_COMMITTER_DATE: isoDate
      }
    });
    committed++;
  }

  if (committed === 0) {
    throw new GitHubError('nothing_to_export', 'Nothing in this room\'s history produced an actual file change to commit.');
  }

  const remoteUrl = `https://${token}@github.com/${owner}/${repo}.git`;
  await runGit(['remote', 'add', 'origin', remoteUrl], dir, { token });
  try {
    await runGit(['push', ...(force ? ['--force'] : []), '-u', 'origin', defaultBranch], dir, { token });
  } catch (err) {
    if (!force && /rejected|non-fast-forward/i.test(err.message)) {
      throw new GitHubError('push_rejected',
        'GitHub rejected the push because the target branch already has commits that don\'t share history with this export. ' +
        'Use an empty repository, or explicitly confirm a force-push if overwriting it is intended.');
    }
    throw err;
  }

  fs.rmSync(dir, { recursive: true, force: true });
  return { commitCount: committed, url: `https://github.com/${owner}/${repo}` };
}
