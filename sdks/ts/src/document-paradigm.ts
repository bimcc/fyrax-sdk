/**
 * Zero-dependency TypeScript/JavaScript SDK module for ADR-013 v2:
 * "Dual-Form Document-Centric Tool App Paradigm" (`@fyraopen/fyrax-sdk/document`).
 *
 * Shared across FyraChron, FyraXSheet, FyraSpan, FyraConvert, and FyraX-Web
 * to guarantee unified four-tier origin badges, safe FileBox deep links,
 * lineage-aware offline reconciliation, strict scope guards, immutable
 * deliverable archive projections, workspace feedback events, and `fyra.mfe.v1`
 * host origin synchronization.
 */

export const DOCUMENT_PARADIGM_SCHEMA_VERSION = "fyra.document-paradigm.v1" as const;
export const DOCUMENT_FEEDBACK_SCHEMA_VERSION = "fyra.document-feedback.v1" as const;
export const MFE_DOCUMENT_ORIGIN_EVENT = "document.origin.changed" as const;
export const DEFAULT_FILEBOX_BASE_URL = "https://filebox.bimcc.com" as const;

export type DocumentTier =
  | "local"
  | "personal_cloud"
  | "workspace_file"
  | "workspace_governed";

export type DocumentOwnership = "file_backed" | "domain_governed";

export type DocumentGovernanceState =
  | "draft"
  | "in_review"
  | "approved_baseline"
  | "archived"
  | "read_only";

export type DocumentOriginBadgeTone =
  | "local"
  | "personal"
  | "ws_file"
  | "ws_governed"
  | "review"
  | "warn"
  | "danger";

export type WorkspaceDataBindingType =
  | "bim_elements"
  | "wbs_nodes"
  | "org_members"
  | "mdm_entities"
  | "field_inspections";

export interface DocumentOriginRef {
  appKey: string;
  tier: DocumentTier;
  ownership: DocumentOwnership;
  governanceState?: DocumentGovernanceState;
  tenantId?: string;
  workspaceId?: string;
  workspaceName?: string;
  fileBoxNodeId?: string;
  domainDocumentId?: string;
  title?: string;
  revision?: number;
  dirty?: boolean;
  readOnly?: boolean;
}

export interface DocumentLineageMeta {
  sourceTier: DocumentTier;
  sourceOwnership: DocumentOwnership;
  tenantId: string;
  workspaceId: string;
  documentId: string;
  baseRevision: number;
  exportedAt: string;
  appKey: string;
}

export interface DocumentPromotionRequest {
  sourceTier: DocumentTier;
  targetTier: DocumentTier;
  targetOwnership: DocumentOwnership;
  targetWorkspaceId?: string;
  explicitUserConsent: true;
  preserveLocalCopy?: boolean;
}

export interface DeliverableArchiveProjection {
  appKey: string;
  sourceDocumentId: string;
  publishedRevision: number;
  targetWorkspaceId: string;
  archivePath: string;
  artifactKinds: readonly string[];
  deepLinkUrl?: string;
  immutable: true;
  publishedAt: string;
  governanceState?: DocumentGovernanceState;
}

export interface WorkspaceDataBinding {
  bindingId: string;
  bindingType: WorkspaceDataBindingType;
  workspaceId: string;
  sourceAppKey: string;
  syncRevision: number;
  frozenWhenDetached: true;
  cachedAt?: string;
}

export interface WorkspaceFeedbackEvent {
  schemaVersion: "fyra.document-feedback.v1";
  eventId: string;
  appKey: string;
  eventType: string;
  tenantId: string;
  workspaceId: string;
  sourceDocumentId: string;
  publishedRevision: number;
  summary: string;
  occurredAt: string;
  archiveProjection?: DeliverableArchiveProjection;
  payload?: Readonly<Record<string, unknown>>;
}

export interface MfeDocumentOriginEvent {
  protocol: "fyra.mfe.v1";
  type: "fyra:mfe:event";
  event: "document.origin.changed";
  payload: DocumentOriginRef;
}

export interface ResolveDocumentOriginBadgeOptions {
  governedLabel?: string;
  conflict?: boolean;
  saving?: boolean;
}

export interface DocumentOriginCapabilities {
  canPromoteToWorkspaceGoverned: boolean;
  canSaveToPersonalCloud: boolean;
  canArchiveDeliverableToFileBox: boolean;
  canSyncWorkspaceBindings: boolean;
  canPublishWorkspaceFeedback: boolean;
  frozenBindingsOnly: boolean;
}

export interface DocumentOriginBadge {
  tier: DocumentTier;
  ownership: DocumentOwnership;
  label: string;
  shortLabel: string;
  tone: DocumentOriginBadgeTone;
  detail: string;
  capabilities: DocumentOriginCapabilities;
}

export interface BuildFileBoxDeepLinkOptions {
  baseUrl?: string;
  workspaceId?: string;
  archivePath?: string;
}

export interface LineageReconcileTarget {
  tenantId: string;
  workspaceId: string;
  documentId: string;
  latestRevision: number;
}

export type LineageReconcileStatus =
  | "up_to_date"
  | "ahead_conflict"
  | "cross_workspace"
  | "different_document";

export interface LineageReconcileResult {
  status: LineageReconcileStatus;
  deltaRevisions: number;
  requiresManualMerge: boolean;
  message: string;
}

export interface DocumentScopeState {
  dirty: boolean;
  tier: DocumentTier;
  tenantId?: string;
  workspaceId?: string;
}

export interface DocumentScopeTarget {
  tenantId?: string;
  workspaceId?: string;
}

export interface DocumentScopeTransitionDecision {
  action: "allow" | "enter_recovery";
  allowSilentWrite: false;
  reason?: string;
}

export interface CreateDeliverableArchiveProjectionInput {
  appKey: string;
  sourceDocumentId: string;
  publishedRevision: number;
  targetWorkspaceId: string;
  archivePath: string;
  artifactKinds: readonly string[];
  deepLinkUrl?: string;
  publishedAt?: string;
  governanceState?: DocumentGovernanceState;
}

export interface CreateWorkspaceFeedbackEventInput {
  eventId?: string;
  appKey: string;
  eventType: string;
  tenantId: string;
  workspaceId: string;
  sourceDocumentId: string;
  publishedRevision: number;
  summary: string;
  occurredAt?: string;
  archiveProjection?: DeliverableArchiveProjection | CreateDeliverableArchiveProjectionInput;
  payload?: Record<string, unknown>;
}

const VALID_TIERS = new Set<DocumentTier>([
  "local",
  "personal_cloud",
  "workspace_file",
  "workspace_governed",
]);

const VALID_OWNERSHIPS = new Set<DocumentOwnership>([
  "file_backed",
  "domain_governed",
]);

const VALID_GOVERNANCE_STATES = new Set<DocumentGovernanceState>([
  "draft",
  "in_review",
  "approved_baseline",
  "archived",
  "read_only",
]);

const APP_KEY_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const EVENT_TYPE_RE = /^[a-z0-9][a-z0-9._-]{2,95}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function isWorkspaceScopedTier(tier: DocumentTier): boolean {
  return tier === "workspace_file" || tier === "workspace_governed";
}

function isSafeHttpOrHttpsUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === "https:") {
      return parsed.hostname ? parsed : null;
    }
    if (parsed.protocol === "http:" && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeAndValidateArchivePath(rawPath: string): string | null {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512) return null;
  if (CONTROL_CHAR_RE.test(trimmed) || trimmed.includes("\\")) return null;

  // Inspect both raw and percent-decoded representations for '..' path traversal.
  const candidates = [trimmed];
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded !== trimmed) {
      if (CONTROL_CHAR_RE.test(decoded) || decoded.includes("\\")) return null;
      candidates.push(decoded);
    }
  } catch {
    // Malformed percent-encoding in an archive path is rejected.
    return null;
  }

  for (const candidate of candidates) {
    const segments = candidate.split("/");
    for (const seg of segments) {
      if (seg === ".." || seg === ".") {
        return null;
      }
    }
  }

  const normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  if (normalized === "/") return null;
  return normalized;
}

function assertNonEmptyString(value: unknown, fieldName: string, maxLength = 256): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${fieldName} must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new Error(`${fieldName} exceeds maximum length of ${maxLength}.`);
  }
  if (CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error(`${fieldName} must not contain control characters.`);
  }
  return trimmed;
}

function assertAppKey(value: unknown, fieldName = "appKey"): string {
  const normalized = assertNonEmptyString(value, fieldName, 64).toLowerCase();
  if (!APP_KEY_RE.test(normalized)) {
    throw new Error(`${fieldName} "${normalized}" is not a valid Fyra app key.`);
  }
  return normalized;
}

function assertNonNegativeInteger(value: unknown, fieldName: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative integer.`);
  }
  return value;
}

function generateEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `evt_${globalThis.crypto.randomUUID()}`;
  }
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Resolves the unified ADR-013 v2 Chinese badge label, semantic color tone
 * (matching `@fyraopen/theme-tokens` `--fyra-tier-*` / `[data-tone]`),
 * tooltip detail, and allowed workflow capabilities for an active document.
 */
export function resolveDocumentOriginBadge(
  origin: DocumentOriginRef,
  options?: ResolveDocumentOriginBadgeOptions
): DocumentOriginBadge {
  const savingSuffix = options?.saving ? "（正在保存…）" : "";
  const workspaceName = origin.workspaceName?.trim() || "";
  const workspacePrefix = workspaceName ? `工作区「${workspaceName}」：` : "";

  if (origin.tier === "local") {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "本机 · 自由文件",
      shortLabel: "本机",
      tone: "local",
      detail: `仅保存在本机，未关联工作区；可随时显式纳入工作区受控管理${savingSuffix}`,
      capabilities: {
        canPromoteToWorkspaceGoverned: true,
        canSaveToPersonalCloud: true,
        canArchiveDeliverableToFileBox: false,
        canSyncWorkspaceBindings: false,
        canPublishWorkspaceFeedback: false,
        frozenBindingsOnly: true,
      },
    };
  }

  if (origin.tier === "personal_cloud") {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "个人云盘 · FileBox",
      shortLabel: "个人云盘",
      tone: "personal",
      detail: `存放在个人网盘，跨设备同步，零工作区依赖${savingSuffix}`,
      capabilities: {
        canPromoteToWorkspaceGoverned: true,
        canSaveToPersonalCloud: true,
        canArchiveDeliverableToFileBox: false,
        canSyncWorkspaceBindings: false,
        canPublishWorkspaceFeedback: false,
        frozenBindingsOnly: true,
      },
    };
  }

  if (origin.tier === "workspace_file") {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "工作区 · 普通文档",
      shortLabel: "工作区文件",
      tone: "ws_file",
      detail: `${workspacePrefix}位于工作区 FileBox 普通目录，尚未纳入受控审批/反馈流程${savingSuffix}`,
      capabilities: {
        canPromoteToWorkspaceGoverned: true,
        canSaveToPersonalCloud: true,
        canArchiveDeliverableToFileBox: false,
        canSyncWorkspaceBindings: false,
        canPublishWorkspaceFeedback: false,
        frozenBindingsOnly: true,
      },
    };
  }

  // Tier 2B: workspace_governed (domain_governed)
  const isConflict = Boolean(options?.conflict);
  const isInReview = origin.governanceState === "in_review";
  const isReadOnly =
    Boolean(origin.readOnly) || origin.governanceState === "read_only";
  const isArchived = origin.governanceState === "archived";
  const isMutationBlocked = isConflict || isInReview || isReadOnly || isArchived;

  const governedCapabilities: DocumentOriginCapabilities = {
    canPromoteToWorkspaceGoverned: false,
    canSaveToPersonalCloud: true,
    canArchiveDeliverableToFileBox: !isMutationBlocked,
    canSyncWorkspaceBindings: !isMutationBlocked,
    canPublishWorkspaceFeedback: !isMutationBlocked,
    frozenBindingsOnly: false,
  };

  if (isConflict) {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "工作区 · 版本冲突",
      shortLabel: "版本冲突",
      tone: "danger",
      detail: `${workspacePrefix}检测到与工作区最新修订存在冲突，请进行差异比对或另存新修订后再发布${savingSuffix}`,
      capabilities: governedCapabilities,
    };
  }

  if (isInReview) {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "工作区 · 审批锁定中",
      shortLabel: "审批锁定",
      tone: "warn",
      detail: `${workspacePrefix}当前文档正在审批流程中，编辑与正式发布已锁定${savingSuffix}`,
      capabilities: governedCapabilities,
    };
  }

  if (isReadOnly) {
    return {
      tier: origin.tier,
      ownership: origin.ownership,
      label: "工作区 · 只读审阅",
      shortLabel: "只读审阅",
      tone: "review",
      detail: `${workspacePrefix}当前以只读审阅模式打开，受工作区权限保护且不可直接修改${savingSuffix}`,
      capabilities: governedCapabilities,
    };
  }

  const customLabel = options?.governedLabel?.trim() || "";
  const label = customLabel ? `工作区 · ${customLabel}` : "工作区 · 受控文档";
  const shortLabel = customLabel || "受控文档";

  return {
    tier: origin.tier,
    ownership: origin.ownership,
    label,
    shortLabel,
    tone: "ws_governed",
    detail: `${workspacePrefix}受工作区权限、修订历史与业务流程保护；定版成果归档至工作区 FileBox${savingSuffix}`,
    capabilities: governedCapabilities,
  };
}

/**
 * Safely builds a FileBox deep-link URL (`https://filebox.bimcc.com/` or with
 * `?workspace=...` and optional `&path=...`).
 *
 * Only HTTPS and loopback HTTP (`localhost` / `127.0.0.1` / `[::1]`) base URLs
 * without credentials are accepted; invalid schemes (such as `javascript:` or
 * plain external `http:`) are stripped and safely fall back to
 * `https://filebox.bimcc.com/`. Unsafe traversal paths containing `..` are
 * omitted.
 */
export function buildFileBoxDeepLink(options?: BuildFileBoxDeepLinkOptions): string {
  const parsedBase =
    typeof options?.baseUrl === "string" ? isSafeHttpOrHttpsUrl(options.baseUrl) : null;
  const safeBase = parsedBase ?? new URL(DEFAULT_FILEBOX_BASE_URL);
  const target = new URL(`${safeBase.origin}${safeBase.pathname || "/"}`);

  const workspaceId =
    typeof options?.workspaceId === "string" ? options.workspaceId.trim() : "";
  if (workspaceId && !CONTROL_CHAR_RE.test(workspaceId)) {
    target.searchParams.set("workspace", workspaceId);
  }

  if (typeof options?.archivePath === "string" && options.archivePath.trim()) {
    const safePath = normalizeAndValidateArchivePath(options.archivePath);
    if (safePath) {
      target.searchParams.set("path", safePath);
    }
  }

  return target.toString();
}

/**
 * Creates read-only offline export lineage metadata (`DocumentLineageMeta`) for
 * a workspace-scoped document. Returns `null` when the document is not
 * workspace-scoped or is missing `workspaceId`, `domainDocumentId`, or a valid
 * non-negative integer `revision`.
 */
export function createDocumentLineage(
  origin: DocumentOriginRef,
  exportedAt?: string
): Readonly<DocumentLineageMeta> | null {
  if (!isWorkspaceScopedTier(origin.tier)) return null;

  const appKey = origin.appKey?.trim().toLowerCase() || "";
  const workspaceId = origin.workspaceId?.trim() || "";
  const domainDocumentId = origin.domainDocumentId?.trim() || "";
  if (
    !appKey ||
    !workspaceId ||
    !domainDocumentId ||
    typeof origin.revision !== "number" ||
    !Number.isInteger(origin.revision) ||
    origin.revision < 0
  ) {
    return null;
  }

  const timestamp = exportedAt?.trim() || new Date().toISOString();
  return Object.freeze({
    sourceTier: origin.tier,
    sourceOwnership: origin.ownership,
    tenantId: origin.tenantId?.trim() || "",
    workspaceId,
    documentId: domainDocumentId,
    baseRevision: origin.revision,
    exportedAt: timestamp,
    appKey,
  });
}

/**
 * Compares exported offline lineage metadata against the live workspace target
 * to detect cross-workspace import, mismatched document IDs, or baseline drift
 * before allowing reconciliation back into the workspace (ADR-013 Iron Rule 5).
 */
export function detectLineageReconcile(
  lineage: DocumentLineageMeta,
  target: LineageReconcileTarget
): Readonly<LineageReconcileResult> {
  const srcTenant = lineage.tenantId.trim();
  const dstTenant = target.tenantId.trim();
  const srcWorkspace = lineage.workspaceId.trim();
  const dstWorkspace = target.workspaceId.trim();

  if ((srcTenant && dstTenant && srcTenant !== dstTenant) || srcWorkspace !== dstWorkspace) {
    return Object.freeze({
      status: "cross_workspace",
      deltaRevisions: 0,
      requiresManualMerge: true,
      message: "检测到离线副本来源工作区或租户与当前目标不一致，禁止直接覆盖，请另存为新文档或人工核对后导入。",
    });
  }

  if (lineage.documentId.trim() !== target.documentId.trim()) {
    return Object.freeze({
      status: "different_document",
      deltaRevisions: 0,
      requiresManualMerge: true,
      message: "离线副本来源于同工作区内的其他文档，请确认作为新修订另存或手工合并，禁止静默覆盖。",
    });
  }

  const delta = target.latestRevision - lineage.baseRevision;
  if (delta > 0) {
    return Object.freeze({
      status: "ahead_conflict",
      deltaRevisions: delta,
      requiresManualMerge: true,
      message: `检测到原工作区已有更新（r${lineage.baseRevision} → r${target.latestRevision}，领先 ${delta} 个版本），请先进行差异比对与人工合入，禁止静默覆盖。`,
    });
  }

  return Object.freeze({
    status: "up_to_date",
    deltaRevisions: 0,
    requiresManualMerge: false,
    message: "原工作区基线未发生新变更，可安全回流提交新修订。",
  });
}

/**
 * Unified ADR-013 Iron Rule 4 `documentScopeGuard`.
 *
 * When a workspace-scoped document has unsaved (`dirty`) changes and the active
 * tenant or workspace transitions, forces the document into isolated recovery
 * mode (`enter_recovery`) and unconditionally forbids silent cross-scope writes.
 */
export function evaluateDocumentScopeTransition(
  current: DocumentScopeState,
  next: DocumentScopeTarget
): Readonly<DocumentScopeTransitionDecision> {
  if (!current.dirty || !isWorkspaceScopedTier(current.tier)) {
    return Object.freeze({
      action: "allow",
      allowSilentWrite: false,
    });
  }

  const curTenant = (current.tenantId || "").trim();
  const nextTenant = (next.tenantId || "").trim();
  const curWorkspace = (current.workspaceId || "").trim();
  const nextWorkspace = (next.workspaceId || "").trim();

  if ((curTenant || nextTenant) && curTenant !== nextTenant) {
    return Object.freeze({
      action: "enter_recovery",
      allowSilentWrite: false,
      reason: "tenant_changed: 切换租户时存在未保存的工作区文档，已进入隔离恢复态并禁止跨区静默写入。",
    });
  }

  if ((curWorkspace || nextWorkspace) && curWorkspace !== nextWorkspace) {
    return Object.freeze({
      action: "enter_recovery",
      allowSilentWrite: false,
      reason: "workspace_changed: 切换工作区时存在未保存的工作区文档，已进入隔离恢复态并禁止跨区静默写入。",
    });
  }

  return Object.freeze({
    action: "allow",
    allowSilentWrite: false,
  });
}

/**
 * Validates and constructs a frozen, schema-compliant immutable
 * `DeliverableArchiveProjection` payload (ADR-013 Iron Rule 3).
 *
 * Rejects empty workspace IDs, negative/non-integer revisions, `..` path
 * traversal segments in `archivePath`, empty `artifactKinds`, and unsafe
 * `deepLinkUrl` schemes.
 */
export function createDeliverableArchiveProjection(
  input: CreateDeliverableArchiveProjectionInput
): Readonly<DeliverableArchiveProjection> {
  const appKey = assertAppKey(input.appKey, "appKey");
  const sourceDocumentId = assertNonEmptyString(input.sourceDocumentId, "sourceDocumentId", 128);
  const publishedRevision = assertNonNegativeInteger(input.publishedRevision, "publishedRevision");
  const targetWorkspaceId = assertNonEmptyString(input.targetWorkspaceId, "targetWorkspaceId", 128);

  if (typeof input.archivePath !== "string") {
    throw new Error("archivePath must be a non-empty string.");
  }
  const archivePath = normalizeAndValidateArchivePath(input.archivePath);
  if (!archivePath) {
    throw new Error(
      `archivePath "${input.archivePath}" is invalid or contains prohibited path traversal segments ('..').`
    );
  }

  if (!Array.isArray(input.artifactKinds) || input.artifactKinds.length === 0) {
    throw new Error("artifactKinds must be a non-empty array of artifact format identifiers.");
  }
  if (input.artifactKinds.length > 32) {
    throw new Error("artifactKinds must contain at most 32 items.");
  }
  const cleanKinds = input.artifactKinds.map((kind, idx) =>
    assertNonEmptyString(kind, `artifactKinds[${idx}]`, 64)
  );

  let cleanDeepLinkUrl: string | undefined;
  if (input.deepLinkUrl !== undefined) {
    const parsed = typeof input.deepLinkUrl === "string" ? isSafeHttpOrHttpsUrl(input.deepLinkUrl) : null;
    if (!parsed) {
      throw new Error(
        "deepLinkUrl must be a valid HTTPS or loopback HTTP URL without embedded credentials."
      );
    }
    cleanDeepLinkUrl = parsed.toString();
  }

  if (
    input.governanceState !== undefined &&
    !VALID_GOVERNANCE_STATES.has(input.governanceState)
  ) {
    throw new Error(`Invalid governanceState "${String(input.governanceState)}".`);
  }

  const publishedAt =
    input.publishedAt !== undefined
      ? assertNonEmptyString(input.publishedAt, "publishedAt", 64)
      : new Date().toISOString();

  return Object.freeze({
    appKey,
    sourceDocumentId,
    publishedRevision,
    targetWorkspaceId,
    archivePath,
    artifactKinds: Object.freeze(cleanKinds),
    ...(cleanDeepLinkUrl ? { deepLinkUrl: cleanDeepLinkUrl } : {}),
    immutable: true as const,
    publishedAt,
    ...(input.governanceState ? { governanceState: input.governanceState } : {}),
  });
}

/**
 * Validates and constructs a frozen, schema-compliant
 * `WorkspaceFeedbackEvent` (`fyra.document-feedback.v1`) payload.
 *
 * Rejects empty workspace/tenant/document IDs, negative revisions, invalid
 * event types, or cross-workspace archive projections.
 */
export function createWorkspaceFeedbackEvent(
  input: CreateWorkspaceFeedbackEventInput
): Readonly<WorkspaceFeedbackEvent> {
  const eventId =
    input.eventId !== undefined
      ? assertNonEmptyString(input.eventId, "eventId", 128)
      : generateEventId();
  const appKey = assertAppKey(input.appKey, "appKey");
  const eventType = assertNonEmptyString(input.eventType, "eventType", 96);
  if (!EVENT_TYPE_RE.test(eventType)) {
    throw new Error(`eventType "${eventType}" does not match required pattern.`);
  }
  const tenantId = assertNonEmptyString(input.tenantId, "tenantId", 128);
  const workspaceId = assertNonEmptyString(input.workspaceId, "workspaceId", 128);
  const sourceDocumentId = assertNonEmptyString(input.sourceDocumentId, "sourceDocumentId", 128);
  const publishedRevision = assertNonNegativeInteger(input.publishedRevision, "publishedRevision");
  const summary = assertNonEmptyString(input.summary, "summary", 500);
  const occurredAt =
    input.occurredAt !== undefined
      ? assertNonEmptyString(input.occurredAt, "occurredAt", 64)
      : new Date().toISOString();

  let archiveProjection: Readonly<DeliverableArchiveProjection> | undefined;
  if (input.archiveProjection !== undefined) {
    archiveProjection = createDeliverableArchiveProjection(input.archiveProjection);
    if (archiveProjection.targetWorkspaceId !== workspaceId) {
      throw new Error(
        `archiveProjection.targetWorkspaceId ("${archiveProjection.targetWorkspaceId}") must match workspaceId ("${workspaceId}").`
      );
    }
  }

  let frozenPayload: Readonly<Record<string, unknown>> | undefined;
  if (input.payload !== undefined) {
    if (!input.payload || typeof input.payload !== "object" || Array.isArray(input.payload)) {
      throw new Error("payload must be a plain object when provided.");
    }
    frozenPayload = Object.freeze({ ...input.payload });
  }

  return Object.freeze({
    schemaVersion: DOCUMENT_FEEDBACK_SCHEMA_VERSION,
    eventId,
    appKey,
    eventType,
    tenantId,
    workspaceId,
    sourceDocumentId,
    publishedRevision,
    summary,
    occurredAt,
    ...(archiveProjection ? { archiveProjection } : {}),
    ...(frozenPayload ? { payload: frozenPayload } : {}),
  });
}

/**
 * Constructs the canonical `fyra.mfe.v1` `document.origin.changed` event
 * envelope posted from embedded document-centric tool apps to trusted Fyra
 * host shells (ADR-013 v2 §6.3).
 */
export function createMfeDocumentOriginMessage(
  origin: DocumentOriginRef
): Readonly<MfeDocumentOriginEvent> {
  assertAppKey(origin.appKey, "origin.appKey");
  if (!VALID_TIERS.has(origin.tier)) {
    throw new Error(`Invalid origin.tier "${String(origin.tier)}".`);
  }
  if (!VALID_OWNERSHIPS.has(origin.ownership)) {
    throw new Error(`Invalid origin.ownership "${String(origin.ownership)}".`);
  }
  if (
    origin.governanceState !== undefined &&
    !VALID_GOVERNANCE_STATES.has(origin.governanceState)
  ) {
    throw new Error(`Invalid origin.governanceState "${String(origin.governanceState)}".`);
  }
  if (origin.revision !== undefined) {
    assertNonNegativeInteger(origin.revision, "origin.revision");
  }

  return Object.freeze({
    protocol: "fyra.mfe.v1" as const,
    type: "fyra:mfe:event" as const,
    event: MFE_DOCUMENT_ORIGIN_EVENT,
    payload: Object.freeze({ ...origin }),
  });
}
