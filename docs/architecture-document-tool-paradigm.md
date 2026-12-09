# ADR-013：文档型工具应用「同工具双形态」、FileBox 空间协同与统一界面范式

- **状态**：定稿生效（Approved & Active — 配合 ADR-011、ADR-012 执行，v2.0）
- **日期**：2026-12-09
- **适用产品**：`FyraChron`（进度计划）、`FyraXSheet`（工程电子表格/计算书）、`FyraConvert`（模型转换）、`FyraSpan`（BIM 审阅），以及未来一切“以文档/工程文件为核心载体，同时支持离线自由编辑与工作区受控业务协同”的工具型应用
- **前置架构**：[ADR-011 统一登录与容器收敛](./architecture-convergence-charter.md)、[ADR-012 四维正交应用作用域与多端投放契约](./architecture-app-scope-and-surfaces.md)
- **公开契约与 SDK**：`contracts/document-paradigm-v1.schema.json`、`@fyraopen/fyrax-sdk/document`、`@fyraopen/theme-tokens`（`--fyra-tier-*` 令牌）

---

## 1. 背景与核心洞察

与纯租户级后台系统（CRM/OA/`FyraChat`）或强绑定项目数字孪生底座的系统（`CubeSite`）不同，工程行业存在一大类**文档型工具软件**（如 `FyraChron`、`FyraXSheet`、`FyraSpan`、`FyraConvert`）。

这类软件面临一个极易踩坑的架构矛盾：
1. **自由工具诉求**：工程师日常需要在本机直接打开/编辑 `.fcp`/`.mpp`/`.xlsx`/`.ifc`，或把模板、测算草稿存进**个人云盘（`FyraFileBox` 个人空间）**跨设备同步，甚至在工作区网盘里放一份非正式讨论稿；
2. **受控业务流程诉求**：一旦工程计划或造价/算量表进入**项目正式管理**——需要**基线审批流**（编制 → 审核 → 批复锁定）、**多标段进度填报与整改反馈**（行级/WBS 标段权限，而非整文件可改）、**里程碑预警闭环**，以及与 `CubeSite`（4D 构件）/`FyraData`（主数据）的双向绑定——它就**不再是一个普通网盘文件，而是一个受状态机和工作区业务权限保护的领域业务实体（Domain Aggregate）**！
   - 若将其退化为普通 `FyraFileBox` 文件，用户在网盘中一次误删、重命名或同名覆盖就会击穿审批态与 4D 构件引用；普通文件级读写权限也无法支撑“分包商仅填报本标段进度反馈、不可修改已批复基线”的真实工程需求。

因此，本 ADR 确立全生态统一范式：**「FileBox 工作区切片 1:1 绑定 + 同工具双形态主权分离 + 显式升格与成果投影归档 + 全端统一界面语义」**。

---

## 2. FileBox 空间拓扑与工作区绑定边界

先明确 `FyraFileBox` 与工作区的精确边界，避免“网盘”与“工作区”概念混淆：
- **`FyraFileBox` 产品入口**（ADR-012 `workspaceMode: "optional"`）是一个**多空间统一文件底座**，内部严格划分三个隔离域：
  1. **个人空间（Personal Space）**：绑定 `user_id`（依托 `personal-home`），零工作区依赖，用于个人模板、草稿与跨端同步；
  2. **租户公共空间（Tenant Shared Space，可选）**：绑定 `tenant_id`，用于企业标准模板、规范与公共图集；
  3. **工作区云空间（Workspace Drive）**：**与 `FyraBase` 的 `tenant_id + workspace_id` 严格 1:1 绑定**，继承工作区成员、角色权限、容量配额与审计策略。
- 在同一个 **`FyraBase` 工作区边界**下，**工作区 FileBox（文件面）** 与 **工作区业务应用域（如 `FyraChron` / `FyraXSheet` 业务面）** 是**平级协同关系**，而非上下级包含关系。

---

## 3. 核心范式：同工具双形态 × 四级归属态（Dual-Form Ownership Model）

所有文档型工具应用必须在架构与 UI 上明确区分 **两种主权形态（`ownership`）** 与 **四个归属层级（`tier`）**：

| 归属层级 (`tier`) | 主权形态 (`ownership`) | 载体与主权方 | 权限与生命周期 | 工作区业务流程（审批/反馈/4D） |
|---|---|---|---|---|
| **Tier 0 · 本机文件 (`local`)** | **`file_backed`（自由文档）** | 本机磁盘（`.fcp`/`.xlsx`）+ 浏览器隔离恢复缓存 | 免登录可本地编辑；完全归用户本机文件管理 | **无**（离线静态快照；导出自工作区时可携带只读 `lineage` 血缘） |
| **Tier 1 · 个人云盘 (`personal_cloud`)** | **`file_backed`（自由文档）** | **个人 `FyraFileBox` 空间** | 登录账号即可访问，零工作区依赖；可自由移动/重命名/分享/删除 | **无工作区写权限**（可只读引用个人模板与公开标准库） |
| **Tier 2A · 工作区自由文档 (`workspace_file`)** | **`file_backed`（自由文档）** | **工作区 `FyraFileBox` 普通目录** | 遵循工作区目录/文件权限；用于前期方案讨论稿、非受控参考表 | **无正式审批/回写**（不污染正式台账，可随时显式升格为 Tier 2B） |
| **Tier 2B · 工作区受控业务实体 (`workspace_governed`)** | **`domain_governed`（受控业务实体）** | **业务应用工作区库**（如 `FyraChron` 项目库 / `FyraXSheet` 受控表库，持 `ConsumerContext v3 (workspace)`） | **受领域状态机保护**（草稿 → 审批中锁定 → 已批复基线 → 变更审批）与**行级/WBS/标段细粒度权限**；禁止在网盘里绕过状态机直接删除或覆盖 | **完整启用**：① 审批与进度反馈闭环；② 消费 `WorkspaceDataBinding`；③ 发布 `WorkspaceFeedbackEvent`；④ 定版成果自动投影归档至工作区 FileBox |

```mermaid
flowchart TB
  WS["FyraBase 工作区边界 (tenant_id + workspace_id + 成员/角色/审计)"]

  subgraph Storage["工作区 FileBox (统一文件面)"]
    Free["Tier 2A: 普通工作区目录\n(前期测算 / 讨论稿 / 模板)"]
    Archive["受控交付归档目录\n(审批定版 PDF / 基线包 / 周报快照)"]
    Managed["应用受管对象区 (可选/隐藏)\n(大体积附件与不可变 Blob)"]
  end

  subgraph Domain["工作区业务应用域 (FyraChron / FyraXSheet)"]
    Entity["Tier 2B: 受控业务实体\n(计划/台账主数据 + 审批状态机 + 进度反馈 + 4D绑定)"]
  end

  Personal["Tier 0/1: 本机磁盘 / 个人 FileBox"]

  WS --- Storage
  WS --- Domain

  Personal -- "显式升格: 纳入工作区受控计划/台账" --> Entity
  Free -- "显式升格: 纳入工作区受控计划/台账" --> Entity
  Entity -- "审批通过 / 周报定版: 自动投影不可变归档件 (含反查链接)" --> Archive
  Entity -. "按需复用大对象存储 (禁止网盘直接删改)" .-> Managed
```

> **ADR-012 门户入口铁律**：
> 所有文档型工具在目录中统一声明 `workspaceMode: "optional"` 及 `documentModes: ["local", "personal_cloud", "workspace_governed"]`、`governanceModel: "dual_form"`。
> 门户**绝不因“当前工作区未开通该应用”而阻断入口**：若当前工作区已开通则透传 `?workspace=<id>` 直达受控工作区；否则平滑进入首页文件库/本机模式，用户随时可在应用内切换工作区或打开个人云盘。

---

## 4. 跨态流转、归档投影与安全治理五铁律

1. **显式升格，禁止静默上传（Explicit Promotion Only）**
   - `local` / `personal_cloud` / `workspace_file` → `workspace_governed` 必须由用户主动触发「纳入工作区受控计划 / 另存到工作区」，并明确告知目标工作区与权限边界，严禁静默把本机文件上传至企业空间。
2. **草稿自动保存 ≠ 正式业务发布（Draft Save ≠ Business Publish）**
   - 受控实体的日常编辑只写自身草稿修订版；只有显式执行「发起基线审批 / 发布进度周报 / 提交工程量反馈」并具备对应动作权限时，才触发正式业务回写与跨应用事件广播。
3. **定版成果自动投影归档至工作区 FileBox（Deliverable Archive Projection）**
   - 受控业务实体每次审批批复或周报定版后，应生成标准不可变交付包（如 `.fcp` 归档包 + 签审 PDF + Excel 排程表），自动写入工作区 FileBox 规范归档路径（如 `/进度管理/已批复基线/`），并在元信息中携带 `sourceDocumentRef` 与反查深链（点击直达 `FyraChron` 对应版本/审批单），让监理、业主在网盘中始终能获取权威档案而不触碰活数据。
4. **严格作用域隔离与恢复态保护（Strict Scope Guard）**
   - 切换账号或工作区时，未保存的脏文档必须进入隔离恢复态（`recovery`），严禁把 A 工作区修改串写进 B 工作区（由 `@fyraopen/fyrax-sdk/document` 的 `evaluateDocumentScopeTransition` 统一提供）。
5. **带血缘的离线副本与冲突合入（Lineage-Aware Export & Reconcile）**
   - 从 `workspace_governed` 导出到 `local` 或另存到 `personal_cloud` 时，附带只读 `DocumentLineageMeta`（`tenantId`, `workspaceId`, `documentId`, `baseRevision`, `exportedAt`）并将所有 `WorkspaceDataBinding` 冻结为静态只读快照（离线不报红）；重新回流时通过 `detectLineageReconcile` 检测基线漂移并提示差异比对或另存新修订，禁止静默覆盖同事修改。高密工作区可通过 DLP 策略限制外发并强制审计。

---

## 5. 工作区双向数据联动契约（`document-paradigm-v1.schema.json`）

所有结构化载荷均由公开 Schema `contracts/document-paradigm-v1.schema.json` 约束：

- **输入契约 `WorkspaceDataBinding`**：轻量引用 + 缓存快照（`bim_elements` / `wbs_nodes` / `org_members` / `mdm_entities` / `field_inspections`），严格绑定 `workspaceId`，文档移出工作区后自动冻结为静态快照（`frozenWhenDetached: true`）。
- **输出契约 `WorkspaceFeedbackEvent`**：
  - `FyraChron`：`schedule.baseline.published`、`schedule.progress.reported`、`schedule.milestone.warning`（驱动 `CubeSite` 4D 施工模拟、`FyraChat` 审批/预警卡片、工作区驾驶舱）；
  - `FyraXSheet`：`sheet.table.published`、`sheet.boq.approved`（驱动工程量/造价台账与 `FyraData` 主数据更新）。
- **归档投影契约 `DeliverableArchiveProjection`**：声明目标工作区、归档目录、不可变产物清单、发布修订号与反查深链。

---

## 6. 统一界面与交互范式（Unified Document Tool UI Standard）

为了让用户在 `FyraChron`、`FyraXSheet`、`FyraSpan`、`FyraX-Web` 之间零学习成本切换，所有文档型工具**必须遵循统一的视觉与交互语法**：

### 6.1 统一文档归属与形态徽章（Document Origin & Governance Pill）
顶栏文档标题旁（以及 `FyraX-Web` 嵌入宿主顶栏）必须持续展示当前活动文档的归属胶囊，色彩严格复用 `@fyraopen/theme-tokens` 的 `--fyra-tier-*` 令牌：

| `tier` / 状态 | 标准中文徽章文案 | 语义色令牌 (`--fyra-tier-*`) | 悬停/详情提示语义 |
|---|---|---|---|
| `local` (`file_backed`) | **本机 · 自由文件** | 石板灰 (`--fyra-tier-local-*`) | 仅保存在本机，未关联工作区；可随时显式纳入工作区受控管理 |
| `personal_cloud` (`file_backed`) | **个人云盘 · FileBox** | 蓝紫色 (`--fyra-tier-personal-*`) | 存放在个人网盘，跨设备同步，零工作区依赖 |
| `workspace_file` (`file_backed`) | **工作区 · 普通文档** | 天青色 (`--fyra-tier-ws-file-*`) | 位于工作区 FileBox 普通目录，尚未纳入受控审批/反馈流程 |
| `workspace_governed` (`domain_governed`) | **工作区 · 受控计划 / 受控台账** | 翡翠青 (`--fyra-tier-ws-governed-*`) | 受工作区权限、修订历史与业务流程保护；定版成果归档至工作区 FileBox |
| 审批中 / 只读 / 冲突 (`in_review` / `read_only` / `conflict`) | **工作区 · 只读审阅** / **审批锁定中** / **版本冲突** | 靛蓝 / 琥珀 / 警示红 (`--fyra-tier-review-*` / `--fyra-tier-warn-*`) | 清晰说明锁定原因或冲突处理入口 |

### 6.2 统一文件库信息架构与 FileBox 协同入口
- **四区清晰分区**：`工作区受控工程`（主业务态）｜`个人云盘 / FileBox`（自由云文档与归档跳转）｜`本机文件`（离线读写）｜`模板与内置案例`。
- **一键直达 FileBox**：在工具顶栏菜单与升格对话框中提供「打开工作区 FileBox 归档 / 个人网盘」快捷入口（独立态新标签打开 `https://filebox.bimcc.com/?workspace=<id>`；嵌入 `FyraX-Web` 时优先走 `fyra:mfe:action` `navigate` 站内切换）。

### 6.3 统一 `fyra.mfe.v1` 宿主同步事件
- 嵌入态下，文档型工具在切换文件、升格至工作区或修订号更新时，通过 `fyra.mfe.v1` 向可信宿主发送 `fyra:mfe:event`（`event: "document.origin.changed"`），宿主工作台顶栏即可统一呈现一致的归属胶囊与快捷操作，彻底消除不同工具外观割裂。

---

## 7. 分阶段落地路线图

| 阶段 | 范围 | 状态 |
|---|---|---|
| **P0（已完成）** | `FyraChron` 统一登录与 `fyra.mfe.v1` 收口、`optional` 作用域、门户注册与官方品牌标识全端上线 | ✅ 已上线 |
| **P1（本次执行）** | ADR-013 v2 定稿；`fyrax-sdk` 落地 `document-paradigm-v1.schema.json`、`@fyraopen/fyrax-sdk/document` 工具库与 `--fyra-tier-*` 令牌；`FyraChron` 落地归属形态胶囊、显式升格语义、FileBox 协同直达与 `document.origin.changed` 事件；`FyraX-Web` 落地文档型工具能力展示与嵌入宿主归属胶囊条 | 🚀 推进中 |
| **P2（后续随 `FyraXSheet` 同步）** | 打通 `FyraFileBox` 个人空间直读直写 API、工作区定版成果自动投递至工作区 FileBox 归档目录，以及 `FyraChron ↔ CubeSite (4D)` / `FyraChat` 审批卡片与 `FyraXSheet ↔ FyraData` 双向联动 | 📋 规划就绪 |
