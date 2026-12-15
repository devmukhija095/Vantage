export type EnvironmentName = 'local' | 'dev' | 'uat' | 'prod';

export type IncidentKind =
  | 'runtime_error'
  | 'api_error'
  | 'schema_drift'
  | 'chunk_error'
  | 'ui_freeze'
  | 'rage_click';

export type IncidentOwner = 'frontend' | 'backend_api' | 'network';

export type IncidentStatus = 'open' | 'resolved' | 'ignored';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'info';

export interface BreadcrumbStep {
  ts: string;
  kind: 'route' | 'click' | 'form' | 'longtask' | 'api' | 'error' | 'rage_click';
  label: string;
  route: string;
  durationMs?: number;
  status?: number;
  masked?: boolean;
  detail?: string;
}

export interface NetworkTraceEntry {
  ts: string;
  method: string;
  url: string;
  pathPattern: string;
  status: number;
  durationMs: number;
  correlationId?: string;
  schemaChanged?: boolean;
  errorHint?: string;
}

export interface MatchedCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
  files: string[];
  matchReason: string;
  score: number;
}

export interface SchemaFieldDescriptor {
  type: string;
  nullable: boolean;
  sampleCount: number;
  nullCount: number;
  enumValues?: string[];
  nested?: Record<string, SchemaFieldDescriptor>;
}

export type SchemaShapeMap = Record<string, SchemaFieldDescriptor>;

export interface SchemaDriftField {
  path: string;
  kind: 'missing_field' | 'now_nullable' | 'type_changed' | 'unexpected_enum' | 'new_field';
  expected: string;
  observed: string;
  nullableRatePct?: number;
}

export interface TelemetryIngestPayload {
  projectKey: string;
  environment: EnvironmentName;
  releaseVersion: string;
  commitHash?: string;
  sessionId: string;
  route: string;
  viewport: string;
  eventType: IncidentKind | 'api_observation' | 'ping';
  title: string;
  message: string;
  stack?: string;
  apiEndpoint?: string;
  apiMethod?: string;
  httpStatus?: number;
  latencyMs?: number;
  correlationId?: string;
  schemaShape?: SchemaShapeMap;
  errorKeys?: string[];
  breadcrumbs: BreadcrumbStep[];
  networkWaterfall?: NetworkTraceEntry[];
  inpMs?: number;
  jsHeapMb?: number;
  waterfallCount?: number;
}

export interface PulseProject {
  id: string;
  userId: string;
  name: string;
  projectKey: string;
  repoPath: string;
  defaultBranch: string;
  createdAt: string;
  updatedAt: string;
}

export interface PulseIncident {
  id: string;
  projectId: string;
  fingerprint: string;
  environment: EnvironmentName;
  kind: IncidentKind;
  owner: IncidentOwner;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  message: string;
  stack?: string;
  route: string;
  viewport: string;
  latestRelease: string;
  apiEndpoint?: string;
  apiMethod?: string;
  httpStatus?: number;
  latencyMs?: number;
  correlationId?: string;
  occurrences: number;
  affectedSessions: number;
  breadcrumbs: BreadcrumbStep[];
  networkWaterfall: NetworkTraceEntry[];
  matchedCommits: MatchedCommit[];
  rcaSummary?: string;
  fixHint?: string;
  shareToken?: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface ApiContractRecord {
  id: string;
  projectId: string;
  environment: EnvironmentName;
  method: string;
  pathPattern: string;
  consumerRoutes: string[];
  callCount: number;
  errorCount: number;
  p95LatencyMs: number;
  avgLatencyMs: number;
  latencySamples: number[];
  status: 'healthy' | 'drifted' | 'slow' | 'failing';
  baselineSchema: SchemaShapeMap;
  latestSchema: SchemaShapeMap;
  driftFields: SchemaDriftField[];
  lastSeenAt: string;
}

export interface ScreenPerformanceStat {
  route: string;
  sampleCount: number;
  avgInpMs: number;
  maxInpMs: number;
  longTaskCount: number;
  rageClickCount: number;
  waterfallMaxDepth: number;
  avgJsHeapMb: number;
}

export interface ArchitectureNode {
  id: string;
  kind: 'route' | 'component' | 'service' | 'api' | 'guard';
  label: string;
  filePath?: string;
  guards?: string[];
  endpoints?: string[];
  authorCount?: number;
  primaryAuthor?: string;
}

export interface ArchitectureEdge {
  from: string;
  to: string;
  kind: 'renders' | 'uses_service' | 'calls_api' | 'guarded_by';
}

export interface RouteGuardEntry {
  routePath: string;
  filePath: string;
  target: string;
  guards: string[];
  roles: string[];
  status: 'protected' | 'unprotected' | 'public_expected';
}

export interface BusFactorEntry {
  filePath: string;
  moduleGroup: string;
  totalCommits: number;
  authorCount: number;
  topAuthor: string;
  topAuthorSharePct: number;
  risk: 'single_owner' | 'low_redundancy' | 'healthy';
}

export interface RxjsLeakFinding {
  filePath: string;
  line: number;
  symbol: string;
  snippet: string;
  risk: 'high' | 'medium';
  fixHint: string;
}

export interface DeadCodeFinding {
  filePath: string;
  kind: 'unreachable_file' | 'duplicate_library' | 'heavy_dependency';
  label: string;
  estimatedSizeKb?: number;
  detail: string;
}

export interface SecurityFinding {
  filePath: string;
  line?: number;
  kind: 'xss_sink' | 'hardcoded_secret' | 'unprotected_route' | 'reachable_cve';
  severity: IncidentSeverity;
  title: string;
  detail: string;
  reachable: boolean;
  referenceUrl?: string;
}

export interface DeployDiffSummary {
  previousScanAt?: string;
  previousCommitHash?: string;
  addedRoutes: string[];
  removedRoutes: string[];
  leakDelta: number;
  guardGapDelta: number;
  deadFileDelta: number;
}

export interface RepoScanSummary {
  totalRoutes: number;
  guardedRoutes: number;
  unprotectedRoutes: number;
  servicesCount: number;
  apiEndpointsCount: number;
  rxjsLeakCount: number;
  deadFilesCount: number;
  duplicateLibCount: number;
  reachableCveCount: number;
  securitySinkCount: number;
  singleOwnerFilesCount: number;
  healthScore: number;
}

export interface RepoScanSnapshot {
  id: string;
  projectId: string;
  repoPath: string;
  branch: string;
  commitHash: string;
  commitMessage: string;
  scannedAt: string;
  summary: RepoScanSummary;
  deployDiff?: DeployDiffSummary;
  architecture: {
    nodes: ArchitectureNode[];
    edges: ArchitectureEdge[];
    routeMatrix: RouteGuardEntry[];
    busFactor: BusFactorEntry[];
  };
  patrol: {
    rxjsLeaks: RxjsLeakFinding[];
    deadItems: DeadCodeFinding[];
    securityFindings: SecurityFinding[];
  };
}

export interface ReleaseSnapshot {
  id: string;
  projectId: string;
  environment: EnvironmentName;
  version: string;
  commitHash?: string;
  deployedAt: string;
  sessionsCount: number;
  crashCount: number;
  driftCount: number;
  chunkErrorCount: number;
  freezeCount: number;
  p95LatencyMs: number;
  stabilityScore: number;
}

export interface PulseReportRecord {
  id: string;
  projectId: string;
  title: string;
  category: 'incident' | 'release_digest' | 'repo_audit' | 'contract_drift';
  tldr: string;
  markdownBody: string;
  htmlBody: string;
  shareToken?: string;
  isPublic: boolean;
  createdAt: string;
}

export interface PulseOverviewResponse {
  project: PulseProject;
  kpis: {
    crashFreePct: number;
    frontendIncidents: number;
    backendApiIncidents: number;
    driftedEndpoints: number;
    slowEndpoints: number;
    repoHealthScore: number;
    rxjsLeaks: number;
    unprotectedRoutes: number;
  };
  incidents: PulseIncident[];
  contracts: ApiContractRecord[];
  screenPerf: ScreenPerformanceStat[];
  latestScan: RepoScanSnapshot | null;
  releases: ReleaseSnapshot[];
  reports: PulseReportRecord[];
}

export interface PulseRealtimeEvent {
  type: 'incident.ingested' | 'contract.drifted' | 'scan.completed' | 'release.deployed' | 'digest.sent';
  projectId: string;
  summary: string;
  timestamp: string;
  payload?: unknown;
}
