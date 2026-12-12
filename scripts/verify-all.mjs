#!/usr/bin/env node
/**
 * Full verification suite for the public `fyrax-sdk` repository:
 * 1. Go SDK (`sdks/go`): go vet + go test (incl. Golden Contract Vector HMAC verification)
 * 2. Go reference example (`examples/go-oidc-embed-bell`): go vet + go build
 * 3. TypeScript SDK (`sdks/ts`): build + unit tests (incl. ./embed bridge)
 * 4. Harness Plugin Kit (`sdks/harness-plugin-kit`): unit tests + verify minimal example bundle
 * 5. Harness Web SDK (`sdks/harness-web-sdk`): typecheck + build + unit tests (incl. Golden Contract Vectors)
 * 6. AI Chat Vue 3 (`sdks/ai-chat-vue`) & Web Component (`sdks/ai-chat-widget`): typecheck + build + vitest
 * 7. Lightweight PC Desktop Shell SDK (`sdks/desktop-shell`): typecheck + build + unit tests
 * 8. FyraSLAM TypeScript SDK (`sdks/fyraslam-ts`): typecheck + build + unit tests + OpenAPI 3.1.0 contract & Node example check
 * 9. Contracts (`contracts/harness-sse-v1.schema.json` + `contracts/golden-vectors.v1.json`) & BFF syntax check
 * 10. Zero-secret leak guard across the entire repository
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, cwd = ROOT) {
  console.log(`\n>>> [${path.relative(ROOT, cwd) || "."}] ${cmd}`);
  execSync(cmd, { cwd, stdio: "inherit" });
}

// 1. Go SDK + Go Example
run("go vet ./...", path.join(ROOT, "sdks", "go"));
run("go test -count=1 ./...", path.join(ROOT, "sdks", "go"));
run("go vet ./...", path.join(ROOT, "examples", "go-oidc-embed-bell"));
const nullOut = process.platform === "win32" ? "nul" : "/dev/null";
run(`go build -o ${nullOut} .`, path.join(ROOT, "examples", "go-oidc-embed-bell"));

// 2. TypeScript SDK (ensure devDependencies installed if needed, then build & test)
const tsDir = path.join(ROOT, "sdks", "ts");
if (!fs.existsSync(path.join(tsDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", tsDir);
}
run("npm test", tsDir);
run("npm test", path.join(ROOT, "sdks", "software-delivery"));
run("node --check examples/software-delivery/check-update.mjs");
run("node --check examples/software-delivery/check-module.mjs");

// 2b. L1.5 Theme Tokens SDK (@fyraopen/theme-tokens)
const themeTokensDir = path.join(ROOT, "sdks", "theme-tokens");
run("npm test", themeTokensDir);

// 3. Harness Plugin Kit + minimal example verification
const kitDir = path.join(ROOT, "sdks", "harness-plugin-kit");
run("npm test", kitDir);
run(
  `node "${path.join(kitDir, "bin", "verify-plugin.mjs")}" "${path.join(ROOT, "examples", "harness-plugin-minimal")}"`,
  ROOT
);

// 4. Harness Web SDK (zero-dependency SSE client)
const webSdkDir = path.join(ROOT, "sdks", "harness-web-sdk");
if (!fs.existsSync(path.join(webSdkDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", webSdkDir);
}
run("npm test", webSdkDir);

// 5. AI Chat Vue 3 Component Library (@fyraopen/ai-chat-vue)
const chatVueDir = path.join(ROOT, "sdks", "ai-chat-vue");
if (!fs.existsSync(path.join(chatVueDir, "node_modules"))) {
  run("pnpm install --prefer-offline", chatVueDir);
}
run("pnpm run typecheck", chatVueDir);
run("pnpm run build", chatVueDir);
run("pnpm test", chatVueDir);

// 6. AI Chat Zero-Framework Web Component (@fyraopen/ai-chat-widget)
const chatWidgetDir = path.join(ROOT, "sdks", "ai-chat-widget");
if (!fs.existsSync(path.join(chatWidgetDir, "node_modules"))) {
  run("pnpm install --prefer-offline", chatWidgetDir);
}
run("pnpm run typecheck", chatWidgetDir);
run("pnpm run build", chatWidgetDir);
run("pnpm test", chatWidgetDir);

// 7. Lightweight PC Desktop Shell SDK (@fyraopen/desktop-shell)
const desktopShellDir = path.join(ROOT, "sdks", "desktop-shell");
if (!fs.existsSync(path.join(desktopShellDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", desktopShellDir);
}
run("npm run typecheck", desktopShellDir);
run("npm run build", desktopShellDir);
run("npm test", desktopShellDir);

// 8. FyraSLAM TypeScript SDK (@fyraopen/fyraslam-sdk) + OpenAPI 3.1.0 contract + Node quickstart check
const fyraslamTsDir = path.join(ROOT, "sdks", "fyraslam-ts");
if (!fs.existsSync(path.join(fyraslamTsDir, "node_modules"))) {
  run("npm install --no-audit --no-fund", fyraslamTsDir);
}
run("npm run typecheck", fyraslamTsDir);
run("npm test", fyraslamTsDir);
run(`node --check "${path.join(ROOT, "examples", "fyraslam-client", "node_quickstart.mjs")}"`, ROOT);

const fyraslamOpenApi = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "openapi-fyraslam-v1.json"), "utf8")
);
if (fyraslamOpenApi?.openapi !== "3.1.0") {
  throw new Error(`contracts/openapi-fyraslam-v1.json expected openapi=3.1.0, got ${fyraslamOpenApi?.openapi}`);
}
if (fyraslamOpenApi?.servers?.[0]?.url !== "https://fyraslam.bimcc.com") {
  throw new Error(
    `contracts/openapi-fyraslam-v1.json expected servers[0].url=https://fyraslam.bimcc.com, got ${fyraslamOpenApi?.servers?.[0]?.url}`
  );
}
if (!fyraslamOpenApi?.paths?.["/api/v1/compute/jobs"]?.post || !fyraslamOpenApi?.paths?.["/api/v1/compute/jobs"]?.get) {
  throw new Error("contracts/openapi-fyraslam-v1.json missing POST/GET /api/v1/compute/jobs");
}
const fyraslamJobCapEnum =
  fyraslamOpenApi.paths["/api/v1/compute/jobs"].get.parameters?.find((p) => p?.name === "capability")?.schema?.enum ||
  [];
const fyraslamXCapabilities = fyraslamOpenApi["x-fyraslam-capabilities"] || [];
if (fyraslamJobCapEnum.length !== 15 || fyraslamXCapabilities.length !== 15) {
  throw new Error(
    `contracts/openapi-fyraslam-v1.json expected 15 capabilities, got enum=${fyraslamJobCapEnum.length}, x-fyraslam-capabilities=${fyraslamXCapabilities.length}`
  );
}
console.log("\n>>> [contracts] Verified openapi-fyraslam-v1.json (OpenAPI 3.1.0, /api/v1/compute/jobs, 15 capabilities)");

// 9. Standalone Non-FyraBase BFF Example syntax check + Contract schemas & Golden Vectors validation
run(`node --check "${path.join(ROOT, "examples", "standalone-ai-chat-bff", "server.mjs")}"`, ROOT);
const harnessSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "harness-sse-v1.schema.json"), "utf8")
);
for (const defName of [
  "ClientToolDefinition",
  "ClientToolPolicy",
  "ClientToolRequiredFrame",
  "SubmitToolOutputsRequest",
  "ClientToolErrorCode",
  "ForkSessionRequest",
  "ForkSessionResponse",
  "ApprovalRequiredFrame",
  "ApprovalDecisionRequest",
  "QuestionRequiredFrame",
  "QuestionAnswerRequest",
  "SubagentStartedFrame",
  "SubagentFinishedFrame",
  "TeamTaskUpdatedFrame",
]) {
  if (!harnessSchema?.$defs?.[defName]) {
    throw new Error(`contracts/harness-sse-v1.schema.json missing $defs.${defName}`);
  }
}
for (const reqDef of ["ChatRequest", "RunRequest"]) {
  for (const field of ["referenced_session_ids", "execution_mode", "agent_team_enabled"]) {
    if (!harnessSchema?.$defs?.[reqDef]?.properties?.[field]) {
      throw new Error(`contracts/harness-sse-v1.schema.json $defs.${reqDef} missing property ${field}`);
    }
  }
}
const sseOneOfRefs = new Set(
  (harnessSchema?.$defs?.SseEvent?.oneOf || []).map((entry) => entry?.$ref).filter(Boolean)
);
for (const refName of [
  "#/$defs/ClientToolRequiredFrame",
  "#/$defs/ApprovalRequiredFrame",
  "#/$defs/QuestionRequiredFrame",
  "#/$defs/SubagentStartedFrame",
  "#/$defs/SubagentFinishedFrame",
  "#/$defs/TeamTaskUpdatedFrame",
]) {
  if (!sseOneOfRefs.has(refName)) {
    throw new Error(`contracts/harness-sse-v1.schema.json SseEvent.oneOf missing $ref ${refName}`);
  }
}
if ((harnessSchema.$defs.ClientToolErrorCode.enum || []).length !== 17) {
  throw new Error(
    `contracts/harness-sse-v1.schema.json ClientToolErrorCode expected 17 codes, got ${harnessSchema.$defs.ClientToolErrorCode.enum?.length}`
  );
}

const mfeSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "fyra-mfe-v1.schema.json"), "utf8")
);
const mfeTypes = new Set(
  (mfeSchema?.oneOf || []).map((entry) => entry?.properties?.type?.const).filter(Boolean)
);
for (const typeName of [
  "fyra:mfe:ready",
  "fyra:mfe:resize",
  "fyra:mfe:context",
  "fyra:mfe:action",
  "fyra:mfe:ack",
  "fyra:mfe:event",
  "MFE_READY",
  "MFE_INIT_CONTEXT",
  "MFE_THEME_CHANGE",
]) {
  if (!mfeTypes.has(typeName)) {
    throw new Error(`contracts/fyra-mfe-v1.schema.json oneOf missing message type ${typeName}`);
  }
}

const permManifestSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "permission-manifest-v1.schema.json"), "utf8")
);
if (permManifestSchema?.properties?.schemaVersion?.const !== "fyra.permission-manifest.v1") {
  throw new Error("contracts/permission-manifest-v1.schema.json must lock schemaVersion to fyra.permission-manifest.v1");
}

const qrTotpSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "auth-qr-totp-v1.schema.json"), "utf8")
);
for (const defName of [
  "QrChallengeCreateRequest",
  "QrChallengeCreateResponse",
  "QrChallengeStatusResponse",
  "QrChallengeScanResponse",
  "QrChallengeApproveRequest",
  "QrChallengeRejectRequest",
  "QrChallengeExchangeRequest",
  "TotpStatusResponse",
  "TotpEnrollResponse",
  "TotpVerifyEnrollmentRequest",
  "TotpVerifyRequest",
  "TotpDisableRequest",
]) {
  if (!qrTotpSchema?.$defs?.[defName]) {
    throw new Error(`contracts/auth-qr-totp-v1.schema.json missing $defs.${defName}`);
  }
}

const docParadigmSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts", "document-paradigm-v1.schema.json"), "utf8")
);
if (docParadigmSchema?.$schema !== "https://json-schema.org/draft/2020-12/schema") {
  throw new Error("contracts/document-paradigm-v1.schema.json must use Draft 2020-12 $schema");
}
for (const defName of [
  "DocumentTier",
  "DocumentOwnership",
  "DocumentGovernanceState",
  "DocumentOriginRef",
  "DocumentLineageMeta",
  "DocumentPromotionRequest",
  "DeliverableArchiveProjection",
  "WorkspaceDataBinding",
  "WorkspaceFeedbackEvent",
  "MfeDocumentOriginEvent",
]) {
  if (!docParadigmSchema?.$defs?.[defName]) {
    throw new Error(`contracts/document-paradigm-v1.schema.json missing $defs.${defName}`);
  }
}
const docTierEnum = docParadigmSchema.$defs.DocumentTier?.enum || [];
if (JSON.stringify(docTierEnum) !== JSON.stringify(["local", "personal_cloud", "workspace_file", "workspace_governed"])) {
  throw new Error(`contracts/document-paradigm-v1.schema.json DocumentTier enum mismatch: ${JSON.stringify(docTierEnum)}`);
}
const docOwnershipEnum = docParadigmSchema.$defs.DocumentOwnership?.enum || [];
if (JSON.stringify(docOwnershipEnum) !== JSON.stringify(["file_backed", "domain_governed"])) {
  throw new Error(`contracts/document-paradigm-v1.schema.json DocumentOwnership enum mismatch: ${JSON.stringify(docOwnershipEnum)}`);
}
const docGovEnum = docParadigmSchema.$defs.DocumentGovernanceState?.enum || [];
if (JSON.stringify(docGovEnum) !== JSON.stringify(["draft", "in_review", "approved_baseline", "archived", "read_only"])) {
  throw new Error(`contracts/document-paradigm-v1.schema.json DocumentGovernanceState enum mismatch: ${JSON.stringify(docGovEnum)}`);
}
if (docParadigmSchema.$defs.DocumentPromotionRequest?.properties?.explicitUserConsent?.const !== true) {
  throw new Error("contracts/document-paradigm-v1.schema.json DocumentPromotionRequest.explicitUserConsent must lock const=true");
}
if (docParadigmSchema.$defs.DeliverableArchiveProjection?.properties?.immutable?.const !== true) {
  throw new Error("contracts/document-paradigm-v1.schema.json DeliverableArchiveProjection.immutable must lock const=true");
}
if (docParadigmSchema.$defs.WorkspaceDataBinding?.properties?.frozenWhenDetached?.const !== true) {
  throw new Error("contracts/document-paradigm-v1.schema.json WorkspaceDataBinding.frozenWhenDetached must lock const=true");
}
if (docParadigmSchema.$defs.WorkspaceFeedbackEvent?.properties?.schemaVersion?.const !== "fyra.document-feedback.v1") {
  throw new Error("contracts/document-paradigm-v1.schema.json WorkspaceFeedbackEvent.schemaVersion must lock const=fyra.document-feedback.v1");
}
const mfeOriginProps = docParadigmSchema.$defs.MfeDocumentOriginEvent?.properties || {};
if (
  mfeOriginProps.protocol?.const !== "fyra.mfe.v1" ||
  mfeOriginProps.type?.const !== "fyra:mfe:event" ||
  mfeOriginProps.event?.const !== "document.origin.changed"
) {
  throw new Error("contracts/document-paradigm-v1.schema.json MfeDocumentOriginEvent must lock protocol/type/event consts");
}
console.log("\n>>> [contracts] Verified document-paradigm-v1.schema.json (ADR-013 v2, 10 $defs & governance invariants)");

const goldenVectorsPath = path.join(ROOT, "contracts", "golden-vectors.v1.json");
const goldenVectors = JSON.parse(fs.readFileSync(goldenVectorsPath, "utf8"));
const hv = goldenVectors?.trusted_bff_hmac;
if (!hv) {
  throw new Error("contracts/golden-vectors.v1.json missing trusted_bff_hmac");
}
const expectedCanonical = `${hv.timestamp}.${hv.tenant}.${hv.actor}.${String(hv.method).toUpperCase()}.${hv.pathname}`;
if (expectedCanonical !== hv.canonical) {
  throw new Error(`Golden vector canonical mismatch: ${expectedCanonical} !== ${hv.canonical}`);
}
const computedSig =
  "sha256=" + crypto.createHmac("sha256", hv.secret).update(expectedCanonical, "utf8").digest("hex");
if (computedSig !== hv.expected_signature) {
  throw new Error(`Golden vector HMAC mismatch: ${computedSig} !== ${hv.expected_signature}`);
}
const sseEvents = (goldenVectors.sse_frames || []).map((f) => f.event);
const requiredSseEvents = ["run.started", "tool.call", "tool.result", "message.delta", "run.completed"];
if (JSON.stringify(sseEvents) !== JSON.stringify(requiredSseEvents)) {
  throw new Error(`Golden vector sse_frames mismatch: ${JSON.stringify(sseEvents)}`);
}
if (goldenVectors.sse_frames?.[2]?.data?.tool_name !== "scope_context_read") {
  throw new Error("Golden vector tool.result must include tool_name=scope_context_read");
}
if (
  goldenVectors.session_archive_patch?.payload?.archived !== true ||
  goldenVectors.session_archive_patch?.payload?.pinned !== true
) {
  throw new Error("Golden vector session_archive_patch must include { archived: true, pinned: true }");
}
const requiredClientToolVectors = [
  "client_tool_two_round_success",
  "client_tool_name_collision_400",
  "client_tool_principal_mismatch_403",
  "client_tool_wait_expired_409",
  "client_tool_duplicate_round_409",
  "client_tool_non_vision_graceful_strip",
  "client_tool_max_rounds_auto_converge",
  "client_tool_cancel_while_awaiting",
];
for (const key of requiredClientToolVectors) {
  if (!goldenVectors?.client_tool_vectors?.[key]) {
    throw new Error(`contracts/golden-vectors.v1.json missing client_tool_vectors.${key}`);
  }
}
const gvProposal =
  goldenVectors.client_tool_vectors.client_tool_two_round_success?.step_3_resume_round_2_and_complete?.sse_expected_frames?.find(
    (f) => f.event === "proposal.ready"
  )?.data;
if (gvProposal?.canApply !== false || gvProposal?.sandboxOnly !== true) {
  throw new Error("Golden vector client_tool_two_round_success proposal.ready must enforce canApply=false & sandboxOnly=true");
}
const requiredCollabVectors = [
  "session_reference_chat_request",
  "session_fork_exchange",
  "dual_track_approval_required",
  "dual_track_question_required",
  "dual_track_subagent_and_team",
];
for (const key of requiredCollabVectors) {
  if (!goldenVectors?.multi_session_collab_vectors?.[key]) {
    throw new Error(`contracts/golden-vectors.v1.json missing multi_session_collab_vectors.${key}`);
  }
}
const collabVectors = goldenVectors.multi_session_collab_vectors;
if (
  !Array.isArray(collabVectors.session_reference_chat_request?.request?.body?.referenced_session_ids) ||
  collabVectors.session_reference_chat_request.request.body.referenced_session_ids.length === 0 ||
  !collabVectors.session_reference_chat_request.sse_expected_frames?.some(
    (f) => f.event === "tool.result" && f.data?.tool_name === "session_reference_read"
  )
) {
  throw new Error("Golden vector session_reference_chat_request must include referenced_session_ids and session_reference_read frame");
}
if (!collabVectors.session_fork_exchange?.expected_response?.body?.forked_from) {
  throw new Error("Golden vector session_fork_exchange must include forked_from");
}
if (collabVectors.dual_track_approval_required?.sse_frame?.event !== "approval.required") {
  throw new Error("Golden vector dual_track_approval_required must include approval.required SSE frame");
}
if (collabVectors.dual_track_question_required?.sse_frame?.event !== "question.required") {
  throw new Error("Golden vector dual_track_question_required must include question.required SSE frame");
}
const subagentEvents = new Set(
  (collabVectors.dual_track_subagent_and_team?.sse_expected_frames || []).map((f) => f.event)
);
for (const evName of ["subagent.started", "team.task.updated", "subagent.finished"]) {
  if (!subagentEvents.has(evName)) {
    throw new Error(`Golden vector dual_track_subagent_and_team missing SSE frame ${evName}`);
  }
}
console.log(
  "\n>>> [contracts] Verified auth-qr-totp-v1.schema.json, harness-sse-v1.schema.json (17 error codes + Wave 103 $defs), and golden-vectors.v1.json (HMAC-SHA256, SSE frames, session_archive_patch, 8 client-tool vectors & 5 multi-session/dual-track vectors)"
);

// 10. Repository-wide secret leak scan
const SECRET_PATTERNS = [
  /glpat-[A-Za-z0-9_-]{18,}/,
  /ghp_[A-Za-z0-9]{24,}/,
  /\bsk-[A-Za-z0-9]{24,}\b/,
  /LTAI[A-Za-z0-9]{12,}/,
  /AKID[A-Za-z0-9]{20,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules", "dist", "__pycache__"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (entry.isFile() && /\.(md|ya?ml|json|ts|mts|js|mjs|cjs|go|py|toml|html|txt)$/i.test(entry.name)) {
      const text = fs.readFileSync(full, "utf8");
      for (const re of SECRET_PATTERNS) {
        if (re.test(text)) {
          // Ignore explicit regex pattern definitions inside verify-plugin or this script
          if (full.endsWith("verify-all.mjs") || full.endsWith(path.join("harness-plugin-kit", "src", "index.mjs"))) {
            continue;
          }
          throw new Error(`Potential secret detected in ${path.relative(ROOT, full)}`);
        }
      }
    }
  }
}

scanDir(ROOT);
console.log("\n[PASS] All fyrax-sdk verification gates and secret scans passed!");
