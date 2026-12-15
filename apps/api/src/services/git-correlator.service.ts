import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BusFactorEntry, MatchedCommit } from '@vantage/shared';

const execFileAsync = promisify(execFile);

export interface GitHeadInfo {
  branch: string;
  commitHash: string;
  commitMessage: string;
}

async function runGit(repoPath: string, args: string[]): Promise<string> {
  if (!repoPath || !fs.existsSync(path.join(repoPath, '.git'))) {
    return '';
  }

  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: repoPath,
      timeout: 8000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout.trim();
  } catch {
    return '';
  }
}

export async function readRepoHead(repoPath: string): Promise<GitHeadInfo> {
  const branch = (await runGit(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD'])) || 'local';
  const commitLine = await runGit(repoPath, ['log', '-1', '--pretty=format:%h|%s']);
  const [commitHash = 'local', commitMessage = 'Working tree scan'] = commitLine.split('|');
  return { branch, commitHash, commitMessage };
}

/**
 * Matches an incident's route, stack frames, and error message tokens against recent local git commits
 * using read-only `git log`.
 */
export async function correlateCommitsToIncident(params: {
  repoPath: string;
  route: string;
  stack?: string;
  message?: string;
}): Promise<MatchedCommit[]> {
  const raw = await runGit(params.repoPath, [
    'log',
    '-n',
    '40',
    '--name-only',
    '--pretty=format:===COMMIT===%h|%an|%aI|%s',
  ]);
  if (!raw) return [];

  const tokens = extractSearchTokens(params.route, params.stack, params.message);
  const blocks = raw.split('===COMMIT===').filter(Boolean);
  const scored: MatchedCommit[] = [];

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const header = lines[0] ?? '';
    const [hash, author, date, ...msgParts] = header.split('|');
    if (!hash || !author) continue;

    const commitMessage = msgParts.join('|');
    const files = lines.slice(1).slice(0, 12);
    const haystack = `${commitMessage} ${files.join(' ')}`.toLowerCase();

    const hits = tokens.filter((t) => haystack.includes(t));
    if (hits.length === 0) continue;

    scored.push({
      hash,
      author,
      date: date || new Date().toISOString(),
      message: commitMessage,
      files,
      matchReason: `Matched tokens: ${hits.slice(0, 4).join(', ')}`,
      score: Math.min(100, hits.length * 22 + 25),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 4);
}

/**
 * Computes author concentration across recent git history to spotlight single-owner critical modules.
 */
export async function analyzeGitBusFactor(
  repoPath: string,
  limit = 20,
): Promise<BusFactorEntry[]> {
  const raw = await runGit(repoPath, [
    'log',
    '-n',
    '220',
    '--name-only',
    '--pretty=format:===AUTH===%an',
  ]);
  if (!raw) return [];

  const fileAuthors = new Map<string, Map<string, number>>();
  const blocks = raw.split('===AUTH===').filter(Boolean);

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const author = lines[0] ?? 'unknown';
    for (const file of lines.slice(1)) {
      if (!/\.(ts|tsx|html|js)$/i.test(file) || /\.(spec|test)\.ts$/i.test(file)) continue;
      let authorMap = fileAuthors.get(file);
      if (!authorMap) {
        authorMap = new Map<string, number>();
        fileAuthors.set(file, authorMap);
      }
      authorMap.set(author, (authorMap.get(author) ?? 0) + 1);
    }
  }

  const entries: BusFactorEntry[] = [];
  for (const [filePath, authors] of fileAuthors.entries()) {
    const sortedAuthors = Array.from(authors.entries()).sort((a, b) => b[1] - a[1]);
    const totalCommits = sortedAuthors.reduce((acc, [, n]) => acc + n, 0);
    if (totalCommits < 2) continue;

    const [topAuthor, topCount] = sortedAuthors[0]!;
    const sharePct = Math.round((topCount / totalCommits) * 100);
    const parts = filePath.split('/');
    const moduleGroup = parts.slice(0, Math.min(4, parts.length - 1)).join('/') || 'root';

    const risk: BusFactorEntry['risk'] =
      sortedAuthors.length === 1 || sharePct >= 85
        ? 'single_owner'
        : sortedAuthors.length === 2 && sharePct >= 70
          ? 'low_redundancy'
          : 'healthy';

    entries.push({
      filePath,
      moduleGroup,
      totalCommits,
      authorCount: sortedAuthors.length,
      topAuthor,
      topAuthorSharePct: sharePct,
      risk,
    });
  }

  const riskRank: Record<BusFactorEntry['risk'], number> = {
    single_owner: 0,
    low_redundancy: 1,
    healthy: 2,
  };

  return entries
    .sort((a, b) => riskRank[a.risk] - riskRank[b.risk] || b.totalCommits - a.totalCommits)
    .slice(0, limit);
}

function extractSearchTokens(route: string, stack?: string, message?: string): string[] {
  const combined = `${route} ${stack ?? ''} ${message ?? ''}`;
  const rawTokens = combined
    .toLowerCase()
    .split(/[^a-z0-9_-]+/)
    .filter((tok) => tok.length >= 4 && !['http', 'https', 'localhost', 'error', 'null', 'undefined', 'angular', 'chunk'].includes(tok));

  return Array.from(new Set(rawTokens)).slice(0, 15);
}
