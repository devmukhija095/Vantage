import { z } from 'zod';
import type { StackDependency } from './types.js';

export const SkillLevelSchema = z.enum(['beginner', 'intermediate', 'senior']);
export const RolePackSchema = z.enum(['developer', 'founder', 'student']);
export const DigestScheduleSchema = z.enum(['daily', 'weekly', 'off']);

export const OnboardingSchema = z.object({
  email: z.string().email(),
  fullName: z.string().trim().min(1).max(120).optional(),
  skillLevel: SkillLevelSchema.default('intermediate'),
  rolePack: RolePackSchema.default('developer'),
  techStack: z.array(z.string().trim().min(1).max(60)).min(1).max(25),
  digestSchedule: DigestScheduleSchema.default('daily'),
});

export const StackDependencyInputSchema = z.object({
  packageName: z.string().trim().min(1).max(120),
  currentVersion: z.string().trim().min(1).max(40),
  ecosystem: z.enum(['npm', 'pypi', 'github', 'custom']).default('npm'),
  source: z.enum(['package_json', 'requirements_txt', 'github_repo', 'manual']).default('manual'),
});

export const StackSyncSchema = z.object({
  packageJsonRaw: z.string().min(2).optional(),
  dependencies: z.array(StackDependencyInputSchema).optional(),
});

export const CommandRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  userId: z.string().min(1),
  inputMode: z.enum(['voice', 'text']).default('text'),
  transcript: z.string().trim().min(1).max(4000),
  editedFromTranscript: z.string().optional(),
  reportContextId: z.string().uuid().optional(),
});

export const EmailSendRequestSchema = z.object({
  userId: z.string().min(1),
  reportId: z.string().uuid().optional(),
  recipientEmail: z.string().email(),
  subject: z.string().trim().min(1).max(200),
  tldr: z.string().trim().min(1).max(2000).optional(),
  htmlBody: z.string().min(1).optional(),
});

export const JobLeadStatusSchema = z.object({
  status: z.enum(['new', 'saved', 'applied', 'dismissed']),
});

export const ShareReportSchema = z.object({
  isPublic: z.boolean(),
});

/**
 * Strips leading npm semver range prefixes (^, ~, >=, v) to normalize a version string.
 */
export function normalizeSemver(version: string): string {
  return version.trim().replace(/^[~^>=<\sv]+/, '') || version.trim();
}

/**
 * Extracts normalized npm dependencies from a raw package.json string for Stack Sync (#10).
 */
export function parsePackageJsonDependencies(rawJson: string): StackDependency[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid package.json JSON format');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('package.json must be a JSON object');
  }

  const record = parsed as Record<string, unknown>;
  const depBlocks = [record['dependencies'], record['devDependencies']];
  const seen = new Map<string, StackDependency>();

  for (const block of depBlocks) {
    if (!block || typeof block !== 'object') continue;
    for (const [pkg, ver] of Object.entries(block as Record<string, unknown>)) {
      if (typeof ver !== 'string' || !pkg.trim()) continue;
      if (!seen.has(pkg)) {
        seen.set(pkg, {
          packageName: pkg.trim(),
          currentVersion: normalizeSemver(ver),
          ecosystem: 'npm',
          source: 'package_json',
        });
      }
    }
  }

  return Array.from(seen.values());
}
