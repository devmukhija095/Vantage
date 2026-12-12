import { describe, expect, it } from 'vitest';
import {
  CommandRequestSchema,
  OnboardingSchema,
  normalizeSemver,
  parsePackageJsonDependencies,
} from '../schemas.js';

describe('shared schemas & Stack Sync parser', () => {
  it('parses dependencies and devDependencies without duplicating shared names', () => {
    const sample = JSON.stringify({
      name: 'demo-app',
      dependencies: {
        '@angular/core': '^19.2.0',
        rxjs: '~7.8.1',
      },
      devDependencies: {
        '@angular/core': '^19.2.0',
        vitest: '^3.0.0',
      },
    });

    const deps = parsePackageJsonDependencies(sample);
    expect(deps).toHaveLength(3);
    expect(deps.find((d) => d.packageName === '@angular/core')?.currentVersion).toBe('19.2.0');
    expect(deps.find((d) => d.packageName === 'rxjs')?.currentVersion).toBe('7.8.1');
    expect(deps.find((d) => d.packageName === 'vitest')?.source).toBe('package_json');
  });

  it('normalizes semver prefixes cleanly', () => {
    expect(normalizeSemver('^19.1.0')).toBe('19.1.0');
    expect(normalizeSemver('v22.17.0')).toBe('22.17.0');
    expect(normalizeSemver('~5.7.3')).toBe('5.7.3');
  });

  it('validates onboarding and command payloads', () => {
    const onboarding = OnboardingSchema.parse({
      email: 'devmukhija999@gmail.com',
      techStack: ['Angular', 'TypeScript', 'GenAI'],
    });
    expect(onboarding.skillLevel).toBe('intermediate');
    expect(onboarding.rolePack).toBe('developer');

    const cmd = CommandRequestSchema.parse({
      userId: 'user-1',
      transcript: 'Research Angular 19 breaking changes in the background',
    });
    expect(cmd.inputMode).toBe('text');
  });
});
