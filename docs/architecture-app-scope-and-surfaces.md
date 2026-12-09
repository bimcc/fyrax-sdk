# ADR-012: Four-Layer Orthogonal Application Access, Workspace Scope & Client Surface Delivery Architecture

- **Status**: Adopted (Active)
- **Date**: 2026-12-09
- **Supersedes / Extends**: Extends [ADR-005](./ADR-005-orthogonal-tenant-org-workspace-team-architecture.md) and [ADR-011](./ADR-011-unified-identity-container-shell-convergence.md)
- **Applies To**: `FyraBase`, `FyraX-SDK`, `FyraX-Web`, `FyraX-Desktop`, `FyraX-Mobile`, `FyraVMS`, `FyraXCode Studio`, `CubeSite`, and all external / third-party integrated systems.

---

## 1. Background & Problem Statement

During live multi-surface rollout (Web, Desktop, Mobile) across `FyraVMS`, `FyraXCode Studio`, `CubeSite`, `FyraConvert`, `FyraChat`, `FyraFileBox`, and third-party systems (e.g. CRM/ERP/OA), two systemic architectural conflicts surfaced:

1. **Workspace Conflation (工作区被误用为所有应用的门禁总闸)**:
   - Previously, when a tenant enabled workspaces, portals and subsystems forced **every** app to be enabled inside the *currently selected workspace* (`fyraxbase_workspace_apps`) before entry.
   - This broke three critical real-world patterns:
     - **Workspace-less tenant apps (`not_required`)**: CRM, HR, OA, ERP, `FyraChat` have no workspace concept at all and must never require selecting or joining a workspace.
     - **Tenant-capable / autonomously-scoped apps (`optional`)**: Backend/service management systems such as **`FyraVMS`** (video monitoring, media nodes, storage pools) serve both tenant-wide operators (who hold full tenant permissions across all workspaces/orgs) and project-scoped members. Forcing a portal workspace gate blocked tenant operators with `当前工作区尚未开通 FyraVMS`, instead of allowing direct tenant-level entry and autonomous in-app workspace/org switching.
     - **Strictly project-isolated apps (`required`)**: Even for project-scoped apps (`CubeSite`, `FyraChron`), if the current workspace lacks the app while the user has other authorized workspaces, the portal should guide a 1-click workspace switch instead of showing a dead-end disabled card.

2. **Missing Client Surface & Mobile Delivery Axis (RBAC 权限与端侧投放混为一谈)**:
   - Having Web/Desktop RBAC permission to use an application does **not** mean it is suitable for Mobile (e.g., heavy desktop IDEs, CAD/BIM model converters, complex Gantt planners).
   - Conversely, when an application provides a **native mobile implementation** (`FyraChat`, `FyraFileBox`, `Guava AR`) or a **dedicated Mobile H5 entry** (`https://.../m/`), Mobile must automatically launch in that dedicated mobile mode.
   - When an application has no dedicated mobile UI, the **App / Tenant Administrator** must be able to explicitly control whether to expose it on Mobile (opt-in / opt-out) and optionally specify a dedicated Mobile H5 URL — without touching RBAC permissions or shipping an app store release.

---

## 2. Core Decision: Four Orthogonal Axes

`FyraBase` and all three client shells (`FyraX-Web`, `FyraX-Desktop`, `FyraX-Mobile`) MUST evaluate application access and visibility along **four strictly orthogonal axes**:

| Axis | Single Responsibility | Authority Source |
| :--- | :--- | :--- |
| **Axis 1: Tenant Entitlement (租户准入层)** | Has Tenant `T` enabled / purchased App `A`? | `FyraBase` tenant capabilities, OAuth2 client enablement, commercial subscriptions / seats. **Always evaluated at Tenant scope — never gated by workspaces.** |
| **Axis 2: Workspace Scope (`workspaceMode`, 应用作用域层)** | Does App `A` require a Workspace context before launch? | Declared by App Manifest / Portal Catalog (`not_required` \| `optional` \| `required`), optionally refined per tenant. |
| **Axis 3: Identity & RBAC Scope (细粒度权限层)** | What actions & data scopes can User `U` access inside App `A`? | `FyraBase` Tenant Roles, Org Unit grants, Workspace Participant Roles, Wave 4 Permission Manifest v1 (`scope: tenant \| workspace \| tenant-or-workspace`), or autonomous third-party RBAC via OIDC/SCIM. |
| **Axis 4: Client Surface Delivery (`surfaces`, 端侧适配与投放层)** | Should App `A` appear on `web` / `desktop` / `mobile`, and which launch mode/URL should it use? | App Catalog `surfaces` defaults + Tenant/App-layer override (`fyraxbase_tenant_app_surface_policies`). **Strictly orthogonal to RBAC.** |

---

## 3. Axis 2 Contract: `workspaceMode` Semantics

Every application in `FyraBase` declares one canonical `workspaceMode`:

### 3.1 `not_required` — Pure Tenant / Workspace-less Application
- **Examples**: CRM, HR, OA, ERP, `FyraChat`, enterprise directory tools.
- **Portal Launch Rule**:
  - Accessible whenever Tenant Entitlement is active AND the user satisfies tenant-level entry permission (or the external app manages its own RBAC).
  - **NEVER** blocked by `no_workspace` or `fyraxbase_workspace_apps`.
  - Portal does **not** force `?workspace=` onto the launch URL.
- **Subsystem Behavior**: Operates purely at Tenant / Organization scope.

### 3.2 `optional` — Tenant-Accessible + Optional Workspace / Org Context
- **Examples**: **`FyraVMS`**, `FyraFileBox`, `FyraXCode Studio`, `FyraConvert`, **`FyraChron`**, **`FyraXSheet`**（文档型工具详见 [ADR-013](./architecture-document-tool-paradigm.md)：支持本机 / 个人云盘 / 工作区云空间三态归属，工作区为可选协同上下文，严禁因未选工作区阻断打开）.
- **Portal Launch Rule**:
  - Accessible when Tenant Entitlement is active AND **any** of the following holds:
    1. User holds **tenant-level** entry/admin permission for the app (`accessScope = "tenant"`), OR
    2. App is enabled in the currently selected workspace with user access (`accessScope = "workspace"`), OR
    3. App is enabled in at least one other workspace accessible to the user (`accessScope = "workspace"`), OR
    4. App supports local/personal document tool mode (ADR-013, e.g., `FyraChron` / `FyraXSheet`).
  - Portal MAY pass `?workspace=<id>` as an **advisory default context** if the current workspace supports the app; if not, portal still launches the app cleanly without a dead-end workspace wall.
- **Subsystem Behavior (Canonical Reference: `FyraVMS` & `FyraChron`)**:
  - Must NEVER hard-block entry with a full-screen "current workspace not enabled" wall if the user holds tenant-level access, another authorized workspace, or local/personal document mode.
  - Exposes an autonomous in-app scope selector (`全租户 / 全局管理` or `本机 / 个人云盘 / 已授权工作区`) so users can switch cleanly inside the app.

### 3.3 `required` — Strictly Project / Workspace-Isolated Application
- **Examples**: `CubeSite` (project 3D digital twin & site GIS).
- **Portal Launch Rule**:
  - Requires a workspace with the app enabled (`fyraxbase_workspace_apps`).
  - If the currently selected workspace has NOT enabled the app, **but the user has ≥ 1 other authorized workspace with the app enabled**, the portal MUST surface a 1-click **"切换工作区进入"** action listing `availableWorkspaces` rather than a dead-end disabled button.

---

## 4. Axis 4 Contract: Multi-Surface & Mobile Delivery Policy (`surfaces`)

### 4.1 Canonical JSON Contract (Additive on `PortalCatalogApp`, `RuntimeManifest`, `OAuth2Client`)

```json
{
  "workspaceMode": "optional",
  "surfaces": {
    "web": {
      "enabled": true
    },
    "desktop": {
      "enabled": true,
      "launchUrl": "https://...",
      "protocolUrl": "fyraconvert://open",
      "downloadUrl": "https://..."
    },
    "mobile": {
      "mode": "native | dedicated_h5 | responsive_web | desktop_only",
      "enabled": true,
      "launchUrl": "https://.../m/"
    }
  }
}
```

### 4.2 Mobile Mode Definitions & Deterministic Resolution Formula

| `surfaces.mobile.mode` | Meaning | Default Mobile Visibility (`enabled == null`) | Mobile Launch Behavior |
| :--- | :--- | :---: | :--- |
| **`native`** | First-class native Flutter module in `FyraX-Mobile` (`fyrafilebox`, `fyrachat`, `guava-ar`) | **`true`** | Opens built-in native tab |
| **`dedicated_h5`** | App ships a dedicated mobile H5 interface (`mobile.launchUrl`) | **`true`** | Opens `effectiveMobileLaunchUrl` in `UniversalWebViewPage` with `surface=mobile`, `mobileMode=dedicated_h5` |
| **`responsive_web`** | Web app adapts cleanly to mobile viewports (e.g. `FyraVMS`, mobile-friendly forms/CRM) | **`true`** | Opens `effectiveMobileLaunchUrl` in `UniversalWebViewPage` with `surface=mobile`, `mobileMode=responsive_web` |
| **`desktop_only`** | Desktop-heavy IDE / CAD / Gantt tool without dedicated mobile UI (e.g. `FyraXCode Studio`, `FyraConvert`, `FyraChron`) | **`false`** (hidden on mobile even with Web permission) | Hidden by default; if Tenant/App Admin explicitly toggles `mobileEnabled = true`, opens in `UniversalWebViewPage` with `surface=mobile`, `mobileMode=desktop_only` |

**Deterministic Resolution Order (Server & Client Parity)**:

```text
effectiveMobileMode =
    app.surfaces.mobile.mode || (isNativeTabApp ? "native" : "responsive_web")

effectiveMobileEnabled =
    tenantPolicy.mobileEnabled
    ?? app.surfaces.mobile.enabled
    ?? (effectiveMobileMode !== "desktop_only")

effectiveMobileLaunchUrl =
    tenantPolicy.mobileLaunchUrl
    || app.surfaces.mobile.launchUrl
    || app.launchUrl
```

- **Priority Rule**: Tenant / App-layer setting (`fyraxbase_tenant_app_surface_policies`) ALWAYS overrides Platform Catalog defaults, allowing each enterprise or app owner to opt-in a `desktop_only` app on Mobile, opt-out a `responsive_web` app from Mobile, or point Mobile to a custom H5 URL.
- **Host Context Propagation**: Whenever `FyraX-Mobile` opens a Web/H5 app in `UniversalWebViewPage`, it propagates `surface: "mobile"` and `mobileMode` inside the unified `fyra.mfe.v1` context frame so guest apps immediately activate mobile layout/navigation mode.

---

## 5. Canonical API Surface (`FyraBase`)

1. **Tenant / App-Layer Surface & Scope Policy API** (new, additive, RBAC + Audit protected):
   - `GET /api/v1/tenant/app-surface-policies` — returns all per-app surface & scope overrides for the current tenant (readable by any authenticated tenant member so `FyraX-Web` / `FyraX-Mobile` can compute effective visibility).
   - `PUT /api/v1/tenant/app-surface-policies/{appKey}` — upserts `mobileEnabled` (`*bool`), `mobileLaunchUrl`, `webEnabled` (`*bool`), `desktopEnabled` (`*bool`), and optional `workspaceModeOverride` (`"" | "not_required" | "optional" | "required"`). Authorized for tenant admins (`fyraxbase.admin.*` / `settings.write` / `apps.write`) and delegated app admins for `{appKey}`.
   - `DELETE /api/v1/tenant/app-surface-policies/{appKey}` — resets the app back to platform catalog defaults.
2. **Dynamic Platform Portal Catalog** (`/api/v1/public/portal-catalog` & `/api/v1/platform/system-config`):
   - `PortalCatalogApp` carries additive `workspaceMode` and `surfaces` fields, validated against XSS/secret/open-redirect rules.
3. **Backward Compatibility**:
   - Existing `GET /api/v1/apps/current` and strict `GET /api/v1/apps/current?projection=launch&workspace=<id>` retain full backward compatibility while `GET /api/v1/apps/current?projection=launch` consumers evolve cleanly toward the four-layer ADR-012 evaluation model.

---

## 6. Default Ecosystem Configuration Matrix

| App Key | Default `workspaceMode` | Default `surfaces.mobile.mode` | Default Mobile Visible | Notes |
| :--- | :--- | :--- | :---: | :--- |
| `fyrachat` | `not_required` | `native` | Yes (Native Tab) | Tenant-wide messaging & AI assistant |
| `fyrafilebox` | `optional` | `native` | Yes (Native Tab) | Personal/Tenant + Workspace spaces |
| `fyravms` | `optional` | `responsive_web` | Yes | Tenant operators enter directly; in-app workspace/all-tenant switcher |
| `fyraxcubesite` | `required` | `responsive_web` | Yes | Project 3D digital twin; 1-click workspace switch in portal |
| `fyraxcode-studio` | `optional` | `desktop_only` | **No** (Admin opt-in) | Desktop visual IDE; Tenant/App Admin can toggle Mobile on or set H5 URL |
| `fyraconvert` | `optional` | `desktop_only` | **No** (Admin opt-in) | Desktop CAD/BIM converter; Admin can opt-in on Mobile |
| `fyrachron` | `required` | `desktop_only` | **No** (Admin opt-in) | Desktop Gantt scheduler; Admin can opt-in on Mobile |
| External CRM / OA / ERP | `not_required` | `responsive_web` or `dedicated_h5` | Configurable | Declared at onboarding wizard or Tenant App Settings |
