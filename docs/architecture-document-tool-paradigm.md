# ADR-013：文档型工具应用三态归属、个人/工作区云空间与双向业务数据联动范式

- **状态**：提案定稿（Proposed / Active Reference — 配合 ADR-011、ADR-012 执行）
- **日期**：2026-12-09
- **适用产品**：`FyraChron`（进度计划）、`FyraXSheet`（工程电子表格/计算书）、`FyraConvert`（模型转换）、`FyraSpan`（BIM 审阅），以及未来一切“以文档/工程文件为核心载体，同时支持离线独立使用与工作区协同”的工具型应用
- **前置架构**：[ADR-011 统一登录与容器收敛](./architecture-convergence-charter.md)、[ADR-012 四维正交应用作用域与多端投放契约](./architecture-app-scope-and-surfaces.md)

---

## 1. 背景与核心问题

与纯租户级后台系统（CRM/OA/`FyraChat`）、或强绑定项目数字孪生底座的系统（`CubeSite`）不同，工程行业存在一大类**文档型工具软件**（如 `FyraChron`、`FyraXSheet`、`FyraSpan`、`FyraConvert`）。这类产品同时具备三种真实业务诉求：

1. **个人工具属性**：工程师常常先在自己电脑上打开/编辑本地文件（`.fcp`/`.mpp`/`.xlsx`/`.ifc`），或者把常用模板与草稿保存在**个人云盘**里跨设备使用，此时与任何企业项目工作区无关；
2. **项目协同归属属性**：正式工程进度计划、造价/工程量计算表必须归属到具体的**企业项目工作区**，受工作区角色权限（只读/编辑/审批）、审计留痕、留存与防泄密策略治理；
3. **双向数据耦合属性（最容易被忽视）**：当文档归属到工作区时，它不再只是一个静态二进制文件——
   - **输入侧（工作区数据供给）**：文档需要消费工作区的实时主数据（如 `CubeSite` 的 BIM 构件/WBS 清单、`FyraData` 主数据、工作区成员与标段组织、现场 AR/巡检实测数据）；
   - **输出侧（工作区业务回写与进度反馈）**：文档中的结构化业务结果（如 `FyraChron` 的关键路径、里程碑预警、实际进度百分比；`FyraXSheet` 的工程量汇总表、审批定版结果）需要反向发布/回写到工作区，驱动 4D 进度模拟、管理驾驶舱或 `FyraChat` 审批卡片。

若缺乏统一范式，每个文档型工具都会重复造一套网盘、权限和同步机制，并导致“文档到底归个人还是归工作区、离线改了怎么回流、门户要不要按工作区拦截”等长期混乱。

---

## 2. 核心范式：三态文档归属模型（Document Ownership Tiers）

所有文档型工具应用必须在架构上明确区分 **文档的三种归属态（Tier）**，并在界面顶栏/文件标签中向用户清晰可见（如徽章：`本机` / `个人云盘` / `工作区 · 黄桷坪大桥`）：

| 归属态 (`documentTier`) | 存储载体 | 身份与授权要求 | 典型场景 | 工作区数据供给 & 业务回写 |
|---|---|---|---|---|
| **Tier 0 · 本机文件 (`local`)** | 用户本地磁盘（File System Access / 上传下载）+ 浏览器隔离恢复缓存 | 免登录即可查看/基础本地编辑；高级功能按登录后的个人席位授权 | 临时打开外部 `.mpp`/`.xlsx`、离线出差、敏感文件不出内网 | **无**（纯离线快照；若从工作区导出，可携带只读血缘元数据） |
| **Tier 1 · 个人云空间 (`personal_cloud`)** | **个人 FyraFileBox 网盘**（依托 FyraBase 个人空间 `personal-home`） | 仅需登录 FyraBase 账号，**零工作区依赖**；受个人容量/席位权益约束 | 个人模板库、跨电脑/手机同步草稿、个人独立工程师订阅使用 | **无项目工作区写权限**（可只读引用公开标准库/个人素材） |
| **Tier 2 · 工作区云空间 (`workspace_cloud`)** | **工作区共享存储面**（优先收敛至工作区 `FyraFileBox` 空间，或经 FyraBase 治理的应用项目库） | 必须持有针对该工作区的有效 `ConsumerContext v3`（`context_scope: "workspace"`）与动作权限（`read`/`create`/`write`） | 正式项目进度计划、多专业协同算量、标段审批与归档 | **完整启用**：① 消费工作区主数据/构件/成员；② 发布快照、进度反馈与预警事件至工作区 |

> **关键设计原则（ADR-012 门户入口判定）**：
> 文档型工具在 `FyraBase` / `FyraX-Web` 目录中**统一声明 `workspaceMode: "optional"`**（并附加 `documentModes: ["local", "personal_cloud", "workspace_cloud"]`）。
> - 门户**永远不因“当前选中工作区未开通该工具”而把用户挡在门外**；
> - 若当前工作区已开通该工具，门户透传 `?workspace=<ws.id>`，工具启动后自动直达该工作区（Tier 2）；
> - 若当前工作区未开通或用户无工作区，门户不透传无关 `workspace`，工具平滑进入「首页文件库 / 个人云盘 / 本机模式」，用户随时可在工具内部切换到任意已开通的工作区。

---

## 3. 存储面与业务面解耦（Storage Plane vs. Domain Plane）

为了避免 `FyraChron`、`FyraXSheet`、`FyraSpan`、`FyraConvert` 每个应用都自己重复建设文件目录、分片上传、外链分享、回收站与版本历史，确立 **双平面收敛架构**：

```mermaid
flowchart LR
  subgraph Tool["文档型工具内核 (FyraChron / FyraXSheet / FyraSpan)"]
    UI["编辑与可视化内核 (甘特/网络图/电子表格/3D)"]
    Codec["格式编解码与校验 (.fcp / .fxs / .mpp / .xlsx)"]
    Bridge["Workspace Binding & Feedback Adapter"]
  end

  subgraph Storage["统一文档存储面 (FyraFileBox + Local)"]
    Local["Tier 0: 本机文件系统"]
    Personal["Tier 1: 个人网盘 (Personal Space FileBox)"]
    WsDrive["Tier 2: 工作区网盘 / 项目文档库 (Workspace Scoped)"]
  end

  subgraph Domain["工作区业务数据底座 (Workspace Context v3)"]
    Master["工作区主数据供给 (WBS / BIM构件 / MDM / 成员)"]
    Feedback["工作区反馈总线 (进度发布 / 里程碑预警 / 审批卡片 / 4D联动)"]
  end

  UI --> Codec
  Codec <--> Local
  Codec <--> Personal
  Codec <--> WsDrive
  UI <--> Bridge
  Bridge <-- "只读绑定/刷新 (WorkspaceBindingRef)" --> Master
  Bridge -- "显式发布/回写 (Publish Snapshot / Progress Event)" --> Feedback
```

### 3.1 为什么“文档归属”和“业务回写”必须拆成两件事？
这是工程软件最容易踩坑的地方：
- **编辑态草稿保存（Auto-Save / Draft Save）≠ 正式业务回写（Business Publish / Feedback）**！
  - 用户在 `FyraChron` 里试算调整某条关键路径、或在 `FyraXSheet` 里修改一个公式系数时，只应写入文档本身的草稿修订版（Draft Revision），**绝不能每敲一个字就污染整个工作区的 4D 模型或领导驾驶舱**。
  - 只有当用户执行**显式动作**（如「发布进度基线」「提交周报反馈」「同步工程量到工作区」）且具备对应工作区写权限（如 `fyrachron.progress.publish`）时，工具才通过结构化投影接口将不可变快照 + 变更摘要回写到工作区！

---

## 4. 文档跨态流转与血缘治理（Promotion & Reconciliation）

文档在 `local` / `personal_cloud` / `workspace_cloud` 三个层级之间流转，必须遵循 **四条安全铁律**：

1. **显式升格，禁止静默上传（Explicit Promotion Only）**
   - `local` → `personal_cloud` / `workspace_cloud` 必须由用户主动触发「另存到个人云盘 / 归档至项目工作区」，并经过目标空间容量与写权限校验；绝不允许静默把用户本机文件传上企业服务器。
2. **归属清晰，不可跨租户/跨工作区隐式串用（Strict Scope Guard）**
   - 切换工作区或账号时，已打开的脏文档进入受保护的本地恢复态（`recovery`），绝不允许把 A 工作区的未保存修改静默写进 B 工作区（`FyraChron` 的 `documentScopeGuard` 已是优秀样板，应提炼为 `@fyraopen/fyrax-sdk` 标准模式供 `FyraXSheet` 复用）。
3. **带血缘的离线副本与安全回流（Lineage-Aware Export & Reconcile）**
   - 从 `workspace_cloud` 导出到 `local`（或另存副本到 `personal_cloud`）时，文件头可携带可选只读血缘元数据：
     ```json
     {
       "lineage": {
         "sourceTier": "workspace_cloud",
         "tenantId": "...",
         "workspaceId": "...",
         "documentId": "...",
         "baseRevision": 14,
         "exportedAt": "2026-12-09T07:40:00Z"
       }
     }
     ```
   - 当工程师出差离线改完本地文件、重新联网导入回原工作区时，工具识别 `lineage` 后自动提示「检测到原工作区已有更新（r14 → r16），是否进行差异比对并合入？」，避免盲目覆盖同事修改。
4. **外发与导出受工作区策略管控（Workspace DLP Boundary）**
   - 工作区管理员可通过策略控制高密项目是否允许下载本地副本（Tier 2 → Tier 0）或转存个人网盘（Tier 2 → Tier 1），默认记录审计日志。

---

## 5. 工作区双向数据联动契约（供 FyraChron / FyraXSheet 共用）

当文档运行在 Tier 2（`workspace_cloud`）时，工具通过两类标准契约与工作区互动，避免与某个具体子系统硬编码耦合：

### 5.1 输入契约：工作区数据供给（`WorkspaceDataBinding`）
- 文档内部不直接持久化复制整个工作区数据库，而是保存**轻量引用 + 缓存快照**：
  - `bindingType`: `"bim_elements" | "wbs_nodes" | "org_members" | "mdm_entities" | "field_inspections"`
  - `workspaceId`: 严格匹配当前文档所属工作区（跨区自动失效并降级为只读缓存显示）
  - `sourceAppKey`: 如 `"fyraxcubesite"` / `"fyradata"` / `"guava-ar"`
  - `syncRevision`: 上次拉取版本号，用户点击「刷新工作区数据」时增量比对更新。
- 若文档被移出工作区（如另存为本地或个人云盘），所有 `WorkspaceDataBinding` 自动**冻结为静态只读快照**，确保离线依然可完整打开浏览与计算，不报红错！

### 5.2 输出契约：工作区进度/业务反馈（`WorkspaceFeedbackEvent`）
- 工具完成计算/审核后，显式向工作区总线发布结构化回写载荷：
  - `FyraChron` → 工作区：`schedule.baseline.published`、`schedule.progress.reported`、`schedule.milestone.warning`（驱动 `CubeSite` 4D 施工模拟、`FyraChat` 群消息预警卡片、项目看板）；
  - `FyraXSheet` → 工作区：`sheet.table.published`、`sheet.boq.approved`（驱动成本/工程量台账与 `FyraData` 主数据更新）。
- 消费方（如工作区看板、`CubeSite`）只依赖不可变的发布快照 ID 与标准事件 Schema，不反向耦合工具内部编辑态格式。

---

## 6. 落地路线图（分阶段演进，不破坏现有稳定实现）

| 阶段 | 目标 | 落地点 |
|---|---|---|
| **P0（本次立即执行）** | 消除门户与登录割裂，确立 `optional` 入口范式 | `FyraChron` 收敛至 `https://fyrax.bimcc.com/login` & `/apps`、支持 `?workspace=` 自动直达、`fyra.mfe.v1` 桥接、加入 `portal-apps.json`（`workspaceMode: "optional"`、`desktop_only` 默认移动端策略、`personalPurchaseAppKey: "fyrachron"`） |
| **P1（下一步与 `FyraXSheet` 同步设计）** | 打通 Tier 1 个人网盘存储面 | `FyraChron` 与 `FyraXSheet` 统一通过 `FyraFileBox` 个人空间 API 存取个人云端工程文件（零自建个人存储） |
| **P2（跨应用联动）** | 落地 `WorkspaceDataBinding` & `WorkspaceFeedbackEvent` | 定义标准 JSON Schema（放入 `fyrax-sdk/contracts/`），率先打通 `FyraChron ↔ CubeSite (4D)`、`FyraChron ↔ FyraChat (里程碑预警卡片)` 与 `FyraXSheet ↔ FyraData` |
