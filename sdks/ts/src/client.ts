import { parseAIStream } from "./ai-stream.js";
import {
  buildApproveQrChallengePayload,
  buildCreateQrChallengePayload,
  buildDisableTotpPayload,
  buildExchangeQrChallengePayload,
  buildVerifyTotpEnrollmentPayload,
  buildVerifyTotpRequest,
  normalizeQrUserCode,
  type ApproveQrChallengeInput,
  type CreateQrChallengeInput,
  type DisableTotpInput,
  type ExchangeQrChallengeInput,
  type QrChallengeApproveResponse,
  type QrChallengeCreateResponse,
  type QrChallengeExchangeResponse,
  type QrChallengeRejectResponse,
  type QrChallengeScanResponse,
  type QrChallengeStatusResponse,
  type RejectQrChallengeInput,
  type TotpDisableResponse,
  type TotpEnrollResponse,
  type TotpStatusResponse,
  type TotpVerifyEnrollmentResponse,
  type TotpVerifyResponse,
  type VerifyTotpEnrollmentInput,
  type VerifyTotpInput,
} from "./auth-qr-totp.js";
import type { OpenAPISchemas } from "./generated-schema.js";
import {
  FyraxbaseApiError,
  type FileBoxCapacityDeliveryInput,
  type FileBoxCapacityGrant,
  type FileBoxCapacityGrantLookup,
  type FileBoxCapacityOverview,
  type EditorSeatDeliveryInput,
  type EditorSeatGrant,
  type EditorSeatInstallationReceipt,
  type EditorSeatPool,
  type PlatformEditorSeatPool,
  type EditorSeatDecision,
  type SeatCandidatePage,
  type SeatCandidateQuery,
  type SeatPoolOptions,
  type XCodeSeatDeliveryInput,
  type XCodeSeatGrant,
  type XCodeSeatInstallationReceipt,
  type XCodeSeatAssignmentInput,
  type XCodeSeatPool,
  type PlatformXCodeSeatPool,
  type XCodeSeatDecision,
  type AccessibleWorkspacesOverview,
  type AddOrgUnitMemberInput,
  type AddWorkspaceTeamMemberInput,
  type AIInferenceMessage,
  type AIInferenceRequest,
  type AIModelDeploymentItem,
  type AIModelDeploymentsResponse,
  type AIModelDiscoveryResult,
  type AIModelRoutePortV1,
  type AIStreamEvent,
  type AppAdminDelegation,
  type AppAdminMember,
  type AppAdminOverview,
  type AppAdminRole,
  type ApplicationSummary,
  type AuditEventItem,
  type AuditEventsResponse,
  type AuditListFilter,
  type AuthContextPortV1,
  type AuthMeResponse,
  type AuthOptionsResponse,
  type AuthorizationDiagnosticRequest,
  type AuthorizationDiagnosticResponse,
  type CaptchaChallengeRequest,
  type CaptchaChallengeResponse,
  type ChangePersonalPasswordInput,
  type ConfirmEmailPasswordResetInput,
  type ConsumerContextRequest,
  type ConsumerContextResponse,
  type CopyRoleInput,
  type EmailPasswordResetCodeResponse,
  type CreateAppAdminRoleInput,
  type CreateIdentityUserInput,
  type CreateOAuth2ClientInput,
  type CreateOrgStructureInput,
  type CreateOrgUnitInput,
  type CreateProviderBindingInput,
  type CreateProviderInstanceInput,
  type CreateRoleInput,
  type CreateTeamTenantInput,
  type CreateTeamTenantResult,
  type CreateTenantInput,
  type CreateWorkspaceInput,
  type CreateWorkspaceRoleInput,
  type CreateWorkspaceScopedInvitationInput,
  type CreateWorkspaceScopedInvitationResult,
  type ColleagueDirectoryResponse,
  type ConvertEntitlement,
  type ConvertEntitlementLeaseEnvelope,
  type ConvertEntitlementLeaseInput,
  type ConvertEntitlementQuery,
  type ConvertLicenseGrant,
  type ConvertLicenseGrantInput,
  type ConvertMeteringCaptureInput,
  type ConvertMeteringHold,
  type ConvertMeteringHoldInput,
  type ConvertMeteringLedgerPage,
  type ConvertMeteringLedgerQuery,
  type ConvertMeteringQuote,
  type ConvertMeteringQuoteInput,
  type ConvertMeteringRefundInput,
  type ConvertPlatformLicensePool,
  type ConvertQuotaPack,
  type ConvertQuotaPackGrantInput,
  type ConvertQuotaPackList,
  type ConvertSeatAssignmentDetail,
  type ConvertSeatAssignmentInput,
  type ConvertSeatPool,
  type CurrentTenantResponse,
  type DeleteAppAdminResult,
  type DeleteAppAdminRoleResult,
  type DesktopAppTokenInput,
  type DesktopAppTokenResponse,
  type DesktopAuthorizeInput,
  type DesktopAuthorizeResult,
  type DesktopSessionItem,
  type DesktopTokenExchangeInput,
  type DesktopTokenExchangeResponse,
  type DiscoverableExternalWorkspace,
  type EntitlementLeaseJWKS,
  type ExternalModule,
  type ExternalNotificationItem,
  type ExternalOrg,
  type FetchLike,
  type FunctionToolDefinition,
  type FyraxbaseClientOptions,
  type IdentityUser,
  type InvitationAcceptInput,
  type InvitationAcceptResponse,
  type InvitationCreateInput,
  type InvitationCreateResponse,
  type InvitationPublicPreview,
  type InvitationRecord,
  type InvitationWorkspacesResponse,
  type InvitationRoleOptionsResponse,
  type ListResponse,
  type LoginInput,
  type LoginResponse,
  type ManagedWorkspaceSummary,
  type ModuleConfiguration,
  type OAuth2Client,
  type OAuth2ClientWithSecret,
  type OAuth2EmbedTicketIssueResult,
  type OrgStructure,
  type OrgUnit,
  type OrgUnitAppPublishingEntry,
  type OrgUnitMembership,
  type OrgUnitMembershipPage,
  type PersonalSessionItem,
  type PlatformLoginMethodsResponse,
  type PlatformLoginSetupResponse,
  type PlatformRegistrationPoliciesResponse,
  type PlatformSmsAuthConfigUpdateInput,
  type PlatformSmsConfigResponse,
  type PlatformSmsTestResponse,
  type PlatformTenantQuery,
  type PlatformTenantUserQuery,
  type PortalExternalApp,
  type ProviderBindingItem,
  type ProviderHealthReport,
  type ProviderInstance,
  type ProviderTypeItem,
  type RafterConsumerContextV3Options,
  type RafterConsumerContextV3Projection,
  type RafterGovernedBridgeOptions,
  type RafterGovernedModelBridge,
  type RegisterAccountInput,
  type RegisterAccountResponse,
  type RegistrationDomainRule,
  type RegistrationDomainRuleInput,
  type RegistrationDomainRulesResponse,
  type EnterpriseAuthProviderConfig,
  type EnterpriseAuthProviderKey,
  type EnterpriseAuthProvidersResponse,
  type EnterpriseAuthProviderUpsertInput,
  type EnterpriseOrgRule,
  type EnterpriseOrgRuleInput,
  type EnterpriseOrgRulesResponse,
  type WeComDirectorySyncPlan,
  type WeComDirectorySyncRequest,
  type WeComDirectorySyncResult,
  type PersonalEmailChangeOptions,
  type PersonalIdentitiesResponse,
  type PersonalTokenPackOffer,
  type PersonalChronOffer,
  type PersonalConvertOffer,
  type PersonalConvertOfferList,
  type PersonalConvertOfferRegistration,
  type PersonalXCodeOffer,
  type PersonalFileBoxOffer,
  type PersonalPhoneChangeOptions,
  type RegistrationPolicy,
  type RegistrationPolicyUpsertInput,
  type RegistrationRequestRecord,
  type RegistrationRequestsResponse,
  type ReplaceTenantAppResourcePolicyInput,
  type ReplaceTenantGrantInput,
  type ReplaceWorkspaceResourceBindingInput,
  type ReviewRegistrationRequestInput,
  type RevokeWorkspaceMemberRoleInput,
  type RoleSummary,
  type RuntimeManifestInput,
  type SendEmailPasswordResetCodeInput,
  type SendRegistrationEmailCodeInput,
  type SendRegistrationEmailCodeResponse,
  type SendSmsCodeInput,
  type SetAppAdminMemberRolesResult,
  type SmsCodeAcceptedResponse,
  type SwitchTenantInput,
  type SwitchTenantResponse,
  type Tenant,
  type TenantAppPublishingQuery,
  type TenantAppPublishingSnapshot,
  type TenantAppResourceGovernanceSnapshot,
  type TenantAppResourceManagementSummary,
  type TenantAppSurfacePolicy,
  type TenantAppSurfacePolicyListResponse,
  type UpsertTenantAppSurfacePolicyRequest,
  type TenantCapabilityGrant,
  type TenantCapabilityGrantList,
  type TenantGovernanceProfile,
  type TenantGuestMembersResponse,
  type UpdateAppAdminRoleInput,
  type UpdateIdentityUserInput,
  type UpdateOAuth2ClientInput,
  type UpdateOrgStructureInput,
  type UpdateOrgUnitInput,
  type UpdateOrgUnitMemberInput,
  type UpdatePlatformTenantInput,
  type UpdateTenantGovernanceProfileInput,
  type UpsertAppAdminInput,
  type UpsertExternalOrgInput,
  type UpsertWorkspaceExternalLinkInput,
  type UpsertWorkspaceTeamInput,
  type UserSessionRevocationResult,
  type UpdatePersonalProfileInput,
  type UpdateProviderBindingInput,
  type UpdateProviderInstanceInput,
  type UpdateRoleInput,
  type UpdateWorkspaceHierarchyInput,
  type UpdateWorkspaceInput,
  type UsageReport,
  type AICreditBalance,
  type AIMonthlyStatement,
  type AICreditCharge,
  type AICreditChargeList,
  type UsageWindow,
  type UserTenantMembershipsResponse,
  type Workspace,
  type WorkspaceAppPublishingEntry,
  type WorkspaceExternalLink,
  type WorkspaceExternalOrgBindingResult,
  type WorkspaceListQuery,
  type WorkspaceListResponse,
  type WorkspaceMember,
  type WorkspacePermissionDefinition,
  type WorkspaceResourceBinding,
  type WorkspaceResourceDeclarationList,
  type WorkspaceRole,
  type WorkspaceScopedInvitation,
  type WorkspaceTokenPackOffer,
  type WorkspaceTeam,
  type WorkspaceTeamMember,
  type EcosystemHealthTopologyResponse,
  type PlatformSystemConfigResponse,
  type PlatformSystemConfigRevisionPage,
  type PlatformSystemConfigRevisionQuery,
  type PlatformSystemConfigRollbackInput,
  type PlatformSystemConfigUpdateInput,
  type PublicPortalCatalogResponse,
  type SystemConfigStepUpOptions,
  type CommerceStepUpOptions,
  type CreditBalance,
  type CreditCharge,
  type MeEntitlementsQuery,
  type MeEntitlementsResponse,
  type MeOrdersQuery,
  type MeOrdersResponse,
  type MonthlyStatement,
  type PlatformCommerceOrdersQuery,
  type PlatformCommerceOrdersResponse,
  type PlatformCommerceOverviewResponse,
  type PlatformModelCreditPrice,
  type PlatformModelPricesQuery,
  type PlatformTokenPackOfferResponse,
  type RegisterPlatformTokenPackOfferInput,
  type TenantAiCreditsBalanceQuery,
  type TenantAiCreditsChargesQuery,
  type TenantMonthlyStatementQuery,
  type TopUpTenantAiCreditsInput,
  type TopUpTenantAiCreditsResponse,
  type UpsertPlatformModelPriceInput,
  type UpsertPlatformModelPriceResponse,
} from "./types.js";

function usageWindowQuery(window?: UsageWindow): string {
  if (!window) return "";
  const query = new URLSearchParams({ periodStart: window.periodStart, periodEnd: window.periodEnd });
  return `?${query}`;
}

function seatCandidateQuery(search?: SeatCandidateQuery): string {
  const params = new URLSearchParams();
  if (search?.q !== undefined) params.set("q", search.q);
  if (search?.limit !== undefined) params.set("limit", String(search.limit));
  if (search?.offset !== undefined) params.set("offset", String(search.offset));
  return params.size ? `?${params}` : "";
}

function seatPoolQuery(options?: SeatPoolOptions): string {
  return options?.includeCandidates === false ? "?includeCandidates=false" : "";
}

function withProviderBindingIds(grant: TenantCapabilityGrant): TenantCapabilityGrant {
  if (!Array.isArray(grant.providerBindings)) return grant;
  return { ...grant, providerBindingIds: grant.providerBindings.map((binding) => binding.bindingId) };
}

export function toAuthContextPortV1(
  current: CurrentTenantResponse,
  workspaceId?: string
): AuthContextPortV1 {
  return {
    schema_version: "rafter.ai.auth-context.v1",
    subject_id: current.actor.id,
    subject_type: "user",
    tenant_id: current.tenant.id,
    tenant_code: current.tenant.code,
    workspace_id: workspaceId,
    roles: [...current.actor.roles],
    permissions: [...current.actor.permissions],
  };
}

export function toModelRoutePortV1(
  deployment: AIModelDeploymentItem,
  bindingRevision?: string,
  catalogMeta?: Pick<
    AIModelDeploymentsResponse,
    "supplyScope" | "ownerScope" | "billingClass" | "allowPersonalByok"
  >
): AIModelRoutePortV1 {
  const deploymentKey = deployment.deploymentRef || deployment.deploymentKey || "";
  const supplyScope = catalogMeta?.supplyScope;
  const ownerScope = deployment.ownerScope ?? catalogMeta?.ownerScope;
  const billingClass = deployment.billingClass ?? catalogMeta?.billingClass;
  const allowPersonalByok = catalogMeta?.allowPersonalByok;
  return {
    schema_version: "rafter.ai.model-route.v1",
    deployment_key: deploymentKey,
    deployment_revision: deployment.deploymentRevision,
    binding_revision: bindingRevision,
    model_id: deployment.model || deployment.displayName || deploymentKey,
    capabilities: [...(deployment.capabilities ?? [])],
    ...(supplyScope !== undefined ? { supplyScope } : {}),
    ...(ownerScope !== undefined ? { ownerScope } : {}),
    ...(billingClass !== undefined ? { billingClass } : {}),
    ...(allowPersonalByok !== undefined ? { allowPersonalByok } : {}),
  };
}

/**
 * Projects `/api/v1/tenant/current` into the exact secret-free consumer-context v3
 * shape accepted by `rafter-pro-ai`'s `createFyraxbaseV3AuthPort` (`rafter.ai.auth-context.v1`).
 */
export function toRafterConsumerContextV3(
  current: CurrentTenantResponse,
  options: RafterConsumerContextV3Options
): RafterConsumerContextV3Projection {
  const issuedAt = options.issuedAt ?? new Date().toISOString();
  const ttlMs = (options.ttlSeconds ?? 3600) * 1000;
  const expiresAt =
    options.expiresAt ?? new Date(Date.parse(issuedAt) + ttlMs).toISOString();
  const rawPerms =
    current.actor.permissions && current.actor.permissions.length > 0
      ? current.actor.permissions
      : (options.fallbackPermissions ?? []);
  const permissions = [...new Set(rawPerms)];

  const session: RafterConsumerContextV3Projection["session"] = {
    epoch: String(options.sessionEpoch),
  };
  if (options.sessionExpiresAt !== undefined) {
    session.expiresAt = options.sessionExpiresAt;
  }
  if (options.revoked !== undefined) {
    session.revoked = options.revoked;
  }

  return {
    version: "fyraxbase.consumer-context.v3",
    source: "fyraxbase-v3",
    subject: { id: String(current.actor.id) },
    tenant: { id: String(current.tenant.id) },
    workspace: { id: String(options.workspaceId) },
    session,
    permissions,
    issuedAt,
    expiresAt,
  };
}

/**
 * Builds `{ fetchCatalog, streamInference }` ready to pass directly into
 * `rafter-pro-ai`'s `createFyraxbaseGovernedModelAdapter` (`rafter.ai.model-route.v1`).
 * Projects messages & tools strictly onto Fyraxbase v2 Core's closed wire schema.
 */
export function createRafterGovernedModelBridge(
  client: FyraxbaseClient,
  options: RafterGovernedBridgeOptions
): RafterGovernedModelBridge {
  return {
    fetchCatalog: (authContext) =>
      client.ai.listModelDeployments({
        workspace: authContext.workspaceId,
        declarationKey: options.declarationKey,
      }),
    streamInference: (governedRequest, signal) => {
      const messages: AIInferenceMessage[] = governedRequest.messages.map((msg) => {
        const clean: AIInferenceMessage = { role: msg.role };
        if (msg.content !== undefined) clean.content = msg.content;
        if (msg.name !== undefined && msg.name !== "") clean.name = msg.name;
        if (msg.tool_call_id !== undefined && msg.tool_call_id !== "") {
          clean.tool_call_id = msg.tool_call_id;
        }
        if (msg.tool_calls && msg.tool_calls.length > 0) {
          clean.tool_calls = msg.tool_calls.map((tc) => ({
            id: tc.id,
            type: tc.type ?? "function",
            function: {
              name: tc.function.name,
              arguments: tc.function.arguments ?? "{}",
            },
          }));
        }
        return clean;
      });

      const tools: FunctionToolDefinition[] | undefined = governedRequest.tools?.map((t) => ({
        type: "function",
        function: {
          name: t.function.name,
          ...(t.function.description !== undefined
            ? { description: t.function.description }
            : {}),
          ...(t.function.parameters !== undefined ? { parameters: t.function.parameters } : {}),
        },
      }));

      return client.ai.streamInference(
        {
          workspace: governedRequest.workspaceId,
          declarationKey: governedRequest.declarationKey ?? options.declarationKey,
          deploymentRef: governedRequest.deploymentRef,
          expectedBindingRevision: governedRequest.expectedBindingRevision,
          expectedDeploymentRevision: governedRequest.expectedDeploymentRevision,
          idempotencyKey: options.idempotencyKeyFactory?.(governedRequest),
          messages,
          ...(tools && tools.length > 0 ? { tools } : {}),
          ...(governedRequest.toolChoice !== undefined
            ? { tool_choice: governedRequest.toolChoice }
            : {}),
          ...(governedRequest.temperature !== undefined
            ? { temperature: governedRequest.temperature }
            : {}),
          ...(governedRequest.maxOutputTokens !== undefined
            ? { maxOutputTokens: governedRequest.maxOutputTokens }
            : {}),
        },
        signal
      );
    },
  };
}

const DEFAULT_FETCH_SCOPE_KEY = {};
const inFlightCookieRefreshes = new WeakMap<object, Map<string, Promise<boolean>>>();

export class FyraxbaseClient {
  private readonly baseUrl: string;
  private readonly token?: string;
  private readonly getToken?: () => string | undefined | Promise<string | undefined>;
  private readonly tenantCode?: string;
  private readonly tenantId?: string;
  private readonly workspaceId?: string;
  private readonly defaultHeaders: Record<string, string>;
  private readonly credentials?: RequestCredentials;
  private readonly fetchImpl: FetchLike;
  private readonly fetchScopeKey: object;

  readonly iam: {
    healthz: () => Promise<{ status: string }>;
    login: (input: LoginInput) => Promise<LoginResponse>;
    refreshSession: () => Promise<AuthMeResponse>;
    logout: () => Promise<void>;
    getCurrentAuth: () => Promise<AuthMeResponse>;
    updatePersonalProfile: (input: UpdatePersonalProfileInput) => Promise<Record<string, unknown>>;
    changePersonalPassword: (
      input: ChangePersonalPasswordInput
    ) => Promise<{ reauthenticationRequired: boolean }>;
    getCurrentTenant: () => Promise<CurrentTenantResponse>;
    getAuthContext: () => Promise<AuthContextPortV1>;
    issueConsumerContext: (input: ConsumerContextRequest) => Promise<ConsumerContextResponse>;
    listTenants: (query?: PlatformTenantQuery) => Promise<ListResponse<Tenant>>;
    createTenant: (input: CreateTenantInput) => Promise<Tenant>;
    createTeamTenant: (input: CreateTeamTenantInput) => Promise<CreateTeamTenantResult>;
    updateTenant: (tenantCode: string, input: UpdatePlatformTenantInput) => Promise<Tenant>;
    suspendTenant: (tenantCode: string, expectedUpdatedAt: string) => Promise<Record<string, unknown>>;
    resumeTenant: (tenantCode: string, expectedUpdatedAt: string) => Promise<Record<string, unknown>>;
    listPlatformTenantUsers: (
      tenantCode: string,
      query?: PlatformTenantUserQuery
    ) => Promise<ListResponse<IdentityUser>>;
    listPlatformTenantRoles: (tenantCode: string) => Promise<ListResponse<RoleSummary>>;
    createPlatformTenantUser: (
      tenantCode: string,
      input: CreateIdentityUserInput
    ) => Promise<IdentityUser>;
    updatePlatformTenantUser: (
      tenantCode: string,
      userId: string,
      input: UpdateIdentityUserInput
    ) => Promise<IdentityUser>;
    resetPlatformTenantUserPassword: (
      tenantCode: string,
      userId: string,
      password: string
    ) => Promise<{ status: string }>;
    revokePlatformTenantUserSessions: (
      tenantCode: string,
      userId: string
    ) => Promise<UserSessionRevocationResult>;
    listTenantGrants: (tenantCode: string, page?: { limit?: number; offset?: number }) => Promise<TenantCapabilityGrantList>;
    replaceTenantGrant: (
      tenantCode: string,
      capabilityKey: string,
      input: ReplaceTenantGrantInput
    ) => Promise<TenantCapabilityGrant>;
    listPlatformAccounts: () => Promise<ListResponse<IdentityUser>>;
    createPlatformAccount: (input: CreateIdentityUserInput) => Promise<IdentityUser>;
    updatePlatformAccount: (accountId: string, input: UpdateIdentityUserInput) => Promise<IdentityUser>;
    resetPlatformAccountPassword: (
      accountId: string,
      password: string
    ) => Promise<{ status: string }>;
    listPlatformRoles: () => Promise<ListResponse<RoleSummary>>;
    createPlatformRole: (input: CreateRoleInput) => Promise<RoleSummary>;
    updatePlatformRole: (roleId: string, input: UpdateRoleInput) => Promise<RoleSummary>;
    updatePlatformRolePermissions: (roleId: string, permissions: string[]) => Promise<RoleSummary>;
    deletePlatformRole: (roleId: string) => Promise<{ status: string }>;
    listPlatformPermissions: () => Promise<ListResponse<{ key: string; description?: string }>>;
    listUsers: () => Promise<ListResponse<IdentityUser>>;
    createUser: (input: CreateIdentityUserInput) => Promise<IdentityUser>;
    updateUser: (userId: string, input: UpdateIdentityUserInput) => Promise<IdentityUser>;
    deleteUser: (userId: string) => Promise<{ status: string }>;
    resetUserPassword: (userId: string, password: string) => Promise<{ status: string }>;
    revokeUserSessions: (userId: string) => Promise<UserSessionRevocationResult>;
    listRoles: () => Promise<ListResponse<RoleSummary>>;
    createRole: (input: CreateRoleInput) => Promise<RoleSummary>;
    updateRole: (roleId: string, input: UpdateRoleInput) => Promise<RoleSummary>;
    copyRole: (roleId: string, input: CopyRoleInput) => Promise<RoleSummary>;
    deleteRole: (roleId: string) => Promise<{ status: string }>;
    updateRolePermissions: (roleId: string, permissions: string[]) => Promise<RoleSummary>;
    listPermissions: () => Promise<ListResponse<{ key: string; description?: string }>>;
    listWorkspaces: (query?: WorkspaceListQuery) => Promise<WorkspaceListResponse>;
    createWorkspace: (input: CreateWorkspaceInput) => Promise<Workspace>;
    updateWorkspace: (workspaceId: string, input: UpdateWorkspaceInput) => Promise<Workspace>;
    updateWorkspaceHierarchy: (
      workspaceId: string,
      input: UpdateWorkspaceHierarchyInput
    ) => Promise<Workspace>;
    archiveWorkspace: (workspaceId: string, expectedUpdatedAt: string) => Promise<Workspace>;
    listWorkspaceMembers: (workspaceId: string) => Promise<{ members: WorkspaceMember[] }>;
    addWorkspaceMember: (workspaceId: string, userId: string) => Promise<WorkspaceMember>;
    listWorkspaceRoles: (workspaceId: string) => Promise<{ roles: WorkspaceRole[] }>;
    createWorkspaceRole: (workspaceId: string, input: CreateWorkspaceRoleInput) => Promise<WorkspaceRole>;
    listWorkspacePermissions: (
      workspaceId: string,
      appKey?: string
    ) => Promise<{ permissions: WorkspacePermissionDefinition[] }>;
    assignWorkspaceMemberRole: (
      workspaceId: string,
      userId: string,
      roleKey: string
    ) => Promise<WorkspaceMember>;
    revokeWorkspaceMemberRole: (
      workspaceId: string,
      input: RevokeWorkspaceMemberRoleInput
    ) => Promise<Record<string, unknown>>;
    listOrgStructures: () => Promise<ListResponse<OrgStructure>>;
    createOrgStructure: (input: CreateOrgStructureInput) => Promise<OrgStructure>;
    updateOrgStructure: (
      structureId: string,
      input: UpdateOrgStructureInput
    ) => Promise<OrgStructure>;
    archiveOrgStructure: (
      structureId: string,
      expectedUpdatedAt: string
    ) => Promise<OrgStructure>;
    listOrgUnits: (structureId: string) => Promise<{ units: OrgUnit[] }>;
    createOrgUnit: (structureId: string, input: CreateOrgUnitInput) => Promise<OrgUnit>;
    updateOrgUnit: (
      structureId: string,
      unitId: string,
      input: UpdateOrgUnitInput
    ) => Promise<OrgUnit>;
    archiveOrgUnit: (
      structureId: string,
      unitId: string,
      expectedUpdatedAt: string
    ) => Promise<OrgUnit>;
    listOrgUnitMembers: (
      structureId: string,
      unitId: string,
      options?: { includeInactive?: boolean; afterId?: string; limit?: number }
    ) => Promise<OrgUnitMembershipPage>;
    addOrgUnitMember: (
      structureId: string,
      unitId: string,
      input: AddOrgUnitMemberInput
    ) => Promise<OrgUnitMembership>;
    updateOrgUnitMember: (
      structureId: string,
      unitId: string,
      membershipId: string,
      input: UpdateOrgUnitMemberInput
    ) => Promise<OrgUnitMembership>;
    archiveOrgUnitMember: (
      structureId: string,
      unitId: string,
      membershipId: string,
      expectedUpdatedAt: string
    ) => Promise<OrgUnitMembership>;
    rejoinOrgUnitMember: (
      structureId: string,
      unitId: string,
      membershipId: string,
      input: UpdateOrgUnitMemberInput
    ) => Promise<OrgUnitMembership>;
    listAuditEvents: (
      platformScope?: boolean,
      filter?: AuditListFilter
    ) => Promise<AuditEventsResponse>;
    listPersonalSessions: () => Promise<Record<string, unknown> & { sessions?: PersonalSessionItem[]; items?: PersonalSessionItem[] }>;
    revokeOtherPersonalSessions: (currentPassword: string) => Promise<Record<string, unknown>>;
    authorizeDesktopPKCE: (input: DesktopAuthorizeInput) => Promise<DesktopAuthorizeResult>;
    exchangeDesktopPKCEToken: (input: DesktopTokenExchangeInput) => Promise<DesktopTokenExchangeResponse>;
    exchangeDesktopAppToken: (input: DesktopAppTokenInput) => Promise<DesktopAppTokenResponse>;
    listDesktopSessions: () => Promise<ListResponse<DesktopSessionItem>>;
    revokeDesktopSession: (sessionId: string) => Promise<{ revoked: boolean; sessionId: string }>;
    createQrChallenge: (input: CreateQrChallengeInput) => Promise<QrChallengeCreateResponse>;
    pollQrChallengeStatus: (challengeId: string) => Promise<QrChallengeStatusResponse>;
    scanQrChallenge: (challengeId: string) => Promise<QrChallengeScanResponse>;
    scanQrChallengeByCode: (userCode: string) => Promise<QrChallengeScanResponse>;
    getQrChallengeByCode: (userCode: string) => Promise<QrChallengeScanResponse>;
    approveQrChallenge: (
      challengeId: string,
      input?: ApproveQrChallengeInput
    ) => Promise<QrChallengeApproveResponse>;
    rejectQrChallenge: (
      challengeId: string,
      input?: RejectQrChallengeInput
    ) => Promise<QrChallengeRejectResponse>;
    exchangeQrChallenge: (
      challengeId: string,
      input: ExchangeQrChallengeInput
    ) => Promise<QrChallengeExchangeResponse>;
    getTotpStatus: () => Promise<TotpStatusResponse>;
    enrollTotp: () => Promise<TotpEnrollResponse>;
    verifyTotpEnrollment: (input: VerifyTotpEnrollmentInput | string) => Promise<TotpVerifyEnrollmentResponse>;
    verifyTotp: (input: VerifyTotpInput) => Promise<TotpVerifyResponse>;
    disableTotp: (input: DisableTotpInput) => Promise<TotpDisableResponse>;
    getDirectoryColleagues: () => Promise<ColleagueDirectoryResponse>;
    getAuthOptions: (params?: { clientId?: string; appKey?: string }) => Promise<AuthOptionsResponse>;
    createCaptchaChallenge: (input?: CaptchaChallengeRequest) => Promise<CaptchaChallengeResponse>;
    sendRegistrationEmailCode: (
      input: SendRegistrationEmailCodeInput
    ) => Promise<SendRegistrationEmailCodeResponse>;
    register: (input: RegisterAccountInput) => Promise<RegisterAccountResponse>;
    previewInvitation: (token: string) => Promise<InvitationPublicPreview>;
    acceptInvitation: (
      token: string,
      input?: InvitationAcceptInput
    ) => Promise<InvitationAcceptResponse>;
    listMyTenants: () => Promise<UserTenantMembershipsResponse>;
    switchTenant: (tenantIdOrInput: string | SwitchTenantInput) => Promise<SwitchTenantResponse>;
    switchDesktopTenant: (input: SwitchTenantInput) => Promise<SwitchTenantResponse>;
    getRegistrationPolicies: () => Promise<PlatformRegistrationPoliciesResponse>;
    upsertRegistrationPolicy: (
      input: RegistrationPolicyUpsertInput
    ) => Promise<RegistrationPolicy>;
    deleteRegistrationPolicy: (policyId: string) => Promise<void>;
    listRegistrationDomainRules: () => Promise<RegistrationDomainRulesResponse>;
    createRegistrationDomainRule: (
      input: RegistrationDomainRuleInput
    ) => Promise<RegistrationDomainRule>;
    deleteRegistrationDomainRule: (ruleId: string) => Promise<void>;
    listEnterpriseAuthProviders: () => Promise<EnterpriseAuthProvidersResponse>;
    upsertEnterpriseAuthProvider: (
      provider: EnterpriseAuthProviderKey,
      input: EnterpriseAuthProviderUpsertInput
    ) => Promise<EnterpriseAuthProviderConfig>;
    listEnterpriseOrgRules: (
      provider?: EnterpriseAuthProviderKey
    ) => Promise<EnterpriseOrgRulesResponse>;
    createEnterpriseOrgRule: (
      input: EnterpriseOrgRuleInput
    ) => Promise<EnterpriseOrgRule>;
    updateEnterpriseOrgRule: (
      ruleId: string,
      input: EnterpriseOrgRuleInput
    ) => Promise<EnterpriseOrgRule>;
    deleteEnterpriseOrgRule: (ruleId: string) => Promise<void>;
    previewWeComDirectorySync: (
      input: WeComDirectorySyncRequest
    ) => Promise<WeComDirectorySyncPlan>;
    executeWeComDirectorySync: (
      input: WeComDirectorySyncRequest
    ) => Promise<WeComDirectorySyncResult>;
    listRegistrationRequests: (
      status?: string,
      tenantId?: string
    ) => Promise<RegistrationRequestsResponse>;
    reviewRegistrationRequest: (
      id: string,
      input: ReviewRegistrationRequestInput
    ) => Promise<RegistrationRequestRecord>;
    listInvitations: (tenantId?: string) => Promise<ListResponse<InvitationRecord>>;
    listInvitationWorkspaces: (
      tenantId?: string,
      query?: { limit?: number; offset?: number }
    ) => Promise<InvitationWorkspacesResponse>;
    listInvitationRoleOptions: (tenantId?: string, workspaceId?: string) => Promise<InvitationRoleOptionsResponse>;
    createInvitation: (input: InvitationCreateInput) => Promise<InvitationCreateResponse>;
    revokeInvitation: (id: string) => Promise<InvitationRecord>;
    listGuestMembers: (tenantId?: string) => Promise<TenantGuestMembersResponse>;
    revokeGuestMember: (userId: number | string, tenantId?: string) => Promise<void>;
    sendSmsLoginCode: (
      phoneOrInput: string | SendSmsCodeInput,
      captcha?: { captchaId?: string; captchaAnswer?: string }
    ) => Promise<SmsCodeAcceptedResponse>;
    loginWithSmsCode: (input: { phone: string; code: string }) => Promise<LoginResponse>;
    sendSmsPasswordResetCode: (input: SendSmsCodeInput) => Promise<SmsCodeAcceptedResponse>;
    confirmSmsPasswordReset: (input: {
      phone: string;
      code: string;
      newPassword: string;
      username?: string;
    }) => Promise<{ status: string; reauthenticationRequired: boolean }>;
    sendEmailPasswordResetCode: (
      input: SendEmailPasswordResetCodeInput
    ) => Promise<EmailPasswordResetCodeResponse>;
    confirmEmailPasswordReset: (
      input: ConfirmEmailPasswordResetInput
    ) => Promise<{ status: string; reauthenticationRequired?: boolean }>;
    getPlatformSmsConfig: () => Promise<PlatformSmsConfigResponse>;
    updatePlatformSmsConfig: (input: PlatformSmsAuthConfigUpdateInput) => Promise<PlatformSmsConfigResponse>;
    testPlatformSmsConfig: (input: {
      phone: string;
      purpose?: "login" | "password_reset";
    }) => Promise<PlatformSmsTestResponse>;
    getLoginMethods: () => Promise<PlatformLoginMethodsResponse>;
    updateLoginMethods: (input: {
      revision: number;
      enabledMethods: string[];
      phoneEntryEnabled?: boolean;
    }) => Promise<PlatformLoginMethodsResponse>;
    getLoginSetup: () => Promise<PlatformLoginSetupResponse>;
    getPersonalLogtoBinding: () => Promise<{ bound: boolean }>;
    startPersonalLogtoBinding: (input: {
      currentPassword: string;
      returnTo?: string;
      method?: string;
    }) => Promise<{ authorizationUrl: string }>;
    getPersonalEmailChangeOptions: () => Promise<PersonalEmailChangeOptions>;
    sendPersonalEmailChangeCode: (input: {
      email: string;
      currentPassword: string;
    }) => Promise<{ status: string; expiresInSeconds: number; retryAfterSeconds: number }>;
    confirmPersonalEmailChange: (input: {
      email: string;
      code: string;
    }) => Promise<{ status: string; reauthenticationRequired: boolean }>;
    unbindPersonalEmail: (currentPassword: string) => Promise<{ status: string; email: string }>;
    getPersonalPhoneChangeOptions: () => Promise<PersonalPhoneChangeOptions>;
    sendPersonalPhoneChangeCode: (input: {
      phone: string;
      currentPassword: string;
    }) => Promise<{ status: string; expiresInSeconds: number; cooldownSeconds: number }>;
    confirmPersonalPhoneChange: (input: {
      phone: string;
      code: string;
    }) => Promise<{ status: string; phone: string }>;
    unbindPersonalPhone: (currentPassword: string) => Promise<{ status: string; phone: string }>;
    listPersonalIdentities: () => Promise<PersonalIdentitiesResponse>;
    startPersonalEnterpriseBinding: (
      provider: EnterpriseAuthProviderKey,
      input: {
        currentPassword: string;
        orgId?: string;
        returnTo?: string;
      }
    ) => Promise<{ authorizationUrl: string; provider: EnterpriseAuthProviderKey }>;
    unbindPersonalIdentity: (
      identityId: number | string,
      currentPassword: string
    ) => Promise<{ status: string; id: number; provider: string }>;
    getTenantAppPublishing: (
      query?: TenantAppPublishingQuery
    ) => Promise<TenantAppPublishingSnapshot>;
    setOrgUnitAppPublishing: (
      orgUnitId: string,
      appKey: string,
      enabled: boolean
    ) => Promise<OrgUnitAppPublishingEntry>;
    getTenantGovernanceProfile: () => Promise<TenantGovernanceProfile>;
    updateTenantGovernanceProfile: (
      input: UpdateTenantGovernanceProfileInput
    ) => Promise<TenantGovernanceProfile>;
    listAppAdmins: (appKey?: string) => Promise<ListResponse<AppAdminDelegation>>;
    upsertAppAdmin: (input: UpsertAppAdminInput) => Promise<AppAdminDelegation>;
    deleteAppAdmin: (id: string) => Promise<DeleteAppAdminResult>;
    listExternalOrgs: () => Promise<ListResponse<ExternalOrg>>;
    upsertExternalOrg: (input: UpsertExternalOrgInput) => Promise<ExternalOrg>;
    deleteExternalOrg: (externalOrgId: string) => Promise<{ deleted: boolean; id: string }>;
    setWorkspaceExternalOrg: (
      workspaceId: string,
      externalOrgId: string,
      enabled: boolean
    ) => Promise<WorkspaceExternalOrgBindingResult>;
    listMyManagedWorkspaces: () => Promise<
      ListResponse<ManagedWorkspaceSummary> & { isTenantAdmin?: boolean }
    >;
    listMyAccessibleWorkspaces: () => Promise<AccessibleWorkspacesOverview>;
    listAccessibleWorkspaces: (query?: { tenantId?: string }) => Promise<AccessibleWorkspacesOverview>;
    listWorkspaceExternalLinks: () => Promise<ListResponse<WorkspaceExternalLink>>;
    discoverExternalWorkspaces: () => Promise<ListResponse<DiscoverableExternalWorkspace>>;
    createWorkspaceExternalLink: (
      input: UpsertWorkspaceExternalLinkInput
    ) => Promise<WorkspaceExternalLink>;
    deleteWorkspaceExternalLink: (id: string) => Promise<{ deleted: boolean; id: string }>;
    listWorkspaceTokenPackOffers: (workspaceId: string) => Promise<{ items: WorkspaceTokenPackOffer[] }>;
    acceptWorkspaceTokenPackOffer: (workspaceId: string, offerId: string) => Promise<WorkspaceTokenPackOffer>;
    listPersonalTokenPackOffers: () => Promise<{ items: PersonalTokenPackOffer[] }>;
    acceptPersonalTokenPackOffer: (offerId: string) => Promise<PersonalTokenPackOffer>;
    listPersonalChronOffers: () => Promise<{ items: PersonalChronOffer[] }>;
    acceptPersonalChronOffer: (offerId: string) => Promise<PersonalChronOffer>;
    listPersonalXCodeOffers: () => Promise<{ items: PersonalXCodeOffer[] }>;
    acceptPersonalXCodeOffer: (offerId: string) => Promise<PersonalXCodeOffer>;
    listPersonalFileBoxOffers: () => Promise<{ items: PersonalFileBoxOffer[] }>;
    acceptPersonalFileBoxOffer: (offerId: string) => Promise<PersonalFileBoxOffer>;
    listPersonalConvertOffers: () => Promise<PersonalConvertOfferList>;
    acceptPersonalConvertOffer: (offerId: string) => Promise<PersonalConvertOffer>;
    listMyConvertOffers: () => Promise<PersonalConvertOfferList>;
    acceptMyConvertOffer: (offerId: string) => Promise<PersonalConvertOffer>;
    listWorkspaceScopedInvitations: (
      workspaceId: string
    ) => Promise<ListResponse<WorkspaceScopedInvitation> & { workspaceId?: string }>;
    createWorkspaceScopedInvitation: (
      workspaceId: string,
      input: CreateWorkspaceScopedInvitationInput
    ) => Promise<CreateWorkspaceScopedInvitationResult>;
    listWorkspaceTeams: (
      workspaceId: string
    ) => Promise<{ workspaceId: string; items: WorkspaceTeam[] }>;
    createWorkspaceTeam: (
      workspaceId: string,
      input: UpsertWorkspaceTeamInput
    ) => Promise<WorkspaceTeam>;
    updateWorkspaceTeam: (
      workspaceId: string,
      teamId: string,
      input: UpsertWorkspaceTeamInput
    ) => Promise<WorkspaceTeam>;
    deleteWorkspaceTeam: (
      workspaceId: string,
      teamId: string
    ) => Promise<{ deleted: boolean; id: string }>;
    addWorkspaceTeamMember: (
      workspaceId: string,
      teamId: string,
      input: AddWorkspaceTeamMemberInput
    ) => Promise<WorkspaceTeamMember>;
    removeWorkspaceTeamMember: (
      workspaceId: string,
      teamId: string,
      memberId: string
    ) => Promise<{ deleted: boolean; id: string }>;
  };

  readonly oauth2: {
    getDiscovery: () => Promise<Record<string, unknown>>;
    getJwks: () => Promise<{ keys: Array<Record<string, unknown>> }>;
    listClients: () => Promise<ListResponse<OAuth2Client>>;
    createClient: (input: CreateOAuth2ClientInput) => Promise<OAuth2ClientWithSecret>;
    getClient: (clientId: string) => Promise<OAuth2Client>;
    updateClient: (clientId: string, input: UpdateOAuth2ClientInput) => Promise<OAuth2Client>;
    deleteClient: (clientId: string) => Promise<void>;
    rotateClientSecret: (clientId: string) => Promise<OAuth2ClientWithSecret>;
    updateClientModules: (clientId: string, modules: ExternalModule[]) => Promise<OAuth2Client>;
    sendTestNotification: (
      clientId: string,
      input?: {
        tenantId?: string;
        targetUsername?: string;
        title?: string;
        summary?: string;
        severity?: "info" | "warning" | "urgent";
        category?: string;
        actionUrl?: string;
        moduleKey?: string;
      }
    ) => Promise<ExternalNotificationItem>;
    issueEmbedTicket: (input: {
      clientId: string;
      workspaceId?: string;
      moduleKey?: string;
    }) => Promise<OAuth2EmbedTicketIssueResult>;
  };

  readonly portal: {
    listExternalModules: () => Promise<ListResponse<PortalExternalApp>>;
    listNotifications: (opts?: {
      unreadOnly?: boolean;
      limit?: number;
    }) => Promise<{ items: ExternalNotificationItem[]; unreadCount: number }>;
    markNotificationRead: (id: string) => Promise<{ read: boolean }>;
    markAllNotificationsRead: () => Promise<{ updated: number }>;
  };

  readonly convert: {
    getConvertEntitlement: (query?: ConvertEntitlementQuery) => Promise<ConvertEntitlement>;
    issueConvertEntitlementLease: (
      input?: ConvertEntitlementLeaseInput
    ) => Promise<ConvertEntitlementLeaseEnvelope>;
    getEntitlementLeaseJwks: () => Promise<EntitlementLeaseJWKS>;
    quoteConvertMetering: (input: ConvertMeteringQuoteInput) => Promise<ConvertMeteringQuote>;
    createConvertMeteringHold: (input: ConvertMeteringHoldInput) => Promise<ConvertMeteringHold>;
    captureConvertMeteringHold: (
      holdId: string,
      input?: ConvertMeteringCaptureInput
    ) => Promise<ConvertMeteringHold>;
    refundConvertMeteringHold: (
      holdId: string,
      input?: ConvertMeteringRefundInput
    ) => Promise<ConvertMeteringHold>;
    listConvertMeteringLedger: (
      query?: ConvertMeteringLedgerQuery
    ) => Promise<ConvertMeteringLedgerPage>;
    getPlatformConvertLicenses: (tenantId: string) => Promise<ConvertPlatformLicensePool>;
    grantPlatformConvertLicense: (
      tenantId: string,
      input: ConvertLicenseGrantInput
    ) => Promise<ConvertLicenseGrant>;
    revokePlatformConvertLicenseGrant: (
      tenantId: string,
      grantId: string
    ) => Promise<ConvertLicenseGrant>;
    listPlatformConvertQuotaPacks: (tenantId: string) => Promise<ConvertQuotaPackList>;
    grantPlatformConvertQuotaPack: (
      tenantId: string,
      input: ConvertQuotaPackGrantInput
    ) => Promise<ConvertQuotaPack>;
    getTenantConvertSeats: (options?: SeatPoolOptions) => Promise<ConvertSeatPool>;
    listTenantConvertSeatCandidates: (query?: SeatCandidateQuery) => Promise<SeatCandidatePage>;
    getTenantConvertSeatAssignment: (userId: string) => Promise<ConvertSeatAssignmentDetail>;
    setTenantConvertSeatAssignment: (
      userId: string,
      input: ConvertSeatAssignmentInput,
      options?: SeatPoolOptions
    ) => Promise<ConvertSeatPool>;
    createPersonalConvertOffer: (
      tenantId: string,
      input: PersonalConvertOfferRegistration
    ) => Promise<PersonalConvertOffer>;
    listMyConvertOffers: () => Promise<PersonalConvertOfferList>;
    acceptMyConvertOffer: (offerId: string) => Promise<PersonalConvertOffer>;
  };

  readonly apps: {
    listCurrentApps: () => Promise<ListResponse<ApplicationSummary>>;
    listRuntimeManifests: () => Promise<ListResponse<Record<string, unknown>>>;
    getRuntimeManifest: (appKey: string) => Promise<Record<string, unknown>>;
    putRuntimeManifest: (appKey: string, input: RuntimeManifestInput) => Promise<Record<string, unknown>>;
    enableWorkspaceApp: (workspaceId: string, appKey: string) => Promise<Record<string, unknown>>;
    disableWorkspaceApp: (
      workspaceId: string,
      appKey: string
    ) => Promise<WorkspaceAppPublishingEntry>;
    getModuleConfiguration: (appKey: string, workspaceId?: string) => Promise<ModuleConfiguration>;
    updateModuleConfiguration: (
      appKey: string,
      input: Record<string, unknown>,
      workspaceId?: string
    ) => Promise<ModuleConfiguration>;
    explainAuthorization: (
      input: AuthorizationDiagnosticRequest
    ) => Promise<AuthorizationDiagnosticResponse>;
    getConvertEntitlement: (query?: ConvertEntitlementQuery) => Promise<ConvertEntitlement>;
    issueConvertEntitlementLease: (
      input?: ConvertEntitlementLeaseInput
    ) => Promise<ConvertEntitlementLeaseEnvelope>;
    getEntitlementLeaseJwks: () => Promise<EntitlementLeaseJWKS>;
    quoteConvertMetering: (input: ConvertMeteringQuoteInput) => Promise<ConvertMeteringQuote>;
    createConvertMeteringHold: (input: ConvertMeteringHoldInput) => Promise<ConvertMeteringHold>;
    captureConvertMeteringHold: (
      holdId: string,
      input?: ConvertMeteringCaptureInput
    ) => Promise<ConvertMeteringHold>;
    refundConvertMeteringHold: (
      holdId: string,
      input?: ConvertMeteringRefundInput
    ) => Promise<ConvertMeteringHold>;
    listConvertMeteringLedger: (
      query?: ConvertMeteringLedgerQuery
    ) => Promise<ConvertMeteringLedgerPage>;
    getPlatformConvertLicenses: (tenantId: string) => Promise<ConvertPlatformLicensePool>;
    grantPlatformConvertLicense: (
      tenantId: string,
      input: ConvertLicenseGrantInput
    ) => Promise<ConvertLicenseGrant>;
    revokePlatformConvertLicenseGrant: (
      tenantId: string,
      grantId: string
    ) => Promise<ConvertLicenseGrant>;
    listPlatformConvertQuotaPacks: (tenantId: string) => Promise<ConvertQuotaPackList>;
    grantPlatformConvertQuotaPack: (
      tenantId: string,
      input: ConvertQuotaPackGrantInput
    ) => Promise<ConvertQuotaPack>;
    getTenantConvertSeats: (options?: SeatPoolOptions) => Promise<ConvertSeatPool>;
    listTenantConvertSeatCandidates: (query?: SeatCandidateQuery) => Promise<SeatCandidatePage>;
    getTenantConvertSeatAssignment: (userId: string) => Promise<ConvertSeatAssignmentDetail>;
    setTenantConvertSeatAssignment: (
      userId: string,
      input: ConvertSeatAssignmentInput,
      options?: SeatPoolOptions
    ) => Promise<ConvertSeatPool>;
    createPersonalConvertOffer: (
      tenantId: string,
      input: PersonalConvertOfferRegistration
    ) => Promise<PersonalConvertOffer>;
    listMyConvertOffers: () => Promise<PersonalConvertOfferList>;
    acceptMyConvertOffer: (offerId: string) => Promise<PersonalConvertOffer>;
  };

  readonly licenses: {
    getPlatformFileBoxCapacity: (tenantId: string, workspaceId: string) => Promise<FileBoxCapacityOverview>;
    lookupPlatformFileBoxCapacityGrant: (tenantId: string, workspaceId: string, input: FileBoxCapacityGrantLookup) => Promise<FileBoxCapacityGrant>;
    deliverFileBoxCapacity: (tenantId: string, workspaceId: string, input: FileBoxCapacityDeliveryInput) => Promise<FileBoxCapacityGrant>;
    getPlatformEditorSeatPool: (tenantId: string, appKey: string) => Promise<PlatformEditorSeatPool>;
    activateEditorSeatInstallation: (tenantId: string, appKey: string) => Promise<EditorSeatInstallationReceipt>;
    deliverEditorSeats: (tenantId: string, appKey: string, input: EditorSeatDeliveryInput) => Promise<EditorSeatGrant>;
    revokeEditorSeatGrant: (tenantId: string, appKey: string, grantId: string) => Promise<EditorSeatGrant>;
    getEditorSeatPool: (appKey: string, options?: SeatPoolOptions) => Promise<EditorSeatPool>;
    listEditorSeatCandidates: (appKey: string, search?: SeatCandidateQuery) => Promise<SeatCandidatePage>;
    setEditorSeatAssignment: (appKey: string, userId: string, assigned: boolean, options?: SeatPoolOptions) => Promise<EditorSeatPool>;
    checkMyEditorSeat: (appKey: string) => Promise<EditorSeatDecision>;
    getPlatformXCodeSeatPool: (tenantId: string) => Promise<PlatformXCodeSeatPool>;
    deliverXCodeSeats: (tenantId: string, input: XCodeSeatDeliveryInput) => Promise<XCodeSeatGrant>;
    revokeXCodeSeatGrant: (tenantId: string, grantId: string) => Promise<XCodeSeatGrant>;
    activateXCodeSeatInstallation: (tenantId: string) => Promise<XCodeSeatInstallationReceipt>;
    getXCodeSeatPool: (options?: SeatPoolOptions) => Promise<XCodeSeatPool>;
    listXCodeSeatCandidates: (search?: SeatCandidateQuery) => Promise<SeatCandidatePage>;
    setXCodeSeatAssignment: (userId: string, input: XCodeSeatAssignmentInput, options?: SeatPoolOptions) => Promise<XCodeSeatPool>;
    checkMyXCodeSeat: () => Promise<XCodeSeatDecision>;
    getPlatformConvertLicenses: (tenantId: string) => Promise<ConvertPlatformLicensePool>;
    grantPlatformConvertLicense: (
      tenantId: string,
      input: ConvertLicenseGrantInput
    ) => Promise<ConvertLicenseGrant>;
    revokePlatformConvertLicenseGrant: (
      tenantId: string,
      grantId: string
    ) => Promise<ConvertLicenseGrant>;
    listPlatformConvertQuotaPacks: (tenantId: string) => Promise<ConvertQuotaPackList>;
    grantPlatformConvertQuotaPack: (
      tenantId: string,
      input: ConvertQuotaPackGrantInput
    ) => Promise<ConvertQuotaPack>;
    getTenantConvertSeats: (options?: SeatPoolOptions) => Promise<ConvertSeatPool>;
    listTenantConvertSeatCandidates: (query?: SeatCandidateQuery) => Promise<SeatCandidatePage>;
    getTenantConvertSeatAssignment: (userId: string) => Promise<ConvertSeatAssignmentDetail>;
    setTenantConvertSeatAssignment: (
      userId: string,
      input: ConvertSeatAssignmentInput,
      options?: SeatPoolOptions
    ) => Promise<ConvertSeatPool>;
    createPersonalConvertOffer: (
      tenantId: string,
      input: PersonalConvertOfferRegistration
    ) => Promise<PersonalConvertOffer>;
  };

  readonly appAdmin: {
    listMyApps: () => Promise<ListResponse<AppAdminDelegation>>;
    getOverview: (appKey: string) => Promise<AppAdminOverview>;
    listRoles: (appKey: string) => Promise<ListResponse<AppAdminRole>>;
    createRole: (appKey: string, input: CreateAppAdminRoleInput) => Promise<AppAdminRole>;
    updateRole: (
      appKey: string,
      roleId: string,
      input: UpdateAppAdminRoleInput
    ) => Promise<AppAdminRole>;
    deleteRole: (appKey: string, roleId: string) => Promise<DeleteAppAdminRoleResult>;
    listMembers: (appKey: string) => Promise<ListResponse<AppAdminMember>>;
    setMemberRoles: (
      appKey: string,
      userId: string,
      roleIds: string[]
    ) => Promise<SetAppAdminMemberRolesResult>;
    setWorkspacePublishing: (
      appKey: string,
      workspaceId: string,
      enabled: boolean
    ) => Promise<WorkspaceAppPublishingEntry>;
    setOrgUnitPublishing: (
      appKey: string,
      orgUnitId: string,
      enabled: boolean
    ) => Promise<OrgUnitAppPublishingEntry>;
  };

  readonly ai: {
    listProviderTypes: (platformScope?: boolean) => Promise<ListResponse<ProviderTypeItem>>;
    listProviderInstances: (platformScope?: boolean) => Promise<ListResponse<ProviderInstance>>;
    getProviderInstance: (id: string, platformScope?: boolean) => Promise<ProviderInstance>;
    createProviderInstance: (
      input: CreateProviderInstanceInput,
      platformScope?: boolean
    ) => Promise<ProviderInstance>;
    updateProviderInstance: (
      id: string,
      input: UpdateProviderInstanceInput,
      platformScope?: boolean
    ) => Promise<ProviderInstance>;
    updateProviderSecretRefs: (
      id: string,
      secretRefs: Record<string, string>,
      expectedVersion: number,
      platformScope?: boolean
    ) => Promise<ProviderInstance>;
    getProviderHealth: (id: string, platformScope?: boolean) => Promise<ProviderHealthReport>;
    testProviderInstance: (
      id: string,
      platformScope?: boolean
    ) => Promise<{ ok?: boolean; success?: boolean; latencyMs?: number; message?: string; health?: ProviderHealthReport }>;
    discoverProviderModels: (
      id: string,
      platformScope?: boolean
    ) => Promise<AIModelDiscoveryResult>;
    activateProviderInstance: (
      id: string,
      expectedVersion?: number,
      platformScope?: boolean
    ) => Promise<ProviderInstance>;
    disableProviderInstance: (
      id: string,
      expectedVersion?: number,
      platformScope?: boolean
    ) => Promise<ProviderInstance>;
    listProviderBindings: (platformScope?: boolean, tenantId?: string) => Promise<ListResponse<ProviderBindingItem>>;
    createProviderBinding: (input: CreateProviderBindingInput) => Promise<ProviderBindingItem>;
    updateProviderBinding: (
      id: string,
      input: UpdateProviderBindingInput
    ) => Promise<ProviderBindingItem>;
    deleteProviderBinding: (id: string, expectedVersion?: number) => Promise<void>;
    listWorkspaceResourceDeclarations: (
      workspaceId: string,
      appKey: string
    ) => Promise<WorkspaceResourceDeclarationList>;
    getWorkspaceResourceBinding: (
      workspaceId: string,
      appKey: string,
      declarationKey: string
    ) => Promise<WorkspaceResourceBinding>;
    replaceWorkspaceResourceBinding: (
      workspaceId: string,
      appKey: string,
      declarationKey: string,
      input: ReplaceWorkspaceResourceBindingInput
    ) => Promise<WorkspaceResourceBinding>;
    getTenantAppResourcePolicy: (
      tenantCode: string,
      appKey: string
    ) => Promise<TenantAppResourceGovernanceSnapshot>;
    replaceTenantAppResourcePolicy: (
      tenantCode: string,
      appKey: string,
      input: ReplaceTenantAppResourcePolicyInput
    ) => Promise<TenantAppResourceGovernanceSnapshot>;
    getTenantAppResourceManagementSummary: (
      tenantCode: string,
      appKey: string
    ) => Promise<TenantAppResourceManagementSummary>;
    listModelDeployments: (selector?: {
      workspace?: string;
      declarationKey?: string;
    }) => Promise<AIModelDeploymentsResponse>;
    listModelRoutes: (selector?: {
      workspace?: string;
      declarationKey?: string;
    }) => Promise<AIModelRoutePortV1[]>;
    getPlatformUsage: (window?: UsageWindow) => Promise<UsageReport>;
    getCreditBalance: (tenantId: string, appKey?: string) => Promise<AICreditBalance>;
    getMonthlyStatement: (tenantId: string, month: string, page?: { limit?: number; offset?: number }) => Promise<AIMonthlyStatement>;
    listCreditCharges: (tenantId: string, appKey?: string) => Promise<AICreditChargeList>;
    getCreditCharge: (tenantId: string, journalId: string) => Promise<AICreditCharge>;
    getTenantUsage: (tenantCode?: string, window?: UsageWindow) => Promise<UsageReport>;
    streamInference: (
      input: AIInferenceRequest,
      signal?: AbortSignal
    ) => AsyncGenerator<AIStreamEvent, void, unknown>;
  };

  readonly systemConfig: {
    getSystemConfig: () => Promise<PlatformSystemConfigResponse>;
    updateSystemConfig: (
      input: PlatformSystemConfigUpdateInput,
      options?: SystemConfigStepUpOptions
    ) => Promise<PlatformSystemConfigResponse>;
    listSystemConfigRevisions: (
      query?: PlatformSystemConfigRevisionQuery
    ) => Promise<PlatformSystemConfigRevisionPage>;
    rollbackSystemConfig: (
      input: PlatformSystemConfigRollbackInput,
      options?: SystemConfigStepUpOptions
    ) => Promise<PlatformSystemConfigResponse>;
    getEcosystemHealthTopology: () => Promise<EcosystemHealthTopologyResponse>;
    getPublicPortalCatalog: (options?: {
      ifNoneMatch?: string;
    }) => Promise<PublicPortalCatalogResponse>;
  };

  readonly commerce: {
    getMyEntitlements: (params?: MeEntitlementsQuery) => Promise<MeEntitlementsResponse>;
    listMyOrders: (params?: MeOrdersQuery) => Promise<MeOrdersResponse>;
    getTenantAiCreditsBalance: (params?: TenantAiCreditsBalanceQuery) => Promise<CreditBalance>;
    listTenantAiCreditsCharges: (
      params?: TenantAiCreditsChargesQuery
    ) => Promise<{ items: CreditCharge[] }>;
    getTenantMonthlyStatement: (
      params?: TenantMonthlyStatementQuery
    ) => Promise<MonthlyStatement>;
    getTenantFileBoxCapacity: (workspaceId: string) => Promise<FileBoxCapacityOverview>;
    getPlatformCommerceOverview: () => Promise<PlatformCommerceOverviewResponse>;
    listPlatformCommerceOrders: (
      params?: PlatformCommerceOrdersQuery
    ) => Promise<PlatformCommerceOrdersResponse>;
    topUpTenantAiCredits: (
      tenantId: string,
      input: TopUpTenantAiCreditsInput,
      options?: CommerceStepUpOptions
    ) => Promise<TopUpTenantAiCreditsResponse>;
    registerPlatformTokenPackOffer: (
      tenantId: string,
      input: RegisterPlatformTokenPackOfferInput,
      options?: CommerceStepUpOptions
    ) => Promise<PlatformTokenPackOfferResponse>;
    listPlatformModelPrices: (
      params?: PlatformModelPricesQuery
    ) => Promise<{ items: PlatformModelCreditPrice[] }>;
    upsertPlatformModelPrice: (
      deploymentRef: string,
      input: UpsertPlatformModelPriceInput,
      options?: CommerceStepUpOptions
    ) => Promise<UpsertPlatformModelPriceResponse>;
  };

  readonly tenantAppSurfacePolicies: {
    list: () => Promise<TenantAppSurfacePolicyListResponse>;
    upsert: (
      appKey: string,
      input: UpsertTenantAppSurfacePolicyRequest
    ) => Promise<TenantAppSurfacePolicy>;
    remove: (appKey: string) => Promise<{ deleted: boolean; appKey: string }>;
  };

  constructor(options: FyraxbaseClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.getToken = options.getToken;
    this.tenantCode = options.tenantCode;
    this.tenantId = options.tenantId;
    this.workspaceId = options.workspaceId;
    this.defaultHeaders = { ...(options.headers ?? {}) };
    this.credentials = options.credentials;
    this.fetchScopeKey =
      options.fetch ??
      (typeof globalThis.fetch === "function" ? globalThis.fetch : DEFAULT_FETCH_SCOPE_KEY);
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);

    this.iam = {
      healthz: () => this.requestJson<{ status: string }>("GET", "/api/v1/healthz"),
      login: (input) => this.requestJson<LoginResponse>("POST", "/api/v1/auth/login", input),
      refreshSession: () => this.requestJson<AuthMeResponse>("POST", "/api/v1/auth/refresh"),
      logout: async () => {
        await this.requestJson<unknown>("POST", "/api/v1/auth/logout");
      },
      getCurrentAuth: () => this.requestJson<AuthMeResponse>("GET", "/api/v1/auth/me"),
      updatePersonalProfile: (input) =>
        this.requestJson<Record<string, unknown>>("PATCH", "/api/v1/auth/profile", input),
      changePersonalPassword: (input) =>
        this.requestJson<{ reauthenticationRequired: boolean }>(
          "POST",
          "/api/v1/auth/password",
          input
        ),
      getCurrentTenant: () =>
        this.requestJson<CurrentTenantResponse>("GET", "/api/v1/tenant/current"),
      getAuthContext: async () => {
        const current = await this.iam.getCurrentTenant();
        return toAuthContextPortV1(current, this.workspaceId);
      },
      issueConsumerContext: (input) =>
        this.requestJson<ConsumerContextResponse>("POST", "/api/v1/auth/consumer-context", input),
      listTenants: (query) => {
        const qs = new URLSearchParams();
        if (query?.search) qs.set("search", query.search);
        if (query?.status) qs.set("status", query.status);
        if (query?.tenantKind) qs.set("tenantKind", query.tenantKind);
        if (query?.limit !== undefined) qs.set("limit", String(query.limit));
        if (query?.offset !== undefined) qs.set("offset", String(query.offset));
        const suffix = qs.toString() ? `?${qs.toString()}` : "";
        return this.requestJson<ListResponse<Tenant>>("GET", `/api/v1/platform/tenants${suffix}`);
      },
      createTenant: async (input) => {
        const { idempotencyKey, ...body } = input;
        const idem =
          idempotencyKey ||
          (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `tenant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
        const result = await this.requestJson<OpenAPISchemas.CreatePlatformTenantResponse | Tenant>(
          "POST", "/api/v1/platform/tenants", body, false, { "Idempotency-Key": idem }
        );
        return "tenant" in result ? result.tenant : result;
      },
      createTeamTenant: (input) =>
        this.requestJson<CreateTeamTenantResult>("POST", "/api/v1/tenant/create-team", input),
      updateTenant: (tenantCode, input) =>
        this.requestJson<Tenant>(
          "PUT",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}`,
          input
        ),
      suspendTenant: (tenantCode, expectedUpdatedAt) =>
        this.requestJson<Record<string, unknown>>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/suspend`,
          { expectedUpdatedAt }
        ),
      resumeTenant: (tenantCode, expectedUpdatedAt) =>
        this.requestJson<Record<string, unknown>>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/resume`,
          { expectedUpdatedAt }
        ),
      listPlatformTenantUsers: (tenantCode, query) => {
        const params = new URLSearchParams();
        if (query?.search) params.set("search", query.search);
        if (query?.status) params.set("status", query.status);
        if (query?.role) params.set("role", query.role);
        if (query?.limit !== undefined) params.set("limit", String(query.limit));
        if (query?.offset !== undefined) params.set("offset", String(query.offset));
        const qs = params.toString();
        const base = `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/users`;
        return this.requestJson<ListResponse<IdentityUser>>("GET", qs ? `${base}?${qs}` : base);
      },
      listPlatformTenantRoles: (tenantCode) =>
        this.requestJson<ListResponse<RoleSummary>>(
          "GET",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/roles`
        ),
      createPlatformTenantUser: (tenantCode, input) =>
        this.requestJson<IdentityUser>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/users`,
          input
        ),
      updatePlatformTenantUser: (tenantCode, userId, input) =>
        this.requestJson<IdentityUser>(
          "PUT",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/users/${encodeURIComponent(userId)}`,
          input
        ),
      resetPlatformTenantUserPassword: (tenantCode, userId, password) =>
        this.requestJson<{ status: string }>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/users/${encodeURIComponent(userId)}/reset-password`,
          { password }
        ),
      revokePlatformTenantUserSessions: (tenantCode, userId) =>
        this.requestJson<UserSessionRevocationResult>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/users/${encodeURIComponent(userId)}/revoke-sessions`
        ),
      listTenantGrants: async (tenantCode, pagination = {}) => {
        const query = new URLSearchParams();
        if (pagination.limit !== undefined) query.set("limit", String(pagination.limit));
        if (pagination.offset !== undefined) query.set("offset", String(pagination.offset));
        const page = await this.requestJson<TenantCapabilityGrantList & { grants?: TenantCapabilityGrant[] }>(
          "GET",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/grants${query.size ? `?${query}` : ""}`
        );
        if (Array.isArray(page.items)) return { ...page, items: page.items.map(withProviderBindingIds) };
        if (Array.isArray(page.grants)) {
          const items = page.grants.map(withProviderBindingIds);
          return { ...page, grants: items, items };
        }
        return page;
      },
      replaceTenantGrant: async (tenantCode, capabilityKey, input) => {
        const updated = await this.requestJson<TenantCapabilityGrant>(
          "PUT",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/grants/${encodeURIComponent(capabilityKey)}`,
          input
        );
        return withProviderBindingIds(updated);
      },
      listPlatformAccounts: () =>
        this.requestJson<ListResponse<IdentityUser>>("GET", "/api/v1/platform/accounts"),
      createPlatformAccount: (input) =>
        this.requestJson<IdentityUser>("POST", "/api/v1/platform/accounts", input),
      updatePlatformAccount: (accountId, input) =>
        this.requestJson<IdentityUser>(
          "PUT",
          `/api/v1/platform/accounts/${encodeURIComponent(accountId)}`,
          input
        ),
      resetPlatformAccountPassword: (accountId, password) =>
        this.requestJson<{ status: string }>(
          "POST",
          `/api/v1/platform/accounts/${encodeURIComponent(accountId)}/reset-password`,
          { password }
        ),
      listPlatformRoles: () =>
        this.requestJson<ListResponse<RoleSummary>>("GET", "/api/v1/platform/roles"),
      createPlatformRole: (input) =>
        this.requestJson<RoleSummary>("POST", "/api/v1/platform/roles", input),
      updatePlatformRole: (roleId, input) =>
        this.requestJson<RoleSummary>(
          "PUT",
          `/api/v1/platform/roles/${encodeURIComponent(roleId)}`,
          input
        ),
      updatePlatformRolePermissions: (roleId, permissions) =>
        this.requestJson<RoleSummary>(
          "PUT",
          `/api/v1/platform/roles/${encodeURIComponent(roleId)}/permissions`,
          { permissions }
        ),
      deletePlatformRole: (roleId) =>
        this.requestJson<{ status: string }>(
          "DELETE",
          `/api/v1/platform/roles/${encodeURIComponent(roleId)}`
        ),
      listPlatformPermissions: () =>
        this.requestJson<ListResponse<{ key: string; description?: string }>>(
          "GET",
          "/api/v1/platform/permissions"
        ),
      listUsers: () => this.requestJson<ListResponse<IdentityUser>>("GET", "/api/v1/identity/users"),
      createUser: (input) =>
        this.requestJson<IdentityUser>("POST", "/api/v1/identity/users", input),
      updateUser: (userId, input) =>
        this.requestJson<IdentityUser>(
          "PUT",
          `/api/v1/identity/users/${encodeURIComponent(userId)}`,
          input
        ),
      deleteUser: (userId) =>
        this.requestJson<{ status: string }>(
          "DELETE",
          `/api/v1/identity/users/${encodeURIComponent(userId)}`
        ),
      resetUserPassword: (userId, password) =>
        this.requestJson<{ status: string }>(
          "POST",
          `/api/v1/identity/users/${encodeURIComponent(userId)}/reset-password`,
          { password }
        ),
      revokeUserSessions: (userId) =>
        this.requestJson<UserSessionRevocationResult>(
          "POST",
          `/api/v1/identity/users/${encodeURIComponent(userId)}/revoke-sessions`
        ),
      listRoles: () =>
        this.requestJson<ListResponse<RoleSummary>>("GET", "/api/v1/identity/roles"),
      createRole: (input) => this.requestJson<RoleSummary>("POST", "/api/v1/identity/roles", input),
      updateRole: (roleId, input) =>
        this.requestJson<RoleSummary>(
          "PUT",
          `/api/v1/identity/roles/${encodeURIComponent(roleId)}`,
          input
        ),
      copyRole: (roleId, input) =>
        this.requestJson<RoleSummary>(
          "POST",
          `/api/v1/identity/roles/${encodeURIComponent(roleId)}/copy`,
          input
        ),
      deleteRole: (roleId) =>
        this.requestJson<{ status: string }>(
          "DELETE",
          `/api/v1/identity/roles/${encodeURIComponent(roleId)}`
        ),
      updateRolePermissions: (roleId, permissions) =>
        this.requestJson<RoleSummary>(
          "PUT",
          `/api/v1/identity/roles/${encodeURIComponent(roleId)}/permissions`,
          { permissions }
        ),
      listPermissions: () =>
        this.requestJson<ListResponse<{ key: string; description?: string }>>(
          "GET",
          "/api/v1/identity/permissions"
        ),
      listWorkspaces: (query) => {
        const params = new URLSearchParams();
        if (query?.limit !== undefined) params.set("limit", String(query.limit));
        if (query?.offset !== undefined) params.set("offset", String(query.offset));
        const search = params.toString();
        const path = "/api/v1/workspaces";
        return this.requestJson<WorkspaceListResponse>("GET", search ? `${path}?${search}` : path);
      },
      createWorkspace: (input) =>
        this.requestJson<Workspace>("POST", "/api/v1/workspaces", input),
      updateWorkspace: (workspaceId, input) =>
        this.requestJson<Workspace>(
          "PUT",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}`,
          input
        ),
      updateWorkspaceHierarchy: (workspaceId, input) =>
        this.requestJson<Workspace>(
          "PATCH",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/hierarchy`,
          input
        ),
      archiveWorkspace: (workspaceId, expectedUpdatedAt) =>
        this.requestJson<Workspace>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/archive`,
          { expectedUpdatedAt }
        ),
      listWorkspaceMembers: (workspaceId) =>
        this.requestJson<{ members: WorkspaceMember[] }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members`
        ),
      addWorkspaceMember: (workspaceId, userId) =>
        this.requestJson<WorkspaceMember>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members`,
          { userId }
        ),
      listWorkspaceRoles: (workspaceId) =>
        this.requestJson<{ roles: WorkspaceRole[] }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/roles`
        ),
      createWorkspaceRole: (workspaceId, input) =>
        this.requestJson<WorkspaceRole>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/roles`,
          input
        ),
      listWorkspacePermissions: (workspaceId, appKey) => {
        const q = appKey ? `?appKey=${encodeURIComponent(appKey)}` : "";
        return this.requestJson<{ permissions: WorkspacePermissionDefinition[] }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/permissions${q}`
        );
      },
      assignWorkspaceMemberRole: (workspaceId, userId, roleKey) =>
        this.requestJson<WorkspaceMember>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/roles`,
          { userId, roleKey }
        ),
      revokeWorkspaceMemberRole: (workspaceId, input) =>
        this.requestJson<Record<string, unknown>>(
          "DELETE",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/members/roles`,
          input
        ),
      listOrgStructures: () =>
        this.requestJson<ListResponse<OrgStructure>>("GET", "/api/v1/org-structures"),
      createOrgStructure: (input) =>
        this.requestJson<OrgStructure>("POST", "/api/v1/org-structures", {
          key: input.key ?? input.code ?? "",
          name: input.name,
          structureType: input.structureType ?? "management",
        }),
      updateOrgStructure: (structureId, input) =>
        this.requestJson<OrgStructure>(
          "PUT",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}`,
          {
            name: input.name,
            structureType: input.structureType ?? "management",
            expectedUpdatedAt: input.expectedUpdatedAt,
          }
        ),
      archiveOrgStructure: (structureId, expectedUpdatedAt) =>
        this.requestJson<OrgStructure>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/archive`,
          { expectedUpdatedAt }
        ),
      listOrgUnits: (structureId) =>
        this.requestJson<{ units: OrgUnit[] }>(
          "GET",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units`
        ),
      createOrgUnit: (structureId, input) =>
        this.requestJson<OrgUnit>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units`,
          {
            code: input.code,
            name: input.name,
            unitType: input.unitType ?? "department",
            ...(input.parentId ? { parentId: input.parentId } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          }
        ),
      updateOrgUnit: (structureId, unitId, input) =>
        this.requestJson<OrgUnit>(
          "PUT",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}`,
          {
            name: input.name,
            unitType: input.unitType ?? "department",
            ...(input.parentId ? { parentId: input.parentId } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            expectedUpdatedAt: input.expectedUpdatedAt,
          }
        ),
      archiveOrgUnit: (structureId, unitId, expectedUpdatedAt) =>
        this.requestJson<OrgUnit>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/archive`,
          { expectedUpdatedAt }
        ),
      listOrgUnitMembers: (structureId, unitId, options) => {
        const params = new URLSearchParams();
        if (options?.includeInactive !== undefined) {
          params.set("include_inactive", options.includeInactive ? "true" : "false");
        }
        if (options?.afterId) params.set("after_id", options.afterId);
        if (options?.limit !== undefined) params.set("limit", String(options.limit));
        const qs = params.toString();
        const base = `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/members`;
        return this.requestJson<OrgUnitMembershipPage>("GET", qs ? `${base}?${qs}` : base);
      },
      addOrgUnitMember: (structureId, unitId, input) =>
        this.requestJson<OrgUnitMembership>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/members`,
          {
            userId: input.userId,
            isPrimary: input.isPrimary,
            startsAt: input.startsAt,
            ...(input.title ? { title: input.title } : {}),
            ...(input.roleLabel ? { roleLabel: input.roleLabel } : {}),
            ...(input.endsAt ? { endsAt: input.endsAt } : {}),
          }
        ),
      updateOrgUnitMember: (structureId, unitId, membershipId, input) =>
        this.requestJson<OrgUnitMembership>(
          "PUT",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/members/${encodeURIComponent(membershipId)}`,
          {
            expectedUpdatedAt: input.expectedUpdatedAt,
            isPrimary: input.isPrimary,
            startsAt: input.startsAt,
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.roleLabel !== undefined ? { roleLabel: input.roleLabel } : {}),
            ...(input.endsAt ? { endsAt: input.endsAt } : {}),
          }
        ),
      archiveOrgUnitMember: (structureId, unitId, membershipId, expectedUpdatedAt) =>
        this.requestJson<OrgUnitMembership>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/members/${encodeURIComponent(membershipId)}/archive`,
          { expectedUpdatedAt }
        ),
      rejoinOrgUnitMember: (structureId, unitId, membershipId, input) =>
        this.requestJson<OrgUnitMembership>(
          "POST",
          `/api/v1/org-structures/${encodeURIComponent(structureId)}/units/${encodeURIComponent(unitId)}/members/${encodeURIComponent(membershipId)}/rejoin`,
          {
            expectedUpdatedAt: input.expectedUpdatedAt,
            isPrimary: input.isPrimary,
            startsAt: input.startsAt,
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.roleLabel !== undefined ? { roleLabel: input.roleLabel } : {}),
            ...(input.endsAt ? { endsAt: input.endsAt } : {}),
          }
        ),
      listAuditEvents: (platformScope = false, filter) => {
        const params = new URLSearchParams();
        if (platformScope) {
          const actionPrefix = filter?.actionPrefix || filter?.action;
          if (actionPrefix) params.set("actionPrefix", actionPrefix);
          if (filter?.tenantCode) params.set("tenantCode", filter.tenantCode);
          if (filter?.actorScope) params.set("actorScope", filter.actorScope);
          if (filter?.actorId) params.set("actorId", filter.actorId);
          if (filter?.correlationId) params.set("correlationId", filter.correlationId);
          if (filter?.requestId) params.set("requestId", filter.requestId);
          if (filter?.outcome) params.set("outcome", filter.outcome);
          if (filter?.severity) params.set("severity", filter.severity);
          const from = filter?.from || filter?.occurredAfter;
          const to = filter?.to || filter?.occurredBefore;
          if (from) params.set("from", from);
          if (to) params.set("to", to);
          const pageSize = filter?.pageSize ?? filter?.limit;
          if (pageSize !== undefined) params.set("pageSize", String(pageSize));
          const page =
            filter?.page ??
            (filter?.offset !== undefined && pageSize
              ? Math.floor(filter.offset / pageSize) + 1
              : undefined);
          if (page !== undefined && page > 0) params.set("page", String(page));
        } else {
          const action = filter?.action || filter?.actionPrefix;
          if (action) params.set("action", action);
          if (filter?.outcome) params.set("outcome", filter.outcome);
          if (filter?.severity) params.set("severity", filter.severity);
          if (filter?.actorId) params.set("actorId", filter.actorId);
          if (filter?.workspaceId) params.set("workspaceId", filter.workspaceId);
          if (filter?.appKey) params.set("appKey", filter.appKey);
          if (filter?.resourceType) params.set("resourceType", filter.resourceType);
          if (filter?.resourceId) params.set("resourceId", filter.resourceId);
          if (filter?.correlationId) params.set("correlationId", filter.correlationId);
          const after = filter?.occurredAfter || filter?.from;
          const before = filter?.occurredBefore || filter?.to;
          if (after) params.set("occurredAfter", after);
          if (before) params.set("occurredBefore", before);
          if (filter?.limit !== undefined) params.set("limit", String(filter.limit));
          if (filter?.offset !== undefined) params.set("offset", String(filter.offset));
        }
        const qs = params.toString();
        const base = platformScope ? "/api/v1/platform/audit-events" : "/api/v1/audit/events";
        return this.requestJson<AuditEventsResponse>("GET", qs ? `${base}?${qs}` : base);
      },
      listPersonalSessions: () =>
        this.requestJson<
          Record<string, unknown> & { sessions?: PersonalSessionItem[]; items?: PersonalSessionItem[] }
        >("GET", "/api/v1/auth/sessions"),
      revokeOtherPersonalSessions: (currentPassword) =>
        this.requestJson<Record<string, unknown>>("POST", "/api/v1/auth/sessions/revoke-others", {
          currentPassword,
        }),
      authorizeDesktopPKCE: (input) =>
        this.requestJson<DesktopAuthorizeResult>("POST", "/api/v1/auth/desktop/authorize", input),
      exchangeDesktopPKCEToken: (input) =>
        this.requestJson<DesktopTokenExchangeResponse>("POST", "/api/v1/auth/desktop/token", input),
      exchangeDesktopAppToken: (input) =>
        this.requestJson<DesktopAppTokenResponse>(
          "POST",
          "/api/v1/auth/desktop/app-token",
          input,
          true
        ),
      listDesktopSessions: () =>
        this.requestJson<ListResponse<DesktopSessionItem>>("GET", "/api/v1/auth/desktop/sessions"),
      revokeDesktopSession: (sessionId) =>
        this.requestJson<{ revoked: boolean; sessionId: string }>(
          "POST",
          `/api/v1/auth/desktop/sessions/${encodeURIComponent(sessionId)}:revoke`
        ),
      createQrChallenge: (input) =>
        this.requestJson<QrChallengeCreateResponse>(
          "POST",
          "/api/v1/auth/qr/challenges",
          buildCreateQrChallengePayload(input),
          true,
          undefined,
          false
        ),
      pollQrChallengeStatus: (challengeId) =>
        this.requestJson<QrChallengeStatusResponse>(
          "GET",
          `/api/v1/auth/qr/challenges/${encodeURIComponent(challengeId.trim())}/status`,
          undefined,
          true,
          undefined,
          false
        ),
      scanQrChallenge: (challengeId) =>
        this.requestJson<QrChallengeScanResponse>(
          "POST",
          `/api/v1/auth/qr/challenges/${encodeURIComponent(challengeId.trim())}/scan`,
          {},
          true
        ),
      scanQrChallengeByCode: (userCode) =>
        this.requestJson<QrChallengeScanResponse>(
          "GET",
          `/api/v1/auth/qr/challenges/by-code/${encodeURIComponent(userCode)}`,
          undefined,
          true
        ),
      getQrChallengeByCode: (userCode) =>
        this.requestJson<QrChallengeScanResponse>(
          "GET",
          `/api/v1/auth/qr/challenges/by-code/${encodeURIComponent(normalizeQrUserCode(userCode))}`,
          undefined,
          true
        ),
      approveQrChallenge: (challengeId, input) =>
        this.requestJson<QrChallengeApproveResponse>(
          "POST",
          `/api/v1/auth/qr/challenges/${encodeURIComponent(challengeId.trim())}/approve`,
          buildApproveQrChallengePayload(input),
          true
        ),
      rejectQrChallenge: (challengeId, input) =>
        this.requestJson<QrChallengeRejectResponse>(
          "POST",
          `/api/v1/auth/qr/challenges/${encodeURIComponent(challengeId.trim())}/reject`,
          input?.reason?.trim() ? { reason: input.reason.trim() } : {},
          true
        ),
      exchangeQrChallenge: (challengeId, input) =>
        this.requestJson<QrChallengeExchangeResponse>(
          "POST",
          `/api/v1/auth/qr/challenges/${encodeURIComponent(challengeId.trim())}/exchange`,
          buildExchangeQrChallengePayload(input),
          true,
          undefined,
          false
        ),
      getTotpStatus: () =>
        this.requestJson<TotpStatusResponse>("GET", "/api/v1/auth/mfa/totp/status", undefined, true),
      enrollTotp: () =>
        this.requestJson<TotpEnrollResponse>("POST", "/api/v1/auth/mfa/totp/enroll", {}, true),
      verifyTotpEnrollment: (input) =>
        this.requestJson<TotpVerifyEnrollmentResponse>(
          "POST",
          "/api/v1/auth/mfa/totp/verify-enrollment",
          buildVerifyTotpEnrollmentPayload(input),
          true
        ),
      verifyTotp: (input) => {
        const { body, mfaChallengeToken } = buildVerifyTotpRequest(input);
        return this.requestJson<TotpVerifyResponse>(
          "POST",
          "/api/v1/auth/mfa/totp/verify",
          body,
          true,
          mfaChallengeToken ? { Authorization: `Bearer ${mfaChallengeToken}` } : undefined,
          !mfaChallengeToken
        );
      },
      disableTotp: (input) =>
        this.requestJson<TotpDisableResponse>(
          "DELETE",
          "/api/v1/auth/mfa/totp",
          buildDisableTotpPayload(input),
          true
        ),
      getDirectoryColleagues: () =>
        this.requestJson<ColleagueDirectoryResponse>("GET", "/api/v1/directory/colleagues"),
      getAuthOptions: (params) => {
        const queryParts = [
          "capabilities=email-recovery,login-methods,phone-entry,native-sms,registration,captcha,client-branding",
        ];
        if (params?.clientId && params.clientId.trim()) {
          queryParts.push(`client_id=${encodeURIComponent(params.clientId.trim())}`);
        }
        if (params?.appKey && params.appKey.trim()) {
          queryParts.push(`app_key=${encodeURIComponent(params.appKey.trim())}`);
        }
        return this.requestJson<AuthOptionsResponse>(
          "GET",
          `/api/v1/auth/options?${queryParts.join("&")}`,
          undefined,
          true
        );
      },
      createCaptchaChallenge: (input = {}) =>
        this.requestJson<CaptchaChallengeResponse>(
          "POST",
          "/api/v1/auth/captcha/challenge",
          input,
          true
        ),
      sendRegistrationEmailCode: (input) =>
        this.requestJson<SendRegistrationEmailCodeResponse>(
          "POST",
          "/api/v1/auth/register/email/send",
          input,
          true
        ),
      register: (input) =>
        this.requestJson<RegisterAccountResponse>(
          "POST",
          "/api/v1/auth/register",
          input,
          true
        ),
      previewInvitation: (token) =>
        this.requestJson<InvitationPublicPreview>(
          "GET",
          `/api/v1/auth/invitations/${encodeURIComponent(token)}`,
          undefined,
          true
        ),
      acceptInvitation: (token, input = {}) =>
        this.requestJson<InvitationAcceptResponse>(
          "POST",
          `/api/v1/auth/invitations/${encodeURIComponent(token)}/accept`,
          input,
          true
        ),
      listMyTenants: () =>
        this.requestJson<UserTenantMembershipsResponse>(
          "GET",
          "/api/v1/auth/tenants",
          undefined,
          true
        ),
      switchTenant: (tenantIdOrInput) => {
        const body: SwitchTenantInput =
          typeof tenantIdOrInput === "string"
            ? { tenantId: tenantIdOrInput }
            : {
                ...(tenantIdOrInput.tenantId?.trim()
                  ? { tenantId: tenantIdOrInput.tenantId.trim() }
                  : {}),
                ...(tenantIdOrInput.tenantCode?.trim()
                  ? { tenantCode: tenantIdOrInput.tenantCode.trim() }
                  : {}),
              };
        return this.requestJson<SwitchTenantResponse>(
          "POST",
          "/api/v1/auth/switch-tenant",
          body,
          true
        );
      },
      switchDesktopTenant: (input) => this.iam.switchTenant(input),
      getRegistrationPolicies: () =>
        this.requestJson<PlatformRegistrationPoliciesResponse>(
          "GET",
          "/api/v1/platform/auth/registration-policies",
          undefined,
          true
        ),
      upsertRegistrationPolicy: (input) =>
        this.requestJson<RegistrationPolicy>(
          "PUT",
          "/api/v1/platform/auth/registration-policies",
          input,
          true
        ),
      deleteRegistrationPolicy: async (policyId) => {
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/platform/auth/registration-policies/${encodeURIComponent(policyId)}`,
          undefined,
          true
        );
      },
      listRegistrationDomainRules: () =>
        this.requestJson<RegistrationDomainRulesResponse>(
          "GET",
          "/api/v1/platform/auth/registration-domain-rules",
          undefined,
          true
        ),
      createRegistrationDomainRule: (input) =>
        this.requestJson<RegistrationDomainRule>(
          "POST",
          "/api/v1/platform/auth/registration-domain-rules",
          input,
          true
        ),
      deleteRegistrationDomainRule: async (ruleId) => {
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/platform/auth/registration-domain-rules/${encodeURIComponent(ruleId)}`,
          undefined,
          true
        );
      },
      listEnterpriseAuthProviders: () =>
        this.requestJson<EnterpriseAuthProvidersResponse>(
          "GET",
          "/api/v1/platform/auth/enterprise-providers",
          undefined,
          true
        ),
      upsertEnterpriseAuthProvider: (provider, input) =>
        this.requestJson<EnterpriseAuthProviderConfig>(
          "PUT",
          `/api/v1/platform/auth/enterprise-providers/${encodeURIComponent(provider)}`,
          input,
          true
        ),
      listEnterpriseOrgRules: (provider) =>
        this.requestJson<EnterpriseOrgRulesResponse>(
          "GET",
          provider
            ? `/api/v1/platform/auth/enterprise-org-rules?provider=${encodeURIComponent(provider)}`
            : "/api/v1/platform/auth/enterprise-org-rules",
          undefined,
          true
        ),
      createEnterpriseOrgRule: (input) =>
        this.requestJson<EnterpriseOrgRule>(
          "POST",
          "/api/v1/platform/auth/enterprise-org-rules",
          input,
          true
        ),
      updateEnterpriseOrgRule: (ruleId, input) =>
        this.requestJson<EnterpriseOrgRule>(
          "PUT",
          `/api/v1/platform/auth/enterprise-org-rules/${encodeURIComponent(ruleId)}`,
          input,
          true
        ),
      deleteEnterpriseOrgRule: async (ruleId) => {
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/platform/auth/enterprise-org-rules/${encodeURIComponent(ruleId)}`,
          undefined,
          true
        );
      },
      previewWeComDirectorySync: (input) =>
        this.requestJson<WeComDirectorySyncPlan>(
          "POST",
          "/api/v1/admin/enterprise-auth/wecom/sync/preview",
          input
        ),
      executeWeComDirectorySync: (input) =>
        this.requestJson<WeComDirectorySyncResult>(
          "POST",
          "/api/v1/admin/enterprise-auth/wecom/sync/execute",
          input
        ),
      listRegistrationRequests: (status, tenantId) => {
        const params = new URLSearchParams();
        if (status && status.trim()) params.set("status", status.trim());
        if (tenantId && tenantId.trim()) params.set("tenantId", tenantId.trim());
        const qs = params.toString();
        return this.requestJson<RegistrationRequestsResponse>(
          "GET",
          qs ? `/api/v1/iam/registration-requests?${qs}` : "/api/v1/iam/registration-requests"
        );
      },
      reviewRegistrationRequest: (id, input) =>
        this.requestJson<RegistrationRequestRecord>(
          "POST",
          `/api/v1/iam/registration-requests/${encodeURIComponent(id)}/review`,
          input
        ),
      listInvitations: (tenantId) => {
        const qs =
          tenantId && tenantId.trim()
            ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
            : "";
        return this.requestJson<ListResponse<InvitationRecord>>(
          "GET",
          `/api/v1/iam/invitations${qs}`
        );
      },
      listInvitationWorkspaces: (tenantId, query) => {
        const params = new URLSearchParams();
        if (tenantId?.trim()) params.set("tenantId", tenantId.trim());
        if (query?.limit !== undefined) params.set("limit", String(query.limit));
        if (query?.offset !== undefined) params.set("offset", String(query.offset));
        const qs = params.toString();
        return this.requestJson<InvitationWorkspacesResponse>(
          "GET",
          qs ? `/api/v1/iam/invitations/workspaces?${qs}` : "/api/v1/iam/invitations/workspaces"
        );
      },
      listInvitationRoleOptions: (tenantId, workspaceId) => {
        const params = new URLSearchParams();
        if (tenantId?.trim()) params.set("tenantId", tenantId.trim());
        if (workspaceId?.trim()) params.set("workspaceId", workspaceId.trim());
        const qs = params.toString();
        return this.requestJson<InvitationRoleOptionsResponse>(
          "GET",
          qs ? `/api/v1/iam/invitations/roles?${qs}` : "/api/v1/iam/invitations/roles"
        );
      },
      createInvitation: (input) =>
        this.requestJson<InvitationCreateResponse>(
          "POST",
          "/api/v1/iam/invitations",
          input
        ),
      revokeInvitation: (id) =>
        this.requestJson<InvitationRecord>(
          "POST",
          `/api/v1/iam/invitations/${encodeURIComponent(id)}/revoke`
        ),
      listGuestMembers: (tenantId) => {
        const qs =
          tenantId && tenantId.trim()
            ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
            : "";
        return this.requestJson<TenantGuestMembersResponse>(
          "GET",
          `/api/v1/iam/guest-members${qs}`
        );
      },
      revokeGuestMember: async (userId, tenantId) => {
        const qs =
          tenantId && tenantId.trim()
            ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
            : "";
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/iam/guest-members/${encodeURIComponent(String(userId))}${qs}`
        );
      },
      sendSmsLoginCode: (phoneOrInput, captcha) => {
        const payload: SendSmsCodeInput =
          typeof phoneOrInput === "string"
            ? {
                phone: phoneOrInput,
                ...(captcha?.captchaId ? { captchaId: captcha.captchaId } : {}),
                ...(captcha?.captchaAnswer ? { captchaAnswer: captcha.captchaAnswer } : {}),
              }
            : phoneOrInput;
        return this.requestJson<SmsCodeAcceptedResponse>(
          "POST",
          "/api/v1/auth/sms/send",
          payload,
          true
        );
      },
      loginWithSmsCode: (input) =>
        this.requestJson<LoginResponse>(
          "POST",
          "/api/v1/auth/sms/login",
          input,
          true
        ),
      sendSmsPasswordResetCode: (input) =>
        this.requestJson<SmsCodeAcceptedResponse>(
          "POST",
          "/api/v1/auth/password-reset/sms/send",
          input,
          true
        ),
      confirmSmsPasswordReset: (input) =>
        this.requestJson<{ status: string; reauthenticationRequired: boolean }>(
          "POST",
          "/api/v1/auth/password-reset/sms/confirm",
          input,
          true
        ),
      sendEmailPasswordResetCode: (input) =>
        this.requestJson<EmailPasswordResetCodeResponse>(
          "POST",
          "/api/v1/auth/password-reset/email/send",
          input,
          true
        ),
      confirmEmailPasswordReset: (input) =>
        this.requestJson<{ status: string; reauthenticationRequired?: boolean }>(
          "POST",
          "/api/v1/auth/password-reset/email/confirm",
          input,
          true
        ),
      getPlatformSmsConfig: () =>
        this.requestJson<PlatformSmsConfigResponse>(
          "GET",
          "/api/v1/platform/auth/sms-config",
          undefined,
          true
        ),
      updatePlatformSmsConfig: (input) =>
        this.requestJson<PlatformSmsConfigResponse>(
          "PUT",
          "/api/v1/platform/auth/sms-config",
          input,
          true
        ),
      testPlatformSmsConfig: (input) =>
        this.requestJson<PlatformSmsTestResponse>(
          "POST",
          "/api/v1/platform/auth/sms-config/test",
          input,
          true
        ),
      getLoginMethods: () =>
        this.requestJson<PlatformLoginMethodsResponse>(
          "GET",
          "/api/v1/platform/auth/login-methods?capabilities=phone-entry",
          undefined,
          true
        ),
      updateLoginMethods: (input) =>
        this.requestJson<PlatformLoginMethodsResponse>(
          "PUT",
          "/api/v1/platform/auth/login-methods?capabilities=phone-entry",
          input,
          true
        ),
      getLoginSetup: () =>
        this.requestJson<PlatformLoginSetupResponse>(
          "GET",
          "/api/v1/platform/auth/login-setup",
          undefined,
          true
        ),
      getPersonalLogtoBinding: () =>
        this.requestJson<{ bound: boolean }>("GET", "/api/v1/auth/identities/logto", undefined, true),
      startPersonalLogtoBinding: (input) =>
        this.requestJson<{ authorizationUrl: string }>(
          "POST",
          "/api/v1/auth/identities/logto/start",
          input,
          true
        ),
      getPersonalEmailChangeOptions: () =>
        this.requestJson<PersonalEmailChangeOptions>("GET", "/api/v1/auth/email-change", undefined, true),
      sendPersonalEmailChangeCode: (input) =>
        this.requestJson<{ status: string; expiresInSeconds: number; retryAfterSeconds: number }>(
          "POST",
          "/api/v1/auth/email-change/send",
          input,
          true
        ),
      confirmPersonalEmailChange: (input) =>
        this.requestJson<{ status: string; reauthenticationRequired: boolean }>(
          "POST",
          "/api/v1/auth/email-change/confirm",
          input,
          true
        ),
      unbindPersonalEmail: (currentPassword) =>
        this.requestJson<{ status: string; email: string }>(
          "POST",
          "/api/v1/auth/email/unbind",
          { currentPassword },
          true
        ),
      getPersonalPhoneChangeOptions: () =>
        this.requestJson<PersonalPhoneChangeOptions>("GET", "/api/v1/auth/phone-change", undefined, true),
      sendPersonalPhoneChangeCode: (input) =>
        this.requestJson<{ status: string; expiresInSeconds: number; cooldownSeconds: number }>(
          "POST",
          "/api/v1/auth/phone-change/send",
          input,
          true
        ),
      confirmPersonalPhoneChange: (input) =>
        this.requestJson<{ status: string; phone: string }>(
          "POST",
          "/api/v1/auth/phone-change/confirm",
          input,
          true
        ),
      unbindPersonalPhone: (currentPassword) =>
        this.requestJson<{ status: string; phone: string }>(
          "POST",
          "/api/v1/auth/phone/unbind",
          { currentPassword },
          true
        ),
      listPersonalIdentities: () =>
        this.requestJson<PersonalIdentitiesResponse>("GET", "/api/v1/auth/identities", undefined, true),
      startPersonalEnterpriseBinding: (provider, input) =>
        this.requestJson<{ authorizationUrl: string; provider: EnterpriseAuthProviderKey }>(
          "POST",
          `/api/v1/auth/identities/enterprise/${encodeURIComponent(provider)}/start`,
          input,
          true
        ),
      unbindPersonalIdentity: (identityId, currentPassword) =>
        this.requestJson<{ status: string; id: number; provider: string }>(
          "POST",
          `/api/v1/auth/identities/${encodeURIComponent(String(identityId))}/unbind`,
          { currentPassword },
          true
        ),
      getTenantAppPublishing: (query) => {
        const params = new URLSearchParams();
        if (query?.appKey && query.appKey.trim()) {
          params.set("appKey", query.appKey.trim());
        }
        if (query?.orgUnitId && query.orgUnitId.trim()) {
          params.set("orgUnitId", query.orgUnitId.trim());
        }
        const qs = params.toString();
        return this.requestJson<TenantAppPublishingSnapshot>(
          "GET",
          qs ? `/api/v1/tenant/app-publishing?${qs}` : "/api/v1/tenant/app-publishing"
        );
      },
      setOrgUnitAppPublishing: (orgUnitId, appKey, enabled) =>
        this.requestJson<OrgUnitAppPublishingEntry>(
          "PUT",
          `/api/v1/org-units/${encodeURIComponent(orgUnitId)}/apps/${encodeURIComponent(appKey)}`,
          { enabled }
        ),
      getTenantGovernanceProfile: () =>
        this.requestJson<TenantGovernanceProfile>("GET", "/api/v1/tenant/governance-profile"),
      updateTenantGovernanceProfile: (input) =>
        this.requestJson<TenantGovernanceProfile>(
          "PUT",
          "/api/v1/tenant/governance-profile",
          input
        ),
      listAppAdmins: (appKey) => {
        const qs =
          appKey && appKey.trim() ? `?appKey=${encodeURIComponent(appKey.trim())}` : "";
        return this.requestJson<ListResponse<AppAdminDelegation>>(
          "GET",
          `/api/v1/tenant/app-admins${qs}`
        );
      },
      upsertAppAdmin: (input) =>
        this.requestJson<AppAdminDelegation>("PUT", "/api/v1/tenant/app-admins", input),
      deleteAppAdmin: (id) =>
        this.requestJson<DeleteAppAdminResult>(
          "DELETE",
          `/api/v1/tenant/app-admins/${encodeURIComponent(id)}`
        ),
      listExternalOrgs: () =>
        this.requestJson<ListResponse<ExternalOrg>>("GET", "/api/v1/tenant/external-orgs"),
      upsertExternalOrg: (input) =>
        this.requestJson<ExternalOrg>("POST", "/api/v1/tenant/external-orgs", input),
      deleteExternalOrg: (externalOrgId) =>
        this.requestJson<{ deleted: boolean; id: string }>(
          "DELETE",
          `/api/v1/tenant/external-orgs/${encodeURIComponent(externalOrgId)}`
        ),
      setWorkspaceExternalOrg: (workspaceId, externalOrgId, enabled) =>
        this.requestJson<WorkspaceExternalOrgBindingResult>(
          "PUT",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/external-orgs/${encodeURIComponent(externalOrgId)}`,
          { enabled }
        ),
      listMyManagedWorkspaces: () =>
        this.requestJson<ListResponse<ManagedWorkspaceSummary> & { isTenantAdmin?: boolean }>(
          "GET",
          "/api/v1/workspace-admin/my-workspaces"
        ),
      listMyAccessibleWorkspaces: () =>
        this.requestJson<AccessibleWorkspacesOverview>(
          "GET",
          "/api/v1/workspace-admin/my-accessible-workspaces"
        ),
      listAccessibleWorkspaces: (query) => {
        const qs =
          query?.tenantId && query.tenantId.trim()
            ? `?tenantId=${encodeURIComponent(query.tenantId.trim())}`
            : "";
        return this.requestJson<AccessibleWorkspacesOverview>(
          "GET",
          `/api/v1/workspace-admin/my-accessible-workspaces${qs}`
        );
      },
      listWorkspaceExternalLinks: () =>
        this.requestJson<ListResponse<WorkspaceExternalLink>>(
          "GET",
          "/api/v1/tenant/workspace-external-links"
        ),
      discoverExternalWorkspaces: () =>
        this.requestJson<ListResponse<DiscoverableExternalWorkspace>>(
          "GET",
          "/api/v1/tenant/workspace-external-links/discover"
        ),
      createWorkspaceExternalLink: (input) =>
        this.requestJson<WorkspaceExternalLink>(
          "POST",
          "/api/v1/tenant/workspace-external-links",
          input
        ),
      deleteWorkspaceExternalLink: (id) =>
        this.requestJson<{ deleted: boolean; id: string }>(
          "DELETE",
          `/api/v1/tenant/workspace-external-links/${encodeURIComponent(id)}`
        ),
      listWorkspaceTokenPackOffers: (workspaceId) =>
        this.requestJson<{ items: WorkspaceTokenPackOffer[] }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/token-pack-offers`
        ),
      acceptWorkspaceTokenPackOffer: (workspaceId, offerId) =>
        this.requestJson<WorkspaceTokenPackOffer>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/token-pack-offers/${encodeURIComponent(offerId)}/accept`
        ),
      listPersonalTokenPackOffers: () =>
        this.requestJson<{ items: PersonalTokenPackOffer[] }>(
          "GET",
          "/api/v1/me/token-pack-offers",
          undefined,
          true
        ),
      listPersonalChronOffers: () =>
        this.requestJson<{ items: PersonalChronOffer[] }>("GET", "/api/v1/me/apps/fyrachron/editor-seat-offers", undefined, true),
      acceptPersonalChronOffer: (offerId) =>
        this.requestJson<PersonalChronOffer>(
          "POST",
          `/api/v1/me/apps/fyrachron/editor-seat-offers/${encodeURIComponent(offerId)}/accept`,
          undefined,
          true
        ),
      listPersonalXCodeOffers: () =>
        this.requestJson<{ items: PersonalXCodeOffer[] }>("GET", "/api/v1/me/apps/fyraxcode/studio-seat-offers", undefined, true),
      acceptPersonalXCodeOffer: (offerId) =>
        this.requestJson<PersonalXCodeOffer>("POST", `/api/v1/me/apps/fyraxcode/studio-seat-offers/${encodeURIComponent(offerId)}/accept`, undefined, true),
      listPersonalFileBoxOffers: () =>
        this.requestJson<{ items: PersonalFileBoxOffer[] }>("GET", "/api/v1/me/apps/fyrafilebox/capacity-offers", undefined, true),
      acceptPersonalFileBoxOffer: (offerId) =>
        this.requestJson<PersonalFileBoxOffer>("POST", `/api/v1/me/apps/fyrafilebox/capacity-offers/${encodeURIComponent(offerId)}/accept`, undefined, true),
      listPersonalConvertOffers: () =>
        this.requestJson<PersonalConvertOfferList>("GET", "/api/v1/me/apps/fyraconvert/offers", undefined, true),
      acceptPersonalConvertOffer: (offerId) =>
        this.requestJson<PersonalConvertOffer>(
          "POST",
          `/api/v1/me/apps/fyraconvert/offers/${encodeURIComponent(offerId)}/accept`,
          undefined,
          true
        ),
      listMyConvertOffers: () =>
        this.requestJson<PersonalConvertOfferList>("GET", "/api/v1/me/apps/fyraconvert/offers", undefined, true),
      acceptMyConvertOffer: (offerId) =>
        this.requestJson<PersonalConvertOffer>(
          "POST",
          `/api/v1/me/apps/fyraconvert/offers/${encodeURIComponent(offerId)}/accept`,
          undefined,
          true
        ),
      acceptPersonalTokenPackOffer: (offerId) =>
        this.requestJson<PersonalTokenPackOffer>(
          "POST",
          `/api/v1/me/token-pack-offers/${encodeURIComponent(offerId)}/accept`,
          undefined,
          true
        ),
      listWorkspaceScopedInvitations: (workspaceId) =>
        this.requestJson<ListResponse<WorkspaceScopedInvitation> & { workspaceId?: string }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/scoped-invitations`
        ),
      createWorkspaceScopedInvitation: (workspaceId, input) =>
        this.requestJson<CreateWorkspaceScopedInvitationResult>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/scoped-invitations`,
          input
        ),
      listWorkspaceTeams: (workspaceId) =>
        this.requestJson<{ workspaceId: string; items: WorkspaceTeam[] }>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams`
        ),
      createWorkspaceTeam: (workspaceId, input) =>
        this.requestJson<WorkspaceTeam>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams`,
          input
        ),
      updateWorkspaceTeam: (workspaceId, teamId, input) =>
        this.requestJson<WorkspaceTeam>(
          "PUT",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams/${encodeURIComponent(teamId)}`,
          input
        ),
      deleteWorkspaceTeam: (workspaceId, teamId) =>
        this.requestJson<{ deleted: boolean; id: string }>(
          "DELETE",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams/${encodeURIComponent(teamId)}`
        ),
      addWorkspaceTeamMember: (workspaceId, teamId, input) =>
        this.requestJson<WorkspaceTeamMember>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams/${encodeURIComponent(teamId)}/members`,
          input
        ),
      removeWorkspaceTeamMember: (workspaceId, teamId, memberId) =>
        this.requestJson<{ deleted: boolean; id: string }>(
          "DELETE",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`
        ),
    };

    this.oauth2 = {
      getDiscovery: () =>
        this.requestJson<Record<string, unknown>>(
          "GET",
          "/api/v1/oauth2/.well-known/openid-configuration",
          undefined,
          true
        ),
      getJwks: () =>
        this.requestJson<{ keys: Array<Record<string, unknown>> }>(
          "GET",
          "/api/v1/oauth2/jwks",
          undefined,
          true
        ),
      listClients: () =>
        this.requestJson<ListResponse<OAuth2Client>>("GET", "/api/v1/oauth2/clients", undefined, true),
      createClient: (input) =>
        this.requestJson<OAuth2ClientWithSecret>("POST", "/api/v1/oauth2/clients", input, true),
      getClient: (clientId) =>
        this.requestJson<OAuth2Client>(
          "GET",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}`,
          undefined,
          true
        ),
      updateClient: (clientId, input) =>
        this.requestJson<OAuth2Client>(
          "PUT",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}`,
          input,
          true
        ),
      deleteClient: async (clientId) => {
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}`,
          undefined,
          true
        );
      },
      rotateClientSecret: (clientId) =>
        this.requestJson<OAuth2ClientWithSecret>(
          "POST",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}/rotate-secret`,
          undefined,
          true
        ),
      updateClientModules: (clientId, modules) =>
        this.requestJson<OAuth2Client>(
          "PUT",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}/modules`,
          { modules },
          true
        ),
      sendTestNotification: (clientId, input = {}) =>
        this.requestJson<ExternalNotificationItem>(
          "POST",
          `/api/v1/oauth2/clients/${encodeURIComponent(clientId)}/test-notification`,
          input,
          true
        ),
      issueEmbedTicket: (input) =>
        this.requestJson<OAuth2EmbedTicketIssueResult>(
          "POST",
          "/api/v1/oauth2/embed-tickets",
          input,
          true
        ),
    };

    this.portal = {
      listExternalModules: () =>
        this.requestJson<ListResponse<PortalExternalApp>>(
          "GET",
          "/api/v1/portal/external-modules",
          undefined,
          true
        ),
      listNotifications: (opts) => {
        const params = new URLSearchParams();
        if (opts?.unreadOnly) params.set("unreadOnly", "true");
        if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
        const qs = params.toString();
        return this.requestJson<{ items: ExternalNotificationItem[]; unreadCount: number }>(
          "GET",
          qs ? `/api/v1/portal/notifications?${qs}` : "/api/v1/portal/notifications",
          undefined,
          true
        );
      },
      markNotificationRead: (id) =>
        this.requestJson<{ read: boolean }>(
          "POST",
          `/api/v1/portal/notifications/${encodeURIComponent(id)}/read`,
          undefined,
          true
        ),
      markAllNotificationsRead: () =>
        this.requestJson<{ updated: number }>(
          "POST",
          "/api/v1/portal/notifications/read-all",
          undefined,
          true
        ),
    };

    const platformConvertBase = (tenantId: string) =>
      `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/apps/fyraconvert`;
    const tenantConvertSeats = "/api/v1/tenant/apps/fyraconvert/seats";

    this.convert = {
      getConvertEntitlement: (query) => {
        const params = new URLSearchParams();
        if (query?.tenantId?.trim()) params.set("tenantId", query.tenantId.trim());
        if (query?.workspaceId?.trim()) params.set("workspaceId", query.workspaceId.trim());
        const qs = params.toString();
        return this.requestJson<ConvertEntitlement>(
          "GET",
          qs ? `/api/v1/apps/fyraconvert/entitlement?${qs}` : "/api/v1/apps/fyraconvert/entitlement",
          undefined,
          true
        );
      },
      issueConvertEntitlementLease: (input) =>
        this.requestJson<ConvertEntitlementLeaseEnvelope>(
          "POST",
          "/api/v1/apps/fyraconvert/entitlement-lease",
          input ?? {},
          true
        ),
      getEntitlementLeaseJwks: () =>
        this.requestJson<EntitlementLeaseJWKS>(
          "GET",
          "/api/v1/auth/entitlement-lease/jwks",
          undefined,
          true
        ),
      quoteConvertMetering: (input) =>
        this.requestJson<ConvertMeteringQuote>(
          "POST",
          "/api/v1/apps/fyraconvert/metering/quote",
          input,
          true
        ),
      createConvertMeteringHold: (input) =>
        this.requestJson<ConvertMeteringHold>(
          "POST",
          "/api/v1/apps/fyraconvert/metering/holds",
          input,
          true
        ),
      captureConvertMeteringHold: (holdId, input) =>
        this.requestJson<ConvertMeteringHold>(
          "POST",
          `/api/v1/apps/fyraconvert/metering/holds/${encodeURIComponent(holdId)}:capture`,
          input ?? {},
          true
        ),
      refundConvertMeteringHold: (holdId, input) =>
        this.requestJson<ConvertMeteringHold>(
          "POST",
          `/api/v1/apps/fyraconvert/metering/holds/${encodeURIComponent(holdId)}:refund`,
          input ?? {},
          true
        ),
      listConvertMeteringLedger: (query) => {
        const params = new URLSearchParams();
        if (query?.limit !== undefined) params.set("limit", String(query.limit));
        if (query?.offset !== undefined) params.set("offset", String(query.offset));
        if (query?.status) params.set("status", query.status);
        if (query?.workspaceId?.trim()) params.set("workspaceId", query.workspaceId.trim());
        if (query?.tenantId?.trim()) params.set("tenantId", query.tenantId.trim());
        const qs = params.toString();
        return this.requestJson<ConvertMeteringLedgerPage>(
          "GET",
          qs
            ? `/api/v1/apps/fyraconvert/metering/ledger?${qs}`
            : "/api/v1/apps/fyraconvert/metering/ledger",
          undefined,
          true
        );
      },
      getPlatformConvertLicenses: (tenantId) =>
        this.requestJson<ConvertPlatformLicensePool>(
          "GET",
          `${platformConvertBase(tenantId)}/licenses`,
          undefined,
          true
        ),
      grantPlatformConvertLicense: (tenantId, input) =>
        this.requestJson<ConvertLicenseGrant>(
          "POST",
          `${platformConvertBase(tenantId)}/licenses/grants`,
          input,
          true
        ),
      revokePlatformConvertLicenseGrant: (tenantId, grantId) =>
        this.requestJson<ConvertLicenseGrant>(
          "POST",
          `${platformConvertBase(tenantId)}/licenses/grants/${encodeURIComponent(grantId)}/revoke`,
          undefined,
          true
        ),
      listPlatformConvertQuotaPacks: (tenantId) =>
        this.requestJson<ConvertQuotaPackList>(
          "GET",
          `${platformConvertBase(tenantId)}/quota-packs`,
          undefined,
          true
        ),
      grantPlatformConvertQuotaPack: (tenantId, input) =>
        this.requestJson<ConvertQuotaPack>(
          "POST",
          `${platformConvertBase(tenantId)}/quota-packs/grants`,
          input,
          true
        ),
      getTenantConvertSeats: (options) =>
        this.requestJson<ConvertSeatPool>(
          "GET",
          `${tenantConvertSeats}${seatPoolQuery(options)}`,
          undefined,
          true
        ),
      listTenantConvertSeatCandidates: (query) =>
        this.requestJson<SeatCandidatePage>(
          "GET",
          `${tenantConvertSeats}/candidates${seatCandidateQuery(query)}`,
          undefined,
          true
        ),
      getTenantConvertSeatAssignment: (userId) =>
        this.requestJson<ConvertSeatAssignmentDetail>(
          "GET",
          `${tenantConvertSeats}/assignments/${encodeURIComponent(userId)}`,
          undefined,
          true
        ),
      setTenantConvertSeatAssignment: (userId, input, options) =>
        this.requestJson<ConvertSeatPool>(
          "PUT",
          `${tenantConvertSeats}/assignments/${encodeURIComponent(userId)}${seatPoolQuery(options)}`,
          input,
          true
        ),
      createPersonalConvertOffer: (tenantId, input) =>
        this.requestJson<PersonalConvertOffer>(
          "POST",
          `${platformConvertBase(tenantId)}/offers`,
          input,
          true
        ),
      listMyConvertOffers: () =>
        this.requestJson<PersonalConvertOfferList>(
          "GET",
          "/api/v1/me/apps/fyraconvert/offers",
          undefined,
          true
        ),
      acceptMyConvertOffer: (offerId) =>
        this.requestJson<PersonalConvertOffer>(
          "POST",
          `/api/v1/me/apps/fyraconvert/offers/${encodeURIComponent(offerId)}/accept`,
          undefined,
          true
        ),
    };

    this.apps = {
      listCurrentApps: async () => {
        const res = await this.requestJson<ListResponse<ApplicationSummary>>(
          "GET",
          "/api/v1/apps/current"
        );
        return {
          ...res,
          items: Array.isArray(res.items)
            ? res.items.map((item) => ({
                ...item,
                appKey: item.appKey || item.key || "",
              }))
            : [],
        };
      },
      listRuntimeManifests: () =>
        this.requestJson<ListResponse<Record<string, unknown>>>(
          "GET",
          "/api/v1/platform/apps/runtime-manifests",
          undefined,
          true
        ),
      getRuntimeManifest: (appKey) =>
        this.requestJson<Record<string, unknown>>(
          "GET",
          `/api/v1/platform/apps/runtime-manifests/${encodeURIComponent(appKey)}`,
          undefined,
          true
        ),
      putRuntimeManifest: (appKey, input) => {
        const idem =
          input.idempotencyKey ||
          (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `manifest-${appKey}-${Date.now()}`);
        const body: Record<string, unknown> = input.manifest
          ? {
              manifest: input.manifest,
              ...(input.status ? { status: input.status } : {}),
              ...(input.source ? { source: input.source } : {}),
              ...(input.expectedUpdatedAt ? { expectedUpdatedAt: input.expectedUpdatedAt } : {}),
            }
          : {
              manifest: {
                appKey,
                displayName: input.name ?? appKey,
                version: input.version ?? "1.0.0",
                modules: input.modules ?? [],
                ...(input.permissions ? { permissions: input.permissions } : {}),
                ...(input.resourceDeclarations
                  ? { resourceDeclarations: input.resourceDeclarations }
                  : {}),
              },
              ...(input.status ? { status: input.status } : {}),
              ...(input.source ? { source: input.source } : {}),
              ...(input.expectedUpdatedAt ? { expectedUpdatedAt: input.expectedUpdatedAt } : {}),
            };
        return this.requestJson<Record<string, unknown>>(
          "PUT",
          `/api/v1/platform/apps/runtime-manifests/${encodeURIComponent(appKey)}`,
          body,
          true,
          { "Idempotency-Key": idem }
        );
      },
      enableWorkspaceApp: (workspaceId, appKey) =>
        this.requestJson<Record<string, unknown>>(
          "POST",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps`,
          { appKey }
        ),
      disableWorkspaceApp: (workspaceId, appKey) =>
        this.requestJson<WorkspaceAppPublishingEntry>(
          "DELETE",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}`
        ),
      getModuleConfiguration: (appKey, workspaceId) =>
        this.requestModuleConfiguration(
          "GET",
          workspaceId
            ? `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}/module-configuration`
            : `/api/v1/apps/${encodeURIComponent(appKey)}/module-configuration`
        ),
      updateModuleConfiguration: (appKey, input, workspaceId) =>
        this.requestModuleConfiguration(
          "PUT",
          workspaceId
            ? `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}/module-configuration`
            : `/api/v1/apps/${encodeURIComponent(appKey)}/module-configuration`,
          input
        ),
      explainAuthorization: async (input) => {
        const wireBody: Record<string, unknown> = {
          appKey: input.appKey ?? "",
          action: input.action ?? input.permission ?? "",
        };
        if (input.workspaceId) {
          wireBody.workspaceId = input.workspaceId;
        }
        const res = await this.requestJson<AuthorizationDiagnosticResponse>(
          "POST",
          "/api/v1/diagnostics/authorization",
          wireBody
        );
        return {
          ...res,
          reason: res.reason ?? res.message ?? res.reasonCode ?? (res.allowed ? "allowed" : "denied"),
        };
      },
      ...this.convert,
    };

    const platformEditorSeats = (tenantId: string, appKey: string) =>
      `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/apps/${encodeURIComponent(appKey)}/editor-seats`;
    const tenantEditorSeats = (appKey: string) => `/api/v1/tenant/apps/${encodeURIComponent(appKey)}/editor-seats`;
    const platformStudioSeats = (tenantId: string) => `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/apps/fyraxcode/studio-seats`;
    const tenantStudioSeats = "/api/v1/tenant/apps/fyraxcode/studio-seats";
    const fileBoxCapacity = (tenantId: string, workspaceId: string) =>
      `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/workspaces/${encodeURIComponent(workspaceId)}/apps/fyrafilebox/capacity`;
    this.licenses = {
      getPlatformFileBoxCapacity: (tenantId, workspaceId) =>
        this.requestJson("GET", fileBoxCapacity(tenantId, workspaceId), undefined, true),
      lookupPlatformFileBoxCapacityGrant: (tenantId, workspaceId, input) =>
        this.requestJson("POST", fileBoxCapacity(tenantId, workspaceId) + "/grants/lookup", input, true),
      deliverFileBoxCapacity: (tenantId, workspaceId, input) =>
        this.requestJson("POST", fileBoxCapacity(tenantId, workspaceId) + "/grants", input, true),
      getPlatformEditorSeatPool: (tenantId, appKey) =>
        this.requestJson("GET", platformEditorSeats(tenantId, appKey), undefined, true),
      activateEditorSeatInstallation: (tenantId, appKey) =>
        this.requestJson("POST", platformEditorSeats(tenantId, appKey) + "/installation/activate", undefined, true),
      deliverEditorSeats: (tenantId, appKey, input) =>
        this.requestJson("POST", platformEditorSeats(tenantId, appKey) + "/grants", input, true),
      revokeEditorSeatGrant: (tenantId, appKey, grantId) =>
        this.requestJson("POST", platformEditorSeats(tenantId, appKey) + "/grants/" + encodeURIComponent(grantId) + "/revoke", undefined, true),
      getEditorSeatPool: (appKey, options) => this.requestJson("GET", tenantEditorSeats(appKey) + seatPoolQuery(options), undefined, true),
      listEditorSeatCandidates: (appKey, search) =>
        this.requestJson("GET", tenantEditorSeats(appKey) + "/candidates" + seatCandidateQuery(search), undefined, true),
      setEditorSeatAssignment: (appKey, userId, assigned, options) =>
        this.requestJson("PUT", tenantEditorSeats(appKey) + "/assignments/" + encodeURIComponent(userId) + seatPoolQuery(options), { assigned }, true),
      checkMyEditorSeat: (appKey) =>
        this.requestJson("GET", `/api/v1/apps/${encodeURIComponent(appKey)}/editor-seat`, undefined, true),
      getPlatformXCodeSeatPool: (tenantId) =>
        this.requestJson("GET", platformStudioSeats(tenantId), undefined, true),
      deliverXCodeSeats: (tenantId, input) =>
        this.requestJson("POST", platformStudioSeats(tenantId) + "/grants", input, true),
      revokeXCodeSeatGrant: (tenantId, grantId) =>
        this.requestJson("POST", platformStudioSeats(tenantId) + "/grants/" + encodeURIComponent(grantId) + "/revoke", undefined, true),
      activateXCodeSeatInstallation: (tenantId) =>
        this.requestJson("POST", platformStudioSeats(tenantId) + "/installation/activate", undefined, true),
      getXCodeSeatPool: (options) => this.requestJson("GET", tenantStudioSeats + seatPoolQuery(options), undefined, true),
      listXCodeSeatCandidates: (search) =>
        this.requestJson("GET", tenantStudioSeats + "/candidates" + seatCandidateQuery(search), undefined, true),
      setXCodeSeatAssignment: (userId, input, options) =>
        this.requestJson("PUT", tenantStudioSeats + "/assignments/" + encodeURIComponent(userId) + seatPoolQuery(options), input, true),
      checkMyXCodeSeat: () => this.requestJson("GET", "/api/v1/apps/fyraxcode/studio-seat", undefined, true),
      getPlatformConvertLicenses: (tenantId) => this.convert.getPlatformConvertLicenses(tenantId),
      grantPlatformConvertLicense: (tenantId, input) => this.convert.grantPlatformConvertLicense(tenantId, input),
      revokePlatformConvertLicenseGrant: (tenantId, grantId) => this.convert.revokePlatformConvertLicenseGrant(tenantId, grantId),
      listPlatformConvertQuotaPacks: (tenantId) => this.convert.listPlatformConvertQuotaPacks(tenantId),
      grantPlatformConvertQuotaPack: (tenantId, input) => this.convert.grantPlatformConvertQuotaPack(tenantId, input),
      getTenantConvertSeats: (options) => this.convert.getTenantConvertSeats(options),
      listTenantConvertSeatCandidates: (query) => this.convert.listTenantConvertSeatCandidates(query),
      getTenantConvertSeatAssignment: (userId) => this.convert.getTenantConvertSeatAssignment(userId),
      setTenantConvertSeatAssignment: (userId, input, options) => this.convert.setTenantConvertSeatAssignment(userId, input, options),
      createPersonalConvertOffer: (tenantId, input) => this.convert.createPersonalConvertOffer(tenantId, input),
    };

    this.appAdmin = {
      listMyApps: () =>
        this.requestJson<ListResponse<AppAdminDelegation>>("GET", "/api/v1/app-admin/my-apps"),
      getOverview: (appKey) =>
        this.requestJson<AppAdminOverview>(
          "GET",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/overview`
        ),
      listRoles: (appKey) =>
        this.requestJson<ListResponse<AppAdminRole>>(
          "GET",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/roles`
        ),
      createRole: (appKey, input) =>
        this.requestJson<AppAdminRole>(
          "POST",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/roles`,
          input
        ),
      updateRole: (appKey, roleId, input) =>
        this.requestJson<AppAdminRole>(
          "PUT",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/roles/${encodeURIComponent(roleId)}`,
          input
        ),
      deleteRole: (appKey, roleId) =>
        this.requestJson<DeleteAppAdminRoleResult>(
          "DELETE",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/roles/${encodeURIComponent(roleId)}`
        ),
      listMembers: (appKey) =>
        this.requestJson<ListResponse<AppAdminMember>>(
          "GET",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/members`
        ),
      setMemberRoles: (appKey, userId, roleIds) =>
        this.requestJson<SetAppAdminMemberRolesResult>(
          "PUT",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/members/${encodeURIComponent(userId)}/roles`,
          { roleIds }
        ),
      setWorkspacePublishing: (appKey, workspaceId, enabled) =>
        this.requestJson<WorkspaceAppPublishingEntry>(
          "PUT",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/publishing/workspace/${encodeURIComponent(workspaceId)}`,
          { enabled }
        ),
      setOrgUnitPublishing: (appKey, orgUnitId, enabled) =>
        this.requestJson<OrgUnitAppPublishingEntry>(
          "PUT",
          `/api/v1/app-admin/${encodeURIComponent(appKey)}/publishing/org-unit/${encodeURIComponent(orgUnitId)}`,
          { enabled }
        ),
    };

    this.ai = {
      listProviderTypes: (platformScope = false) =>
        this.requestJson<ListResponse<ProviderTypeItem>>(
          "GET",
          platformScope ? "/api/v1/platform/provider-types" : "/api/v1/provider-types",
          undefined,
          platformScope
        ),
      listProviderInstances: (platformScope = false) =>
        this.requestJson<ListResponse<ProviderInstance>>(
          "GET",
          platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances",
          undefined,
          platformScope
        ),
      getProviderInstance: (id, platformScope = false) =>
        this.requestJson<ProviderInstance>(
          "GET",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}`,
          undefined,
          platformScope
        ),
      createProviderInstance: (input, platformScope = false) => {
        const providerTypeKey = (input.providerTypeKey ?? input.typeKey ?? "").trim();
        const cfg: Record<string, unknown> = { ...(input.config ?? {}) };
        if (input.endpoint && !cfg.baseUrl && !cfg.endpoint && !cfg.host) {
          if (providerTypeKey === "ai_model.openai-compatible") {
            cfg.baseUrl = input.endpoint;
          } else {
            cfg.endpoint = input.endpoint;
          }
        }
        const wireBody = {
          providerTypeKey,
          name: input.name,
          status: input.status ?? "draft",
          config: cfg,
        };
        return this.requestJson<ProviderInstance>(
          "POST",
          platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances",
          wireBody,
          platformScope
        );
      },
      updateProviderInstance: (id, input, platformScope = false) =>
        this.requestJson<ProviderInstance>(
          "PUT",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}`,
          input,
          platformScope
        ),
      updateProviderSecretRefs: (id, secretRefs, expectedVersion, platformScope = false) =>
        this.requestJson<ProviderInstance>(
          "PUT",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/secret-refs`,
          { secretRefs, expectedVersion },
          platformScope
        ),
      getProviderHealth: (id, platformScope = false) =>
        this.requestJson<ProviderHealthReport>(
          "GET",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/health`,
          undefined,
          platformScope
        ),
      testProviderInstance: (id, platformScope = false) =>
        this.requestJson<{
          ok?: boolean;
          success?: boolean;
          latencyMs?: number;
          message?: string;
          health?: ProviderHealthReport;
        }>(
          "POST",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/test`,
          undefined,
          platformScope
        ),
      discoverProviderModels: (id, platformScope = false) =>
        this.requestJson<AIModelDiscoveryResult>(
          "POST",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/discover-models`,
          undefined,
          platformScope
        ),
      activateProviderInstance: (id, expectedVersion = 1, platformScope = false) =>
        this.requestJson<ProviderInstance>(
          "POST",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/activate`,
          { expectedVersion },
          platformScope
        ),
      disableProviderInstance: (id, expectedVersion = 1, platformScope = false) =>
        this.requestJson<ProviderInstance>(
          "POST",
          `${platformScope ? "/api/v1/platform/provider-instances" : "/api/v1/provider-instances"}/${encodeURIComponent(id)}/disable`,
          { expectedVersion },
          platformScope
        ),
      listProviderBindings: (platformScope = false, tenantId?: string) => {
        const suffix =
          platformScope && tenantId && tenantId.trim()
            ? `?tenantId=${encodeURIComponent(tenantId.trim())}`
            : "";
        return this.requestJson<ListResponse<ProviderBindingItem>>(
          "GET",
          `${platformScope ? "/api/v1/platform/provider-bindings" : "/api/v1/provider-bindings"}${suffix}`,
          undefined,
          platformScope
        );
      },
      createProviderBinding: (input) => {
        const wireBody: Record<string, unknown> = {
          providerInstanceId: input.providerInstanceId,
          capability: input.capability ?? input.declarationKey ?? "storage",
          mode: input.mode ?? "enabled",
        };
        if (input.tenantId) {
          wireBody.tenantId = input.tenantId;
        }
        return this.requestJson<ProviderBindingItem>("POST", "/api/v1/provider-bindings", wireBody);
      },
      updateProviderBinding: (id, input) =>
        this.requestJson<ProviderBindingItem>(
          "PUT",
          `/api/v1/provider-bindings/${encodeURIComponent(id)}`,
          input
        ),
      deleteProviderBinding: async (id, expectedVersion = 1) => {
        await this.requestJson<unknown>(
          "DELETE",
          `/api/v1/provider-bindings/${encodeURIComponent(id)}`,
          { expectedVersion }
        );
      },
      listWorkspaceResourceDeclarations: (workspaceId, appKey) =>
        this.requestJson<WorkspaceResourceDeclarationList>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}/resources`
        ),
      getWorkspaceResourceBinding: (workspaceId, appKey, declarationKey) =>
        this.requestJson<WorkspaceResourceBinding>(
          "GET",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}/resources/${encodeURIComponent(declarationKey)}`
        ),
      replaceWorkspaceResourceBinding: (workspaceId, appKey, declarationKey, input) =>
        this.requestJson<WorkspaceResourceBinding>(
          "PUT",
          `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/apps/${encodeURIComponent(appKey)}/resources/${encodeURIComponent(declarationKey)}`,
          input
        ),
      getTenantAppResourcePolicy: (tenantCode, appKey) =>
        this.requestJson<TenantAppResourceGovernanceSnapshot>(
          "GET",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/apps/${encodeURIComponent(appKey)}/resource-policy`,
          undefined,
          true
        ),
      replaceTenantAppResourcePolicy: (tenantCode, appKey, input) =>
        this.requestJson<TenantAppResourceGovernanceSnapshot>(
          "PUT",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/apps/${encodeURIComponent(appKey)}/resource-policy`,
          input,
          true
        ),
      getTenantAppResourceManagementSummary: (tenantCode, appKey) =>
        this.requestJson<TenantAppResourceManagementSummary>(
          "GET",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantCode)}/apps/${encodeURIComponent(appKey)}/resource-management-summary`,
          undefined,
          true
        ),
      listModelDeployments: (selector) => {
        const params = new URLSearchParams();
        const ws = selector?.workspace ?? this.workspaceId;
        if (ws) params.set("workspace", ws);
        if (selector?.declarationKey) params.set("declarationKey", selector.declarationKey);
        const query = params.toString();
        return this.requestJson<AIModelDeploymentsResponse>(
          "GET",
          query
            ? `/api/v1/resources/ai-model-deployments?${query}`
            : "/api/v1/resources/ai-model-deployments",
          undefined,
          true
        );
      },
      listModelRoutes: async (selector) => {
        const list = await this.ai.listModelDeployments(selector);
        return (list.items ?? []).map((item) =>
          toModelRoutePortV1(item, list.bindingRevision, {
            supplyScope: list.supplyScope,
            ownerScope: list.ownerScope,
            billingClass: list.billingClass,
            allowPersonalByok: list.allowPersonalByok,
          })
        );
      },
      getPlatformUsage: (window) =>
        this.requestJson<UsageReport>("GET", `/api/v1/platform/usage${usageWindowQuery(window)}`),
      getCreditBalance: (tenantId, appKey) =>
        this.requestJson<AICreditBalance>("GET", `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/ai-credits/balance${appKey ? `?appKey=${encodeURIComponent(appKey)}` : ""}`),
      getMonthlyStatement: (tenantId, month, page = {}) => {
        const query = new URLSearchParams({ month });
        if (page.limit !== undefined) query.set("limit", String(page.limit));
        if (page.offset !== undefined) query.set("offset", String(page.offset));
        return this.requestJson<AIMonthlyStatement>("GET", `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/ai-credits/monthly-statement?${query}`);
      },
      listCreditCharges: (tenantId, appKey) =>
        this.requestJson<AICreditChargeList>("GET", `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/ai-credits/charges${appKey ? `?appKey=${encodeURIComponent(appKey)}` : ""}`),
      getCreditCharge: (tenantId, journalId) =>
        this.requestJson<AICreditCharge>("GET", `/api/v1/platform/tenants/${encodeURIComponent(tenantId)}/ai-credits/charges/${encodeURIComponent(journalId)}`),
      getTenantUsage: (tenantCode, window) => {
        const code = tenantCode ?? this.tenantCode;
        if (!code) {
          throw new Error("tenantCode is required for getTenantUsage");
        }
        return this.requestJson<UsageReport>(
          "GET",
          `/api/v1/platform/tenants/${encodeURIComponent(code)}/usage${usageWindowQuery(window)}`
        );
      },
      streamInference: (input, signal) => this.streamInferenceInternal(input, signal),
    };

    this.systemConfig = {
      getSystemConfig: () =>
        this.requestJson<PlatformSystemConfigResponse>(
          "GET",
          "/api/v1/platform/system-config",
          undefined,
          true
        ),
      updateSystemConfig: (input, options) => {
        const { stepUpTotpHeader, ...body } = input;
        const headerCode = (options?.stepUpTotpHeader ?? stepUpTotpHeader)?.trim();
        const extraHeaders = headerCode ? { "X-Fyra-StepUp-TOTP": headerCode } : undefined;
        return this.requestJson<PlatformSystemConfigResponse>(
          "PUT",
          "/api/v1/platform/system-config",
          body,
          true,
          extraHeaders
        );
      },
      listSystemConfigRevisions: (query) => {
        const params = new URLSearchParams();
        if (query?.limit !== undefined) params.set("limit", String(query.limit));
        if (query?.offset !== undefined) params.set("offset", String(query.offset));
        const qs = params.size ? `?${params.toString()}` : "";
        return this.requestJson<PlatformSystemConfigRevisionPage>(
          "GET",
          `/api/v1/platform/system-config/revisions${qs}`,
          undefined,
          true
        );
      },
      rollbackSystemConfig: (input, options) => {
        const { stepUpTotpHeader, ...body } = input;
        const headerCode = (options?.stepUpTotpHeader ?? stepUpTotpHeader)?.trim();
        const extraHeaders = headerCode ? { "X-Fyra-StepUp-TOTP": headerCode } : undefined;
        return this.requestJson<PlatformSystemConfigResponse>(
          "POST",
          "/api/v1/platform/system-config/rollback",
          body,
          true,
          extraHeaders
        );
      },
      getEcosystemHealthTopology: () =>
        this.requestJson<EcosystemHealthTopologyResponse>(
          "GET",
          "/api/v1/platform/system-config/health-topology",
          undefined,
          true
        ),
      getPublicPortalCatalog: (options) => {
        const extraHeaders = options?.ifNoneMatch
          ? { "If-None-Match": options.ifNoneMatch }
          : undefined;
        return this.requestJson<PublicPortalCatalogResponse>(
          "GET",
          "/api/v1/public/portal-catalog",
          undefined,
          true,
          extraHeaders
        );
      },
    };

    this.tenantAppSurfacePolicies = {
      list: () =>
        this.requestJson<TenantAppSurfacePolicyListResponse>(
          "GET",
          "/api/v1/tenant/app-surface-policies",
          undefined,
          true
        ),
      upsert: (appKey, input) =>
        this.requestJson<TenantAppSurfacePolicy>(
          "PUT",
          `/api/v1/tenant/app-surface-policies/${encodeURIComponent(appKey.trim().toLowerCase())}`,
          input,
          true
        ),
      remove: (appKey) =>
        this.requestJson<{ deleted: boolean; appKey: string }>(
          "DELETE",
          `/api/v1/tenant/app-surface-policies/${encodeURIComponent(appKey.trim().toLowerCase())}`,
          undefined,
          true
        ),
    };

    this.commerce = {
      getMyEntitlements: (params) => {
        const query = new URLSearchParams();
        if (params?.workspaceId?.trim()) {
          query.set("workspaceId", params.workspaceId.trim());
        }
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<MeEntitlementsResponse>(
          "GET",
          `/api/v1/me/entitlements${qs}`,
          undefined,
          true
        );
      },
      listMyOrders: (params) => {
        const query = new URLSearchParams();
        if (params?.product?.trim()) query.set("product", params.product.trim());
        if (params?.status?.trim()) query.set("status", params.status.trim());
        if (params?.workspaceId?.trim()) query.set("workspaceId", params.workspaceId.trim());
        if (params?.includeWorkspace !== undefined) {
          query.set("includeWorkspace", String(params.includeWorkspace));
        }
        if (params?.limit !== undefined) query.set("limit", String(params.limit));
        if (params?.offset !== undefined) query.set("offset", String(params.offset));
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<MeOrdersResponse>(
          "GET",
          `/api/v1/me/orders${qs}`,
          undefined,
          true
        );
      },
      getTenantAiCreditsBalance: (params) => {
        const query = new URLSearchParams();
        if (params?.appKey?.trim()) query.set("appKey", params.appKey.trim());
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<CreditBalance>(
          "GET",
          `/api/v1/tenant/ai-credits/balance${qs}`,
          undefined,
          true
        );
      },
      listTenantAiCreditsCharges: (params) => {
        const query = new URLSearchParams();
        if (params?.limit !== undefined) query.set("limit", String(params.limit));
        if (params?.appKey?.trim()) query.set("appKey", params.appKey.trim());
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<{ items: CreditCharge[] }>(
          "GET",
          `/api/v1/tenant/ai-credits/charges${qs}`,
          undefined,
          true
        );
      },
      getTenantMonthlyStatement: (params) => {
        const query = new URLSearchParams();
        if (params?.month?.trim()) query.set("month", params.month.trim());
        if (params?.limit !== undefined) query.set("limit", String(params.limit));
        if (params?.offset !== undefined) query.set("offset", String(params.offset));
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<MonthlyStatement>(
          "GET",
          `/api/v1/tenant/ai-credits/monthly-statement${qs}`,
          undefined,
          true
        );
      },
      getTenantFileBoxCapacity: (workspaceId) => {
        const query = new URLSearchParams({ workspaceId: workspaceId.trim() });
        return this.requestJson<FileBoxCapacityOverview>(
          "GET",
          `/api/v1/tenant/apps/fyrafilebox/capacity?${query.toString()}`,
          undefined,
          true
        );
      },
      getPlatformCommerceOverview: () =>
        this.requestJson<PlatformCommerceOverviewResponse>(
          "GET",
          "/api/v1/platform/commerce/overview",
          undefined,
          true
        ),
      listPlatformCommerceOrders: (params) => {
        const query = new URLSearchParams();
        if (params?.tenantId?.trim()) query.set("tenantId", params.tenantId.trim());
        if (params?.product?.trim()) query.set("product", params.product.trim());
        if (params?.status?.trim()) query.set("status", params.status.trim());
        if (params?.limit !== undefined) query.set("limit", String(params.limit));
        if (params?.offset !== undefined) query.set("offset", String(params.offset));
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<PlatformCommerceOrdersResponse>(
          "GET",
          `/api/v1/platform/commerce/orders${qs}`,
          undefined,
          true
        );
      },
      topUpTenantAiCredits: (tenantId, input, options) => {
        const { stepUpTotpHeader, ...body } = input;
        const headerCode = (options?.stepUpTotpHeader ?? stepUpTotpHeader)?.trim();
        const extraHeaders = headerCode ? { "X-Fyra-StepUp-TOTP": headerCode } : undefined;
        return this.requestJson<TopUpTenantAiCreditsResponse>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantId.trim())}/ai-credits/top-up`,
          body,
          true,
          extraHeaders
        );
      },
      registerPlatformTokenPackOffer: (tenantId, input, options) => {
        const { stepUpTotpHeader, ...body } = input;
        const headerCode = (options?.stepUpTotpHeader ?? stepUpTotpHeader)?.trim();
        const extraHeaders = headerCode ? { "X-Fyra-StepUp-TOTP": headerCode } : undefined;
        return this.requestJson<PlatformTokenPackOfferResponse>(
          "POST",
          `/api/v1/platform/tenants/${encodeURIComponent(tenantId.trim())}/token-pack-offers`,
          body,
          true,
          extraHeaders
        );
      },
      listPlatformModelPrices: (params) => {
        const query = new URLSearchParams();
        if (params?.tenantId?.trim()) query.set("tenantId", params.tenantId.trim());
        if (params?.appKey?.trim()) query.set("appKey", params.appKey.trim());
        const qs = query.size ? `?${query.toString()}` : "";
        return this.requestJson<{ items: PlatformModelCreditPrice[] }>(
          "GET",
          `/api/v1/platform/ai-credits/model-prices${qs}`,
          undefined,
          true
        );
      },
      upsertPlatformModelPrice: (deploymentRef, input, options) => {
        const { stepUpTotpHeader, ...body } = input;
        const headerCode = (options?.stepUpTotpHeader ?? stepUpTotpHeader)?.trim();
        const extraHeaders = headerCode ? { "X-Fyra-StepUp-TOTP": headerCode } : undefined;
        return this.requestJson<UpsertPlatformModelPriceResponse>(
          "PUT",
          `/api/v1/platform/ai-credits/model-prices/${encodeURIComponent(deploymentRef.trim())}`,
          body,
          true,
          extraHeaders
        );
      },
    };
  }

  private async buildHeaders(
    accept: string,
    hasBody: boolean,
    omitWorkloadAuthorityHeaders = false,
    preserveSessionScopeHeader = false
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      Accept: accept,
      ...this.defaultHeaders,
    };

    if (hasBody) {
      headers["Content-Type"] = "application/json";
    }

    const token = this.getToken ? await this.getToken() : this.token;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (omitWorkloadAuthorityHeaders) {
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (preserveSessionScopeHeader && lower === "x-fyraxbase-session-scope") {
          continue;
        }
        if (
          lower.startsWith("x-tenant-") ||
          lower.startsWith("x-workspace-") ||
          lower.startsWith("x-app-") ||
          lower.startsWith("x-provider-") ||
          lower.startsWith("x-subject-") ||
          lower.startsWith("x-credential-") ||
          lower.startsWith("x-fyraxbase-")
        ) {
          delete headers[key];
        }
      }
    } else {
      if (this.tenantId) {
        headers["X-Tenant-Id"] = this.tenantId;
      }
      if (this.workspaceId) {
        headers["X-Workspace-Id"] = this.workspaceId;
      }
    }

    return headers;
  }

  private hasAuthorizationHeader(headers: Record<string, string>): boolean {
    return Object.entries(headers).some(
      ([key, value]) => key.toLowerCase() === "authorization" && Boolean(value.trim())
    );
  }

  private isRefreshExcludedPath(path: string): boolean {
    const pathname = path.split("?")[0].replace(/\/+$/, "");
    return (
      pathname === "/api/v1/auth/login" ||
      pathname === "/api/v1/auth/refresh" ||
      pathname === "/api/v1/auth/logout"
    );
  }

  private resolveSessionScopeHeader(
    headers?: Record<string, string>,
    extraHeaders?: Record<string, string>
  ): string | undefined {
    for (const source of [extraHeaders, headers, this.defaultHeaders]) {
      if (!source) continue;
      for (const [key, value] of Object.entries(source)) {
        if (key.toLowerCase() === "x-fyraxbase-session-scope" && value.trim()) {
          return value.trim();
        }
      }
    }
    return undefined;
  }

  private refreshCookieSessionSingleFlight(sessionScope?: string): Promise<boolean> {
    let scopeMap = inFlightCookieRefreshes.get(this.fetchScopeKey);
    if (!scopeMap) {
      scopeMap = new Map<string, Promise<boolean>>();
      inFlightCookieRefreshes.set(this.fetchScopeKey, scopeMap);
    }
    const flightKey = `${this.baseUrl}|${sessionScope ?? ""}`;
    const existing = scopeMap.get(flightKey);
    if (existing) {
      return existing;
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (sessionScope) {
      headers["X-Fyraxbase-Session-Scope"] = sessionScope;
    }

    const run = async (): Promise<boolean> => {
      try {
        const res = await this.fetchImpl(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: "POST",
          headers,
          credentials: "include",
        });
        res.body?.cancel?.().catch(() => {});
        return res.ok;
      } catch {
        return false;
      }
    };

    const refreshPromise = run().finally(() => {
      if (scopeMap.get(flightKey) === refreshPromise) {
        scopeMap.delete(flightKey);
      }
    });

    scopeMap.set(flightKey, refreshPromise);
    return refreshPromise;
  }

  private async requestModuleConfiguration(method: string, path: string, body?: unknown): Promise<ModuleConfiguration> {
    let reductionOnly = false;
    const config = await this.requestJson<ModuleConfiguration>(method, path, body, false, undefined, true, (headers) => {
      reductionOnly = headers.get("X-Fyraxbase-Module-Configuration-Mode") === "retained-reduction-only";
    });
    return reductionOnly ? { ...config, reductionOnly: true } : config;
  }

  private async requestJson<T>(
    method: string,
    path: string,
    body?: unknown,
    omitWorkloadAuthorityHeaders = false,
    extraHeaders?: Record<string, string>,
    allowRefresh = true,
    onHeaders?: (headers: Headers) => void
  ): Promise<T> {
    const preserveSessionScope = !path.startsWith("/api/v1/resources/");
    const headers = await this.buildHeaders(
      "application/json",
      body !== undefined,
      omitWorkloadAuthorityHeaders,
      preserveSessionScope
    );
    if (extraHeaders) {
      Object.assign(headers, extraHeaders);
    }
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...(this.credentials ? { credentials: this.credentials } : {}),
    });

    if (
      response.status === 401 &&
      allowRefresh &&
      this.credentials === "include" &&
      !this.hasAuthorizationHeader(headers) &&
      !this.isRefreshExcludedPath(path)
    ) {
      const sessionScope = this.resolveSessionScopeHeader(headers, extraHeaders);
      const refreshed = await this.refreshCookieSessionSingleFlight(sessionScope);
      if (refreshed) {
        response.body?.cancel?.().catch(() => {});
        return this.requestJson<T>(
          method,
          path,
          body,
          omitWorkloadAuthorityHeaders,
          extraHeaders,
          false,
          onHeaders
        );
      }
    }

    if (!response.ok) {
      throw await this.toApiError(response);
    }

    onHeaders?.(response.headers);
    if (response.status === 204) {
      return undefined as T;
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async *streamInferenceInternal(
    input: AIInferenceRequest,
    signal?: AbortSignal
  ): AsyncGenerator<AIStreamEvent, void, unknown> {
    const headers = await this.buildHeaders("text/event-stream", true, true);
    headers["Idempotency-Key"] =
      input.idempotencyKey ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

    const wireBody: Record<string, unknown> = {
      workspace: input.workspace ?? input.workspaceId ?? this.workspaceId,
      declarationKey: input.declarationKey,
      deploymentRef: input.deploymentRef ?? input.deploymentKey,
      messages: input.messages,
    };
    if (input.expectedBindingRevision !== undefined) {
      wireBody.expectedBindingRevision = input.expectedBindingRevision;
    }
    if (input.expectedDeploymentRevision !== undefined) {
      wireBody.expectedDeploymentRevision = input.expectedDeploymentRevision;
    }
    if (input.tools !== undefined) {
      wireBody.tools = input.tools;
    }
    const toolChoice = input.tool_choice ?? input.toolChoice;
    if (toolChoice !== undefined) {
      wireBody.tool_choice = toolChoice;
    }
    if (input.temperature !== undefined) {
      wireBody.temperature = input.temperature;
    }
    if (input.maxOutputTokens !== undefined) {
      wireBody.maxOutputTokens = input.maxOutputTokens;
    }

    const response = await this.fetchImpl(
      `${this.baseUrl}/api/v1/resources/ai-model-inference:stream`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(wireBody),
        signal,
        ...(this.credentials ? { credentials: this.credentials } : {}),
      }
    );

    if (!response.ok) {
      throw await this.toApiError(response);
    }

    if (!response.body) {
      throw new FyraxbaseApiError(500, "empty_stream", "AI Gateway returned an empty stream body");
    }

    yield* parseAIStream(response.body, signal);
  }

  private async toApiError(response: Response): Promise<FyraxbaseApiError> {
    let code = `http_${response.status}`;
    let message = response.statusText || `Request failed with status ${response.status}`;
    let details: unknown;

    try {
      const payload = (await response.json()) as Record<string, unknown>;
      if (typeof payload.code === "string") {
        code = payload.code;
      } else if (typeof payload.error === "string") {
        code = payload.error;
      }
      if (typeof payload.message === "string") {
        message = payload.message;
      }
      details = payload.details ?? payload;
    } catch {
      // Non-JSON error response
    }

    return new FyraxbaseApiError(response.status, code, message, details);
  }
}

export function createFyraxbaseClient(options: FyraxbaseClientOptions): FyraxbaseClient {
  return new FyraxbaseClient(options);
}
