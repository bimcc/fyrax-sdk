import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as rootSdk from "../dist/index.js";
import {
  DEFAULT_FILEBOX_BASE_URL,
  DOCUMENT_FEEDBACK_SCHEMA_VERSION,
  DOCUMENT_PARADIGM_SCHEMA_VERSION,
  MFE_DOCUMENT_ORIGIN_EVENT,
  buildFileBoxDeepLink,
  createDeliverableArchiveProjection,
  createDocumentLineage,
  createMfeDocumentOriginMessage,
  createWorkspaceFeedbackEvent,
  detectLineageReconcile,
  evaluateDocumentScopeTransition,
  resolveDocumentOriginBadge,
} from "../dist/document-paradigm.js";

test("root index re-exports all @fyraopen/fyrax-sdk/document symbols", () => {
  assert.equal(rootSdk.resolveDocumentOriginBadge, resolveDocumentOriginBadge);
  assert.equal(rootSdk.buildFileBoxDeepLink, buildFileBoxDeepLink);
  assert.equal(rootSdk.createDocumentLineage, createDocumentLineage);
  assert.equal(rootSdk.detectLineageReconcile, detectLineageReconcile);
  assert.equal(rootSdk.evaluateDocumentScopeTransition, evaluateDocumentScopeTransition);
  assert.equal(rootSdk.createDeliverableArchiveProjection, createDeliverableArchiveProjection);
  assert.equal(rootSdk.createWorkspaceFeedbackEvent, createWorkspaceFeedbackEvent);
  assert.equal(rootSdk.createMfeDocumentOriginMessage, createMfeDocumentOriginMessage);
  assert.equal(rootSdk.DOCUMENT_PARADIGM_SCHEMA_VERSION, DOCUMENT_PARADIGM_SCHEMA_VERSION);
  assert.equal(rootSdk.DOCUMENT_FEEDBACK_SCHEMA_VERSION, DOCUMENT_FEEDBACK_SCHEMA_VERSION);
  assert.equal(rootSdk.MFE_DOCUMENT_ORIGIN_EVENT, MFE_DOCUMENT_ORIGIN_EVENT);
  assert.equal(rootSdk.DEFAULT_FILEBOX_BASE_URL, DEFAULT_FILEBOX_BASE_URL);
});

test("resolveDocumentOriginBadge resolves all 4 tiers and governance/conflict badges per ADR-013 v2", () => {
  const localBadge = resolveDocumentOriginBadge({
    appKey: "fyrachron",
    tier: "local",
    ownership: "file_backed",
  });
  assert.equal(localBadge.label, "本机 · 自由文件");
  assert.equal(localBadge.tone, "local");
  assert.equal(localBadge.capabilities.canPromoteToWorkspaceGoverned, true);
  assert.equal(localBadge.capabilities.canSaveToPersonalCloud, true);
  assert.equal(localBadge.capabilities.canArchiveDeliverableToFileBox, false);
  assert.equal(localBadge.capabilities.canSyncWorkspaceBindings, false);
  assert.equal(localBadge.capabilities.canPublishWorkspaceFeedback, false);
  assert.equal(localBadge.capabilities.frozenBindingsOnly, true);

  const personalBadge = resolveDocumentOriginBadge({
    appKey: "fyrachron",
    tier: "personal_cloud",
    ownership: "file_backed",
    fileBoxNodeId: "node-p-1",
  });
  assert.equal(personalBadge.label, "个人云盘 · FileBox");
  assert.equal(personalBadge.tone, "personal");
  assert.equal(personalBadge.capabilities.canPromoteToWorkspaceGoverned, true);
  assert.equal(personalBadge.capabilities.frozenBindingsOnly, true);

  const wsFileBadge = resolveDocumentOriginBadge({
    appKey: "fyraxsheet",
    tier: "workspace_file",
    ownership: "file_backed",
    workspaceId: "ws-100",
    workspaceName: "黄桷坪大桥项目",
  });
  assert.equal(wsFileBadge.label, "工作区 · 普通文档");
  assert.equal(wsFileBadge.tone, "ws_file");
  assert.match(wsFileBadge.detail, /黄桷坪大桥项目/);
  assert.equal(wsFileBadge.capabilities.canPromoteToWorkspaceGoverned, true);
  assert.equal(wsFileBadge.capabilities.canArchiveDeliverableToFileBox, false);
  assert.equal(wsFileBadge.capabilities.frozenBindingsOnly, true);

  const governedDefault = resolveDocumentOriginBadge({
    appKey: "fyrachron",
    tier: "workspace_governed",
    ownership: "domain_governed",
    workspaceId: "ws-100",
    domainDocumentId: "plan-1",
    governanceState: "draft",
  });
  assert.equal(governedDefault.label, "工作区 · 受控文档");
  assert.equal(governedDefault.tone, "ws_governed");
  assert.equal(governedDefault.capabilities.canPromoteToWorkspaceGoverned, false);
  assert.equal(governedDefault.capabilities.canArchiveDeliverableToFileBox, true);
  assert.equal(governedDefault.capabilities.canSyncWorkspaceBindings, true);
  assert.equal(governedDefault.capabilities.canPublishWorkspaceFeedback, true);
  assert.equal(governedDefault.capabilities.frozenBindingsOnly, false);

  const governedCustom = resolveDocumentOriginBadge(
    {
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      workspaceId: "ws-100",
      governanceState: "approved_baseline",
    },
    { governedLabel: "受控计划", saving: true }
  );
  assert.equal(governedCustom.label, "工作区 · 受控计划");
  assert.equal(governedCustom.shortLabel, "受控计划");
  assert.equal(governedCustom.tone, "ws_governed");
  assert.match(governedCustom.detail, /正在保存/);

  const readOnlyFlag = resolveDocumentOriginBadge({
    appKey: "fyrachron",
    tier: "workspace_governed",
    ownership: "domain_governed",
    readOnly: true,
  });
  assert.equal(readOnlyFlag.label, "工作区 · 只读审阅");
  assert.equal(readOnlyFlag.tone, "review");
  assert.equal(readOnlyFlag.capabilities.canPublishWorkspaceFeedback, false);

  const readOnlyState = resolveDocumentOriginBadge({
    appKey: "fyraxsheet",
    tier: "workspace_governed",
    ownership: "domain_governed",
    governanceState: "read_only",
  });
  assert.equal(readOnlyState.label, "工作区 · 只读审阅");
  assert.equal(readOnlyState.tone, "review");

  const inReview = resolveDocumentOriginBadge({
    appKey: "fyrachron",
    tier: "workspace_governed",
    ownership: "domain_governed",
    governanceState: "in_review",
    readOnly: true,
  });
  assert.equal(inReview.label, "工作区 · 审批锁定中");
  assert.equal(inReview.tone, "warn");
  assert.equal(inReview.capabilities.canArchiveDeliverableToFileBox, false);

  const conflict = resolveDocumentOriginBadge(
    {
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      governanceState: "in_review",
      readOnly: true,
    },
    { conflict: true }
  );
  assert.equal(conflict.label, "工作区 · 版本冲突");
  assert.equal(conflict.tone, "danger");
  assert.equal(conflict.capabilities.canPublishWorkspaceFeedback, false);
});

test("buildFileBoxDeepLink constructs safe HTTPS/loopback links and strips invalid schemes or traversal", () => {
  assert.equal(buildFileBoxDeepLink(), "https://filebox.bimcc.com/");
  assert.equal(
    buildFileBoxDeepLink({ workspaceId: "ws-42" }),
    "https://filebox.bimcc.com/?workspace=ws-42"
  );
  assert.equal(
    buildFileBoxDeepLink({
      workspaceId: "ws-42",
      archivePath: "/进度管理/已批复基线/",
    }),
    "https://filebox.bimcc.com/?workspace=ws-42&path=%2F%E8%BF%9B%E5%BA%A6%E7%AE%A1%E7%90%86%2F%E5%B7%B2%E6%89%B9%E5%A4%8D%E5%9F%BA%E7%BA%BF%2F"
  );

  // Loopback HTTP allowed for local development
  assert.equal(
    buildFileBoxDeepLink({ baseUrl: "http://localhost:8080", workspaceId: "ws-dev" }),
    "http://localhost:8080/?workspace=ws-dev"
  );
  assert.equal(
    buildFileBoxDeepLink({ baseUrl: "http://127.0.0.1:9000/files", archivePath: "reports/v1" }),
    "http://127.0.0.1:9000/files?path=%2Freports%2Fv1"
  );

  // Invalid schemes and non-loopback HTTP stripped -> safe fallback
  for (const unsafeUrl of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "http://evil.example.com",
    "https://user:pass@filebox.bimcc.com",
    "not a valid url",
  ]) {
    const built = buildFileBoxDeepLink({ baseUrl: unsafeUrl, workspaceId: "ws-1" });
    assert.equal(built, "https://filebox.bimcc.com/?workspace=ws-1");
  }

  // Traversal path omitted safely
  assert.equal(
    buildFileBoxDeepLink({ workspaceId: "ws-1", archivePath: "/../../etc/passwd" }),
    "https://filebox.bimcc.com/?workspace=ws-1"
  );
  assert.equal(
    buildFileBoxDeepLink({ workspaceId: "ws-1", archivePath: "/safe/%2e%2e/secret" }),
    "https://filebox.bimcc.com/?workspace=ws-1"
  );
});

test("createDocumentLineage and detectLineageReconcile enforce offline lineage safety", () => {
  // Non-workspace tiers return null
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "local",
      ownership: "file_backed",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
      revision: 3,
    }),
    null
  );
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "personal_cloud",
      ownership: "file_backed",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
      revision: 3,
    }),
    null
  );

  // Missing required workspaceId / domainDocumentId / valid revision returns null
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      domainDocumentId: "doc-1",
      revision: 3,
    }),
    null
  );
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      workspaceId: "ws-1",
      revision: 3,
    }),
    null
  );
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
    }),
    null
  );
  assert.equal(
    createDocumentLineage({
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
      revision: -1,
    }),
    null
  );

  // Revision 0 is valid
  const rev0 = createDocumentLineage(
    {
      appKey: "FyraChron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      tenantId: "t-1",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
      revision: 0,
    },
    "2026-12-09T09:00:00Z"
  );
  assert.ok(rev0);
  assert.equal(Object.isFrozen(rev0), true);
  assert.deepEqual(rev0, {
    sourceTier: "workspace_governed",
    sourceOwnership: "domain_governed",
    tenantId: "t-1",
    workspaceId: "ws-1",
    documentId: "doc-1",
    baseRevision: 0,
    exportedAt: "2026-12-09T09:00:00Z",
    appKey: "fyrachron",
  });

  const lineage = createDocumentLineage(
    {
      appKey: "fyrachron",
      tier: "workspace_governed",
      ownership: "domain_governed",
      tenantId: "t-1",
      workspaceId: "ws-1",
      domainDocumentId: "doc-1",
      revision: 14,
    },
    "2026-12-09T09:00:00Z"
  );
  assert.ok(lineage);

  const upToDate = detectLineageReconcile(lineage, {
    tenantId: "t-1",
    workspaceId: "ws-1",
    documentId: "doc-1",
    latestRevision: 14,
  });
  assert.equal(upToDate.status, "up_to_date");
  assert.equal(upToDate.deltaRevisions, 0);
  assert.equal(upToDate.requiresManualMerge, false);

  const ahead = detectLineageReconcile(lineage, {
    tenantId: "t-1",
    workspaceId: "ws-1",
    documentId: "doc-1",
    latestRevision: 17,
  });
  assert.equal(ahead.status, "ahead_conflict");
  assert.equal(ahead.deltaRevisions, 3);
  assert.equal(ahead.requiresManualMerge, true);
  assert.match(ahead.message, /r14.*r17/);

  const diffDoc = detectLineageReconcile(lineage, {
    tenantId: "t-1",
    workspaceId: "ws-1",
    documentId: "doc-2",
    latestRevision: 14,
  });
  assert.equal(diffDoc.status, "different_document");
  assert.equal(diffDoc.requiresManualMerge, true);

  const crossWs = detectLineageReconcile(lineage, {
    tenantId: "t-1",
    workspaceId: "ws-2",
    documentId: "doc-1",
    latestRevision: 14,
  });
  assert.equal(crossWs.status, "cross_workspace");
  assert.equal(crossWs.requiresManualMerge, true);

  const crossTenant = detectLineageReconcile(lineage, {
    tenantId: "t-2",
    workspaceId: "ws-1",
    documentId: "doc-1",
    latestRevision: 14,
  });
  assert.equal(crossTenant.status, "cross_workspace");
  assert.equal(crossTenant.requiresManualMerge, true);
});

test("evaluateDocumentScopeTransition implements strict documentScopeGuard", () => {
  // Clean workspace doc allows transition without silent write
  assert.deepEqual(
    evaluateDocumentScopeTransition(
      { dirty: false, tier: "workspace_governed", tenantId: "t-1", workspaceId: "ws-1" },
      { tenantId: "t-1", workspaceId: "ws-2" }
    ),
    { action: "allow", allowSilentWrite: false }
  );

  // Dirty local or personal_cloud doc is not workspace-scoped -> allows transition
  assert.deepEqual(
    evaluateDocumentScopeTransition(
      { dirty: true, tier: "local", tenantId: "t-1", workspaceId: "ws-1" },
      { tenantId: "t-2", workspaceId: "ws-2" }
    ),
    { action: "allow", allowSilentWrite: false }
  );
  assert.deepEqual(
    evaluateDocumentScopeTransition(
      { dirty: true, tier: "personal_cloud", tenantId: "t-1" },
      { tenantId: "t-2", workspaceId: "ws-2" }
    ),
    { action: "allow", allowSilentWrite: false }
  );

  // Dirty workspace doc with unchanged scope -> allows
  assert.deepEqual(
    evaluateDocumentScopeTransition(
      { dirty: true, tier: "workspace_governed", tenantId: "t-1", workspaceId: "ws-1" },
      { tenantId: "t-1", workspaceId: "ws-1" }
    ),
    { action: "allow", allowSilentWrite: false }
  );

  // Dirty workspace_governed doc switching workspace -> enter_recovery
  const wsChange = evaluateDocumentScopeTransition(
    { dirty: true, tier: "workspace_governed", tenantId: "t-1", workspaceId: "ws-1" },
    { tenantId: "t-1", workspaceId: "ws-2" }
  );
  assert.equal(wsChange.action, "enter_recovery");
  assert.equal(wsChange.allowSilentWrite, false);
  assert.match(wsChange.reason || "", /workspace_changed/);

  // Dirty workspace_file doc switching tenant -> enter_recovery
  const tenantChange = evaluateDocumentScopeTransition(
    { dirty: true, tier: "workspace_file", tenantId: "t-1", workspaceId: "ws-1" },
    { tenantId: "t-2", workspaceId: "ws-1" }
  );
  assert.equal(tenantChange.action, "enter_recovery");
  assert.equal(tenantChange.allowSilentWrite, false);
  assert.match(tenantChange.reason || "", /tenant_changed/);
});

test("createDeliverableArchiveProjection validates security invariants and freezes output", () => {
  const projection = createDeliverableArchiveProjection({
    appKey: "FyraChron",
    sourceDocumentId: "plan-001",
    publishedRevision: 5,
    targetWorkspaceId: "ws-100",
    archivePath: "/进度管理/已批复基线/2026-W50/",
    artifactKinds: ["fcp", "pdf", "xlsx"],
    deepLinkUrl: "https://chron.bimcc.com/workspaces/ws-100/plans/plan-001?rev=5",
    publishedAt: "2026-12-09T09:30:00Z",
    governanceState: "approved_baseline",
  });

  assert.equal(Object.isFrozen(projection), true);
  assert.equal(Object.isFrozen(projection.artifactKinds), true);
  assert.equal(projection.appKey, "fyrachron");
  assert.equal(projection.immutable, true);
  assert.equal(projection.publishedRevision, 5);
  assert.equal(projection.archivePath, "/进度管理/已批复基线/2026-W50/");
  assert.deepEqual(projection.artifactKinds, ["fcp", "pdf", "xlsx"]);

  // Rejects empty workspaceId
  assert.throws(
    () =>
      createDeliverableArchiveProjection({
        appKey: "fyrachron",
        sourceDocumentId: "plan-001",
        publishedRevision: 1,
        targetWorkspaceId: "   ",
        archivePath: "/archive/v1",
        artifactKinds: ["pdf"],
      }),
    /targetWorkspaceId/
  );

  // Rejects negative or non-integer revision
  assert.throws(
    () =>
      createDeliverableArchiveProjection({
        appKey: "fyrachron",
        sourceDocumentId: "plan-001",
        publishedRevision: -1,
        targetWorkspaceId: "ws-1",
        archivePath: "/archive/v1",
        artifactKinds: ["pdf"],
      }),
    /publishedRevision/
  );
  assert.throws(
    () =>
      createDeliverableArchiveProjection({
        appKey: "fyrachron",
        sourceDocumentId: "plan-001",
        publishedRevision: 1.5,
        targetWorkspaceId: "ws-1",
        archivePath: "/archive/v1",
        artifactKinds: ["pdf"],
      }),
    /publishedRevision/
  );

  // Rejects path traversal '..' (raw, percent-encoded, or backslash)
  for (const badPath of [
    "/archive/../secret",
    "../secret",
    "/archive/%2e%2e/secret",
    "/archive/%2E%2E/secret",
    "\\archive\\v1",
    "/",
    "   ",
  ]) {
    assert.throws(
      () =>
        createDeliverableArchiveProjection({
          appKey: "fyrachron",
          sourceDocumentId: "plan-001",
          publishedRevision: 2,
          targetWorkspaceId: "ws-1",
          archivePath: badPath,
          artifactKinds: ["pdf"],
        }),
      /archivePath/
    );
  }

  // Rejects unsafe deepLinkUrl
  assert.throws(
    () =>
      createDeliverableArchiveProjection({
        appKey: "fyrachron",
        sourceDocumentId: "plan-001",
        publishedRevision: 2,
        targetWorkspaceId: "ws-1",
        archivePath: "/archive/v2",
        artifactKinds: ["pdf"],
        deepLinkUrl: "javascript:alert(1)",
      }),
    /deepLinkUrl/
  );
});

test("createWorkspaceFeedbackEvent validates required fields, cross-workspace archive guard, and freezes payload", () => {
  const archive = createDeliverableArchiveProjection({
    appKey: "fyrachron",
    sourceDocumentId: "plan-001",
    publishedRevision: 8,
    targetWorkspaceId: "ws-100",
    archivePath: "/进度管理/已批复基线/r8",
    artifactKinds: ["fcp", "pdf"],
    publishedAt: "2026-12-09T09:30:00Z",
  });

  const event = createWorkspaceFeedbackEvent({
    eventId: "evt-plan-001-r8",
    appKey: "fyrachron",
    eventType: "schedule.baseline.published",
    tenantId: "t-1",
    workspaceId: "ws-100",
    sourceDocumentId: "plan-001",
    publishedRevision: 8,
    summary: "已批复主桥施工总进度基线 r8",
    occurredAt: "2026-12-09T09:31:00Z",
    archiveProjection: archive,
    payload: { criticalPathDays: 210, delayedMilestones: 0 },
  });

  assert.equal(Object.isFrozen(event), true);
  assert.equal(Object.isFrozen(event.payload), true);
  assert.equal(event.schemaVersion, "fyra.document-feedback.v1");
  assert.equal(event.archiveProjection?.immutable, true);
  assert.equal(event.payload?.criticalPathDays, 210);

  // Rejects empty workspaceId
  assert.throws(
    () =>
      createWorkspaceFeedbackEvent({
        appKey: "fyrachron",
        eventType: "schedule.baseline.published",
        tenantId: "t-1",
        workspaceId: "",
        sourceDocumentId: "plan-001",
        publishedRevision: 8,
        summary: "summary",
      }),
    /workspaceId/
  );

  // Rejects negative revision
  assert.throws(
    () =>
      createWorkspaceFeedbackEvent({
        appKey: "fyrachron",
        eventType: "schedule.baseline.published",
        tenantId: "t-1",
        workspaceId: "ws-100",
        sourceDocumentId: "plan-001",
        publishedRevision: -3,
        summary: "summary",
      }),
    /publishedRevision/
  );

  // Rejects cross-workspace archive projection smuggling
  assert.throws(
    () =>
      createWorkspaceFeedbackEvent({
        appKey: "fyrachron",
        eventType: "schedule.baseline.published",
        tenantId: "t-1",
        workspaceId: "ws-100",
        sourceDocumentId: "plan-001",
        publishedRevision: 8,
        summary: "summary",
        archiveProjection: {
          appKey: "fyrachron",
          sourceDocumentId: "plan-001",
          publishedRevision: 8,
          targetWorkspaceId: "ws-other",
          archivePath: "/进度管理/r8",
          artifactKinds: ["pdf"],
        },
      }),
    /must match workspaceId/
  );
});

test("createMfeDocumentOriginMessage emits schema-aligned fyra.mfe.v1 document.origin.changed envelope", () => {
  const origin = {
    appKey: "fyrachron",
    tier: "workspace_governed",
    ownership: "domain_governed",
    governanceState: "draft",
    tenantId: "t-1",
    workspaceId: "ws-100",
    workspaceName: "黄桷坪大桥项目",
    domainDocumentId: "plan-001",
    title: "2026主桥施工总进度计划",
    revision: 4,
    dirty: false,
    readOnly: false,
  };

  const msg = createMfeDocumentOriginMessage(origin);
  assert.equal(Object.isFrozen(msg), true);
  assert.equal(Object.isFrozen(msg.payload), true);
  assert.deepEqual(msg, {
    protocol: "fyra.mfe.v1",
    type: "fyra:mfe:event",
    event: "document.origin.changed",
    payload: origin,
  });

  // Verify contract schema consistency
  const schema = JSON.parse(
    readFileSync(new URL("../../../contracts/document-paradigm-v1.schema.json", import.meta.url), "utf8")
  );
  const mfeDef = schema.$defs.MfeDocumentOriginEvent;
  assert.equal(msg.protocol, mfeDef.properties.protocol.const);
  assert.equal(msg.type, mfeDef.properties.type.const);
  assert.equal(msg.event, mfeDef.properties.event.const);
  for (const requiredKey of mfeDef.required) {
    assert.ok(requiredKey in msg, `Missing required MFE key ${requiredKey}`);
  }
});
