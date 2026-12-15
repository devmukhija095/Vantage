import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import type {
  ArchitectureEdge,
  ArchitectureNode,
  DeadCodeFinding,
  DeployDiffSummary,
  RepoScanSnapshot,
  RouteGuardEntry,
  RxjsLeakFinding,
  SecurityFinding,
} from '@vantage/shared';
import { analyzeGitBusFactor, readRepoHead } from './git-correlator.service.js';
import { queryOsvVulnerabilities } from './sources/osv.client.js';

const MAX_SCAN_FILES = 450;
const PUBLIC_ROUTE_ALLOWLIST = new Set([
  '',
  '/',
  '**',
  'login',
  'signin',
  'signup',
  'forgot-password',
  'create-password',
  'otp-verify',
  'share',
  'share/:token',
  'not-found',
  '404',
]);

const DUPLICATE_LIB_FAMILIES: Array<{ name: string; packages: string[] }> = [
  { name: 'Charting Libraries', packages: ['chart.js', 'ng2-charts', 'echarts', 'ngx-echarts'] },
  { name: 'Date Libraries', packages: ['moment', 'dayjs', 'date-fns', 'luxon'] },
  { name: 'PDF / Doc Viewers', packages: ['ng2-pdf-viewer', 'pdfjs-dist', 'ngx-doc-viewer', 'mammoth'] },
  { name: 'Guided Tour Libraries', packages: ['shepherd.js', 'angular-shepherd', 'intro.js'] },
];

const HEAVY_PACKAGE_ESTIMATES_KB: Record<string, number> = {
  moment: 290,
  'pdfjs-dist': 1450,
  echarts: 980,
  'chart.js': 210,
  firebase: 420,
  lodash: 530,
  mammoth: 380,
  'livekit-client': 640,
};

interface ParsedFileFacts {
  relPath: string;
  absPath: string;
  imports: string[];
  declaredRoutes: RouteGuardEntry[];
  isService: boolean;
  isComponent: boolean;
  classNames: string[];
  serviceRefs: string[];
  endpoints: string[];
  rxjsLeaks: RxjsLeakFinding[];
  securityFindings: SecurityFinding[];
}

/**
 * Performs a strictly read-only TypeScript AST + HTML + package.json + Git history scan
 * on any frontend repository path to extract architecture graphs, route security guards,
 * RxJS leaks, dead files, bundle bloat, and reachable CVEs.
 */
export async function runReadOnlyRepoScan(params: {
  projectId: string;
  repoPath: string;
  previousScan?: RepoScanSnapshot | null;
}): Promise<RepoScanSnapshot> {
  const resolvedRoot = path.resolve(params.repoPath);
  const head = await readRepoHead(resolvedRoot);
  const srcRoot = await resolveSourceRoot(resolvedRoot);
  const tsFiles = await collectFiles(srcRoot, (name) => /\.(ts|tsx)$/i.test(name) && !/\.(spec|test|d)\.ts$/i.test(name), MAX_SCAN_FILES);

  const parsedFiles: ParsedFileFacts[] = [];
  const importedPackageNames = new Set<string>();
  const resolvedInternalTargets = new Set<string>();

  for (const absPath of tsFiles) {
    const content = await fs.readFile(absPath, 'utf8').catch(() => '');
    if (!content) continue;
    const relPath = path.relative(resolvedRoot, absPath).replace(/\\/g, '/');
    const facts = parseTypeScriptFile(relPath, absPath, content, resolvedRoot, resolvedInternalTargets);
    for (const imp of facts.imports) {
      const pkg = extractPackageName(imp);
      if (pkg) importedPackageNames.add(pkg);
    }
    parsedFiles.push(facts);
  }

  // Also scan Angular HTML templates for XSS sinks or inline anti-patterns
  const htmlFiles = await collectFiles(srcRoot, (name) => /\.html$/i.test(name), 250);
  const htmlFindings = await scanHtmlTemplates(resolvedRoot, htmlFiles);

  const routeMatrix = dedupeRouteMatrix(parsedFiles.flatMap((f) => f.declaredRoutes));
  const { nodes, edges, endpointsCount } = buildArchitectureGraph(parsedFiles, routeMatrix);

  const rxjsLeaks = parsedFiles.flatMap((f) => f.rxjsLeaks).slice(0, 80);
  const securityFindings = [
    ...parsedFiles.flatMap((f) => f.securityFindings),
    ...htmlFindings,
    ...routeMatrix
      .filter((r) => r.status === 'unprotected')
      .map((r) => ({
        filePath: r.filePath,
        kind: 'unprotected_route' as const,
        severity: 'high' as const,
        title: `Route "/${r.routePath}" has no auth/role guard`,
        detail: `Target ${r.target} is reachable without canActivate or canMatch guard.`,
        reachable: true,
      })),
  ];

  const deadItems: DeadCodeFinding[] = [];
  for (const f of parsedFiles) {
    if (
      !f.absPath.endsWith('main.ts') &&
      !f.absPath.endsWith('app.config.ts') &&
      !f.absPath.endsWith('app.routes.ts') &&
      !f.absPath.endsWith('app.component.ts') &&
      !f.absPath.endsWith('app.module.ts') &&
      f.declaredRoutes.length === 0 &&
      !resolvedInternalTargets.has(f.absPath)
    ) {
      deadItems.push({
        filePath: f.relPath,
        kind: 'unreachable_file',
        label: path.basename(f.relPath),
        detail: 'No inbound ES import or route reference detected from scanned modules.',
      });
    }
  }

  const pkgAudit = await auditPackageJson(resolvedRoot, importedPackageNames);
  deadItems.push(...pkgAudit.bloats);
  securityFindings.push(...pkgAudit.cveFindings);

  const busFactor = await analyzeGitBusFactor(resolvedRoot, 25);

  const guardedRoutes = routeMatrix.filter((r) => r.status === 'protected').length;
  const unprotectedRoutes = routeMatrix.filter((r) => r.status === 'unprotected').length;
  const reachableCveCount = pkgAudit.cveFindings.filter((c) => c.reachable).length;
  const singleOwnerFilesCount = busFactor.filter((b) => b.risk === 'single_owner').length;
  const deadFilesCount = deadItems.filter((d) => d.kind === 'unreachable_file').length;
  const duplicateLibCount = deadItems.filter((d) => d.kind === 'duplicate_library').length;
  const securitySinkCount = securityFindings.filter(
    (s) => s.kind === 'xss_sink' || s.kind === 'hardcoded_secret',
  ).length;

  const penalty =
    unprotectedRoutes * 5 +
    rxjsLeaks.length * 3 +
    reachableCveCount * 8 +
    securitySinkCount * 6 +
    duplicateLibCount * 3 +
    Math.min(12, deadFilesCount);
  const healthScore = Math.max(15, Math.min(100, 100 - penalty));

  const currentSnapshot: RepoScanSnapshot = {
    id: randomUUID(),
    projectId: params.projectId,
    repoPath: resolvedRoot,
    branch: head.branch,
    commitHash: head.commitHash,
    commitMessage: head.commitMessage,
    scannedAt: new Date().toISOString(),
    summary: {
      totalRoutes: routeMatrix.length,
      guardedRoutes,
      unprotectedRoutes,
      servicesCount: parsedFiles.filter((f) => f.isService).length,
      apiEndpointsCount: endpointsCount,
      rxjsLeakCount: rxjsLeaks.length,
      deadFilesCount,
      duplicateLibCount,
      reachableCveCount,
      securitySinkCount,
      singleOwnerFilesCount,
      healthScore,
    },
    architecture: {
      nodes,
      edges,
      routeMatrix,
      busFactor,
    },
    patrol: {
      rxjsLeaks,
      deadItems: deadItems.slice(0, 80),
      securityFindings: securityFindings.slice(0, 80),
    },
  };

  if (params.previousScan) {
    currentSnapshot.deployDiff = computeDeployDiff(params.previousScan, currentSnapshot);
  }

  return currentSnapshot;
}

function computeDeployDiff(prev: RepoScanSnapshot, curr: RepoScanSnapshot): DeployDiffSummary {
  const prevPaths = new Set(prev.architecture.routeMatrix.map((r) => r.routePath));
  const currPaths = new Set(curr.architecture.routeMatrix.map((r) => r.routePath));

  return {
    previousScanAt: prev.scannedAt,
    previousCommitHash: prev.commitHash,
    addedRoutes: Array.from(currPaths).filter((p) => !prevPaths.has(p)),
    removedRoutes: Array.from(prevPaths).filter((p) => !currPaths.has(p)),
    leakDelta: curr.summary.rxjsLeakCount - prev.summary.rxjsLeakCount,
    guardGapDelta: curr.summary.unprotectedRoutes - prev.summary.unprotectedRoutes,
    deadFileDelta: curr.summary.deadFilesCount - prev.summary.deadFilesCount,
  };
}

function parseTypeScriptFile(
  relPath: string,
  absPath: string,
  content: string,
  _repoRoot: string,
  resolvedInternalTargets: Set<string>,
): ParsedFileFacts {
  const sourceFile = ts.createSourceFile(absPath, content, ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  const declaredRoutes: RouteGuardEntry[] = [];
  const classNames: string[] = [];
  const serviceRefs: string[] = [];
  const endpoints = new Set<string>();
  const rxjsLeaks: RxjsLeakFinding[] = [];
  const securityFindings: SecurityFinding[] = [];

  let isService = false;
  let isComponent = false;
  const hasDestroyProtectionInFile =
    /takeUntilDestroyed|DestroyRef|ngOnDestroy|unsubscribe\(/.test(content);

  const dir = path.dirname(absPath);

  const visit = (node: ts.Node): void => {
    // 1. Static imports
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      imports.push(spec);
      if (spec.startsWith('.')) {
        for (const resolved of candidateImportPaths(dir, spec)) {
          resolvedInternalTargets.add(resolved);
        }
      }
    }

    // 2. Lazy dynamic imports inside routes/loadComponent/loadChildren
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const spec = node.arguments[0].text;
      if (spec.startsWith('.')) {
        for (const resolved of candidateImportPaths(dir, spec)) {
          resolvedInternalTargets.add(resolved);
        }
      }
    }

    // 3. Decorators & Classes (@Component / @Injectable / Constructor DI)
    if (ts.isClassDeclaration(node) && node.name) {
      const clsName = node.name.text;
      classNames.push(clsName);
      const modifiers = ts.getDecorators(node) ?? [];
      for (const dec of modifiers) {
        if (ts.isCallExpression(dec.expression)) {
          const decName = dec.expression.expression.getText(sourceFile);
          if (decName === 'Injectable') isService = true;
          if (decName === 'Component') isComponent = true;
        }
      }

      for (const member of node.members) {
        if (ts.isConstructorDeclaration(member)) {
          for (const param of member.parameters) {
            const typeText = param.type?.getText(sourceFile);
            if (typeText && /Service|Store|Client|Api/i.test(typeText)) {
              serviceRefs.push(typeText.replace(/<.*>/, '').trim());
            }
          }
        }
      }
    }

    // 4. Angular inject(SomeService)
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(sourceFile) === 'inject' &&
      node.arguments[0]
    ) {
      const target = node.arguments[0].getText(sourceFile).trim();
      if (/Service|Store|Client|Api/i.test(target)) {
        serviceRefs.push(target);
      }
    }

    // 5. Route definition objects { path: '...', canActivate: [...], component/loadComponent }
    if (ts.isObjectLiteralExpression(node)) {
      const routeEntry = tryExtractRouteEntry(node, sourceFile, relPath);
      if (routeEntry) {
        declaredRoutes.push(routeEntry);
      }
    }

    // 6. API endpoint strings passed to http / fetch
    if (
      ts.isCallExpression(node) &&
      /\.(get|post|put|patch|delete)|^fetch$/i.test(node.expression.getText(sourceFile)) &&
      node.arguments[0]
    ) {
      const argText = node.arguments[0].getText(sourceFile);
      const apiMatch = argText.match(/(\/api\/[A-Za-z0-9_/${}:.-]+|\/v\d+\/[A-Za-z0-9_/${}:.-]+)/);
      if (apiMatch) {
        endpoints.add(apiMatch[1]!.replace(/\$\{[^}]+\}/g, ':param'));
      }
    }

    // 7. RxJS .subscribe() without cleanup
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'subscribe'
    ) {
      const receiverText = node.expression.expression.getText(sourceFile);
      const isShortLived =
        /takeUntil|takeUntilDestroyed|take\(1\)|first\(|afterNextRender/.test(receiverText);
      const storesSubscription = isAssignedToPropertyOrConst(node);

      if (!isShortLived && (!storesSubscription || !hasDestroyProtectionInFile)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
        rxjsLeaks.push({
          filePath: relPath,
          line,
          symbol: classNames[0] || path.basename(relPath),
          snippet: node.getText(sourceFile).replace(/\s+/g, ' ').slice(0, 120),
          risk: storesSubscription ? 'medium' : 'high',
          fixHint:
            'Pipe .pipe(takeUntilDestroyed(this.destroyRef)) before .subscribe(), or convert to signal/async pipe.',
        });
      }
    }

    // 8. Security sinks (bypassSecurityTrust* or eval)
    if (ts.isCallExpression(node)) {
      const callText = node.expression.getText(sourceFile);
      if (/bypassSecurityTrust|^(eval|Function)$/.test(callText)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
        securityFindings.push({
          filePath: relPath,
          line,
          kind: 'xss_sink',
          severity: 'high',
          title: `Unsafe sanitization/eval call: ${callText}`,
          detail: 'Verify untrusted API or borrower text never reaches bypassSecurityTrust* or eval.',
          reachable: true,
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  // Check hardcoded secret patterns in source text
  const secretChecks: Array<{ label: string; regex: RegExp }> = [
    { label: 'Hardcoded Google/Firebase API key pattern', regex: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
    { label: 'Hardcoded Stripe/Live secret key', regex: /\bsk_live_[0-9A-Za-z]{16,}\b/ },
    { label: 'Hardcoded GitHub PAT token', regex: /\b(ghp|github_pat)_[0-9A-Za-z_]{20,}\b/ },
  ];
  for (const check of secretChecks) {
    const match = check.regex.exec(content);
    if (match) {
      const line = sourceFile.getLineAndCharacterOfPosition(match.index).line + 1;
      securityFindings.push({
        filePath: relPath,
        line,
        kind: 'hardcoded_secret',
        severity: 'critical',
        title: check.label,
        detail: 'Move credential out of frontend bundle into backend proxy or runtime config.',
        reachable: true,
      });
    }
  }

  return {
    relPath,
    absPath,
    imports,
    declaredRoutes,
    isService,
    isComponent,
    classNames,
    serviceRefs: Array.from(new Set(serviceRefs)),
    endpoints: Array.from(endpoints),
    rxjsLeaks,
    securityFindings,
  };
}

function tryExtractRouteEntry(
  obj: ts.ObjectLiteralExpression,
  sourceFile: ts.SourceFile,
  filePath: string,
): RouteGuardEntry | null {
  let routePath: string | null = null;
  let target = '';
  const guards: string[] = [];
  const roles: string[] = [];
  let hasTargetProp = false;

  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = prop.name.getText(sourceFile).replace(/['"]/g, '');
    if (key === 'path' && ts.isStringLiteral(prop.initializer)) {
      routePath = prop.initializer.text;
    } else if (key === 'component' || key === 'loadComponent' || key === 'loadChildren') {
      hasTargetProp = true;
      target = prop.initializer.getText(sourceFile).replace(/\s+/g, ' ').slice(0, 70);
    } else if (key === 'redirectTo') {
      hasTargetProp = true;
      target = `redirect -> ${prop.initializer.getText(sourceFile)}`;
    } else if (/canActivate|canMatch|canLoad/i.test(key) && ts.isArrayLiteralExpression(prop.initializer)) {
      for (const el of prop.initializer.elements) {
        guards.push(el.getText(sourceFile).trim());
      }
    } else if (key === 'data') {
      const dataText = prop.initializer.getText(sourceFile);
      const roleMatch = dataText.match(/roles?\s*:\s*\[([^\]]+)\]/i);
      if (roleMatch?.[1]) {
        for (const r of roleMatch[1].split(',')) {
          const clean = r.trim().replace(/['"]/g, '');
          if (clean) roles.push(clean);
        }
      }
    }
  }

  if (routePath === null || !hasTargetProp) {
    return null;
  }

  const normalized = routePath.replace(/^\/+/, '');
  const isRedirect = target.startsWith('redirect ->');
  const isPublic = isRedirect || PUBLIC_ROUTE_ALLOWLIST.has(normalized) || guards.length > 0;

  return {
    routePath: normalized || '/',
    filePath,
    target,
    guards,
    roles,
    status: guards.length > 0 ? 'protected' : isPublic ? 'public_expected' : 'unprotected',
  };
}

function buildArchitectureGraph(
  files: ParsedFileFacts[],
  routeMatrix: RouteGuardEntry[],
): {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  endpointsCount: number;
} {
  const nodesMap = new Map<string, ArchitectureNode>();
  const edges: ArchitectureEdge[] = [];
  const endpointSet = new Set<string>();

  for (const route of routeMatrix.slice(0, 40)) {
    const rId = `route:${route.routePath}`;
    nodesMap.set(rId, {
      id: rId,
      kind: 'route',
      label: `/${route.routePath.replace(/^\//, '')}`,
      filePath: route.filePath,
      guards: route.guards,
    });
    for (const g of route.guards) {
      const gId = `guard:${g}`;
      if (!nodesMap.has(gId)) {
        nodesMap.set(gId, { id: gId, kind: 'guard', label: g });
      }
      edges.push({ from: rId, to: gId, kind: 'guarded_by' });
    }
  }

  for (const f of files) {
    const primaryClass = f.classNames[0] || path.basename(f.relPath, '.ts');
    const nodeKind: ArchitectureNode['kind'] = f.isService ? 'service' : 'component';

    if (f.isService || f.serviceRefs.length > 0 || f.endpoints.length > 0) {
      const nodeId = `${nodeKind}:${primaryClass}`;
      nodesMap.set(nodeId, {
        id: nodeId,
        kind: nodeKind,
        label: primaryClass,
        filePath: f.relPath,
        endpoints: f.endpoints,
      });

      for (const route of routeMatrix) {
        if (route.target.includes(primaryClass) || route.target.includes(path.basename(f.relPath, '.ts'))) {
          edges.push({ from: `route:${route.routePath}`, to: nodeId, kind: 'renders' });
        }
      }

      for (const svc of f.serviceRefs) {
        const svcId = `service:${svc}`;
        if (!nodesMap.has(svcId)) {
          nodesMap.set(svcId, { id: svcId, kind: 'service', label: svc });
        }
        edges.push({ from: nodeId, to: svcId, kind: 'uses_service' });
      }

      for (const ep of f.endpoints) {
        endpointSet.add(ep);
        const epId = `api:${ep}`;
        if (!nodesMap.has(epId)) {
          nodesMap.set(epId, { id: epId, kind: 'api', label: ep });
        }
        edges.push({ from: nodeId, to: epId, kind: 'calls_api' });
      }
    }
  }

  return {
    nodes: Array.from(nodesMap.values()).slice(0, 120),
    edges: edges.slice(0, 180),
    endpointsCount: endpointSet.size,
  };
}

async function scanHtmlTemplates(
  repoRoot: string,
  htmlFiles: string[],
): Promise<SecurityFinding[]> {
  const findings: SecurityFinding[] = [];
  for (const file of htmlFiles) {
    const content = await fs.readFile(file, 'utf8').catch(() => '');
    if (!content) continue;
    const idx = content.search(/\[innerHTML\]/i);
    if (idx !== -1) {
      const line = content.slice(0, idx).split(/\r?\n/).length;
      findings.push({
        filePath: path.relative(repoRoot, file).replace(/\\/g, '/'),
        line,
        kind: 'xss_sink',
        severity: 'medium',
        title: 'Template [innerHTML] binding detected',
        detail: 'Ensure server/user HTML strings pass through strict sanitization before DOM binding.',
        reachable: true,
      });
    }
  }
  return findings;
}

async function auditPackageJson(
  repoRoot: string,
  importedPackages: Set<string>,
): Promise<{ bloats: DeadCodeFinding[]; cveFindings: SecurityFinding[] }> {
  const bloats: DeadCodeFinding[] = [];
  const cveFindings: SecurityFinding[] = [];
  const pkgPath = path.join(repoRoot, 'package.json');
  const raw = await fs.readFile(pkgPath, 'utf8').catch(() => '');
  if (!raw) return { bloats, cveFindings };

  let deps: Record<string, string> = {};
  try {
    const parsed = JSON.parse(raw) as { dependencies?: Record<string, string> };
    deps = parsed.dependencies ?? {};
  } catch {
    return { bloats, cveFindings };
  }

  const installedNames = Object.keys(deps);
  for (const family of DUPLICATE_LIB_FAMILIES) {
    const present = family.packages.filter((p) => installedNames.includes(p));
    if (present.length >= 2) {
      bloats.push({
        filePath: 'package.json',
        kind: 'duplicate_library',
        label: `${family.name}: ${present.join(' + ')}`,
        estimatedSizeKb: present.reduce((sum, p) => sum + (HEAVY_PACKAGE_ESTIMATES_KB[p] ?? 120), 0),
        detail: `Multiple competing packages installed for ${family.name.toLowerCase()}; consolidating reduces bundle size & upgrade noise.`,
      });
    }
  }

  for (const pkg of installedNames) {
    const kb = HEAVY_PACKAGE_ESTIMATES_KB[pkg];
    if (kb && kb >= 250) {
      bloats.push({
        filePath: 'package.json',
        kind: 'heavy_dependency',
        label: `${pkg} (~${kb} KB unminified)`,
        estimatedSizeKb: kb,
        detail: importedPackages.has(pkg)
          ? 'Actively imported in app; verify lazy-loaded chunks or tree-shakeable alternative.'
          : 'Declared in package.json dependencies without detected direct import in src/; check if unused.',
      });
    }
  }

  // Query OSV.dev for top imported runtime packages (fast concurrency limit)
  const checkList = installedNames
    .filter((pkg) => !pkg.startsWith('@types/'))
    .slice(0, 12);

  const osvResults = await Promise.allSettled(
    checkList.map(async (pkg) => {
      const ver = deps[pkg]!.replace(/^[\^~>=< ]+/, '').split(' ')[0] || '';
      if (!/^\d+\.\d+\.\d+/.test(ver)) return [];
      const vulns = await queryOsvVulnerabilities({
        packageName: pkg,
        version: ver,
        ecosystem: 'npm',
      });
      return vulns.slice(0, 2).map((v) => ({ pkg, ver, vuln: v }));
    }),
  );

  for (const res of osvResults) {
    if (res.status !== 'fulfilled') continue;
    for (const item of res.value) {
      const reachable = importedPackages.has(item.pkg);
      cveFindings.push({
        filePath: 'package.json',
        kind: 'reachable_cve',
        severity: reachable ? item.vuln.severity : 'info',
        title: `${item.pkg}@${item.ver}: ${item.vuln.id}`,
        detail: reachable
          ? `Reachable: imported directly in scanned src/. ${item.vuln.summary}`
          : `Declared dependency (no direct top-level import found in scanned src/). ${item.vuln.summary}`,
        reachable,
        referenceUrl: item.vuln.referenceUrl,
      });
    }
  }

  return { bloats, cveFindings };
}

async function resolveSourceRoot(repoRoot: string): Promise<string> {
  const candidates = [
    path.join(repoRoot, 'src', 'app'),
    path.join(repoRoot, 'apps', 'web', 'src', 'app'),
    path.join(repoRoot, 'src'),
    repoRoot,
  ];
  for (const c of candidates) {
    const stat = await fs.stat(c).catch(() => null);
    if (stat?.isDirectory()) return c;
  }
  return repoRoot;
}

async function collectFiles(
  dir: string,
  predicate: (name: string) => boolean,
  limit: number,
  out: string[] = [],
): Promise<string[]> {
  if (out.length >= limit) return out;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (out.length >= limit) break;
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.git' ||
      entry.name === '.angular'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(full, predicate, limit, out);
    } else if (entry.isFile() && predicate(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function candidateImportPaths(fromDir: string, spec: string): string[] {
  const base = path.resolve(fromDir, spec);
  const stripped = base.replace(/\.(js|mjs)$/, '');
  return [`${stripped}.ts`, `${stripped}.tsx`, path.join(stripped, 'index.ts'), base];
}

function extractPackageName(specifier: string): string | null {
  if (specifier.startsWith('.') || specifier.startsWith('/')) return null;
  if (specifier.startsWith('@')) {
    const [scope, name] = specifier.split('/');
    return scope && name ? `${scope}/${name}` : specifier;
  }
  return specifier.split('/')[0] ?? null;
}

function isAssignedToPropertyOrConst(call: ts.CallExpression): boolean {
  const parent = call.parent;
  return (
    ts.isVariableDeclaration(parent) ||
    ts.isBinaryExpression(parent) ||
    ts.isReturnStatement(parent) ||
    ts.isCallExpression(parent)
  );
}

function dedupeRouteMatrix(routes: RouteGuardEntry[]): RouteGuardEntry[] {
  const map = new Map<string, RouteGuardEntry>();
  for (const r of routes) {
    const key = `${r.routePath}::${r.filePath}::${r.target}`;
    if (!map.has(key)) {
      map.set(key, r);
    }
  }
  return Array.from(map.values());
}
