export interface DoctorCheckResult {
  id: string;
  status: "pass" | "fail" | "warn";
  message: string;
  details?: unknown;
}

export interface DoctorSuiteSummary {
  total: number;
  passed: number;
  failed: number;
  warnings: number;
}

export interface DoctorSuiteReport {
  suite: "manifest" | "harness" | "mcp" | "scan" | "check-app";
  target: string;
  ok: boolean;
  summary: DoctorSuiteSummary;
  checks: DoctorCheckResult[];
}

export interface DoctorScanFinding {
  file: string;
  line: number;
  code: string;
  severity: "error" | "warn";
  message: string;
}

export interface DoctorScanReport extends DoctorSuiteReport {
  suite: "scan";
  filesScanned: number;
  findings: DoctorScanFinding[];
}

export interface DoctorAllReport {
  suite: "all";
  ok: boolean;
  summary: DoctorSuiteSummary;
  reports: DoctorSuiteReport[];
}

export interface ProbeHarnessOptions {
  url: string;
  origin?: string;
  ssePath?: string;
  sseMethod?: string;
  bffSecret?: string;
  actor?: string;
  tenant?: string;
  keyId?: string;
  roles?: string | string[];
  signatureVersion?: "v1" | "v2";
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface ProbeMcpOptions {
  url: string;
  headers?: Record<string, string>;
  allowUnauthenticated?: boolean;
  timeoutMs?: number;
}

export interface CheckAppOptions {
  url: string;
  apiPaths?: string | string[];
  embedExchange?: string;
  skipEmbedExchange?: boolean;
  mcpUrl?: string;
  hostOrigin?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface ScanDirectoryOptions {
  ignoreDirs?: string[];
  maxFileBytes?: number;
}

export interface RunAllOptions {
  manifest?: string;
  appUrl?: string;
  apiPaths?: string | string[];
  embedExchange?: string;
  skipEmbedExchange?: boolean;
  appMcpUrl?: string;
  hostOrigin?: string;
  harnessUrl?: string;
  origin?: string;
  ssePath?: string;
  sseMethod?: string;
  bffSecret?: string;
  actor?: string;
  tenant?: string;
  keyId?: string;
  roles?: string | string[];
  signatureVersion?: "v1" | "v2";
  mcpUrl?: string;
  allowUnauthenticated?: boolean;
  scanDir?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export const CLI_USAGE: string;
export function validateManifest(manifest: unknown, target?: string): DoctorSuiteReport;
export function validateManifestFile(filePath: string): DoctorSuiteReport;
export function probeHarness(options: ProbeHarnessOptions): Promise<DoctorSuiteReport>;
export function probeMcp(options: ProbeMcpOptions): Promise<DoctorSuiteReport>;
export function checkApp(options: CheckAppOptions): Promise<DoctorSuiteReport>;
export function scanDirectory(targetPath: string, options?: ScanDirectoryOptions): DoctorScanReport;
export function runAllChecks(options?: RunAllOptions): Promise<DoctorAllReport>;
export function formatReport(report: DoctorSuiteReport | DoctorAllReport): string;
export function runCli(argv: string[]): Promise<{
  exitCode: number;
  output: string;
  report: DoctorSuiteReport | DoctorAllReport | null;
}>;
