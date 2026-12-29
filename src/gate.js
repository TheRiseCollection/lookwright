import { execFileSync } from 'node:child_process';

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
export const TRAILER = /^Approved-look: *\S.*$/m;

// Every commit in `range` that touched the baseline file must say who approved it.
// Returns the commits that don't.
export function unapproved(file, range, cwd = process.cwd()) {
  const log = git(['log', '--format=%H%x00%s%x00%B%x1e', range, '--', file], cwd);
  return log.split('\x1e').map((s) => s.trim()).filter(Boolean)
    .map((entry) => entry.split('\0'))
    .filter(([, , body]) => !TRAILER.test(body))
    .map(([sha, subject]) => ({ sha: sha.slice(0, 7), subject }));
}

// origin/main..HEAD when that holds a commit, else (on main itself, or with no origin) just the last commit.
export function defaultRange(cwd = process.cwd()) {
  for (const ref of ['origin/main', 'origin/master']) {
    try { if (git(['rev-list', '--count', `${ref}..HEAD`], cwd) !== '0') return `${ref}..HEAD`; } catch {}
  }
  try { git(['rev-parse', '--verify', '--quiet', 'HEAD~1'], cwd); return 'HEAD~1..HEAD'; } catch {}
  return 'HEAD';
}

export function shallow(cwd = process.cwd()) {
  try { return git(['rev-parse', '--is-shallow-repository'], cwd) === 'true'; } catch { return false; }
}
