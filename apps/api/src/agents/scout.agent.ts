import { randomUUID } from 'node:crypto';
import type { JobLead, StackAlert, StackDependency, UserProfile } from '@vantage/shared';
import { fetchJobListings } from '../services/sources/jobs-feed.client.js';
import { fetchNpmPackageSnapshot } from '../services/sources/npm-registry.client.js';
import { queryOsvVulnerabilities } from '../services/sources/osv.client.js';
import { searchWebWithTavily, hitsToCitations, type SearchHit } from '../services/sources/tavily.client.js';

/**
 * Scout Agent:
 * - Gathers live tech updates & official sources for Analyst
 * - Feature #1: Scans job/freelance feeds and scores stack matches
 * - Feature #10: Scans synced dependencies against npm Registry + OSV.dev for breaking/CVE alerts
 */
export class ScoutAgent {
  public async gatherSources(query: string, profile: UserProfile): Promise<SearchHit[]> {
    const stackHint = profile.techStack.slice(0, 3).join(' ');
    const enrichedQuery = stackHint ? `${query} ${stackHint}` : query;
    return searchWebWithTavily(enrichedQuery, 6);
  }

  public async scanJobLeads(profile: UserProfile): Promise<JobLead[]> {
    const keywords = profile.techStack.length > 0 ? profile.techStack : ['Angular', 'TypeScript'];
    const listings = await fetchJobListings(keywords, 12);

    return listings.slice(0, 5).map((item) => {
      const lowerText = `${item.title} ${item.description}`.toLowerCase();
      const matchedSkills = keywords.filter((skill) => lowerText.includes(skill.toLowerCase()));
      const matchScore = Math.min(98, 55 + matchedSkills.length * 14);

      return {
        id: randomUUID(),
        userId: profile.id,
        title: item.title,
        company: item.company,
        source: item.source,
        applyUrl: item.applyUrl,
        location: item.location,
        compensation: item.compensation,
        matchScore,
        matchReason:
          matchedSkills.length > 0
            ? `Matches your stack: ${matchedSkills.join(', ')}`
            : `Relevant ${profile.rolePack} opening`,
        draftedAnswers: [
          {
            question: 'Why are you a strong fit for this role?',
            answer: `I build production applications using ${keywords.join(', ')} at a ${profile.skillLevel} level and can contribute immediately to ${item.company}.`,
          },
        ],
        status: 'new',
        createdAt: new Date().toISOString(),
      };
    });
  }

  public async scanStackAlerts(
    userId: string,
    dependencies: StackDependency[],
  ): Promise<StackAlert[]> {
    const alerts: StackAlert[] = [];

    for (const dep of dependencies.slice(0, 20)) {
      if (dep.ecosystem !== 'npm') continue;

      const [npmSnap, vulns] = await Promise.all([
        fetchNpmPackageSnapshot(dep.packageName),
        queryOsvVulnerabilities({
          packageName: dep.packageName,
          version: dep.currentVersion,
          ecosystem: 'npm',
        }),
      ]);

      for (const vuln of vulns) {
        alerts.push({
          id: randomUUID(),
          userId,
          packageName: dep.packageName,
          currentVersion: dep.currentVersion,
          latestVersion: npmSnap?.latestVersion ?? dep.currentVersion,
          severity: vuln.severity,
          isBreaking: false,
          isCve: true,
          cveId: vuln.id,
          summary: vuln.summary,
          impactReason: `Installed version ${dep.currentVersion} is affected by ${vuln.id}.`,
          migrationSnippet: npmSnap?.latestVersion
            ? `npm install ${dep.packageName}@${npmSnap.latestVersion}`
            : undefined,
          sourceUrl: vuln.referenceUrl,
          publishedAt: vuln.publishedAt,
          acknowledged: false,
          createdAt: new Date().toISOString(),
        });
      }

      const currentMajor = Number.parseInt(dep.currentVersion.split('.')[0] ?? '', 10);
      const latestMajor = Number.parseInt((npmSnap?.latestVersion ?? '').split('.')[0] ?? '', 10);

      if (npmSnap?.deprecatedMessage || (!Number.isNaN(currentMajor) && !Number.isNaN(latestMajor) && latestMajor > currentMajor)) {
        alerts.push({
          id: randomUUID(),
          userId,
          packageName: dep.packageName,
          currentVersion: dep.currentVersion,
          latestVersion: npmSnap?.latestVersion ?? dep.currentVersion,
          severity: npmSnap?.deprecatedMessage ? 'high' : 'medium',
          isBreaking: true,
          isCve: false,
          summary: npmSnap?.deprecatedMessage
            ? `Deprecated package: ${npmSnap.deprecatedMessage}`
            : `New major version ${npmSnap?.latestVersion} available (you use ${dep.currentVersion})`,
          impactReason: npmSnap?.deprecatedMessage
            ? 'Package is marked deprecated on npm.'
            : 'Major version upgrades typically include breaking API changes.',
          migrationSnippet: npmSnap?.latestVersion
            ? `npm install ${dep.packageName}@${npmSnap.latestVersion}`
            : undefined,
          sourceUrl: `https://www.npmjs.com/package/${dep.packageName}`,
          publishedAt: npmSnap?.publishedAt,
          acknowledged: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    return alerts;
  }

  public toCitations(hits: SearchHit[]) {
    return hitsToCitations(hits);
  }
}

export const scoutAgent = new ScoutAgent();
