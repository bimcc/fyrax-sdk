import type { OpenAPISchemas } from "./generated-schema.js";

export type FileBoxCapacityDeliveryInput = OpenAPISchemas.FileBoxCapacityDeliveryInput;
export type FileBoxCapacityGrant = OpenAPISchemas.FileBoxCapacityGrant;
export type FileBoxCapacityGrantLookup = OpenAPISchemas.FileBoxCapacityGrantLookup;
export type FileBoxCapacityDecision = OpenAPISchemas.FileBoxCapacityDecision;
export type FileBoxCapacityOverview = OpenAPISchemas.FileBoxCapacityOverview;

export type EditorSeatDeliveryInput = OpenAPISchemas.EditorSeatDeliveryInput;
export type EditorSeatGrant = OpenAPISchemas.EditorSeatGrant;
export type EditorSeatInstallationReceipt = OpenAPISchemas.EditorSeatInstallationReceipt;
export type EditorSeatAssignment = OpenAPISchemas.EditorSeatAssignment;
export type EditorSeatCandidate = OpenAPISchemas.EditorSeatCandidate;
export type SeatCandidatePage = OpenAPISchemas.SeatCandidatePage;
export interface SeatCandidateQuery {
  q?: string;
  limit?: number;
  offset?: number;
}
export interface SeatPoolOptions {
  includeCandidates?: boolean;
}
export type EditorSeatPool = OpenAPISchemas.EditorSeatPool;
export type PlatformEditorSeatPool = OpenAPISchemas.PlatformEditorSeatPool;
export type EditorSeatDecision = OpenAPISchemas.EditorSeatDecision;
export type XCodeLicenseKey = OpenAPISchemas.XCodeLicenseKey;
export type XCodeSeatEdition = OpenAPISchemas.XCodeSeatEdition;
export type XCodeSeatModule = OpenAPISchemas.XCodeSeatModule;
export type XCodeSeatDeliveryInput = OpenAPISchemas.XCodeSeatDeliveryInput;
export type XCodeSeatGrant = OpenAPISchemas.XCodeSeatGrant;
export type XCodeSeatInstallationReceipt = OpenAPISchemas.XCodeSeatInstallationReceipt;
export type XCodeSeatAssignmentInput = OpenAPISchemas.XCodeSeatAssignmentInput;
export type XCodeSeatAssignment = OpenAPISchemas.XCodeSeatAssignment;
export type XCodeSeatStock = OpenAPISchemas.XCodeSeatStock;
export type XCodeSeatPool = OpenAPISchemas.XCodeSeatPool;
export type PlatformXCodeSeatPool = OpenAPISchemas.PlatformXCodeSeatPool;
export type XCodeSeatDecision = OpenAPISchemas.XCodeSeatDecision;

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export interface FyraxbaseClientOptions {
  baseUrl: string;
  token?: string;
  getToken?: () => string | undefined | Promise<string | undefined>;
  tenantCode?: string;
  tenantId?: string;
  workspaceId?: string;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  fetch?: FetchLike;
}

export class FyraxbaseApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "FyraxbaseApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ListResponse<T> {
  items: T[];
  total?: number;
  hasMore?: boolean;
}

// --- IAM Core (maps to /api/v1/auth/*, /api/v1/tenant/current, /api/v1/platform/tenants, /api/v1/identity/*, /api/v1/workspaces, /api/v1/org-structures) ---

export type TenantKind = "enterprise" | "personal";

export interface CurrentTenantResponse {
  deploymentMode: string;
  tenantMode: string;
  scope: string;
  orgMode: string;
  platformConsoleEnabled: boolean;
  tenant: {
    id: string;
    code: string;
    name: string;
    status: string;
    tenantKind?: TenantKind;
  };
  actor: {
    id: string;
    username: string;
    roles: string[];
    permissions: string[];
  };
}

export interface AuthContextPortV1 {
  schema_version: "rafter.ai.auth-context.v1";
  subject_id: string;
  subject_type: "user" | "service_account" | "workload";
  tenant_id: string;
  tenant_code?: string;
  workspace_id?: string;
  roles: string[];
  permissions: string[];
}

export interface ConsumerContextRequest {
  appKey: string;
  workspaceId?: string;
}

export interface ConsumerContextResponse {
  token: string;
  expiresAt: string;
  tenantId: string;
  workspaceId?: string;
  appKey: string;
}

export interface Tenant {
  id: string;
  code: string;
  name: string;
  status: string;
  tenantKind?: TenantKind;
  ownerUserId?: number;
  planCode?: string;
  description?: string;
  settings?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlatformTenantQuery {
  search?: string;
  status?: string;
  tenantKind?: "all" | TenantKind;
  limit?: number;
  offset?: number;
}

export type CreateTeamTenantTemplate = "enterprise_full" | "crm_no_workspace" | "minimal";

export interface CreateTeamTenantInput {
  name: string;
  code?: string;
  template?: CreateTeamTenantTemplate;
}

export interface CreateTeamTenantResult {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  tenantKind: "enterprise";
  workspaceId?: string;
  template: string;
  createdAt?: string;
}

export interface CreateTenantInput {
  code: string;
  name: string;
  status?: string;
  planCode?: string;
  description?: string;
  settings?: Record<string, unknown>;
  idempotencyKey?: string;
}

export interface UpdatePlatformTenantInput {
  expectedUpdatedAt: string;
  name?: string;
  planCode?: string;
  description?: string;
}

export interface PlatformTenantUserQuery {
  search?: string;
  status?: "active" | "disabled" | string;
  role?: string;
  limit?: number;
  offset?: number;
}

export interface UserSessionRevocationResult {
  userId: string;
  username: string;
  browserSessionsRevoked: number;
  desktopSessionsRevoked: number;
  oidcRefreshTokensRevoked: number;
  totalRevoked: number;
}

export interface TenantCapabilityGrant {
  tenantId?: string;
  tenantCode?: string;
  capabilityKey: string;
  enabled: boolean;
  version: number;
  limits?: Record<string, unknown>;
  providerBindings?: OpenAPISchemas.TenantCapabilityProviderBindingReference[];
  /** IDs of the returned provider bindings, suitable for replaceTenantGrant. */
  providerBindingIds?: string[];
  updatedAt?: string;
}

export interface TenantCapabilityGrantList extends ListResponse<TenantCapabilityGrant> {
  pagination?: OpenAPISchemas.TenantCapabilityGrantList["pagination"];
}

export interface ReplaceTenantGrantInput {
  expectedVersion: number;
  enabled: boolean;
  limits?: Record<string, unknown>;
  providerBindingIds?: string[];
}

export interface IdentityUser {
  id: string;
  username: string;
  displayName?: string;
  email?: string;
  phone?: string;
  roles: string[];
  status?: string;
  disabled?: boolean;
}

export interface CreateIdentityUserInput {
  username: string;
  displayName?: string;
  email?: string;
  phone?: string;
  password: string;
  roles?: string[];
  disabled?: boolean;
}

export interface UpdateIdentityUserInput {
  displayName?: string;
  email?: string;
  phone?: string;
  roles?: string[];
  disabled?: boolean;
}

export interface Workspace {
  id: string;
  tenantId?: string;
  code: string;
  name: string;
  type?: string;
  status?: string;
  ownerOrgUnitId?: string;
  parentWorkspaceId?: string;
  managingExternalOrgId?: string;
  managingExternalOrgName?: string;
  updatedAt?: string;
  apps?: string[];
  roles?: string[];
  permissions?: string[];
}

export interface WorkspaceListQuery {
  limit?: number;
  offset?: number;
}

export interface WorkspaceListResponse extends ListResponse<Workspace> {
  pagination?: OpenAPISchemas.WorkspaceListResponse["pagination"];
}

export interface CreateWorkspaceInput {
  code: string;
  name: string;
  type?: string;
  ownerOrgUnitId?: string;
  parentWorkspaceId?: string;
  clearOwnerOrgUnit?: boolean;
  clearParentWorkspace?: boolean;
}

export interface UpdateWorkspaceInput {
  name: string;
  type?: string;
  expectedUpdatedAt: string;
  ownerOrgUnitId?: string;
  parentWorkspaceId?: string;
  clearOwnerOrgUnit?: boolean;
  clearParentWorkspace?: boolean;
}

export interface UpdateWorkspaceHierarchyInput {
  ownerOrgUnitId?: string;
  parentWorkspaceId?: string;
  managingExternalOrgId?: string;
  clearOwnerOrgUnit?: boolean;
  clearParentWorkspace?: boolean;
  clearManagingExternalOrg?: boolean;
}

export interface WorkspaceRoleAssignment {
  assignmentId?: string;
  id?: string;
  roleKey: string;
  roleName?: string;
  assignedAt?: string;
}

export interface WorkspaceMember {
  principalType: string;
  principalId: string;
  sourceTenantId?: string;
  status?: string;
  roles?: string[];
  permissions?: string[];
  permissionsEffective?: boolean;
  roleAssignments: WorkspaceRoleAssignment[];
}

export interface WorkspaceRole {
  key: string;
  name: string;
  permissions: string[];
}

export interface CreateWorkspaceRoleInput {
  key: string;
  name: string;
  permissions: string[];
}

export interface RevokeWorkspaceMemberRoleInput {
  userId: string;
  roleKey: string;
  assignmentId: string;
}

export interface WorkspacePermissionDefinition {
  key: string;
  appKey?: string;
  description?: string;
}

export type WorkspaceResourceCandidate = OpenAPISchemas.WorkspaceResourceCandidate;
export type WorkspaceResourceDeclaration = OpenAPISchemas.WorkspaceResourceDeclaration;
export type WorkspaceResourceDeclarationList = OpenAPISchemas.WorkspaceResourceDeclarationList;

export interface WorkspaceResourceBinding {
  workspaceId?: string;
  appKey: string;
  declarationKey: string;
  providerBindingId?: string;
  enabled: boolean;
  version: number;
  updatedAt?: string;
}

export interface ReplaceWorkspaceResourceBindingInput {
  providerBindingId: string;
  enabled: boolean;
  expectedVersion: number;
}

export interface PersonalSessionItem {
  id?: string;
  sessionId?: string;
  current?: boolean;
  issuedAt?: string;
  createdAt?: string;
  lastSeenAt?: string;
  expiresAt?: string;
  userAgent?: string;
  ipAddress?: string;
  clientIp?: string;
  [key: string]: unknown;
}

export interface UpdatePersonalProfileInput {
  displayName: string;
  avatarDataUrl?: string;
}

export interface ChangePersonalPasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface OrgStructure {
  id: string;
  code: string;
  key?: string;
  name: string;
  structureType?: string;
  enabled?: boolean;
  status?: string;
  updatedAt?: string;
}

export interface CreateOrgStructureInput {
  code?: string;
  key?: string;
  name: string;
  structureType?: string;
}

export interface UpdateOrgStructureInput {
  name: string;
  structureType?: string;
  expectedUpdatedAt: string;
}

export interface OrgUnit {
  id: string;
  code: string;
  name: string;
  unitType?: string;
  parentId?: string;
  sortOrder?: number;
  enabled?: boolean;
  updatedAt?: string;
}

export interface CreateOrgUnitInput {
  code: string;
  name: string;
  unitType?: string;
  parentId?: string;
  sortOrder?: number;
}

export interface UpdateOrgUnitInput {
  name: string;
  unitType?: string;
  parentId?: string;
  sortOrder?: number;
  expectedUpdatedAt: string;
}

export interface OrgUnitMembership {
  id: string;
  tenantId: string;
  structureId: string;
  unitId: string;
  userId: string;
  title?: string;
  roleLabel?: string;
  isPrimary: boolean;
  startsAt: string;
  endsAt?: string;
  status: string;
  updatedAt: string;
  effectiveState: "scheduled" | "effective" | "expired" | "inactive" | "archived" | string;
}

export interface OrgUnitMembershipPage {
  memberships: OrgUnitMembership[];
  evaluatedAt: string;
  nextAfterId?: string;
}

export interface AddOrgUnitMemberInput {
  userId: string;
  title?: string;
  roleLabel?: string;
  isPrimary: boolean;
  startsAt: string;
  endsAt?: string;
}

export interface UpdateOrgUnitMemberInput {
  expectedUpdatedAt: string;
  title?: string;
  roleLabel?: string;
  isPrimary: boolean;
  startsAt: string;
  endsAt?: string;
}

// --- App & Action Registry (maps to /api/v1/apps/*, /api/v1/platform/apps/*, /api/v1/diagnostics/authorization) ---

export interface ApplicationEntrySummary {
  type?: string;
  routeName?: string;
  path?: string;
  url?: string;
  urlConfigKey?: string;
}

export interface ApplicationSummary {
  appKey: string;
  key?: string;
  name?: string;
  description?: string;
  kind?: string;
  enabled?: boolean;
  visible?: boolean;
  status?: string;
  modules?: string[];
  entry?: ApplicationEntrySummary;
  permissions?: string[];
  workspaceMode?: string;
}

export interface ModuleConfiguration {
  appKey: string;
  contractVersion: string;
  tenantId: string;
  scope: "tenant" | "workspace";
  workspaceId?: string;
  revision: number;
  policyRevision: number;
  policyFingerprint: string;
  reconfirmationRequired: boolean;
  reductionOnly?: boolean;
  modules: Array<{
    moduleKey: string;
    displayName: string;
    availability: string;
    dependsOn: string[];
    capability?: string;
  }>;
  enabledModules: string[];
}

export interface AuthorizationDiagnosticRequest {
  action?: string;
  permission?: string;
  appKey?: string;
  workspaceId?: string;
}

export interface AuthorizationDiagnosticResponse {
  allowed: boolean;
  reason?: string;
  reasonCode?: string;
  message?: string;
  requiredActions?: string[];
}

// --- Resource & AI Gateway (maps to /api/v1/provider-*, /api/v1/platform/usage, /api/v1/resources/ai-model-*) ---

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  avatarSource?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantKind?: TenantKind;
  homeTenantId?: string;
  membershipType?: "home" | "guest" | string;
  appKey?: string;
  scope: "tenant" | "platform" | string;
  roles: string[];
  permissions: string[];
}

export interface AuthSessionSummary {
  expiresAt: string;
  scope: "tenant" | "platform" | string;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUser;
  session?: AuthSessionSummary;
  [key: string]: unknown;
}

export interface LoginInput {
  username: string;
  password: string;
  scope?: "tenant" | "platform" | "operator" | "application_provider" | string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface LoginResponse {
  authenticated?: boolean;
  token?: string;
  expiresAt?: string;
  user?: AuthUser;
  session?: AuthSessionSummary;
  actor?: {
    id: string;
    username: string;
    roles: string[];
    permissions: string[];
  };
  mfa_required?: boolean;
  mfa_challenge_token?: string;
  methods?: string[];
}

export interface RoleSummary {
  id: string;
  code?: string;
  key?: string;
  name: string;
  scope?: string;
  description?: string;
  permissions: string[];
}

export interface CreateRoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

export interface UpdateRoleInput {
  name: string;
  description?: string;
  permissions?: string[];
}

export interface CopyRoleInput {
  name: string;
  description?: string;
  permissions?: string[];
}

export interface AuditListFilter {
  action?: string;
  actionPrefix?: string;
  outcome?: "success" | "denied" | "failure" | "unknown" | string;
  severity?: "info" | "warning" | "error" | string;
  tenantCode?: string;
  actorScope?: "tenant" | "platform" | string;
  actorId?: string;
  workspaceId?: string;
  appKey?: string;
  resourceType?: string;
  resourceId?: string;
  correlationId?: string;
  requestId?: string;
  from?: string;
  to?: string;
  occurredAfter?: string;
  occurredBefore?: string;
  limit?: number;
  offset?: number;
  page?: number;
  pageSize?: number;
}

export interface AuditEventItem {
  id: string;
  eventId?: string;
  eventType?: string;
  tenantCode?: string;
  action: string;
  actor?: string;
  actorId?: string;
  actorDisplayName?: string;
  actorType?: string;
  actorScope?: string;
  targetType?: string;
  targetId?: string;
  resourceType?: string;
  resourceId?: string;
  outcome: string;
  severity?: string;
  message?: string;
  reasonCode?: string;
  requiredAction?: string;
  requestId?: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  occurredAt?: string;
}

export interface AuditEventsResponse extends ListResponse<AuditEventItem> {
  page?: number;
  pageSize?: number;
  outcomeSummary?: Record<string, number>;
  severitySummary?: Record<string, number>;
  resultWindowTruncated?: boolean;
}

export interface ProviderTypeItem {
  typeKey: string;
  key?: string;
  category: "ai_model" | "storage" | "mail" | "sms" | string;
  capability?: string;
  version?: string;
  displayName: string;
  description?: string;
  configSchema?: Record<string, unknown>;
  secretRefKeys?: string[];
  supportedOperations?: string[];
}

export interface ProviderHealthDiagnostic {
  code: string;
  severity?: string;
  message: string;
  retryable?: boolean;
  occurredAt?: string;
  correlationId?: string;
  details?: Record<string, unknown>;
}

export interface ProviderHealthReport extends Pick<
  OpenAPISchemas.ProviderHealthReport,
  "status" | "checkedAt" | "expiresAt" | "latencyMs"
> {
  providerInstanceId?: string;
  diagnostics?: ProviderHealthDiagnostic[];
}

export interface ProviderInstance {
  id: string;
  typeKey: string;
  providerTypeKey?: string;
  ownerScope?: "platform" | "tenant" | string;
  tenantId?: string;
  name: string;
  status: string;
  endpoint?: string;
  secretRef?: string;
  secretRefs?: Record<string, string>;
  config?: Record<string, unknown>;
  healthStatus?: string;
  health?: ProviderHealthReport;
  version?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateProviderInstanceInput {
  /** Canonical Go wire key (`providerTypeKey`); `typeKey` is accepted as an alias */
  providerTypeKey?: string;
  typeKey?: string;
  name: string;
  status?: "draft" | string;
  endpoint?: string;
  secretRef?: string;
  config?: Record<string, unknown>;
}

export interface UpdateProviderInstanceInput {
  name: string;
  status: string;
  config: Record<string, unknown>;
  expectedVersion: number;
}

export interface ProviderBindingItem {
  id: string;
  providerInstanceId: string;
  providerName?: string;
  category?: string;
  capability?: string;
  scopeType: "tenant" | "workspace" | "application" | string;
  scopeId: string;
  tenantId?: string;
  declarationKey: string;
  status?: string;
  mode?: "enabled" | "disabled" | string;
  version?: number;
}

export interface CreateProviderBindingInput {
  providerInstanceId: string;
  capability?: string;
  tenantId?: string;
  mode?: "enabled" | "disabled";
  /** Legacy compatibility fields */
  scopeType?: "tenant" | "workspace" | "application";
  scopeId?: string;
  declarationKey?: string;
}

export interface UpdateProviderBindingInput {
  providerInstanceId: string;
  capability: string;
  tenantId?: string;
  mode: "enabled" | "disabled";
  expectedVersion: number;
}

export interface DesktopAuthorizeInput {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod?: "S256";
  state?: string;
  deviceName?: string;
}

export interface DesktopAuthorizeResult {
  code: string;
  redirectUri: string;
  state?: string;
  expiresAt: string;
}

export interface DesktopTokenExchangeInput {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

export interface DesktopSessionItem {
  sessionId: string;
  clientId: string;
  deviceName: string;
  subjectId: string;
  tenantId: string;
  username: string;
  roles: string[];
  permissions: string[];
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface DesktopTokenExchangeResponse {
  accessToken: string;
  tokenType: "Bearer";
  session: DesktopSessionItem;
}

export interface RuntimeManifestInput {
  /** Go wire envelope: `{ manifest, status?, source?, expectedUpdatedAt? }` */
  manifest?: Record<string, unknown>;
  status?: string;
  source?: string;
  expectedUpdatedAt?: string;
  idempotencyKey?: string;
  /** Convenience shorthand fields auto-wrapped into `manifest` if `manifest` is omitted */
  name?: string;
  version?: string;
  modules?: string[];
  permissions?: string[];
  resourceDeclarations?: string[];
}

export type ResourceSupplyScope =
  | "platform_provided"
  | "tenant"
  | "platform_or_tenant";

export type ResourceBillingClass =
  | "platform_billable"
  | "byoc_tenant"
  | "personal_byok";

export interface ResourceGovernanceDeclaration {
  declarationKey: string;
  resourceType: string;
  mode: string;
  capability?: string;
}

export interface TenantAppResourcePolicy {
  resourceType: string;
  declarationKey: string;
  enabled: boolean;
  supplyScope: ResourceSupplyScope;
  allowPersonalByok?: boolean;
  allowedCapabilities: string[];
  allowedSupplyIds: string[];
  updatedAt?: string;
}

export interface ResourceGovernanceDiagnostic {
  layer: string;
  reasonCode: string;
  requiredAction: string;
  message: string;
}

export interface ResourceGovernanceLayerSource {
  layer: string;
  status: string;
  sourceAuthority: string;
  reasonCode?: string;
  requiredAction?: string;
}

export interface TenantAppResourceGovernanceSnapshot {
  tenantId: string;
  tenantCode: string;
  appKey: string;
  policyVersion: string;
  declaration: ResourceGovernanceLayerSource & {
    items: ResourceGovernanceDeclaration[];
  };
  tenantPolicy: ResourceGovernanceLayerSource & {
    items: TenantAppResourcePolicy[];
  };
  notComposedLayers: ResourceGovernanceLayerSource[];
  diagnostics: ResourceGovernanceDiagnostic[];
}

export interface ReplaceTenantAppResourcePolicyInput {
  expectedVersion: string;
  policies: TenantAppResourcePolicy[];
}

export interface ResourceManagementLayer {
  layer: string;
  status: string;
  sourceAuthority: string;
  reasonCode?: string;
  requiredAction?: string;
  itemCount: number;
  enabledCount: number;
}

export interface ResourceManagementItem {
  resourceType: string;
  declarationKey: string;
  mode: string;
  capability?: string;
  declaration: ResourceManagementLayer;
  tenantPolicy: ResourceManagementLayer;
  supply: ResourceManagementLayer;
  workspaceBinding: ResourceManagementLayer;
  runtime: ResourceManagementLayer;
  storageAccess?: ResourceManagementLayer;
}

export interface TenantAppResourceManagementSummary {
  contractVersion: string;
  tenantId: string;
  tenantCode: string;
  appKey: string;
  observedAt: string;
  declaration: ResourceManagementLayer;
  tenantPolicy: ResourceManagementLayer;
  items: ResourceManagementItem[];
  diagnostics: ResourceGovernanceDiagnostic[];
}

export interface DiscoveredAIModel {
  id: string;
  displayName: string;
  ownedBy?: string;
  suggestedRef: string;
  suggestedMaxInputTokens?: number;
  suggestedMaxOutputTokens?: number;
  suggestedCapabilities?: string[];
  suggestedReasoningEfforts?: string[];
  suggestedDefaultReasoningEffort?: string;
  alreadyConfigured: boolean;
}

export interface AIModelDiscoveryResult {
  providerInstanceId: string;
  total: number;
  latencyMs: number;
  models: DiscoveredAIModel[];
  correlationId?: string;
}

export interface AIModelDeploymentItem {
  deploymentRef: string;
  deploymentKey?: string;
  deploymentRevision: string;
  displayName?: string;
  providerInstanceId?: string;
  model?: string;
  status?: string;
  ownerScope?: "platform" | "tenant" | "user" | string;
  billingClass?: ResourceBillingClass;
  capabilities?: string[];
  maxInputTokens?: number;
  maxOutputTokens?: number;
  reasoningEfforts?: string[];
  defaultReasoningEffort?: string;
  sortOrder?: number;
  isDefault?: boolean;
}

export interface AIModelDeploymentsResponse {
  workspace?: string;
  declarationKey?: string;
  bindingRevision?: string;
  supplyScope?: ResourceSupplyScope;
  ownerScope?: "platform" | "tenant" | "user" | string;
  billingClass?: ResourceBillingClass;
  allowPersonalByok?: boolean;
  items: AIModelDeploymentItem[];
}

export interface AIModelRoutePortV1 {
  schema_version: "rafter.ai.model-route.v1";
  deployment_key: string;
  deployment_revision: string;
  binding_revision?: string;
  model_id: string;
  capabilities: string[];
  supplyScope?: ResourceSupplyScope;
  ownerScope?: "platform" | "tenant" | "user" | string;
  billingClass?: ResourceBillingClass;
  allowPersonalByok?: boolean;
}

export type UsageReport = OpenAPISchemas.PlatformUsageReport;
export type AIModelCreditRate = OpenAPISchemas.AIModelCreditRate;
export type AICreditBalance = OpenAPISchemas.AICreditBalance;
export type AIMonthlyStatement = OpenAPISchemas.AIMonthlyStatement;
export type AICreditCharge = OpenAPISchemas.AICreditCharge;
export type AICreditChargeList = OpenAPISchemas.AICreditChargeList;
export type UsageWindow = UsageReport["window"];

export interface FunctionToolDefinition {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

export interface ToolCall {
  index?: number;
  id?: string;
  type?: "function";
  function: {
    name?: string;
    arguments?: string;
  };
}

export interface AIInferenceMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export type AIModelToolChoice =
  | "auto"
  | "none"
  | "required"
  | { type: "function"; function: { name: string } };

export interface AIInferenceRequest {
  workspace?: string;
  workspaceId?: string;
  declarationKey: string;
  deploymentRef?: string;
  deploymentKey?: string;
  expectedBindingRevision?: string;
  expectedDeploymentRevision?: string;
  idempotencyKey?: string;
  messages: AIInferenceMessage[];
  tools?: FunctionToolDefinition[];
  tool_choice?: AIModelToolChoice;
  toolChoice?: AIModelToolChoice;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface AIUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export type AIStreamEvent =
  | {
      type: "accepted";
      request_id?: string;
      requestId?: string;
      deploymentRef?: string;
      deploymentRevision?: string;
      model_id?: string;
      model?: string;
    }
  | {
      type: "delta";
      sequence?: number;
      request_id?: string;
      requestId?: string;
      index?: number;
      content?: string;
      reasoning?: string;
      tool_calls?: ToolCall[];
    }
  | {
      type: "completed";
      request_id?: string;
      requestId?: string;
      deploymentRef?: string;
      deploymentRevision?: string;
      finish_reason?: string;
      finishReason?: string;
      content?: string;
      tool_calls?: ToolCall[];
      usage?: AIUsage;
    }
  | {
      type: "failed";
      request_id?: string;
      requestId?: string;
      code?: string;
      message?: string;
      error?: {
        code: string;
        message: string;
        retryable?: boolean;
      };
    };

// --- Rafter Pro AI Anti-Corruption Seam Bridges (`rafter.ai.auth-context.v1` / `rafter.ai.model-route.v1`) ---

export interface RafterConsumerContextV3Options {
  workspaceId: string;
  sessionEpoch: string;
  issuedAt?: string;
  expiresAt?: string;
  ttlSeconds?: number;
  sessionExpiresAt?: string;
  revoked?: boolean;
  fallbackPermissions?: string[];
}

export interface RafterConsumerContextV3Projection {
  version: "fyraxbase.consumer-context.v3";
  source: "fyraxbase-v3";
  subject: { id: string };
  tenant: { id: string };
  workspace: { id: string };
  session: {
    epoch: string;
    expiresAt?: string;
    revoked?: boolean;
  };
  permissions: string[];
  issuedAt: string;
  expiresAt: string;
}

export interface RafterGovernedAuthScope {
  workspaceId: string;
  tenantId?: string;
  subjectId?: string;
  sessionEpoch?: string;
}

export interface RafterGovernedInferenceRequest {
  mode?: "fyraxbase-governed";
  workspaceId: string;
  declarationKey?: string;
  deploymentRef: string;
  expectedBindingRevision?: string;
  expectedDeploymentRevision?: string;
  messages: AIInferenceMessage[];
  tools?: Array<{
    type: "function";
    function: {
      name: string;
      description?: string;
      parameters?: Record<string, unknown>;
      strict?: boolean;
    };
  }>;
  toolChoice?: AIModelToolChoice;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface RafterGovernedBridgeOptions {
  declarationKey: string;
  idempotencyKeyFactory?: (request: RafterGovernedInferenceRequest) => string;
}

export interface RafterGovernedModelBridge {
  fetchCatalog: (authContext: RafterGovernedAuthScope) => Promise<AIModelDeploymentsResponse>;
  streamInference: (
    request: RafterGovernedInferenceRequest,
    signal?: AbortSignal
  ) => AsyncGenerator<AIStreamEvent, void, unknown>;
}

// --- ADR-002: Login Methods (Logto Broker), Native OIDC/OAuth2 IdP & External App Extension Protocol ---

export type SmsProviderMode = "disabled" | "native" | "logto";

export interface SmsAuthPublicOptions {
  mode: SmsProviderMode;
  loginEnabled: boolean;
  passwordResetEnabled: boolean;
  available: boolean;
  reasonCode: string;
  codeLength: number;
  cooldownSeconds: number;
  expiresInSeconds: number;
}

export type CaptchaScene = "login" | "sms_send" | "register" | "password_reset";

export type CaptchaPolicy = "off" | "risk_based" | "always";

export type AuthProviderHint =
  | "password"
  | "sms"
  | "qr"
  | "wecom"
  | "feishu"
  | "wechat"
  | "dingtalk"
  | "google"
  | "github"
  | "gitlab"
  | "microsoft"
  | "apple"
  | "logto";

export interface CaptchaChallengeRequest {
  scene?: CaptchaScene;
}

export interface CaptchaChallengeResponse {
  captchaId: string;
  imageDataUrl: string;
  imageSvg?: string;
  expiresInSeconds: number;
  expiresAt: string;
  length: number;
  scene: CaptchaScene | string;
}

export interface AuthCaptchaOptions {
  policy: CaptchaPolicy | string;
  enabled: boolean;
  challengeEndpoint: string;
  riskFailureThreshold: number;
  length: number;
  expiresInSeconds: number;
  scenes: {
    login: CaptchaPolicy | boolean | string;
    smsSend: CaptchaPolicy | boolean | string;
    register: CaptchaPolicy | boolean | string;
    passwordReset: CaptchaPolicy | boolean | string;
  };
}

export interface AuthClientBranding {
  clientId: string;
  displayName: string;
  description?: string;
  appKey?: string;
  logoUrl?: string;
  accentColor?: string;
}

export interface SendSmsCodeInput {
  phone: string;
  username?: string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface SendEmailPasswordResetCodeInput {
  username: string;
  email: string;
  scope?: "tenant" | "platform" | "operator" | "application_provider" | string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface ConfirmEmailPasswordResetInput {
  username: string;
  email: string;
  code: string;
  newPassword: string;
  scope?: "tenant" | "platform" | "operator" | "application_provider" | string;
}

export interface EmailPasswordResetCodeResponse {
  status: string;
  expiresInSeconds?: number;
  cooldownSeconds?: number;
  retryAfterSeconds?: number;
}

export interface AuthOptionsResponse {
  mode: string;
  passwordLoginEnabled: boolean;
  emailPasswordResetEnabled?: boolean;
  browserSession?: string;
  loginMethods?: Array<{
    id: string;
    kind: string;
    provider: string;
    scope: string;
    startOrigin: string;
  }>;
  oidcProviders?: Array<{
    id: string;
    label: string;
    scope: string;
    startOrigin: string;
  }>;
  phoneEntry?: {
    provider: string;
    scope: string;
    startOrigin: string;
  } | null;
  smsAuth?: SmsAuthPublicOptions;
  registration?: PublicRegistrationOptions;
  enterpriseAuth?: PublicEnterpriseAuthOptions;
  captcha?: AuthCaptchaOptions;
  clientBranding?: AuthClientBranding | null;
}

export interface SmsCodeAcceptedResponse {
  status: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}

export interface PlatformSmsAuthConfig {
  revision: number;
  smsProviderMode: SmsProviderMode;
  providerInstanceId: string;
  loginEnabled: boolean;
  passwordResetEnabled: boolean;
  loginTemplateRef: string;
  passwordResetTemplateRef: string;
  codeParamName: string;
  ttlParamName: string;
  loginMessageTemplate: string;
  passwordResetMessageTemplate: string;
  updatedAt?: string;
}

export interface PlatformSmsAuthConfigUpdateInput {
  revision: number;
  smsProviderMode: SmsProviderMode;
  providerInstanceId: string;
  loginEnabled: boolean;
  passwordResetEnabled: boolean;
  loginTemplateRef: string;
  passwordResetTemplateRef: string;
  codeParamName: string;
  ttlParamName: string;
  loginMessageTemplate: string;
  passwordResetMessageTemplate: string;
}

export interface PlatformSmsAuthReadiness {
  available: boolean;
  loginAvailable: boolean;
  passwordResetAvailable: boolean;
  reasonCode: string;
  providerTypeKey?: string;
  providerName?: string;
}

export interface PlatformSmsProviderOption {
  id: string;
  name: string;
  providerTypeKey: string;
  status: string;
  adapterEnabled: boolean;
  configValid: boolean;
  secretsConfigured: boolean;
  ready: boolean;
  reasonCode: string;
}

export interface PlatformSmsConfigResponse {
  config: PlatformSmsAuthConfig;
  readiness: PlatformSmsAuthReadiness;
  availableProviders: PlatformSmsProviderOption[];
}

export interface PlatformSmsTestResponse {
  status: string;
  purpose: string;
  providerTypeKey?: string;
  providerName?: string;
  expiresInSeconds: number;
}

export interface PlatformLoginMethodOption {
  id: string;
  kind: string;
  enabled: boolean;
  available: boolean;
  reasonCode: string;
}

export interface PlatformLoginMethodsResponse {
  revision: number;
  scope: string;
  broker: {
    provider: string;
    configured: boolean;
    inventoryStatus: string;
  };
  methods: PlatformLoginMethodOption[];
  phoneEntry?: {
    enabled: boolean;
    available: boolean;
    reasonCode: string;
  };
}

export interface PlatformLoginSetupResponse {
  provider: string;
  configured: boolean;
  managementMode: string;
  consoleUrl?: string | null;
  issuer?: string | null;
  clientId?: string | null;
  redirectUri?: string | null;
}

export interface ExternalModule {
  moduleKey: string;
  name: string;
  description?: string;
  path: string;
  icon?: string;
  embedMode?: "redirect" | "iframe";
  requiredPermission?: string;
  sortOrder?: number;
  resolvedLaunchUrl?: string;
  permissionEnforcement?: "public" | "iam_granted" | "app_enforced";
}

export interface OAuth2Client {
  id: string;
  clientId: string;
  name: string;
  description: string;
  ownerScope: "platform" | "tenant";
  tenantId?: string;
  appKey?: string;
  clientType: "confidential" | "public";
  redirectUris: string[];
  allowedScopes: string[];
  grantTypes: string[];
  launchUrl?: string;
  embedMode: "redirect" | "iframe";
  allowedOrigins: string[];
  modules: ExternalModule[];
  enabled: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OAuth2ClientWithSecret {
  client: OAuth2Client;
  clientSecret?: string;
}

export interface CreateOAuth2ClientInput {
  clientId?: string;
  name: string;
  description?: string;
  ownerScope?: "platform" | "tenant";
  appKey?: string;
  clientType?: "confidential" | "public";
  redirectUris: string[];
  allowedScopes?: string[];
  grantTypes?: string[];
  launchUrl?: string;
  embedMode?: "redirect" | "iframe";
  allowedOrigins?: string[];
  modules?: ExternalModule[];
  enabled?: boolean;
}

export interface UpdateOAuth2ClientInput {
  name?: string;
  description?: string;
  appKey?: string;
  redirectUris?: string[];
  allowedScopes?: string[];
  grantTypes?: string[];
  launchUrl?: string;
  embedMode?: "redirect" | "iframe";
  allowedOrigins?: string[];
  modules?: ExternalModule[];
  enabled?: boolean;
  expectedVersion?: number;
}

export interface OAuth2EmbedTicketIssueResult {
  ticket: string;
  clientId: string;
  moduleKey?: string;
  launchUrl?: string;
  embedMode: "redirect" | "iframe";
  allowedOrigins?: string[];
  expiresIn: number;
  expiresAt: string;
}

export interface OAuth2EmbedTicketVerifyResult {
  active: boolean;
  clientId: string;
  sub: string;
  username: string;
  displayName: string;
  email?: string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceCode?: string;
  workspaceName?: string;
  moduleKey?: string;
  roles: string[];
  permissions: string[];
  actions?: string[];
}

export interface PortalExternalAppCapabilities {
  hasModules: boolean;
  moduleCount: number;
  supportsNotifications: boolean;
  supportsEmbeddedQuery: boolean;
  queryPath?: string;
}

export interface PortalExternalApp {
  clientId: string;
  name: string;
  description?: string;
  appKey?: string;
  launchUrl?: string;
  embedMode: "redirect" | "iframe";
  allowedOrigins: string[];
  modules: ExternalModule[];
  capabilities?: PortalExternalAppCapabilities;
}

export interface ExternalNotificationItem {
  id: string;
  tenantId: string;
  workspaceId?: string;
  clientId: string;
  appKey?: string;
  clientName?: string;
  targetUserId?: number;
  targetUsername?: string;
  externalId?: string;
  title: string;
  summary?: string;
  severity: "info" | "warning" | "urgent";
  category: string;
  actionUrl?: string;
  resolvedActionUrl?: string;
  moduleKey?: string;
  unread: boolean;
  readAt?: string;
  actionStatus?: "open" | "done" | "snoozed" | "dismissed";
  snoozedUntil?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface PushExternalNotificationInput {
  tenantId?: string;
  workspaceId?: string;
  targetUserId?: number;
  targetUsername?: string;
  externalId?: string;
  title: string;
  summary?: string;
  severity?: "info" | "warning" | "urgent";
  category?: string;
  actionUrl?: string;
  moduleKey?: string;
}

// --- ADR-003: Native Registration Governance, Invitations & Cross-Tenant Workspace Collaboration ---

export type RegistrationScopeType = "platform_default" | "app" | "oauth2_client";

export type RegistrationMode =
  | "closed"
  | "invite_only"
  | "domain_restricted"
  | "public_open";

export type RegistrationLandingMode =
  | "domain_mapping"
  | "default_tenant"
  | "personal_tenant"
  | "invite_only";

export type LogtoUnlinkedPolicy =
  | "deny"
  | "require_invite"
  | "require_verified_email";

export interface PublicRegistrationOptions {
  enabled: boolean;
  mode: RegistrationMode | string;
  emailOnly: boolean;
  allowedEmailDomains: string[];
  requireEmailVerification: boolean;
  requireAdminApproval: boolean;
  landingMode: RegistrationLandingMode | string;
  logtoUnlinkedPolicy: LogtoUnlinkedPolicy | string;
  emailDeliveryReady: boolean;
  scopeType: RegistrationScopeType | string;
  scopeKey: string;
  codeLength: number;
  cooldownSeconds: number;
  expiresInSeconds: number;
}

export interface RegistrationPolicy {
  id: string;
  scopeType: RegistrationScopeType | string;
  scopeKey: string;
  registrationMode: RegistrationMode | string;
  allowedIdentifiers: string[];
  allowedEmailDomains: string[];
  blockedEmailDomains: string[];
  allowPlusAddressing: boolean;
  requireEmailVerification: boolean;
  requireAdminApproval: boolean;
  landingMode: RegistrationLandingMode | string;
  defaultTenantId?: string;
  defaultWorkspaceId?: string;
  defaultRoleName: string;
  defaultWorkspaceRoleKey: string;
  logtoUnlinkedPolicy: LogtoUnlinkedPolicy | string;
  enterpriseOrgPolicy?: EnterpriseOrgPolicy | string;
  allowedEnterpriseOrgIds?: string[];
  enabled: boolean;
  revision: number;
  updatedAt: string;
}

export interface RegistrationPolicyUpsertInput {
  scopeType: RegistrationScopeType;
  scopeKey: string;
  registrationMode: RegistrationMode;
  allowedIdentifiers?: string[];
  allowedEmailDomains?: string[];
  blockedEmailDomains?: string[];
  allowPlusAddressing?: boolean;
  requireEmailVerification?: boolean;
  requireAdminApproval?: boolean;
  landingMode?: RegistrationLandingMode;
  defaultTenantId?: string;
  defaultWorkspaceId?: string;
  defaultRoleName?: string;
  defaultWorkspaceRoleKey?: string;
  logtoUnlinkedPolicy?: LogtoUnlinkedPolicy;
  enterpriseOrgPolicy?: EnterpriseOrgPolicy;
  allowedEnterpriseOrgIds?: string[];
  enabled: boolean;
}

export interface PlatformRegistrationPoliciesResponse {
  emailDeliveryReady: boolean;
  items: RegistrationPolicy[];
}

export interface RegistrationDomainRule {
  id: string;
  emailDomain: string;
  targetTenantId: string;
  targetTenantCode?: string;
  targetTenantName?: string;
  targetWorkspaceId?: string;
  targetWorkspaceName?: string;
  targetRoleName: string;
  targetWorkspaceRoleKey: string;
  autoApprove: boolean;
  enabled: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationDomainRuleInput {
  emailDomain: string;
  targetTenantId: string;
  targetWorkspaceId?: string;
  targetRoleName?: string;
  targetWorkspaceRoleKey?: string;
  autoApprove?: boolean;
  enabled?: boolean;
  description?: string;
}

export interface RegistrationDomainRulesResponse {
  items: RegistrationDomainRule[];
}

export interface SendRegistrationEmailCodeInput {
  email: string;
  appKey?: string;
  clientId?: string;
  inviteToken?: string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface SendRegistrationEmailCodeResponse {
  status: string;
  expiresInSeconds: number;
  cooldownSeconds: number;
}

export interface RegisterAccountInput {
  email: string;
  code?: string;
  username?: string;
  displayName?: string;
  password: string;
  appKey?: string;
  clientId?: string;
  inviteToken?: string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface RegisterAccountResponse {
  status: "active" | "pending_approval" | string;
  authenticated?: boolean;
  requestId?: string;
  message?: string;
  user?: AuthUser;
  session?: AuthSessionSummary;
}

export interface RegistrationRequestRecord {
  id: string;
  email: string;
  username: string;
  displayName: string;
  scopeType: RegistrationScopeType | string;
  scopeKey: string;
  targetTenantId?: string;
  targetTenantName?: string;
  targetWorkspaceId?: string;
  targetRoleName: string;
  targetWorkspaceRoleKey: string;
  landingMode: RegistrationLandingMode | string;
  invitationId?: string;
  externalProvider?: EnterpriseAuthProviderKey | string;
  externalOrgId?: string;
  externalSubject?: string;
  status: "pending" | "approved" | "rejected" | string;
  reviewNote?: string;
  reviewedBy?: number;
  reviewedAt?: string;
  createdUserId?: number;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationRequestsResponse {
  items: RegistrationRequestRecord[];
}

export interface ReviewRegistrationRequestInput {
  decision: "approve" | "reject";
  reviewNote?: string;
}

export type InviteType =
  | "directed_email"
  | "team_link"
  | "cross_tenant_workspace";

export interface InvitationRecord {
  id: string;
  tenantId: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceName?: string;
  inviteType: InviteType | string;
  targetEmail?: string;
  allowedEmailDomains: string[];
  tenantRoleName: string;
  workspaceRoleKey: string;
  tokenPrefix: string;
  maxUses: number;
  usedCount: number;
  note?: string;
  status: "active" | "exhausted" | "revoked" | "expired" | string;
  expiresAt: string;
  createdBy?: number;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type InvitationWorkspacesResponse = OpenAPISchemas.InvitationWorkspacesResponse;
export type InvitationWorkspace = InvitationWorkspacesResponse["items"][number];
export type InvitationRoleOptionsResponse = OpenAPISchemas.InvitationRoleOptionsResponse;
export type InvitationRoleOption = InvitationRoleOptionsResponse["items"][number];

export interface InvitationCreateInput {
  tenantId?: string;
  workspaceId?: string;
  inviteType: InviteType;
  targetEmail?: string;
  allowedEmailDomains?: string[];
  tenantRoleName?: string;
  workspaceRoleKey?: string;
  maxUses?: number;
  expiresInHours?: number;
  note?: string;
}

export interface InvitationCreateResponse {
  invitation: InvitationRecord;
  inviteToken: string;
  invitePath: string;
}

export interface InvitationPublicPreview {
  valid: boolean;
  status: "active" | "exhausted" | "revoked" | "expired" | string;
  inviteType: InviteType | string;
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  workspaceId?: string;
  workspaceName?: string;
  targetEmailMasked?: string;
  requiresEmailMatch: boolean;
  allowedEmailDomains: string[];
  tenantRoleName: string;
  workspaceRoleKey: string;
  expiresAt: string;
  remainingUses: number;
  note?: string;
}

export interface InvitationAcceptInput {
  email?: string;
  code?: string;
  username?: string;
  displayName?: string;
  password?: string;
  captchaId?: string;
  captchaAnswer?: string;
}

export interface InvitationAcceptResponse {
  status: "accepted" | "pending_approval" | string;
  authenticated?: boolean;
  membershipType?: "home" | "guest" | string;
  tenantId?: string;
  tenantCode?: string;
  tenantName?: string;
  workspaceId?: string;
  workspaceName?: string;
  invitationId?: string;
  requestId?: string;
  message?: string;
  user?: AuthUser;
  session?: AuthSessionSummary;
}

export interface UserTenantMembership {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  tenantKind?: TenantKind;
  membershipType: "home" | "guest" | string;
  status: "active" | "suspended" | "revoked" | string;
  workspaceCount: number;
  active: boolean;
}

export interface UserTenantMembershipsResponse {
  activeTenantId: string;
  homeTenantId: string;
  items: UserTenantMembership[];
}

export type SwitchTenantInput = OpenAPISchemas.SwitchTenantRequest;

export interface SwitchTenantSessionSummary extends AuthSessionSummary {
  sessionId?: string;
  clientId?: string;
  deviceName?: string;
  generation?: number;
}

export interface SwitchTenantResponse {
  authenticated: boolean;
  accessToken?: string;
  tokenType?: "Bearer" | string;
  tenantId?: string;
  tenantCode?: string;
  activeTenantId: string;
  homeTenantId: string;
  tenantKind?: TenantKind;
  membershipType: "home" | "guest" | string;
  user: AuthUser;
  session?: SwitchTenantSessionSummary;
}

export type DesktopAppTokenInput = OpenAPISchemas.DesktopAppTokenRequest;
export type DesktopAppTokenResponse = OpenAPISchemas.DesktopAppTokenResponse;
export type EntitlementLeaseJWK = OpenAPISchemas.EntitlementLeaseJWK;
export type EntitlementLeaseJWKS = OpenAPISchemas.EntitlementLeaseJWKS;

export interface TenantGuestMember {
  userId: number;
  username: string;
  displayName: string;
  email?: string;
  homeTenantId: string;
  homeTenantCode: string;
  homeTenantName: string;
  status: "active" | "suspended" | "revoked" | string;
  workspaces: string[];
  joinedAt: string;
}

export interface TenantGuestMembersResponse {
  items: TenantGuestMember[];
}

// --- Enterprise WeCom & Feishu Multi-Org Auth Governance ---

export type EnterpriseAuthProviderKey = "wecom" | "feishu";
export type EnterpriseOrgPolicy = "disabled" | "allow_configured" | "restricted_subset";

export interface EnterpriseAuthProviderConfig {
  provider: EnterpriseAuthProviderKey;
  enabled: boolean;
  appId?: string;
  hasAppSecret: boolean;
  apiBaseUrl?: string;
  callbackBaseUrl?: string;
  callbackPath: string;
  revision: number;
  updatedAt: string;
}

export interface EnterpriseAuthProviderUpsertInput {
  enabled: boolean;
  appId?: string;
  appSecret?: string;
  apiBaseUrl?: string;
  callbackBaseUrl?: string;
}

export interface EnterpriseAuthProvidersResponse {
  items: EnterpriseAuthProviderConfig[];
}

export interface EnterpriseOrgRule {
  id: string;
  provider: EnterpriseAuthProviderKey;
  externalOrgId: string;
  orgDisplayName: string;
  agentId?: string;
  hasCorpSecret: boolean;
  hasDirectorySyncSecret?: boolean;
  hasCallbackToken?: boolean;
  hasCallbackAesKey?: boolean;
  allowLogin: boolean;
  allowAutoRegister: boolean;
  targetTenantId: string;
  targetTenantCode?: string;
  targetTenantName?: string;
  targetWorkspaceId?: string;
  targetWorkspaceName?: string;
  targetRoleName: string;
  targetWorkspaceRoleKey: string;
  autoApprove: boolean;
  enabled: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseOrgRuleInput {
  provider: EnterpriseAuthProviderKey;
  externalOrgId: string;
  orgDisplayName?: string;
  agentId?: string;
  corpSecret?: string;
  directorySyncSecret?: string;
  callbackToken?: string;
  callbackAesKey?: string;
  allowLogin: boolean;
  allowAutoRegister: boolean;
  targetTenantId: string;
  targetWorkspaceId?: string;
  targetRoleName?: string;
  targetWorkspaceRoleKey?: string;
  autoApprove: boolean;
  enabled: boolean;
  description?: string;
}

export interface EnterpriseOrgRulesResponse {
  items: EnterpriseOrgRule[];
}

export interface WeComDirectorySyncRequest {
  externalOrgId: string;
  targetTenantId?: string;
  directorySyncSecretOverride?: string;
  deactivateMissing?: boolean;
}

export interface WeComSyncDeptAction {
  wecomDeptId: number;
  wecomParentId: number;
  name: string;
  code: string;
  externalRef: string;
  order: number;
  existingUnitId?: string;
  matchedBy?: string;
  changedFields?: string[];
}

export interface WeComSyncUserAction {
  wecomUserId: string;
  displayName: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  position?: string;
  departmentIds?: number[];
  mainDepartment?: number;
  existingUserId?: number;
  username?: string;
  matchedBy?: string;
  changedFields?: string[];
}

export interface WeComSyncMatchedSample {
  wecomUserId: string;
  wecomName: string;
  existingUserId: number;
  username: string;
  displayName: string;
  matchedBy: string;
  action: string;
}

export interface WeComDirectorySyncPlan {
  corpId: string;
  targetTenantId: string;
  degradedMode: boolean;
  warnings: string[];
  totalDepartments: number;
  totalMembers: number;
  departmentsToCreate: WeComSyncDeptAction[];
  departmentsToUpdate: WeComSyncDeptAction[];
  usersToCreate: WeComSyncUserAction[];
  usersToLinkExisting: WeComSyncUserAction[];
  usersToUpdate: WeComSyncUserAction[];
  usersToDeactivate: WeComSyncUserAction[];
  matchedSamples: WeComSyncMatchedSample[];
}

export interface WeComDirectorySyncResult {
  corpId: string;
  targetTenantId: string;
  structureId: string;
  structureKey: string;
  degradedMode: boolean;
  warnings: string[];
  departmentsCreated: number;
  departmentsUpdated: number;
  usersCreated: number;
  usersLinkedExisting: number;
  usersUpdated: number;
  usersDeactivated: number;
  membershipsAssigned: number;
}

export interface PublicEnterpriseWeComOrgOption {
  orgId: string;
  displayName: string;
  allowLogin: boolean;
  allowRegister: boolean;
}

export interface PublicEnterpriseProviderOption {
  enabled: boolean;
  orgCount: number;
  allowLogin: boolean;
  allowRegister: boolean;
  startUrl: string;
  orgs?: PublicEnterpriseWeComOrgOption[];
}

export interface PublicEnterpriseAuthOptions {
  policyMode: EnterpriseOrgPolicy | string;
  feishu: PublicEnterpriseProviderOption;
  wecom: PublicEnterpriseProviderOption;
}

// --- Personal Self-Service Account & Identity Management ---

export interface PersonalEmailChangeOptions {
  enabled: boolean;
}

export interface PersonalPhoneChangeOptions {
  enabled: boolean;
  smsVerificationAvailable: boolean;
  reasonCode: string;
  codeLength: number;
  cooldownSeconds: number;
  expiresInSeconds: number;
}

export interface PersonalIdentityRecord {
  id: number;
  provider: string;
  providerSubject: string;
  providerTenant?: string;
  orgDisplayName?: string;
  displayName?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  linkedAt: string;
  lastLoginAt?: string;
}

export interface PersonalIdentitiesResponse {
  items: PersonalIdentityRecord[];
  canUnbind: boolean;
  channels: {
    logto: {
      available: boolean;
      bound: boolean;
      methods: string[];
    };
    feishu: {
      available: boolean;
      boundCount: number;
    };
    wecom: {
      available: boolean;
      boundCount: number;
      orgs: PublicEnterpriseWeComOrgOption[];
    };
  };
}

// --- Tenant Governance Profile, Dual-Axis App Publishing & Level 3 App Admin Delegation ---

export interface WorkspaceAppPublishingEntry {
  workspaceId: string;
  appKey: string;
  enabled: boolean;
  updatedAt?: string;
}

export interface OrgUnitAppPublishingEntry {
  orgUnitId: string;
  appKey: string;
  enabled: boolean;
  updatedAt?: string;
}

export interface TenantAppPublishingSnapshot {
  workspaceApps: WorkspaceAppPublishingEntry[];
  orgUnitApps: OrgUnitAppPublishingEntry[];
}

export interface TenantAppPublishingQuery {
  appKey?: string;
  orgUnitId?: string;
}

export interface TenantByocCapabilities {
  ai_model: boolean;
  storage: boolean;
  mail: boolean;
  sms: boolean;
}

export interface TenantAuthMethodOverride {
  enabled?: boolean;
  providerInstanceId?: string;
  identitySourceId?: string;
  templateRef?: string;
  cooldownSeconds?: number;
}

export interface TenantAuthConfig {
  loginMethods?: Record<string, TenantAuthMethodOverride>;
  registrationMode?: "" | "inherit" | "invite_only" | "domain_claim" | "open" | string;
  registerSmsProviderId?: string;
  registerMailProviderId?: string;
  requireEmailCode?: boolean;
  requireAdminApproval?: boolean;
}

export interface TenantGovernanceProfile {
  tenantId?: string;
  tenantKind?: TenantKind;
  maxCollaborators?: number;
  workspacesEnabled: boolean;
  organizationsEnabled: boolean;
  customAppPoolEnabled: boolean;
  externalCollabEnabled: boolean;
  defaultResources: Record<string, string>;
  appResourceOverrides: Record<string, Record<string, string>>;
  byocCapabilities: TenantByocCapabilities;
  authOverrideAllowed: boolean;
  authConfig?: TenantAuthConfig;
  updatedAt?: string;
}

export interface UpdateTenantGovernanceProfileInput {
  maxCollaborators?: number;
  workspacesEnabled?: boolean;
  organizationsEnabled?: boolean;
  customAppPoolEnabled?: boolean;
  externalCollabEnabled?: boolean;
  defaultResources?: Record<string, string>;
  appResourceOverrides?: Record<string, Record<string, string>>;
  byocCapabilities?: Partial<TenantByocCapabilities>;
  authOverrideAllowed?: boolean;
  authConfig?: TenantAuthConfig;
  expectedUpdatedAt?: string;
}

export type AppAdminScopeMode = "all_orgs" | "selected_orgs";

export interface AppAdminDelegation {
  id: string;
  tenantId: string;
  appKey: string;
  userId: string;
  username?: string;
  displayName?: string;
  email?: string;
  scopeMode: AppAdminScopeMode | string;
  scopedOrgUnitIds: string[];
  orgStructureKey?: string;
  canManageModules: boolean;
  canManageRoles: boolean;
  canManagePublishing: boolean;
  status: "active" | "revoked" | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertAppAdminInput {
  appKey: string;
  userId: string;
  scopeMode?: AppAdminScopeMode | string;
  scopedOrgUnitIds?: string[];
  orgStructureKey?: string;
  canManageModules?: boolean;
  canManageRoles?: boolean;
  canManagePublishing?: boolean;
  status?: "active" | "revoked" | string;
}

export interface DeleteAppAdminResult {
  id: string;
  status: string;
}

export interface AppAdminResourceReadiness {
  resourceType: string;
  mode: string;
  status: "ready" | "unconfigured" | string;
  source: "tenant_default" | "app_override" | "platform_managed" | "none" | string;
}

export interface AppAdminPermissionDefinition {
  key: string;
  scope?: string;
  description?: string;
}

export interface AppAdminOverviewStats {
  orgUnitCount: number;
  workspaceCount: number;
  publishedOrgUnitCount: number;
  publishedWorkspaceCount: number;
  roleCount: number;
  memberCount: number;
}

export interface AppAdminScopedWorkspace {
  id: string;
  code: string;
  name: string;
  workspaceType: string;
  ownerOrgUnitId?: string;
  parentWorkspaceId?: string;
  published: boolean;
}

export interface AppAdminOverview {
  appKey: string;
  displayName?: string;
  version?: string;
  status?: string;
  scopeMode: AppAdminScopeMode | string;
  scopedOrgUnitIds: string[];
  scopedWorkspaces?: AppAdminScopedWorkspace[];
  canManageModules: boolean;
  canManageRoles: boolean;
  canManagePublishing: boolean;
  availablePermissions: AppAdminPermissionDefinition[];
  stats: AppAdminOverviewStats;
  resourceReadiness: AppAdminResourceReadiness[];
}

export interface AppAdminRole {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  permissions: string[];
  memberCount?: number;
  updatedAt?: string;
}

export interface CreateAppAdminRoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

export interface UpdateAppAdminRoleInput {
  name?: string;
  description?: string;
  permissions?: string[];
}

export interface DeleteAppAdminRoleResult {
  id: string;
  deleted: boolean;
}

export interface AppAdminMember {
  userId: string;
  username: string;
  displayName?: string;
  email?: string;
  orgUnitIds: string[];
  roleIds: string[];
  roleNames: string[];
}

export interface SetAppAdminMemberRolesResult {
  userId: string;
  appKey: string;
  roleIds: string[];
  roleNames: string[];
}

export interface ExternalOrg {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  orgType: string;
  linkedTenantId?: string;
  linkedTenantCode?: string;
  linkedTenantName?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  status: string;
  workspaceIds: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertExternalOrgInput {
  code?: string;
  name: string;
  orgType?: string;
  linkedTenantCode?: string;
  linkedTenantId?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  workspaceIds?: string[];
}

export interface WorkspaceExternalOrgBindingResult {
  workspaceId: string;
  externalOrgId: string;
  enabled: boolean;
  updatedAt?: string;
}

export interface ManagedWorkspaceSummary {
  workspaceId: string;
  code: string;
  name: string;
  workspaceType: string;
  status: string;
  accessLevel?: WorkspaceAccessLevel | string;
  ownerOrgUnitId?: string;
  ownerOrgUnitName?: string;
  parentWorkspaceId?: string;
  parentWorkspaceName?: string;
  managingExternalOrgId?: string;
  managingExternalOrgName?: string;
  ownerTenantId?: string;
  ownerTenantCode?: string;
  ownerTenantName?: string;
  canDeleteWorkspace?: boolean;
  apps: string[];
  roleKeys: string[];
  memberCount: number;
  teamCount: number;
  externalOrgCount: number;
}

export type WorkspaceTeamType =
  | "management"
  | "department"
  | "contractor"
  | "supervision"
  | "design"
  | "external_party"
  | "custom";

export interface WorkspaceTeamMember {
  id: string;
  teamId: string;
  workspaceId: string;
  principalType: "user" | "external_tenant_user" | "external_org" | string;
  principalId: string;
  sourceTenantId?: string;
  sourceTenantCode?: string;
  sourceTenantName?: string;
  displayName: string;
  username?: string;
  email?: string;
  title?: string;
  roleLabel?: string;
  status: string;
  createdAt?: string;
}

export interface WorkspaceTeam {
  id: string;
  tenantId: string;
  workspaceId: string;
  parentTeamId?: string;
  code: string;
  name: string;
  teamType: WorkspaceTeamType | string;
  externalOrgId?: string;
  externalOrgName?: string;
  linkedTenantCode?: string;
  leadUserId?: string;
  leadDisplayName?: string;
  description?: string;
  sortOrder: number;
  status: string;
  members: WorkspaceTeamMember[];
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertWorkspaceTeamInput {
  code?: string;
  name: string;
  parentTeamId?: string;
  teamType?: WorkspaceTeamType | string;
  externalOrgId?: string;
  leadUserId?: string;
  description?: string;
  sortOrder?: number;
}

export interface AddWorkspaceTeamMemberInput {
  principalType: "user" | "external_tenant_user" | "external_org" | string;
  principalId: string;
  sourceTenantId?: string;
  title?: string;
  roleLabel?: string;
}

export type WorkspaceAccessLevel = "owner" | "manage" | "edit" | "view";

export interface WorkspaceModuleGrant {
  appKey: string;
  moduleKey?: string;
  access: "view" | "edit" | "manage" | string;
}

export interface WorkspaceExternalLink {
  id: string;
  tenantId: string;
  parentWorkspaceId?: string;
  parentWorkspaceName?: string;
  remoteTenantId: string;
  remoteTenantCode: string;
  remoteTenantName: string;
  remoteWorkspaceId: string;
  remoteWorkspaceCode: string;
  remoteWorkspaceName: string;
  externalOrgId?: string;
  externalOrgName?: string;
  displayName: string;
  accessLevel: "view" | "edit" | "manage" | string;
  moduleGrants: WorkspaceModuleGrant[];
  notes?: string;
  status: string;
  remoteAccessible: boolean;
  remoteApps: string[];
  remoteTeamCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertWorkspaceExternalLinkInput {
  parentWorkspaceId?: string;
  remoteTenantId: string;
  remoteWorkspaceId: string;
  externalOrgId?: string;
  displayName?: string;
  accessLevel?: "view" | "edit" | "manage" | string;
  moduleGrants?: WorkspaceModuleGrant[];
  notes?: string;
}

export interface DiscoverableExternalWorkspace {
  remoteTenantId: string;
  remoteTenantCode: string;
  remoteTenantName: string;
  remoteWorkspaceId: string;
  remoteWorkspaceCode: string;
  remoteWorkspaceName: string;
  externalOrgId?: string;
  externalOrgName?: string;
  grantedAccessLevel: "view" | "edit" | "manage" | string;
  remoteApps: string[];
  alreadyMounted: boolean;
}

export interface AccessibleWorkspacesOverview {
  managed: ManagedWorkspaceSummary[];
  collaborating: ManagedWorkspaceSummary[];
  linkedExternal: WorkspaceExternalLink[];
  isTenantAdmin?: boolean;
}

export type WorkspaceTokenPackOffer = OpenAPISchemas.WorkspaceTokenPackOffer;

export type PersonalTokenPackOffer = OpenAPISchemas.PersonalTokenPackOffer;
export type PersonalChronOffer = OpenAPISchemas.PersonalChronOffer;
export type PersonalXCodeOffer = OpenAPISchemas.PersonalXCodeOffer;
export type PersonalFileBoxOffer = OpenAPISchemas.PersonalFileBoxOffer;

export interface WorkspaceScopedInvitation {
  id: string;
  tenantId: string;
  workspaceId: string;
  workspaceName?: string;
  targetEmail?: string;
  workspaceRoleKey: string;
  accessLevel: string;
  tokenPrefix: string;
  maxUses: number;
  usedCount: number;
  status: string;
  expiresAt: string;
  createdAt?: string;
}

export interface CreateWorkspaceScopedInvitationInput {
  targetEmail?: string;
  workspaceRoleKey?: string;
  maxUses?: number;
  expiresInHours?: number;
}

export interface CreateWorkspaceScopedInvitationResult {
  invitation: WorkspaceScopedInvitation;
  inviteToken: string;
  invitePath: string;
}

export type QRChallengeCreateInput = OpenAPISchemas.QRChallengeCreateRequest;
export type QRChallengeCreateResult = OpenAPISchemas.QRChallengeCreateResponse;
export type QRChallengeStatusResult = OpenAPISchemas.QRChallengeStatusResponse;
export type QRChallengeScanResult = OpenAPISchemas.QRChallengeScanResponse;
export type QRChallengeApproveInput = OpenAPISchemas.QRChallengeApproveRequest;
export type QRChallengeRejectInput = OpenAPISchemas.QRChallengeRejectRequest;
export type QRChallengeDecisionResult = OpenAPISchemas.QRChallengeDecisionResponse;
export type QRChallengeExchangeInput = OpenAPISchemas.QRChallengeExchangeRequest;
export type QRChallengeExchangeResult = OpenAPISchemas.QRChallengeExchangeResponse;

export type TOTPStatusResult = OpenAPISchemas.TOTPStatusResponse;
export type TOTPEnrollResult = OpenAPISchemas.TOTPEnrollResponse;
export type TOTPVerifyEnrollmentResult = OpenAPISchemas.TOTPVerifyEnrollmentResponse;
export type TOTPVerifyInput = OpenAPISchemas.TOTPVerifyRequest;
export type TOTPVerifyResult = OpenAPISchemas.TOTPVerifyResponse;
export type TOTPDisableInput = OpenAPISchemas.TOTPDisableRequest;
export type TOTPDisableResult = OpenAPISchemas.TOTPDisableResponse;

export type ColleagueDirectoryStructure = OpenAPISchemas.ColleagueDirectoryStructure;
export type ColleagueDirectoryUnit = OpenAPISchemas.ColleagueDirectoryUnit;
export type ColleagueDirectoryMember = OpenAPISchemas.ColleagueDirectoryMember;
export type ColleagueDirectoryMembership = OpenAPISchemas.ColleagueDirectoryMembership;
export type ColleagueDirectoryResponse = OpenAPISchemas.ColleagueDirectoryResponse;

// --- FyraConvert Commercial Licensing, Offline Lease, Metering & Personal Offers ---

export type ConvertEdition = OpenAPISchemas.ConvertEdition;
export type ConvertSeatEdition = OpenAPISchemas.ConvertSeatEdition;
export type ConvertEntitlementSource = OpenAPISchemas.ConvertEntitlementSource;
export type ConvertExecutionMode = OpenAPISchemas.ConvertExecutionMode;
export type ConvertFundingSource = OpenAPISchemas.ConvertFundingSource;
export type ConvertMeteringHoldStatus = OpenAPISchemas.ConvertMeteringHoldStatus;
export type ConvertLicenseGrantStatus = OpenAPISchemas.ConvertLicenseGrantStatus;
export type ConvertQuotaPackStatus = OpenAPISchemas.ConvertQuotaPackStatus;
export type ConvertPersonalOfferKind = OpenAPISchemas.ConvertPersonalOfferKind;
export type ConvertPersonalOfferStatus = OpenAPISchemas.ConvertPersonalOfferStatus;

export interface ConvertEntitlementQuery {
  tenantId?: string;
  workspaceId?: string;
}

export type ConvertQuotaBalanceSummary = OpenAPISchemas.ConvertQuotaBalanceSummary;
export type ConvertEntitlement = OpenAPISchemas.ConvertEntitlement;
export type ConvertEntitlementLeaseInput = OpenAPISchemas.ConvertEntitlementLeaseRequest;
export type ConvertEntitlementLeasePayload = OpenAPISchemas.ConvertEntitlementLeasePayload;
export type ConvertEntitlementLeaseEnvelope = OpenAPISchemas.ConvertEntitlementLeaseEnvelope;

export type ConvertMeteringQuoteInput = OpenAPISchemas.ConvertMeteringQuoteRequest;
export type ConvertMeteringQuote = OpenAPISchemas.ConvertMeteringQuote;
export type ConvertMeteringHoldInput = OpenAPISchemas.ConvertMeteringHoldRequest;
export type ConvertMeteringHold = OpenAPISchemas.ConvertMeteringHold;
export type ConvertMeteringCaptureInput = OpenAPISchemas.ConvertMeteringCaptureRequest;
export type ConvertMeteringRefundInput = OpenAPISchemas.ConvertMeteringRefundRequest;

export interface ConvertMeteringLedgerQuery {
  limit?: number;
  offset?: number;
  status?: ConvertMeteringHoldStatus;
  workspaceId?: string;
  tenantId?: string;
}

export type ConvertMeteringLedgerPage = OpenAPISchemas.ConvertMeteringLedgerPage;

export type ConvertLicenseInventory = OpenAPISchemas.ConvertLicenseInventory;
export type ConvertLicenseGrantInput = OpenAPISchemas.ConvertLicenseGrantInput;
export type ConvertLicenseGrant = OpenAPISchemas.ConvertLicenseGrant;
export type ConvertPlatformLicensePool = OpenAPISchemas.ConvertPlatformLicensePool;

export type ConvertQuotaPackGrantInput = OpenAPISchemas.ConvertQuotaPackGrantInput;
export type ConvertQuotaPack = OpenAPISchemas.ConvertQuotaPack;
export type ConvertQuotaPackList = OpenAPISchemas.ConvertQuotaPackList;

export type ConvertSeatAssignment = OpenAPISchemas.ConvertSeatAssignment;
export type ConvertSeatAssignmentDetail = OpenAPISchemas.ConvertSeatAssignmentDetail;
export type ConvertSeatAssignmentInput = OpenAPISchemas.ConvertSeatAssignmentInput;
export type ConvertSeatPool = OpenAPISchemas.ConvertSeatPool;

export type PersonalConvertOfferRegistration = OpenAPISchemas.PersonalConvertOfferRegistration;
export type PersonalConvertOffer = OpenAPISchemas.PersonalConvertOffer;
export type PersonalConvertOfferList = OpenAPISchemas.PersonalConvertOfferList;

// --- Platform Runtime System Configuration, Portal Catalog & Ecosystem Health Topology ---

export type RuntimeFeatureFlags = OpenAPISchemas.RuntimeFeatureFlags;
export type EffectiveFeatureFlags = OpenAPISchemas.EffectiveFeatureFlags;
export type PortalAnnouncement = OpenAPISchemas.PortalAnnouncement;
export type PortalCatalogApp = OpenAPISchemas.PortalCatalogApp;
export type PortalCatalogConfig = OpenAPISchemas.PortalCatalogConfig;
export type HarnessRuntimePolicy = OpenAPISchemas.HarnessRuntimePolicy;
export type SystemConfigBootstrapSummary = OpenAPISchemas.SystemConfigBootstrapSummary;
export type SystemConfigStepUpStatus = OpenAPISchemas.SystemConfigStepUpStatus;
export type PlatformSystemConfigResponse = OpenAPISchemas.PlatformSystemConfigResponse;
export type PlatformSystemConfigRevision = OpenAPISchemas.PlatformSystemConfigRevision;
export type PlatformSystemConfigRevisionPage = OpenAPISchemas.PlatformSystemConfigRevisionPage;
export type EcosystemServiceHealth = OpenAPISchemas.EcosystemServiceHealth;
export type EcosystemHealthTopologyResponse = OpenAPISchemas.EcosystemHealthTopologyResponse;
export type PublicPortalCatalogResponse = OpenAPISchemas.PublicPortalCatalogResponse;
export type InternalHarnessRuntimePolicyResponse = OpenAPISchemas.InternalHarnessRuntimePolicyResponse;

export interface SystemConfigStepUpOptions {
  stepUpTotpHeader?: string;
}

export interface PlatformSystemConfigUpdateInput
  extends OpenAPISchemas.PlatformSystemConfigUpdateRequest {
  stepUpTotpHeader?: string;
}

export interface PlatformSystemConfigRollbackInput
  extends OpenAPISchemas.PlatformSystemConfigRollbackRequest {
  stepUpTotpHeader?: string;
}

export interface PlatformSystemConfigRevisionQuery {
  limit?: number;
  offset?: number;
}

// --- Wave 105: Unified Commerce, Tenant Billing Read & Platform Commerce Control Plane ---

export type CreditBalance = AICreditBalance;
export type CreditCharge = AICreditCharge;
export type MonthlyStatement = AIMonthlyStatement;
export type StepUpStatus = SystemConfigStepUpStatus;
export type CommerceStepUpOptions = SystemConfigStepUpOptions;

export type MePersonalTokenPackSummary = OpenAPISchemas.MePersonalTokenPackSummary;
export type MeAICreditsSummary = OpenAPISchemas.MeAICreditsSummary;
export type MeAppEntitlementSummary = OpenAPISchemas.MeAppEntitlementSummary;
export type MeEntitlementsResponse = OpenAPISchemas.MeEntitlementsResponse;
export type MeOrderItem = OpenAPISchemas.MeOrderItem;
export type MeOrdersResponse = OpenAPISchemas.MeOrdersResponse;
export type TenantAICreditChargeList = OpenAPISchemas.TenantAICreditChargeList;

export type PlatformModelCreditPrice = OpenAPISchemas.PlatformModelCreditPrice;
export type PlatformModelCreditPriceList = OpenAPISchemas.PlatformModelCreditPriceList;
export type PlatformCommerceOrderStats = OpenAPISchemas.PlatformCommerceOrderStats;
export type PlatformCommerceOverviewResponse = OpenAPISchemas.PlatformCommerceOverviewResponse;
export type PlatformCommerceOrder = OpenAPISchemas.PlatformCommerceOrder;
export type PlatformCommerceOrdersResponse = OpenAPISchemas.PlatformCommerceOrdersResponse;
export type PlatformCommerceOrderPage = PlatformCommerceOrdersResponse;
export type PlatformCreditTopUpResponse = OpenAPISchemas.PlatformCreditTopUpResponse;
export type TopUpTenantAiCreditsResponse = PlatformCreditTopUpResponse;
export type PlatformTokenPackOfferResponse = OpenAPISchemas.PlatformTokenPackOfferResponse;
export type PlatformModelCreditPriceUpsertResponse =
  OpenAPISchemas.PlatformModelCreditPriceUpsertResponse;
export type UpsertPlatformModelPriceResponse = PlatformModelCreditPriceUpsertResponse;

export interface MeEntitlementsQuery {
  workspaceId?: string;
}

export interface MeOrdersQuery {
  product?: "all" | "fyrachron" | "fyraxcode" | "fyrafilebox" | "fyraconvert" | "token_pack" | string;
  status?: "all" | "available" | "fulfilled" | "expired" | string;
  workspaceId?: string;
  includeWorkspace?: boolean;
  limit?: number;
  offset?: number;
}

export interface TenantAiCreditsBalanceQuery {
  appKey?: string;
}

export interface TenantAiCreditsChargesQuery {
  limit?: number;
  appKey?: string;
}

export interface TenantMonthlyStatementQuery {
  month?: string;
  limit?: number;
  offset?: number;
}

export interface PlatformCommerceOrdersQuery {
  tenantId?: string;
  product?: "all" | "fyrachron" | "fyraxcode" | "fyrafilebox" | "fyraconvert" | "token_pack" | string;
  status?: "all" | "pending" | "available" | "fulfilled" | "expired" | string;
  limit?: number;
  offset?: number;
}

export interface PlatformModelPricesQuery {
  tenantId?: string;
  appKey?: string;
}

export interface TopUpTenantAiCreditsInput extends OpenAPISchemas.PlatformCreditTopUpRequest {
  stepUpTotpHeader?: string;
}

export interface RegisterPlatformTokenPackOfferInput
  extends OpenAPISchemas.PlatformTokenPackOfferRequest {
  stepUpTotpHeader?: string;
}

export interface UpsertPlatformModelPriceInput
  extends OpenAPISchemas.PlatformUpsertModelCreditPriceRequest {
  stepUpTotpHeader?: string;
}

// --- ADR-012: Four-Layer Orthogonal App Scope & Client Surface Delivery ---

export type AppWorkspaceMode = "" | "not_required" | "optional" | "required";
export type MobileSurfaceMode = "" | "native" | "dedicated_h5" | "responsive_web" | "desktop_only";
export type PortalAppSurfaceWeb = OpenAPISchemas.PortalAppSurfaceWeb;
export type PortalAppSurfaceDesktop = OpenAPISchemas.PortalAppSurfaceDesktop;
export type PortalAppSurfaceMobile = OpenAPISchemas.PortalAppSurfaceMobile;
export type PortalAppSurfaces = OpenAPISchemas.PortalAppSurfaces;
export type TenantAppSurfacePolicy = OpenAPISchemas.TenantAppSurfacePolicy;
export type TenantAppSurfacePolicyListResponse = OpenAPISchemas.TenantAppSurfacePolicyListResponse;
export type UpsertTenantAppSurfacePolicyRequest = OpenAPISchemas.UpsertTenantAppSurfacePolicyRequest;

export interface EffectiveMobileSurface {
  mode: "native" | "dedicated_h5" | "responsive_web" | "desktop_only";
  enabled: boolean;
  launchUrl: string;
}
