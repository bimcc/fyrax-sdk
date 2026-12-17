# Fyra 生态产品总体架构与全栈集成权威指南

> **文档定位**：本指南基于 `FyraBase`、`FyraX`（Web / Desktop / Desktop-Lite / Mobile）、`FyraHarness`（`dsh-v0.3.0-rc.2`）与 `FyraX SDK`（`@fyraopen/*`）当前主线架构编写，系统阐明产品定位、架构关系、应用接入模式、全端 SDK 选型及 `FyraHarness` 双形态集成方案。
>
> **双角色阅读指引**：
> - **产品、解决方案与业务负责人**：重点阅读每章开篇的「通俗理解」、架构全景图、集成深度阶梯表与商业场景选型矩阵，10 分钟建立全盘认知。
> - **前后端、桌面端、移动端与 AI 集成开发人员**：重点阅读协议契约、SDK 制品目录、最小可运行接入范式、`FyraHarness` 三适配器与双轨机制，以及文末合规自检清单。

## 目录

- [1. 总体架构全景：FyraBase、FyraX 与 FyraHarness 的关系、定位与组成](#1-总体架构全景fyrabasefyrax-与-fyraharness-的关系定位与组成)
  - [1.1 一句话通俗理解：一座 AI 智慧园区](#11-一句话通俗理解一座-ai-智慧园区)
  - [1.2 总体架构全景图](#12-总体架构全景图)
  - [1.3 核心产品矩阵、职责边界与组成](#13-核心产品矩阵职责边界与组成)
  - [1.4 常见认知误区澄清](#14-常见认知误区澄清)
- [2. FyraBase 架构、与 FyraX 的协同关系及应用接入全解](#2-fyrabase-架构与-fyrax-的协同关系及应用接入全解)
  - [2.1 FyraBase 内部架构：三大内核 × 四层主体 × 四级资源供给](#21-fyrabase-内部架构三大内核--四层主体--四级资源供给)
  - [2.2 FyraBase 与 FyraX 的四条协同脉络](#22-fyrabase-与-fyrax-的四条协同脉络)
  - [2.3 三正交面应用治理与离线私有化架构](#23-三正交面应用治理与离线私有化架构)
  - [2.4 应用接入 FyraBase 的方式详解（Manifest、OIDC、混合与一键纳管）](#24-应用接入-fyrabase-的方式详解manifestoidc混合与一键纳管)
  - [2.5 能接入到什么程度：五级集成深度阶梯（D0–D4）](#25-能接入到什么程度五级集成深度阶梯d0d4)
  - [2.6 不同接入方式的对比与典型场景选型](#26-不同接入方式的对比与典型场景选型)
  - [2.7 唯一登录底座双态认证时序图](#27-唯一登录底座双态认证时序图)
- [3. FyraX 全端 SDK 与组件生态：开发集成指南与方案适应性](#3-fyrax-全端-sdk-与组件生态开发集成指南与方案适应性)
  - [3.1 三正交轴选型法与 L1 / L1.5 / L2 / L3 四档积木模型](#31-三正交轴选型法与-l1--l15--l2--l3-四档积木模型)
  - [3.2 全端 SDK 与组件全景图](#32-全端-sdk-与组件全景图)
  - [3.3 Web 端 SDK 与壳层组件](#33-web-端-sdk-与壳层组件)
  - [3.4 登录与认证 UI 组件（双套件强解耦与 ADR-017 无黑话治理）](#34-登录与认证-ui-组件双套件强解耦与-adr-017-无黑话治理)
  - [3.5 PC 桌面端集成：旗舰重壳（FyraX-Desktop / Harness）vs 轻量白标壳（FyraX-Desktop-Lite）](#35-pc-桌面端集成旗舰重壳fyrax-desktop--harnessvs-轻量白标壳fyrax-desktop-lite)
  - [3.6 移动端集成：三条路径与五大 Flutter 模块化 SDK](#36-移动端集成三条路径与五大-flutter-模块化-sdk)
  - [3.7 多语言后端 SDK、Connector Sidecar 与开发验收工具链](#37-多语言后端-sdkconnector-sidecar-与开发验收工具链)
  - [3.8 开发人员最小可运行接入范式](#38-开发人员最小可运行接入范式)
  - [3.9 不同业务应用的集成方案适应性矩阵](#39-不同业务应用的集成方案适应性矩阵)
- [4. FyraHarness 架构组成、核心能力、双形态对比与全套集成方案](#4-fyraharness-架构组成核心能力双形态对比与全套集成方案)
  - [4.1 FyraHarness 是什么：单一 DSH 内核 × 双部署形态](#41-fyraharness-是什么单一-dsh-内核--双部署形态)
  - [4.2 内部架构全景图（Local 客户端内核 vs Server Mode 双轨网关）](#42-内部架构全景图local-客户端内核-vs-server-mode-双轨网关)
  - [4.3 核心组件与能力全景](#43-核心组件与能力全景)
  - [4.4 Server Mode（服务端）与客户端模式（Local / FyraX-Desktop）的核心差异](#44-server-mode服务端与客户端模式local--fyrax-desktop的核心差异)
  - [4.5 外部业务系统接入 FyraHarness 的四大方案与选型决策树](#45-外部业务系统接入-fyraharness-的四大方案与选型决策树)
  - [4.6 脱离 FyraBase 独立集成实战（三适配器、HMAC 签名、Sidecar 与 MCP）](#46-脱离-fyrabase-独立集成实战三适配器hmac-签名sidecar-与-mcp)
  - [4.7 三种业务联动方式对比：MCP Server vs client_tools vs 桌面 Page Bridge](#47-三种业务联动方式对比mcp-server-vs-client_tools-vs-桌面-page-bridge)
  - [4.8 从独立模式平滑演进到完整 Fyra 套件](#48-从独立模式平滑演进到完整-fyra-套件)
  - [4.9 FyraHarness 典型落地场景](#49-fyraharness-典型落地场景)
- [5. 全生态安全红线、合规验收与参考索引](#5-全生态安全红线合规验收与参考索引)
  - [5.1 八条工程铁律](#51-八条工程铁律)
  - [5.2 一键合规自检清单（fyra-doctor）](#52-一键合规自检清单fyra-doctor)
  - [5.3 权威文档索引](#53-权威文档索引)

---

## 1. 总体架构全景：FyraBase、FyraX 与 FyraHarness 的关系、定位与组成

### 1.1 一句话通俗理解：一座 AI 智慧园区

如果把整个 **Fyra（飞椽云）** 企业级 AI 原生业务平台比作一座**现代化智慧写字楼园区**，那么三个核心模块与开放套件的分工一目了然：

- **`FyraBase`（企业控制面与治理大脑）** = **园区物业总控中心 + 统一门禁 + 水电算力总表 + 招商应用商店**。它不直接画业务页面，而是掌管整个园区的“唯一事实真相”：你是谁（身份认证）、属于哪家公司与哪个项目（多租户/组织/工作区）、能进哪扇门（RBAC 权限）、能用哪家大模型与云存储（混合资源供给与配额计费）、应用商店里上架与分发了哪些系统、每家企业的定制门户长什么样。
- **`FyraX`（三端统一 AI 工作台）** = **员工每天上班的统一办公空间**。它覆盖网页版 **`FyraX-Web`**、旗舰桌面版 **`FyraX-Desktop`**、轻量白标桌面壳 **`FyraX-Desktop-Lite`** 以及移动版 **`FyraX-Mobile`**。员工只需登录一次，就能在同一套一致的界面中直接使用 AI 助手、企业消息（`FyraChat`）、企业云盘（`FyraFileBox`）、文档协同（`FyraOffice`）、低代码工厂（`FyraXCode Studio`）以及各类自研/第三方业务系统，彻底告别多套密码和页面“套娃”。
- **`FyraHarness`（AI 智能体运行时引擎）** = **24 小时待命的智能体执行引擎**。它基于 `DeepSeek Harness`（`dsh-v0.3.0-rc.2`）构建，拥有**云端无头服务端（`Server Mode`）**与**本地桌面内核（`Local`）**两种运行形态——既为 `FyraX` 三端工作台提供对话、规划、多智能体协作、MCP 工具调用、文件与页面操作能力，也能**完全脱离 `FyraBase` 独立部署**，为客户已有的 ERP、OA、CRM 或工业软件装上企业级 AI 引擎。
- **`FyraX SDK`（`@fyraopen/*` 公开开源接入套件）** = **全生态标准化插头、分级 UI 积木与验收工具箱**。所有面向开发者的前端组件、登录套件、容器桥、桌面轻壳、多语言后端薄 SDK、语言无关 Sidecar 与诊断 CLI 统一通过公开仓库 `fyrax-sdk` 免授权获取。

### 1.2 总体架构全景图

```mermaid
flowchart TB
  subgraph Clients["终端交互层 · FyraX 三端统一工作台 & 独立业务前端"]
    WEB["FyraX-Web\n统一浏览器工作台 (https://fyrax.bimcc.com)\n门户广场 / 单品白标 / 壳层AI边栏"]
    DESK["FyraX-Desktop\n旗舰 PC 桌面端 (Electron)\nWebContentsView 隔离多应用宿主"]
    LITE["FyraX-Desktop-Lite\n轻量 PC 白标桌面壳\n@fyraopen/desktop-shell"]
    MOB["FyraX-Mobile\nFlutter 原生 + 受控 WebView\nAR / 离线资产库 / 语音副驾驶"]
    EXT["客户自有业务系统\nERP / OA / CRM / BI / 工业软件\n(可选接入 FyraBase 或独立接 AI)"]
  end

  subgraph Apps["业务应用生态层 · 原生套件 & 行业专业应用"]
    SUITE["一等原生协同与创作套件\nFyraChat (chat.bimcc.com) · FyraFileBox (filebox.bimcc.com)\nFyraOffice · FyraXCode Studio (studio.bimcc.com)"]
    DOMAIN["独立行业专业应用\nFyraSpan (BIM) · FyraConvert (3D转换)\nFyraVMS (视频) · CubeSite · FyraChron · FyraSLAM"]
  end

  subgraph Core["两大核心技术底座（职责解耦，可组合也可独立赋能）"]
    subgraph Base["FyraBase · 唯一企业控制面权威 (Go + PostgreSQL)"]
      IAM["IAM Core\n唯一登录页 · OIDC IdP · 30s Embed Ticket\nTenant / Org / Workspace / Teams · RBAC"]
      STORE["应用商店与三轴治理\nManifest / OIDC 纳管 · 动态目录\nPortal Manifest · 离线签名包"]
      GW["资源与统一 AI 网关\n四级混合供给 (平台/BYOC/工作区/BYOK)\nF2 长流推理 · 分账计量账本"]
    end

    subgraph Harness["FyraHarness · 统一 AI 智能体运行时 (dsh-v0.3.0-rc.2)"]
      LOCAL["FyraHarness Local (桌面内核)\nCordis 插件树 · 本地文件/终端/CAD/MCP\nPage Bridge · 本地优先+可选云同步"]
      SERVER["FyraHarness Server Mode (:8451)\nTrack 1 快速网关 + Track 2 受限 Cordis 池\n三适配器 (Auth / LLM / Context+MCP)\nSQLite WAL / JSONL · 跨端增量同步"]
    end
  end

  subgraph SDK["FyraX SDK (fyrax-sdk) · 公开开源契约与多端集成套件"]
    CONTRACTS["统一线缆契约\nfyra.mfe.v1 · fyra.app-manifest.v1\nfyra.portal-manifest.v1 · rafter.dsh.sse.v1"]
    PACKAGES["全端制品与工具链\n@fyraopen/* 前端/认证/AI/桌面壳 · Go/PHP/Python SDK\nConnector Sidecar · Flutter 5大包 · fyra-doctor"]
  end

  WEB & LITE & MOB --> IAM
  WEB & LITE & MOB --> SERVER
  DESK --> LOCAL
  DESK --> IAM
  LOCAL -. "可选增量云同步 (/sync/push & pull)" .-> SERVER
  EXT -->|"路线 B：完整生态接入"| Base
  EXT -->|"路线 A：无 FyraBase 独立 AI 接入"| SERVER
  SUITE & DOMAIN --> Base
  SUITE & DOMAIN --> SERVER
  SERVER -. "套件模式：Cookie AI 网关 + 运行策略热同步" .-> GW
  Clients -. "消费标准协议与组件" .-> SDK
```

### 1.3 核心产品矩阵、职责边界与组成

| 规范产品名 | 角色定位 | 核心组成模块 | 默认入口 / 端口 | 职责红线（严禁越界） |
| :--- | :--- | :--- | :--- | :--- |
| **`FyraBase`** | 企业控制面唯一权威（SSOT） | IAM & OIDC IdP、四层组织与工作区引擎、应用商店与分发引擎、四级混合资源与 AI 网关、事实计量账本、极简管理台 | 统一 HTTPS 443 入口 `https://fyrax.bimcc.com` (`/api/v1/*`) | 不承载高频业务页面，不把支付网关/发票塞入高频推理事务 |
| **`FyraX-Web`** | 统一浏览器工作台与门户宿主 | 左栏图标导航 + 多标签主区（LRU iframe 保活）+ 右侧壳层 AI 边栏、顶部铃铛、`singleAppMode` 白标模式、`fyra.portal-manifest.v1` 门户槽 | 统一 HTTPS 443 入口 `https://fyrax.bimcc.com` | 不另建独立权限裁决逻辑，不硬编码绕过控制面目录 |
| **`FyraX-Desktop`** | 旗舰级 AI 原生 PC 桌面工作台 | Electron + `FyraHarness Local`（Node 24 + Python + Cordis Host）+ `WebContentsView` 多应用隔离宿主 + 本地优先可选云同步 + 企业插件市场 + 签名安装包 | Windows/macOS/Linux 桌面安装包（约 347 MB；应用源 `dsh-app://app`） | 不替代 `FyraBase` 授权权威，不向渲染进程暴露裸密钥或密码登录框 |
| **`FyraX-Desktop-Lite`** | 轻量级 PC 白标桌面壳 | `@fyraopen/desktop-shell`（零本地 Node 24/Python/DSH 重宿主）、OS `safeStorage` 加密会话、严格 Origin 沙箱、`fyra.desktop-lite.config.v1`、直连云端 `FyraHarness` | 轻量桌面包（体积缩减 ~75%）+ `fyrax-desktop-lite` CLI | 不复制登录表单，与 `@fyraopen/desktop-shell` 保持单一事实源 |
| **`FyraX-Mobile`** | 移动端统一工作台与混合壳 | Flutter 原生底栏（消息/云盘/AR/工作台）+ 受控 `UniversalWebView`（会话同步 + `fyra.mobile.v1` JSBridge）+ 离线 SHA-256 资产库 + AI 语音副驾驶 | iOS / Android 客户端 + 5 个可拆装 Flutter SDK 包 | 严禁已登录用户在内嵌 WebView 跳回 PC 登录页，严禁内置 `client_secret` |
| **`FyraHarness`** | AI 智能体双形态运行时引擎 | **Local**（内嵌于 `FyraX-Desktop` 的完整 Cordis 运行时）+ **Server Mode**（纯 Node 24 ESM 无头网关、双轨执行引擎、三适配器、SQLite WAL/JSONL 持久化） | 统一端口 `:8451`（`FYRAHARNESS_PORT` 可配，路由 `/api/dsh/v1/*`） | 强制只读提案门禁（`canApply: false`）；Server Mode 严禁暴露宿主机 Shell/FS；不透传浏览器供应商 API Key |
| **`FyraX SDK`** | 公开开源接入套件与跨仓契约中心 | 14+ 零依赖前端/后端/桌面/移动/空间计算 SDK、Connector Sidecar、Doctor CLI、宿主模拟器、OpenAPI 与 JSON Schema 黄金契约 | 公开仓 `fyrax-sdk`（GitLab / GitHub，免 Token 获取） | 零明文密钥、零 `workspace:*` 残留、严禁破坏线缆协议向后兼容 |

### 1.4 常见认知误区澄清

1. **误区一：“`FyraHarness` 和 `FyraX` 是两套互相竞争的客户端吗？”** —— 不是。对外面向终端用户，统一产品品牌是 **`FyraX`**（网页版、桌面版、轻量桌面版、移动版）；**`FyraHarness`** 是藏在 `FyraX-Desktop` 体内以及云端 `:8451` 背后的 **AI 智能体引擎底座**。就像汽车品牌与发动机的关系：`FyraX` 是整车，`FyraHarness` 是发动机。
2. **误区二：“接入 `FyraHarness` 的 AI 能力，必须先整套部署 `FyraBase` 吗？”** —— 不是。生态采用**双轨解耦设计**：客户既可以选择**路线 B（完整 `FyraBase` + `FyraX` + `FyraHarness` 全家桶）**，也可以选择**路线 A（零 `FyraBase` 依赖）**，直接保留客户原有的账号体系和大模型，单独接入前端 AI 聊天组件或独立部署 `FyraHarness Server Mode`。
3. **误区三：“把业务系统接进 `FyraX`，是否意味着要把业务代码重写或搬进平台仓库？”** —— 绝对不是。各专业系统（如 `FyraVMS`、`FyraSpan`、`FyraConvert`、客户既有 ERP/OA）始终保有独立的业务服务、数据库与代码仓库；`FyraBase` 只管身份/权限/目录/资源供给，`FyraX` 只做统一入口与容器承载，`FyraHarness` 只通过受控 MCP / 工具契约调用业务能力。

---

## 2. FyraBase 架构、与 FyraX 的协同关系及应用接入全解

### 2.1 FyraBase 内部架构：三大内核 × 四层主体 × 四级资源供给

`FyraBase v2 Core` 由 Go 控制面后端、PostgreSQL 持久化库、OpenAPI 3.1 规范及单一极简管理台构成，内部收敛为 **三大核心域**：

```mermaid
flowchart TB
  subgraph CP["FyraBase v2 Core 控制平面 (Go + PostgreSQL + OpenAPI 3.1)"]
    subgraph K1["内核 1：IAM Core（身份与多维组织权限）"]
      IDP["入向身份源 Broker\n原生账号/短信/邮箱 · 企微/飞书/社交/Logto\n唯一登录页 (@fyraopen/idp-login-ui)"]
      OIDC["出向标准 OIDC / OAuth2 IdP\nRS256 JWKS · PKCE S256 · 30s Embed Ticket\nConsumer Context v3 (EdDSA) · SCIM 2.0"]
      ORG["四层正交模型 (ADR-005)\nL1 主体 Tenant (企业/个人)\nL2 行政组织 Org Tree\nL3 工作区/项目 Workspace\nL3.5 项目部/参建团队 Teams"]
      RBAC["四级权能与委派治理\n所有权/管理权/编辑权/查看权\nL1平台 · L2企业 · L3应用 · L4工作区管理员"]
    end

    subgraph K2["内核 2：App Store & Registry（应用与门户治理）"]
      SHOP["三正交面应用商店 (ADR-014)\n官方源 / 公司官方 / 生态伙伴\n支持纯内网离线 .fyra-pkg (Ed25519 验签)"]
      DEPLOY["部署、分发与声明式纳管 (ADR-015)\nfrom-manifest 一键纳管 · 单卡聚合多端 Client\nforce_enable / plaza_self_service / targeted"]
      SURFACE["四层准入与多端投放 (ADR-012)\n租户准入 × workspaceMode × RBAC × surfaces\n动态门户目录 + fyra.portal-manifest.v1 SSOT"]
      EXTAPI["外部应用扩展协议\n二级菜单同步 · 幂等铃铛通知 · 权限字典持久化"]
    end

    subgraph K3["内核 3：Resource & AI Gateway（混合供给与计量）"]
      POOL["四级混合资源供给池 (ADR-001)\nL0 平台托管 · L1 租户 BYOC\nL2 工作区覆盖 · L3 策略门控个人 BYOK"]
      AIGW["统一 AI 流式网关 (F2 长流)\n确定性 EffectiveBinding 裁决\nWrite-Only SecretRef · 402 额度熔断"]
      METER["事实计量分账账本\nplatform_billable / byoc_tenant / personal_byok\n计量与计费异步解耦"]
    end
  end

  IDP --> OIDC --> ORG --> RBAC
  SHOP --> DEPLOY --> SURFACE
  EXTAPI --> SURFACE
  POOL --> AIGW --> METER
```

#### ① 四层正交主体与协作模型（通俗解读 `ADR-005`）

很多传统 SaaS 会把“企业组织架构”和“项目协作空间”混为一谈，导致外部设计院、监理单位无法进项目协作。`FyraBase` 用**四层正交模型**彻底解决了这一难题：

| 层级 | 概念 | 一句话通俗说明 | 核心规则 |
| :--- | :--- | :--- | :--- |
| **L1** | **主体（`Tenant`）** | 一家企业法人或自然人个人空间（计费与数据主权边界） | 支持 `enterprise`（企业）与 `personal`（个人空间，自动隐藏行政组织/多工作区/BYOC 运维） |
| **L2** | **企业行政组织（`Org Tree`）** | 公司内部的集团总部、二级子公司、职能部门 HR 汇报线 | 仅容纳本企业内部员工；外部协作方**永不进入**行政组织树 |
| **L3** | **工作区 / 项目（`Workspace`）** | 业务数据隔离容器（如“北滨路项目”“黄桷坪大桥项目”） | 所有工作区能力平等；归口部门（`owner_org_unit_id`）仅为可选属性；仅在真正需数据隔离的子标段才建子工作区 |
| **L3.5** | **项目部 / 参建团队（`Workspace Teams`）** | 同一项目内部按职能和参建方编组（工程部、安全部、外部监理方、外部设计院、个人专家） | 共享同一份工作区数据底盘；支持跨租户拓扑挂载视图；外部项目经理获授 `manage` 管理权时严禁查看发包方全企业 HR 通讯录 |

#### ② 四级混合资源供给与分账计量（`ADR-001`）

企业上 AI 最关心两个问题：**“能不能开箱即用平台算力，同时允许大客户接入自己买的大模型或私有集群（BYOC）？”** 以及 **“客户用自己的 Key，会不会被平台重复扣费？”** `FyraBase` 将资源供给划分为四级，并按实际命中的供给源由服务端自动派生不可伪造的 `billingClass`：

| 供给层级 | 归属 | AI 模型（无状态计算） | 对象存储 / 邮件 / 短信（有状态/外发） | 计量分账分类 (`billingClass`) | 平台扣费行为 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **L0 平台托管** | `platform` | 默认继承，开箱即用 | 默认继承平台托管池（租户隔离） | `platform_billable` | **计费**：执行硬配额预占与资源包扣减，欠费返回 HTTP `402` |
| **L1 租户自带 BYOC** | `tenant` | 获平台放权后接入企业自有模型，优先覆盖平台默认 | 获放权后切换自有 S3/SMTP/短信（历史存储按原源回读） | `byoc_tenant` | **不扣平台消耗费**：跳过平台额度熔断，独立记入企业自助分账报表 |
| **L2 工作区覆盖** | `workspace` | 从 L0 ∪ L1 池为特定项目锁定专用模型部署 | 为特定项目指定独立存储桶/发送通道 | 随所绑供给源派生 | 随所绑供给源规则执行 |
| **L3 个人 BYOK** | `user` | **仅当企业策略显式开启 `allowPersonalByok=true` 时允许**，否则全链路 `403` 拒绝 | **永久禁止**（控制面 `400` 拒绝） | `personal_byok` | **不计费**：由个人自付供应商，严禁进入企业账单 |

供给策略 `supplyScope` 支持三态切换：`platform_provided`（仅平台托管）、`platform_or_tenant`（**主力商业模式**：默认继承平台，允许获权租户 BYOC 覆盖）、`tenant`（仅租户自有，适合强合规/纯私有化客户）。

### 2.2 FyraBase 与 FyraX 的四条协同脉络

`FyraBase` 与 `FyraX` 是典型的 **“控制面（大脑）× 运行工作台（身体）”** 关系，所有配置改动在 `FyraBase` 生效后，三端 `FyraX` 无需重新发版即可实时同步：

1. **唯一身份收口**：全生态只存在 `FyraBase` 提供的 **1 套同源登录页**。无论用户从独立域名打开业务系统、在 `FyraX-Web` 点击应用卡片、启动 `FyraX-Desktop`/`Desktop-Lite`，还是在 `FyraX-Mobile` 打开子应用，最终都收口到 `FyraBase` 的统一身份与会话治理（支持在账号中心一键查看并远程吊销任意设备会话）。
2. **四层正交动态目录（`ADR-012`）**：`FyraX` 三端工作台实时消费 `FyraBase` 动态目录接口（`/api/v1/public/portal-catalog` 与 `/api/v1/portal/apps`），严格按 **4 个互不干扰的正交维度**决定一个应用是否展示、如何打开：
   - **轴 1 · 租户准入**：该企业是否已开通/购买该应用（始终在租户级评估，绝不被工作区阻断）；
   - **轴 2 · 工作区作用域（`workspaceMode`）**：
     - `not_required`（如 CRM、OA、ERP、`FyraChat`）：无需工作区，直接打开；
     - `optional`（如 `FyraVMS`、`FyraFileBox`、`FyraXCode Studio`、`FyraChron`）：租户管理员或本地/个人文档态可直接进入，应用内自主切换“全租户 / 个人 / 指定工作区”；
     - `required`（如 `CubeSite`）：强项目隔离应用，若当前工作区未开通但用户有其他已授权工作区，门户弹出**一键切换工作区进入**引导而非死胡同按钮；
   - **轴 3 · 身份与 RBAC 权限**：用户在目标租户/工作区能做哪些细粒度操作；
   - **轴 4 · 多端投放策略（`surfaces`）**：明确区分“有 Web 权限”与“是否适合手机端显示”，移动端支持 `native`（原生 Tab）、`dedicated_h5`（专用移动 H5）、`responsive_web`（自适应网页）、`desktop_only`（默认在手机端隐藏，管理员可按需一键覆盖开启或指定专用 H5 链接）。
3. **可插拔企业门户清单（`fyra.portal-manifest.v1`）**：由 `FyraBase` 控制面（`GET/PUT /api/v1/portal/manifest`）作为唯一权威托管，将“安全硬壳”与“门户内容”解耦，支持 `standard_plaza`（标准应用广场）、`single_app`（单品私有化直达）、`external_portal`（安全嵌入企业自有门户）和 `fyraxcode_portal`（租户管理员在 `FyraXCode Studio` 用 AI 对话生成的受控 `PageIR v2` 门户，零 `eval`、可版本回滚），同时安全下发 `brand.accentColor`、`shellLayout` 与受白名单校验的 `--fyra-*` 主题令牌。
4. **运行时治理策略热同步**：`FyraBase` 通过 `/api/v1/internal/harness/runtime-policy` 向 `FyraHarness` 下发租户/平台级运行策略，包括桌面会话云同步总闸 `sessionCloudSyncPolicy`（`disabled | opt_in | enforced`）和允许访问的 `allowedMcpEndpoints` 白名单。

### 2.3 三正交面应用治理与离线私有化架构

针对公有云 SaaS、联网私有化以及**纯内网涉密离线（Air-Gapped）**等截然不同的交付环境，`FyraBase`（`ADR-014`）将应用治理彻底拆解为三个正交面：

- **正交面 1 · 应用商店 / 货架资产层**：按来源分为 `fyra_official`（飞橡官方）、`org_official`（客户公司/集团自研及 `FyraXCode Studio` 内部上架）、`ecosystem`（第三方生态伙伴）。上游远程商店源**完全可插拔**——纯内网部署只需关闭 `fyra_cloud_registry` 开关，控制面即零公网外联，飞橡官方产品通过带 **SHA-256 + Ed25519 公钥签名校验** 的 `.fyra-pkg` 离线包摆渡导入。
- **正交面 2 · 部署装载与分发层**：区分 `store_install`（从商店一键安装）与 `self_integrated`（跳过商店直接自主接入）；平台向租户分发支持 `force_enable`（随空间默认强制开通，如 `FyraChat`/`FyraFileBox`/`FyraOffice`）、`plaza_self_service`（发至租户广场自主开通/订购）、`targeted_tenants`（定向白名单租户可见），且支持一个平台应用部署聚合绑定 **主 Web Client + 桌面/移动/M2M 多个辅助 OIDC Client**，彻底解决多端应用在管理台裂成多张卡片的问题。
- **正交面 3 · 技术接入协议层**：即下文重点展开的 `oidc_only`、`manifest_only`、`manifest_oidc` 三种核心接入方式。

### 2.4 应用接入 FyraBase 的方式详解（Manifest、OIDC、混合与一键纳管）

业务应用接入 `FyraBase` 并非“一刀切”，而是依据系统是**存量外部系统**还是**深度自研应用**，提供了 **3 种规范接入协议 + 1 种声明式一键纳管通道**：

```mermaid
flowchart LR
  START["待接入业务系统"] --> Q1{"是否需要深度使用 FyraBase\n工作区/资源供给/计费/动作目录？"}
  Q1 -->|"否（已有独立运行态，如老 ERP/OA/BI）"| M_OIDC["方式 1：oidc_only\n纯 OIDC / iframe SSO 接入"]
  Q1 -->|"是（自研主力 / FyraXCode / 深度联邦）"| Q2{"是否需要独立子域名访问\n或跨端外部客户端登录？"}
  Q2 -->|"否（仅同源托管运行）"| M_MAN["方式 2：manifest_only\n纯 Runtime Manifest 接入"]
  Q2 -->|"是（官方主力与绝大多数推荐）"| M_MIX["方式 3：manifest_oidc\nRuntime Manifest + OIDC 混合接入"]

  M_OIDC & M_MAN & M_MIX -. "均支持声明式自动化入驻" .-> ONECLICK["加速通道：fyra.app-manifest.v1\n单份 JSON + from-manifest API\n一键原子创建部署/OIDC/二级菜单/AI策略"]
```

#### 方式 1：纯 OIDC / iframe SSO 接入（`oidc_only`）

- **定位**：面向已有成熟账号体系与运行态的**外部第三方系统 / 存量企业软件（ERP、OA、财务、HR、BI、第三方 SaaS）**，追求**零侵入或极轻改造**。
- **底层机制**：
  - 独立域名访问走标准 **OIDC Authorization Code + PKCE (`S256`)**，使用 `FyraBase` 签发的 **RS256 `access_token`**（经 `GET /api/v1/oauth2/jwks` 本地缓存验签），Token 与 UserInfo 直接携带 `tenant_id`、`tenant_code`、`roles`、`permissions`。
  - 嵌入 `FyraX-Web` / `FyraX-Desktop` / `FyraX-Mobile` 时，叠加 **30s 一次性 `embed-ticket` + `fyra.mfe.v1`**，解决跨域 iframe 第三方 Cookie 被浏览器拦截（SameSite / ITP）的痛点。
- **按需扩展（`fyraxbase.external-app.v1`）**：基于同一个 OAuth2 Client（持 `client_credentials` + `scope=integrations:write`），可随时叠加：
  1. **二级菜单上报**（`PUT /api/v1/integrations/modules`）：外部系统的子模块直接进入 `FyraX` 工作台标签页与侧边栏，并由控制面按用户 RBAC 实时过滤可见性；
  2. **顶部铃铛待办/告警推送**（`POST /api/v1/integrations/notifications`，强制 `externalId` 幂等键）：点击提醒一键直达对应业务模块页面；
  3. **双向权限字典与账号联邦**：推送 `fyra.permission-manifest.v1`（`PUT /api/v1/integrations/permission-manifest`，PG 持久化）在 `FyraBase` 统一分配业务权限，并通过标准 **SCIM 2.0**（`/api/v1/scim/v2/*`）同步组织与存量账号。

#### 方式 2：纯 Runtime Manifest 接入（`manifest_only`）

- **定位**：面向**同源托管的内部原生应用或纯平台内嵌模块**，不对外暴露独立子域或独立 OAuth2 Client。
- **底层机制**：
  - 应用向 `FyraBase` 注册 `RuntimeManifest`，声明模块清单、精确动作（Actions）、权限白名单、`workspaceMode`、多端 `surfaces` 与资源需求（AI 模型、对象存储、邮件、短信）。
  - 运行时直接复用同源原生浏览器会话，并通过 **`POST /api/v1/auth/consumer-context`** 换取 **EdDSA（Ed25519）签名的 Consumer Context v3 JWT**（`typ: fyraxbase-context-v3+jwt`），由控制面完成精确到“租户 × 工作区 × 应用 × 模块 × 动作”的权威裁决与资源供给路由。

#### 方式 3：Runtime Manifest + OIDC 混合接入（`manifest_oidc` —— 官方主力推荐）

- **定位**：**官方核心套件（`FyraChat`、`FyraFileBox`、`FyraOffice`、`FyraXCode Studio`、`FyraChron`、`FyraConvert`、`FyraVMS`、`CubeSite`）与自研新业务系统的标准推荐形态**。
- **核心价值**：同时融合 `manifest_only` 的**深度平台治理能力**与 `oidc_only` 的**全端开放免登能力**：
  - 既享有完整的租户/工作区隔离、商业许可与席位授权、四级混合资源供给（AI 网关 + BYOC + 存储 + 计费分账）、文档型工具三态归属（`ADR-013`：本机 / 个人云盘 / 工作区云空间）与三级管理员委派；
  - 又拥有独立可绑定的 OIDC/OAuth2 Client 组（1 个主 Web Client + N 个桌面/移动/M2M 辅助 Client），天然支持“**独立子域名访问走 OIDC PKCE + 门户/移动端内嵌走 30s `embed-ticket` 自动脱壳**”双态无缝切换。

#### 声明式一键纳管通道（`fyra.app-manifest.v1` + `from-manifest` API）

过去接入一个应用需要管理员分别配置应用目录、OAuth2 Client、回调白名单、多端投放策略、二级菜单和 AI MCP 白名单。现在只需编写一份符合 `contracts/fyra-app-manifest-v1.schema.json` 的 JSON 文件（先用 `fyra-doctor manifest` 本地自检），即可调用：

- 平台级原子入驻：`POST /api/v1/platform/app-deployments/from-manifest`
- 租户级原子入驻：`POST /api/v1/tenant/apps/from-manifest`

控制面将在单次事务内原子完成：**校验源白名单与 `workspaceMode`/`surfaces` → 创建或更新应用部署与 OAuth2 Client（首次返回一次性 `clientSecret`）→ 同步全部二级 `modules[]` 到门户导航 → 登记 `fyra.mfe.v1` 与 AI/MCP 策略**。

### 2.5 能接入到什么程度：五级集成深度阶梯（D0–D4）

不同业务系统可以根据自身研发投入，像“搭积木”一样渐进提升接入深度，无需一步到位：

| 集成深度 | 接入程度描述 | 用户看到的实际效果 | 所需技术接入项 |
| :---: | :--- | :--- | :--- |
| **D0 · 门户导流级** | 仅作为门户应用卡片登记（外链跳转） | 员工在 `FyraX` 应用广场能按权限看到入口卡片，点击新窗口打开 | 管理台登记或 `oidc_only` + `redirect_window`（**零代码改动**） |
| **D1 · 单点免登级** | 统一身份与跨端免登 | 独立域名打开静默免登；在 `FyraX` 门户/桌面/手机内点击无需再次输入账号密码 | 独立域名接 OIDC PKCE（前端 `@fyraopen/auth-kit`）+ 后端 RS256 JWKS 验签；内嵌加 30s `embed-ticket` 验票 |
| **D2 · 体验融合级** | 容器协同、自动脱壳、二级菜单与铃铛 | 业务页无缝融进工作台多标签（切子模块免重载 iframe、未保存防误关、明暗主题/品牌色同步）；待办审批直推顶部铃铛 | `@fyraopen/fyrax-sdk/embed`（`createFyraEmbedAuthController` 五支柱）+ `@fyraopen/theme-tokens`（L1.5）+ `@fyraopen/auth-kit`（L2）+ `integrations/modules` & `notifications` |
| **D3 · 组织与资源深治理级** | 权限、工作区、商业授权与混合资源池全托管 | 在 `FyraBase` 统一分配业务角色与项目工作区权限；直接复用平台/租户 BYOC 的 AI 网关、对象存储、邮件短信与分账计量 | `manifest_oidc`（或 `oidc_only` + `permission-manifest.v1` + SCIM 2.0）+ Consumer Context v3 / F2 AI Gateway |
| **D4 · 智能体与算力原生级** | AI 副驾驶实时感知页面与读写业务数据 | 员工在右侧 AI 助手或桌面端直接对话查业务单据、发起只读提案、一键联调 3D/AR/云盘/群聊 | `FyraHarness` MCP Server（含 `X-Fyra-MCP-Assertion` OBO）/ `client_tools` / 桌面 Page Bridge / Cordis 插件 / `FyraSLAM` |

### 2.6 不同接入方式的对比与典型场景选型

| 对比维度 | `oidc_only`（纯 OIDC / iframe SSO） | `manifest_only`（纯 Runtime Manifest） | `manifest_oidc`（混合接入 · 推荐主力） | 声明式 `fyra.app-manifest.v1` 纳管 |
| :--- | :--- | :--- | :--- | :--- |
| **身份与令牌协议** | OIDC RS256 `access_token` + 30s `embed-ticket` | 同源原生会话 + Consumer Context v3（EdDSA） | **全部支持**（OIDC RS256 + `embed-ticket` + Consumer Context v3） | 自动按声明生成并绑定上述凭据 |
| **独立子域名访问** | **原生支持**（跳唯一登录页静默回跳） | 不支持（限定同源工作台内运行） | **原生支持**（独立域名 + 内嵌双态无缝切换） | 声明 `launchUrl` 与 `redirectUris` 自动生效 |
| **二级菜单 / 铃铛通知** | 支持（`integrations/modules` & `notifications`） | 原生清单内建 | 原生清单 + 外部扩展双通道支持 | 在清单 `modules[]` 中一次声明同步 |
| **工作区 / 混合资源 / 计费** | 轻量（工作区通过参数透传；权限可按需接 Permission Manifest / SCIM） | **全托管**（L0–L3 资源供给、AI 网关、配额分账、动作白名单） | **全托管**（同左，且聚合多端 Client 零裂卡） | 一次声明 `workspaceMode`、`surfaces`、`billingProductKey`、`ai` |
| **容器打开形态** | `embedded_iframe` / `redirect_window` | `embedded_iframe` / `native_shell` / `api_only` | 全形态支持（含桌面协议拉起与移动原生/H5） | 字段 `containerMode` + `surfaces` 精确声明 |
| **业务系统改造成本** | **极低～低**（存量系统几天内即可接通） | 中（需适配同源与 Consumer Context） | 中（自研新应用直接用 SDK 一步到位） | **大幅降低运维与对接联调成本**（自动化零手填） |
| **最典型应用场景** | 存量 ERP、OA、HR、财务、BI、外采第三方 SaaS | 平台强托管内部微应用、纯后端能力服务 | **官方套件、自研核心业务系统、`FyraXCode` 发布应用、需多端运行的行业产品** | 所有新上线与批量私有化交付应用的标准化入驻 |

### 2.7 唯一登录底座双态认证时序图

下面这张时序图展示了 `ADR-011` 确立的**「独立域名 OIDC PKCE」**与**「宿主内嵌 30s `embed-ticket`」**两种态如何收口到同一套 `FyraBase` 身份底座，同时确保 **`client_secret` 永不进入浏览器**：

```mermaid
sequenceDiagram
  autonumber
  actor User as 用户
  participant Browser as 浏览器 / 子应用前端
  participant Host as FyraX 宿主壳 (Web/Desktop/Mobile)
  participant AppBE as 业务应用后端 (持有 client_secret)
  participant Base as FyraBase 控制面 (唯一 IdP)

  rect rgb(235, 245, 255)
    note over User,Base: 场景 A：独立域名直接访问（标准 OIDC Authorization Code + PKCE S256）
    User->>Browser: 访问 https://erp.example.com
    Browser->>Base: 重定向 /api/v1/oauth2/authorize (PKCE code_challenge)
    alt 用户尚未登录 FyraBase
      Base->>User: 展示唯一同源登录页 (@fyraopen/idp-login-ui)
      User->>Base: 完成密码/短信/扫码/企微/TOTP 登录
    else 用户已在其他 Fyra 应用登录
      Base-->>Browser: 复用 SSO 会话静默放行
    end
    Base-->>Browser: 302 回跳 ?code=xxx&state=yyy
    Browser->>AppBE: 提交 code + code_verifier
    AppBE->>Base: POST /api/v1/oauth2/token 换取 RS256 access_token
    AppBE-->>Browser: 建立业务安全会话，进入独立态完整工作台
  end

  rect rgb(238, 250, 240)
    note over User,Base: 场景 B：在 FyraX 门户 / 桌面 / 移动端内嵌打开（30s 一次性 embed-ticket + fyra.mfe.v1）
    User->>Host: 在工作台点击业务应用卡片或二级菜单
    Host->>Base: 持用户会话调 POST /api/v1/oauth2/embed-tickets
    Base-->>Host: 返回 30 秒一次性 ticket
    Host->>Browser: 挂载 iframe/WebView 并通过 fyra.mfe.v1 (严控 targetOrigin) 下发 ticket + 上下文 + 主题
    Browser->>AppBE: POST /api/auth/embed-exchange { ticket }
    AppBE->>Base: 持 client_id + client_secret 调 POST /api/v1/oauth2/embed-tickets:verify (原子单次消费)
    Base-->>AppBE: 返回权威 sub / tenantId / workspaceId / roles / permissions
    AppBE-->>Browser: 建立局部会话，子应用自动隐藏重复顶栏/侧栏（脱壳呈现）
  end
```

---

## 3. FyraX 全端 SDK 与组件生态：开发集成指南与方案适应性

### 3.1 三正交轴选型法与 L1 / L1.5 / L2 / L3 四档积木模型

面对不同技术栈和定制诉求的研发团队，`FyraX` 坚决反对“强绑某一种前端框架或强迫所有业务背上 350MB 重型桌面壳”，而是采用 **三正交轴选型法（`ADR-011`）** 拆解决策：

1. **轴 A（身份认证，强收敛不妥协）**：只要接入 `FyraBase`，独立域名走 OIDC PKCE、内嵌走 30s `embed-ticket`、桌面端走系统浏览器 PKCE / 纯 SVG 扫码、移动端走原生会话同步，全生态禁止业务自绘密码表单。
2. **轴 B（UI 与壳体，4 档乐高按需取用）**：
   - **`L1` 无 UI 协议底座**：保留业务系统 100% 自有 UI，只引入零依赖协议 SDK 对接鉴权、容器通信或 AI 流；
   - **`L1.5` 轻量样式令牌**：不用我们的壳，但希望跟 `FyraX` 视觉风格、明暗模式与品牌强调色保持一致 → 仅引入纯 CSS 变量包 `@fyraopen/theme-tokens`（零框架绑定）；
   - **`L2` 开箱即用功能组件与脱壳工作台壳**：业务团队**只专注画中间业务画布**，外圈顶栏、侧边栏、头像菜单、AI 对话侧栏直接装标准组件，且支持“独立打开带全壳、嵌入门户自动脱壳防套娃”；
   - **`L3` 声明式 / AI 生成白标整壳**：80% 的新系统与私有化单品交付不需要写一行壳体代码，改一份 JSON 清单（`fyra.portal-manifest.v1` / `fyra.desktop-lite.config.v1`）或由 `FyraXCode Studio` AI 生成 `PageIR v2` 即可直接换标出包。
3. **轴 C（平台能力深度，按需叠加）**：按业务需要渐进开启二级菜单、铃铛通知、权限字典、AI 网关、MCP 工具或 `FyraSLAM` 空间计算。

### 3.2 全端 SDK 与组件全景图

```mermaid
flowchart TB
  subgraph L3["L3 · 白标整壳与声明式交付（改 JSON 配置 / AI 生成即可出包）"]
    L3W["Web 整壳\nFyraX-Web (singleAppMode)\nfyra.portal-manifest.v1 + PageIR v2"]
    L3DL["PC 轻壳\nFyraX-Desktop-Lite\n15行 JSON 白标出包"]
    L3DH["PC 重壳\nFyraX-Desktop (Harness)\n多应用目录 + 本地引擎"]
    L3M["移动端整壳\nFyraX-Mobile 通用壳\nH5 零代码入壳 + JSBridge"]
  end

  subgraph L2["L2 · 开箱即用 UI 组件与业务模块 SDK"]
    L2W["Web AI 组件\n@fyraopen/ai-chat-vue (Vue 3)\n@fyraopen/ai-chat-widget (跨框架 WC/IIFE · 内置 Vue)"]
    L2AUTH["统一认证 UI 双套件 (ADR-016)\n@fyraopen/auth-kit (零密码框 · 业务必用)\n@fyraopen/idp-login-ui (同源护栏 · 第一方/L3白标)"]
    L2M["Flutter 4 大业务模块\nfyra_copilot_module · fyra_chat_module\nfyra_filebox_module · fyra_ar_module"]
  end

  subgraph L15["L1.5 · 轻量视觉样式令牌（零框架绑定）"]
    TOKENS["@fyraopen/theme-tokens\n纯 --fyra-* CSS 变量 · 自动联动亮/暗主题与强调色"]
  end

  subgraph L1["L1 · 无 UI 核心协议与多语言后端底座（零运行时依赖）"]
    L1FE["前端 / 桌面 / 移动协议核\n@fyraopen/fyrax-sdk (+ ./embed)\n@fyraopen/harness-web-sdk\n@fyraopen/desktop-shell · fyra_core_sdk"]
    L1BE["多语言后端 SDK 与 Sidecar\nGo SDK · PHP SDK · Python SDK\nConnector Sidecar (Go单二进制 · 语言无关)\nFyraSLAM SDK (TS/Python) · harness-plugin-kit"]
    L1DEV["开发者联调与验收工具\n@fyraopen/doctor (fyra-doctor CLI)\nmfe-host-sandbox · golden-vectors.v1"]
  end

  L3 --> L2 --> L15 --> L1
```

> **统一公开 npm 源（所有 `@fyraopen/*` 包免 Token 直接拉取）**：
> ```bash
> npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
> ```

### 3.3 Web 端 SDK 与壳层组件

| 公开包名 / 制品 | 当前版本 | 所属层级 | 框架要求 | 核心能力与开发用途 |
| :--- | :---: | :---: | :--- | :--- |
| **`@fyraopen/fyrax-sdk`** | `2.8.0` | L1 | 零依赖（TS/JS 同构） | `FyraBase` 控制面客户端、OIDC PKCE 工具、AI 网关流客户端；子入口 **`@fyraopen/fyrax-sdk/embed`** 提供唯一推荐嵌入式认证控制器 **`createFyraEmbedAuthController`**（含 `FYRA_DESKTOP_APP_ORIGIN`、`session.logout` 与防竞态单飞刷新）、底层 `createFyraEmbedBridge()` 与 Host 端 `createFyraHostBridge()`；子入口 **`@fyraopen/fyrax-sdk/server`** 提供零依赖 fail-closed Node 后端鉴权中间件（JWKS 验签、`embed-exchange`、`requireAction`/`requireWorkspace`、`verifyMcpAssertion`） |
| **`@fyraopen/theme-tokens`** | `1.0.0` | L1.5 | 零框架绑定（纯 CSS + JS） | 为不采用标准工作台壳、但希望视觉统一的第三方系统提供 `--fyra-*` 设计令牌，自动跟随宿主亮/暗模式与租户品牌色切换 |
| **`@fyraopen/harness-web-sdk`** | `2.2.1` | L1 | 零依赖（浏览器 / Node） | `rafter.dsh.sse.v1` SSE 流客户端与响应式会话控制器（含 `reasoning.delta`、`reasoningEffort`、FyraAIx `/models` 元数据、`client_tools`、Track 2 HITL 审批/提问、`forkSession`、v2 `signTrustedBffHeaders` 与浏览器凭据头防呆拦截） |
| **`@fyraopen/ai-chat-vue`** | `2.6.0` | L2 | Vue 3 (`^3.3.0`) | `FyraX-Web` 同款企业级 `<FyraHarnessChat>` / `<FyraAiChatBox>` 对话组件，含会话侧栏、归档/置顶/彻底删除二次确认、多模态附件、上下文范围选择器、模型切换胶囊与自定义 `transport` 回调（零 `FyraBase` 耦合） |
| **`@fyraopen/ai-chat-widget`** | `2.6.0` | L2/L3 | 跨框架零外部依赖（React / Angular / 原生 / 老系统） | 封装为 Shadow DOM 自定义元素 `<fyra-ai-chat>`（ESM 与单脚本 IIFE 均内置 Vue，零 `"vue"` 外部导入），一行 HTML 标签（`api-base`）嵌入任意遗留门户，零 CSS 样式污染 |
| **`FyraX-Web` 白标配置** | — | L3 | 零前端代码修改 | 通过 `singleAppMode` 配置或 `fyra.portal-manifest.v1`（由 `FyraBase` 托管）实现私有化单品直达或 AI 生成 `PageIR v2` 定制门户 |

### 3.4 登录与认证 UI 组件（双套件强解耦与 ADR-017 无黑话治理）

为了在工程层面彻底落实 **`ADR-011` 全生态唯一登录页铁律**，`FyraX SDK` 将前端认证 UI 拆分为两套职责严格隔离、均保持零运行时依赖的公开套件（`ADR-016` / `ADR-017`）：

| 套件 | 当前版本 | 适用对象 | 是否允许密码框 | 核心能力与安全护栏 |
| :--- | :---: | :--- | :---: | :--- |
| **`@fyraopen/auth-kit`** | `1.2.0` | **99% 业务应用**（所有接入 `FyraBase` 的自研/外部系统） | **严禁（零密码输入框）** | 内置委托 `createFyraEmbedAuthController` 统一处理嵌入态（`fyra.mfe.v1` + 30s `embed-ticket` BFF 验票 + `session.logout` + `isDirty` 工作区切换保护）与独立态（OIDC PKCE `S256` 跳 Hosted Login）；提供 Vue 组件（`vue ^3.3.0`）`<FyraAuthGuard>`、`<FyraSignInButton>`、`<FyraSignInCard>`、`<FyraUserMenu>`；同步提供零 Vue `/core`、内置 Vue 零外部依赖的 Shadow DOM `/elements` 与传统多页应用 `/standalone` IIFE；支持 RP-Initiated 单点登出与 `prompt=login/select_account` 切换账号 |
| **`@fyraopen/idp-login-ui`** | `1.1.0` | **仅限 `FyraBase` 第一方登录页**及**私有化 L3 同源白标 IdP 门户** | **是（强制同源护栏保护）** | 内置 `evaluateIdpSameOriginGuard`：第三方业务域名误嵌时默认阻断渲染密码框并转为安全引导页；自动拉取 `GET /api/v1/auth/options` 能力自发现渲染密码、短信、纯 SVG 扫码、企微多组织、飞书、社交登录、风险自适应图形验证码 `<FyraCaptchaField>`（强制 `<img :src="imageDataUrl">` 禁 `v-html`）、TOTP 2FA、自助注册与密码重置，并支持 OIDC `clientBranding` 品牌徽章 |

> **全端人性化认证错误治理（`ADR-017`）**：`@fyraopen/idp-login-ui`（`localizeIdpError`）、`@fyraopen/auth-kit`（`localizeAuthKitError`）、`@fyraopen/desktop-shell` 与 `FyraX-Mobile` 统一覆盖 8 大认证域（密码/短信/图形验证码/扫码/两步验证/注册/重置/权限会话），在面向普通用户的界面中**严格禁止出现** `OIDC`、`PKCE`、`HTTP 4xx/5xx`、`snake_case` 原始错误码或“租户上下文”等工程黑话，确保中英文双语下每条提示同时给清**「发生了什么 + 下一步怎么做」**。

### 3.5 PC 桌面端集成：旗舰重壳（FyraX-Desktop / Harness）vs 轻量白标壳（FyraX-Desktop-Lite）

业务系统需要 PC 桌面客户端时，首先要区分**“是否需要操作本机算力/文件/终端”**，由此分为轻重双壳（`ADR-010`）：

| 对比维度 | `FyraX-Desktop-Lite`（轻量白标壳） | `FyraX-Desktop`（旗舰重壳 / Harness） |
| :--- | :--- | :--- |
| **底层制品 / 仓库** | **`@fyraopen/desktop-shell@2.2.1`**（与 `fyrax-desktop-lite` 收敛为单一事实源，零运行时依赖，`electron` 为可选 `peerDependency`） | **`fyraharness`**（基于 `dsh-v0.3.0-rc.2` + React 19 + Electron + Node 24 + Python） |
| **安装包体量与依赖** | **轻量（体积缩减 ~75%）**，零本地 Node 24 / Python / DSH 重型宿主 | **全量（约 347 MB）**，携带签名本地 DSH 运行时与隔离环境 |
| **核心能力** | 原生 `FyraBase` 认证 + OS `safeStorage` 加密存储、单实例锁、系统托盘、深链协议（`fyrax://`）、多窗口、自动更新、`window.fyraDesktop` 预加载桥（`fyra.desktop-lite.v1`）、strict Origin 沙箱 + **直连云端 `FyraHarness Server Mode` AI** | 包含全部桌面基础能力 + **本地 `FyraHarness Local` 引擎**（操作本机文件、持久化终端、SSH Exec Host、本地 Python/CAD/BIM 转换、本机 MCP、7 大企业连接器、隔离 `WebContentsView` 多应用宿主、Page Bridge、本地优先 + 可选增量云同步） |
| **业务集成方式** | 15 行 `fyra.desktop-lite.config.v1` JSON + `npx fyrax-desktop-lite init/validate/run` 极速白标出包 | 作为业务应用卡片注册进目录（可选标注 `data-fyra-*` 语义属性支持 Page Bridge），或打包自包含 Cordis Plugin Bundle 上架企业插件市场（**不建议业务线直接 fork `fyraharness`**） |
| **适用场景** | 80% 企业管理类软件（ERP/CRM/OA/项目协同/单品私有化交付）需要原生 PC 端但不需要跑本地重型脚本 | 工程研发、BIM/CAD 处理、本地数据分析、需要操作本机文件与本地 MCP 工具的旗舰 AI 工作台 |

> **桌面端登录三轨强收敛（`ADR-017`，重壳与轻壳一致遵循）**：
> 1. **默认首选（MUST）**：**RFC 8252 系统浏览器 PKCE（`/desktop-auth`）**——桌面主进程内存生成 `code_verifier`，唤起系统浏览器走第一方唯一登录页（自动复用浏览器 SSO，天然获得图形验证码、TOTP、企微/飞书、注册/重置全能力），回跳本地回环端口或自定义深链后主进程换取可吊销 `dsk_` 会话并经 Windows DPAPI / macOS Keychain / Linux Secret Service（`safeStorage`）加密存盘；
> 2. **可选无密快捷（Optional）**：应用内纯矢量 SVG 扫码登录（`/api/v1/auth/qr/challenges`，8 位配对码 + 2 位防钓鱼确认码，严禁混入密码/短信框）；
> 3. **受限内网兜底（Optional，默认关闭）**：无外部浏览器或政企专网场景显式开启独立临时分区、严控同源、零业务 Preload 的隔离第一方 `BrowserWindow`。全面废弃桌面渲染进程内的手写密码/短信表单。
>
> 此外，独立桌面客户端如需要公开查更新和在线模块权益查询，可按需接入试点包 **`@fyraopen/software-delivery`**（`v0.1.0`）。

### 3.6 移动端集成：三条路径与五大 Flutter 模块化 SDK

移动端遵循「不重复造基座、不直接 Fork `FyraX-Mobile` 整壳源码」原则，按前端技术栈提供三条清晰路径（`ADR-010`）：

| 接入路径 | 所属层级 | 原生开发工作量 | 核心机制与推荐场景 |
| :--- | :---: | :---: | :--- |
| **路径 1：H5 / Web 业务入壳 `FyraX-Mobile`**（80% 业务首选） | **L3** | **0 行 Dart / 原生代码** | 在 `FyraBase` 配置 `surfaces.mobile.mode = dedicated_h5` 或 `responsive_web`。`FyraX-Mobile` 打开子应用前自动同步会话 Cookie、下发 30s `embed-ticket` 与 `fyra.mfe.v1` 上下文（含 `surface: "mobile"`），并暴露严格 Origin 校验的 `window.FyraMobileBridge`（`ar.open` / `filebox.pick` / `chat.shareCard` / `device.info` / `session.refreshTicket` / `nav.close`） |
| **路径 2：自研独立 Flutter App 模块化拼装** | **L1 + L2** | 仅写自有业务 Flutter 页面 | 在 `pubspec.yaml` 锁定语义化 Git Tag（如 `ref: sdk-v0.1.0`）按需引用 `fyrax-mobile` 五大包（见下表；其中无硬件依赖的 `fyra_core_sdk` 与 `fyra_copilot_module` 亦同步公开于 `fyrax-sdk/sdks/flutter`） |
| **路径 3：纯原生 Android (Kotlin) / iOS (Swift) 或 RN / UniApp** | **L1** | 仅对接标准开放协议 | 使用 Chrome Custom Tabs / `ASWebAuthenticationSession` 走标准 RFC 8252 `S256` PKCE OIDC + `FyraBase` OpenAPI 3.1 + `FyraHarness Server` `/api/v1/mobile/turns` SSE 协议 |

**Flutter 五大模块化 SDK 全景**：

| 包名 | 层级 | 依赖范围 | 核心能力 |
| :--- | :---: | :--- | :--- |
| **`fyra_core_sdk`** | L1（必选） | 纯 Dart（零 Flutter 依赖） | RFC 8252/7636 `S256` PKCE、`FyraBaseClient`（认证/切租户/门户/通知/Embed Ticket）、`SecureTokenStore`、工作区隔离 SHA-256 `OfflineAssetVault`、`fyra.mobile.v1` 契约 |
| **`fyra_copilot_module`** | L2（按需） | Flutter + `fyra_core_sdk` | `FyraHarness Server` SSE 副驾驶客户端、5 大工程预设角色、离线 `LocalIntentRouter`、人工写操作审批门禁、语音悬浮球 `CopilotVoiceFab` / `CopilotSheet` / `ArVoiceQuickBar` |
| **`fyra_chat_module`** | L2（按需） | Flutter + `fyra_core_sdk` | 16 字节大端二进制 WebSocket 帧、Local-First `conv_seq` 补洞同步、AI 流式合并、交互式业务卡片、`ChatListPage` / `ChatRoomPage` |
| **`fyra_filebox_module`** | L2（按需） | Flutter + `fyra_core_sdk` | `FyraFileBox` 云盘客户端、Embed SSO、离线资产库同步、在线预览与 AR/Chat 联动 |
| **`fyra_ar_module`** | L2（按需） | Flutter + `fyra_core_sdk` + `guava_ar_flutter` | Guava 6-DoF 现场 AR / 纯 3D BIM 核验（`.gva` / `ar-pack/1`）、偏差卡片回传 `FyraChat`、`ArHubPage` / `ArVerifyPage` |

### 3.7 多语言后端 SDK、Connector Sidecar 与开发验收工具链

为消除不同企业后端技术栈（Go、Node、Java、PHP、Python、.NET、遗留系统）的接入壁垒，`fyrax-sdk` 提供完整的后端 SDK 与零编码 Sidecar 工具链：

| 制品 / 路径 | 语言 / 形态 | 核心能力 | 适用场景 |
| :--- | :--- | :--- | :--- |
| **`github.com/bimcc/fyrax-sdk/sdks/go`** | Go 1.23+（零第三方依赖） | 本地 RS256/EdDSA JWKS 验签、HTTP/WebSocket 鉴权与租户隔离中间件、30s `embed-ticket` 验票、二级模块同步、幂等铃铛推送、F2 AI 流式网关、`SignTrustedBffHeaders`（v1/v2 角色签名+`kid` 轮换）、`VerifyMcpAssertion` | Go 微服务、即时通讯、网关与高并发后端 |
| **`@fyraopen/fyrax-sdk`** (`./server`) | Node.js >= 20 / TS（零依赖） | 同构 `FyraBase` 客户端 + `./server` fail-closed 后端鉴权中间件（RS256/ES256 JWKS、`embed-exchange`、`requireAction`/`requireWorkspace`、`verifyMcpAssertion`） | Node.js BFF、Express/Fastify/Hono/Next.js 与 MCP 服务端 |
| **`fyraopen/fyrax-sdk`（`sdks/php`）** | PHP 8.1+（零依赖薄包） | `TrustedBffSigner`（黄金向量对齐）、`JwtJwksVerifier`、`EmbedTicketClient`、`IntegrationsClient`、`McpServerHandler`（默认 fail-closed `X-Fyra-MCP-Assertion` 验签） | Laravel / ThinkPHP / 传统 PHP ERP 与 OA |
| **`fyraopen-sdk`（`sdks/python`）** | Python 3.11+（零依赖薄包） | `TrustedBffSigner`、`JwtJwksVerifier`（RS256 JWKS）、`McpAssertionVerifier`、`EmbedTicketClient`、`IntegrationsClient`、默认 fail-closed `McpServerHandler` | FastAPI / Django / AI 数据与算法服务 |
| **Spring Security + `RestClient` 范式** | Java / Spring Boot 3 | 直接复用 Spring Security OAuth2 Resource Server 做 RS256 JWKS 验签，用 `RestClient` 极薄调用 3 个扩展接口 | 政企 Java ERP / OA / 审批流系统 |
| **`sdks/connector-sidecar`** | **Go 单二进制本地 Sidecar（语言无关）** | 默认监听 `127.0.0.1:8790`：提供零缓冲（`FlushInterval: -1`）SSE 反代并自动签发 `trusted-bff` v1/v2 HMAC；提供本地 JSON 接口代理 `embed-ticket` 验票、模块同步、铃铛推送与 RS256 JWKS 验签 | **任意后端语言（PHP / Java / .NET / Ruby / 老系统）免手写安全加密与流式代理，1 小时零摩擦接通** |
| **`@fyraopen/fyraslam-sdk` / `fyraslam-sdk`** | TS & Python（零依赖） | 对接 `FyraSLAM`（`https://fyraslam.bimcc.com`）15 项空间计算能力（BIM 对齐、2DGS/3DGS 重建、全景漫游、AR 定位包）、作业幂等提交与 HMAC-SHA256 Webhook 验签 | 数字孪生、实景三维与工程空间计算业务 |
| **`@fyraopen/harness-plugin-kit`** | Node CLI + 工具库 | `FyraHarness` / `FyraX-Desktop` 自包含 Cordis 插件包合规校验与 MCP 配置助手 | 开发桌面端深度插件 |
| **`@fyraopen/doctor`（`fyra-doctor` `1.1.0`）** | Node 20+ 零依赖 CLI | 一键 **`check-app`**（未鉴权 API 401、iframe 嵌入头、`embed-exchange`、MCP 未鉴权 401）、校验 `fyra.app-manifest.v1`、探测 Harness `/healthz`/CORS/凭据拦截/SSE 零缓冲、验证 MCP 合规性、静态扫描源码明文密钥/硬编码端口/手写桥违规 | 开发联调与上线前自动化合规验收 |
| **`examples/mfe-host-sandbox`** | 零依赖浏览器模拟器 | 无需部署 `FyraBase` 或 `FyraX-Web`，直接在本地浏览器套壳联调脱壳态、亮暗主题、30s `embed-ticket`、`fyra:mfe:navigate`、`set-dirty` 与双向日志 | 前端本地独立开发联调 |

### 3.8 开发人员最小可运行接入范式

#### 范式 A：业务 Web 前端单一嵌入式控制器（`@fyraopen/auth-kit@1.2.0` 或 `@fyraopen/fyrax-sdk/embed@2.8.0`）

> **严禁双桥反模式**：切勿在同一页面同时创建 `createFyraAuthKit` 与第二个独立的 `createFyraEmbedBridge`（会导致重复发送 `fyra:mfe:ready` 与双次消费 30s 一次性 `embed-ticket` 竞态）。`@fyraopen/auth-kit@1.2.0` 内部已收敛至 `createFyraEmbedAuthController`：需要完整双态 UI 直接使用 `createFyraAuthKit`，自定义无头接入直接使用 `createFyraEmbedAuthController`。

```ts
import { createFyraAuthKit } from "@fyraopen/auth-kit";
import { FYRA_DESKTOP_APP_ORIGIN } from "@fyraopen/fyrax-sdk/embed";

// 零密码框双态认证：嵌入走单一 createFyraEmbedAuthController，独立域名走 OIDC PKCE
export const authKit = createFyraAuthKit({
  baseUrl: "https://fyrax.bimcc.com",
  clientId: "erp-web",
  redirectUri: `${window.location.origin}/auth/callback`,
  allowedHostOrigins: ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN],
  async exchangeEmbedTicket(ticket, ctx) {
    // 票据交由业务后端原子验票，严禁前端持有 client_secret
    const res = await fetch("/api/auth/embed-exchange", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, workspaceId: ctx?.workspaceId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },
  async fetchSession() {
    const res = await fetch("/api/auth/me", { credentials: "include" });
    return res.ok ? await res.json() : null;
  },
  onThemeChange(theme) {
    document.documentElement.dataset.theme = theme;
  },
  onNavigate(payload) {
    // 复用同一条 fyra.mfe.v1 容器桥：响应宿主菜单点击，在 SPA 内部零重载切换子路由
    router.push(payload.route);
    return { ok: true };
  },
  onSessionLogout() {
    // 宿主广播全局登出：清理局部缓存并刷新
    window.location.reload();
  },
});

await authKit.init();
```

#### 范式 B：Go 后端验签、验票、二级模块同步与幂等铃铛通知

```go
verifier, _ := fyraxbase.NewOIDCVerifier(
    "https://fyrax.bimcc.com",
    fyraxbase.WithIssuer("https://fyrax.bimcc.com"),
    fyraxbase.WithAudience("erp-web"), // 默认校验 token_use == "access_token"
)

client, _ := fyraxbase.NewClient(fyraxbase.Config{
    BaseURL:      "https://fyrax.bimcc.com",
    ClientID:     os.Getenv("FYRA_CLIENT_ID"),
    ClientSecret: os.Getenv("FYRA_CLIENT_SECRET"),
})

// 1. 原子核销 30s 一次性 embed-ticket（重放必拒）
identity, err := client.VerifyEmbedTicket(ctx, ticketFromBody)

// 2. 启动同步二级模块到 FyraX 工作台（由控制面按 RBAC 实时过滤）
_, err = client.SyncModules(ctx, []fyraxbase.ExternalModule{{
    ModuleKey: "erp-orders", Name: "采购订单", Path: "/orders",
    EmbedMode: fyraxbase.EmbedModeIframe, RequiredPermission: "erp.orders:read",
}})

// 3. 推送待办提醒至工作台顶部铃铛（externalId 保障重试幂等）
_, err = client.PushNotification(ctx, fyraxbase.PushNotificationInput{
    TenantID: identity.TenantID, TargetUsername: "alice",
    ExternalID: "erp-order-2026-8821", Title: "采购订单待审批",
    ActionURL: "/orders/8821", ModuleKey: "erp-orders",
})
```

#### 范式 C：15 行 JSON 生成白标轻量 PC 客户端（`@fyraopen/desktop-shell`）

```json
{
  "schemaVersion": "fyra.desktop-lite.config.v1",
  "appId": "com.example.nebula.erp.lite",
  "brandName": "星云项目管控 PC 轻量版",
  "version": "1.0.0",
  "startUrl": "https://fyrax.bimcc.com/?app=nebula-erp&singleAppMode=1",
  "fyraxbaseOrigin": "https://fyrax.bimcc.com",
  "harnessServerUrl": "https://fyra.bimcc.com:8451/api/dsh/v1",
  "allowedOrigins": ["https://*.bimcc.*"],
  "deepLinkScheme": "nebula-erp",
  "singleInstance": true,
  "tray": true,
  "features": { "chat": true, "filebox": true, "aiSidecar": true, "singleAppMode": true }
}
```

```bash
npx fyrax-desktop-lite init ./my-erp-desktop --brand "星云项目管控 PC 轻量版"
npx fyrax-desktop-lite validate --config ./my-erp-desktop/fyrax-desktop.config.json
```

### 3.9 不同业务应用的集成方案适应性矩阵

| 业务应用画像 | 推荐控制面接入 | 推荐 UI / 壳层档位 | 推荐 SDK / 工具组合 | 适应性说明与核心优势 |
| :--- | :--- | :---: | :--- | :--- |
| **自研核心业务系统（双态运行）** | `manifest_oidc` + `fyra.app-manifest.v1` | **L2**（自动脱壳） | `@fyraopen/auth-kit` + `@fyraopen/fyrax-sdk`（`./embed` + `./server`）+ `@fyraopen/theme-tokens` + `@fyraopen/ai-chat-vue` + Go/TS SDK | 独立域名自带完整认证/导航/AI；嵌入门户自动脱壳防套娃，开发只画核心业务画布 |
| **私有化单品 / 客户白标交付** | `manifest_oidc` + `fyra.portal-manifest.v1` | **L3**（整壳配置） | `FyraX-Web`（`singleAppMode`）+ `@fyraopen/idp-login-ui` + `@fyraopen/desktop-shell` | 零源码改造，换配置即出 Web + PC 轻壳双端白标产品；支持纯内网离线部署 |
| **已有独立 UI 的外部系统（React/Angular/老系统）** | `oidc_only` + 扩展协议 | **L1 / L1.5** | `@fyraopen/auth-kit/core`（或 `/elements`）+ `@fyraopen/fyrax-sdk/embed` + `@fyraopen/theme-tokens` + `<fyra-ai-chat>` | 不推翻原有前端框架；用 Shadow DOM 与 CSS 变量零冲突融入视觉和工作台导航 |
| **传统 Java / PHP / .NET 后端系统** | `oidc_only` 或独立 AI 模式 | L1 / L1.5 | `sdks/connector-sidecar`（或 `sdks/php` / Spring Security）+ `<fyra-ai-chat>` | 免手写 HMAC 签名、JWKS 缓存与零缓冲 SSE 反代，接入周期从数周缩短至数小时 |
| **需操作本机文件 / CAD / Python 的重型软件** | `manifest_oidc` | **L3 PC 重壳** | `FyraX-Desktop` 多应用宿主 + `data-fyra-*` Page Bridge + `@fyraopen/harness-plugin-kit` | 本地优先执行高算力/文件任务，可选增量云同步与 Web 端续聊，领域作业不因关窗口被误杀 |
| **现场工程 / 巡检 / AR 移动应用** | `manifest_oidc` + `surfaces.mobile` | **L3 通用壳**或 **L1+L2 Flutter** | H5 走 `FyraX-Mobile` + `window.FyraMobileBridge`；独立 App 用 `fyra_core_sdk` + `fyra_ar_module` + `fyra_copilot_module` | 零原生代码即可调用 AR/云盘/群聊；独立 Flutter App 按需模块拆装且复用离线资产库 |
| **已有自有账号体系，仅采购 AI 能力的独立客户** | **不引入 `FyraBase`** | **路线 A1 / A2** | `@fyraopen/ai-chat-{vue,widget}` + 独立 `FyraHarness Server Mode`（三适配器）+ 业务 MCP | 零绑定企业底座，保护既有账号与私有模型投资，后续可零重写前端平滑升级套件 |

---

## 4. FyraHarness 架构组成、核心能力、双形态对比与全套集成方案

### 4.1 FyraHarness 是什么：单一 DSH 内核 × 双部署形态

如果把企业 AI 落地比作“打造一位懂业务、守规矩的数字员工”，仅靠调一次大模型 API 是远远不够的——你还需要**多轮持久记忆、文件与视觉解析、工具编排与权限隔离、人工审批把关、多智能体分工、以及本机/云端无缝协同**。

`FyraHarness` 正是围绕这一目标构建的 **企业级 AI 智能体运行时基础设施**。它基于上游 **`DeepSeek Harness`（`dsh-v0.3.0-rc.2`）**，坚持**“单一内核 × 零侵入隔离层 × 双部署形态”**（`ADR-006` / `ADR-011` / `ADR-013`）：

- **底层微内核（Cordis 插件架构）**：在 DSH 中，不存在硬编码的“黑盒大单体”——LLM 适配器（支持任意大模型，不只限 DeepSeek）、工具注册与执行流水线、会话日志存储、审批策略、乃至 Agent Loop 本身全部都是可替换、可热卸载的 **Cordis 插件**，通过 `Profile` + `Bundle` + `cordis.patch.yml` 按层声明式组装。
- **零侵入企业隔离层**：Fyra 的全部企业扩展严格隔离在 `packages/fyrax/`、`apps/desktop/src/fyrax/` 与 `products/fyrax/` 下，对上游 `packages/core/*`、`packages/client/*` 保持 0 行侵入，确保持续低摩擦跟进上游新特性。
- **双部署形态**：同一套核心能力分别支撑 **形态 A：本地桌面内核（`FyraHarness Local`，内嵌于 `FyraX-Desktop`）** 与 **形态 B：云端无头服务端网关（`FyraHarness Server Mode`，`:8451`）**。

### 4.2 内部架构全景图（Local 客户端内核 vs Server Mode 双轨网关）

```mermaid
flowchart TB
  subgraph LocalMode["形态 A：FyraHarness Local（内嵌于 FyraX-Desktop 客户端）"]
    D_UI["Electron 桌面工作台 UI\n多标签业务视图 (WebContentsView 分区隔离)\n品牌/目录/会话/连接器 UI (packages/fyrax/*)"]
    D_HOST["本地 DSH Desktop Host (Cordis 运行时)\nAgent Loop · 会话 JSONL · FTS5 搜索 · Session Auto-Resume\n本地文件 / 持久化终端 / SSH Exec Host / Python / CAD"]
    D_EXT["桌面专属扩展层\nPage Bridge (data-fyra-* 语义定位)\n7 大企业连接器 (飞书/企微/钉钉/腾讯文档/Notion/Linear)\n私有 git.bimcc.com 插件市场 · IM Bot"]
    D_SYNC["本地优先 + 可选增量云同步引擎\n默认关闭 · 单会话 localOnly 锁 · 上云前 DLP 脱敏"]
    D_UI --> D_HOST
    D_HOST --> D_EXT
    D_HOST --> D_SYNC
  end

  subgraph ServerMode["形态 B：FyraHarness Server Mode（纯 Node 24 ESM 无头服务端 · /api/dsh/v1/*）"]
    S_AUTH["适配器 1 · 身份认证与安全门禁\nfyraxbase (Cookie) | trusted-bff (HMAC v1/v2+kid)\noidc (本地 JWKS RS256/ES256) | open\n凭据头硬拦截 (HTTP 400) · 5-Tuple 归属隔离"]
    S_COLLAB["多会话协同与状态持久层\nSQLite WAL / JSONL 双轨存储 · 跨端 /sync/push & /pull\n@跨会话只读引用 (最多4个) · Fork 分支 · 租户工具表"]

    subgraph Tracks["双轨执行引擎 (ADR-013)"]
      T1["Track 1：Fast Gateway Track (85–90% 并发)\n毫秒级流式问答 · 多模态 Vision Relay\n服务端 MCP 原生 Function Calling · 前端 client_tools 循环"]
      T2["Track 2：Option C2 受限 DSH Cordis 运行时池 (10–15% 深度任务)\n--profile sdk --patch restricted-cloud.cordis.patch.yml\n禁用 27 项宿主机高危插件 · 哈希目录隔离 · 环境清洗\n保留 plan-mode / goal / compaction / subagent / agent-team / HITL"]
    end

    S_ACL["Protocol ACL 协议防腐层\n统一翻译为 rafter.dsh.sse.v1 SSE 流\n5-Tuple 审批/提问防重放路由 · canApply=false · DLP 脱敏"]
    S_LLM["适配器 2 · 模型供给\nauto | fyraxbase-gateway (R7 + 402透传)\nopenai-compatible (vLLM/Ollama/DeepSeek/百炼/FyraAIx)"]
    S_CTX["适配器 3 · 业务上下文与工具\nworkspace_context / 通用 scope_context\nStreamable HTTP MCP (自动发现 + SSRF拦截 + X-Fyra-MCP-Assertion OBO)"]

    S_AUTH --> S_COLLAB
    S_COLLAB -->|"fast / auto (默认)"| T1
    S_COLLAB -->|"agent_runtime 或 agent_team_enabled=true"| T2
    T1 & T2 --> S_ACL
    S_ACL --> S_LLM
    S_ACL <--> S_CTX
  end

  D_SYNC -. "可选同步 (/sync/push & /pull)" .-> S_COLLAB
```

### 4.3 核心组件与能力全景

#### ① 上游 DSH 核心微内核组件（七大核心包）

| 核心包 | 架构职责 | 对上层暴露的扩展能力 |
| :--- | :--- | :--- |
| `core/session` / `session-store` / `session-data` | Append-only 会话事实日志、版本化迁移与 `sessionProjections` 视图投影 | 确保“模型可见即已记录”，支持重启无损恢复、分支 `fork` 与回放 |
| `core/system-prompt` | 系统提示词片段与当前工具 Schema 的确定性组装 | 按上下文与工作区动态装配提示词，保持 KV Cache 稳定 |
| `core/tools` | 作用域化工具注册表与 `pre-execute / execute / post-execute` 瀑布流水线 | 统一承载只读校验、审批拦截、结果裁剪与审计 |
| `core/agent` & `core/agent-loop` | 活跃智能体注册表与 Turn/Step 执行驱动器 | 管理排队消息、流式输出、多轮工具调用、重试保护与取消传播 |
| `core/scope` | 按 Agent 划分作用域的注册原语 | 保障父子智能体与预设之间的能力隔离 |
| `llm/llm` | 统一消息、思考流与流式传输词汇表 | 插件化对接任意大模型供应商，不绑定单一模型厂商 |

#### ② 企业级五大能力域

1. **双轨智能编排与多智能体协同（`ADR-013`）**：
   - **Track 1（Fast Gateway）**：承载 85%–90% 高频企业问答、多模态图片/文档解析、跨会话 `@` 只读引用（单次最多 4 个会话、严格归属校验防越权、8,000 字符脱敏有界投影）、会话分支 `fork`、服务端 MCP 原生 Function Calling 循环与前端 `client_tools` 双向工具回路，单请求堆内存 < 2 MiB。
   - **Track 2（Option C2 受限 DSH Cordis 运行时池）**：按需启用深度规划（`plan-mode`）、目标驱动（`goal`）、自动上下文压缩（`compaction-basic`）、子智能体扇出（`subagent`，上限 3 并发 / 深度 1）、共享任务板多智能体团队（`agent-team`，`maxTasks: 64`）与人工介入审批/提问（`approval.required` / `question.required`，超时默认 **fail-closed 拒绝**）。通过 `restricted-cloud.cordis.patch.yml` 零侵入关闭全部 27 项宿主机高危插件（Shell/FS/PTC/插件管理器/未受控抓取/厂商遥测），并按 `SHA-256(tenantId)/SHA-256(userId)` 哈希目录隔离与 5 分钟空闲自动回收。在标准 **4 vCPU / 4 GiB RAM** 单节点下可稳定支撑 **500 在线企业用户**。
2. **多模型与多模态智能路由**：
   - 支持实时思考流（`event: reasoning.delta`）与可调推理强度（`reasoningEffort`）；
   - 接入 `FyraAIx v0.3` 实时 `/api/dsh/v1/models` 能力发现（`supports_vision`、`supports_reasoning`、`context_window`）、`@default/*` 能力槽位、`X-Fyra-Data-Class`（`public / internal / confidential` 数据密级路由）与 Vision Relay 多模态透传；
   - 套件模式无缝走 `FyraBase` R7 四级混合模型治理网关并完整保留 HTTP `402` 配额/Token 包指引；独立模式直连任意 OpenAI-Compatible 端点（DeepSeek、百炼、Azure、私有 vLLM、无鉴权本地 Ollama）。
3. **企业工具治理与零凭据 OBO 传递（`ADR-014`）**：
   - 多租户隔离的 SQLite/JSONL 持久工具表（`POST /api/dsh/v1/tools/register`、`DELETE /api/dsh/v1/tools/:id`）；
   - **Streamable HTTP MCP 自动发现**（`POST /api/dsh/v1/tools/discover-mcp`）：自动握手 `initialize` + `tools/list` 并强制锁定 `canApply: false`；
   - **SSRF 防护与白名单门禁**：强制校验 `allowedMcpEndpoints` 并拦截链路本地与云元数据地址（如 `169.254.169.254`、`fd00::/8`）；
   - **受控 OBO 身份断言头**：调用受信任 MCP 端点时附加 60 秒短期 HMAC-SHA256 签名头 **`X-Fyra-MCP-Assertion`**（仅含 `{ tenant_id, actor_id, roles, app_id, session_id, iat, exp }`），让业务后端在不接收 Cookie/API Key 的前提下实施**用户行级数据权限校验**。
4. **桌面生态连接器与业务感知**：
   - 内置 7 大按需企业连接器（飞书、企业微信、钉钉、腾讯会议 CLI 账号流 + 腾讯文档、Notion、Linear 托管 MCP OAuth），默认关闭且强制 `toolLoading: on-demand` 保护上下文；支持 FyraChat / Telegram IM Bot；
   - 内置 6 大行业预设（`fyraxcode-studio`、`filebox-assistant`、`fyrachat-assistant`、`fyravms-ops`、`fyraspan-bim`、`generic-assistant`）；
   - 桌面端支持 `WebContentsView` 分区隔离多应用宿主、Page Bridge（`data-fyra-*` 语义定位）、本地持久化终端与 SSH 远程执行宿主。
5. **跨端协同与只读安全底线**：
   - 本地优先 + 可选增量云同步（`/api/dsh/v1/sync/push` & `/sync/pull`），并发冲突自动另存为 `sessionId:conflict:<timestamp>` 永不静默丢消息，受租户 `sessionCloudSyncPolicy` 总闸与单会话 `localOnly` 私密锁双重守护；
   - 全链路强制 `canApply: false`、`sandboxOnly: true`（AI 只给提案，写库必须人工确认后经业务 API 执行）、DLP 密钥脱敏与浏览器凭据头硬拦截。

### 4.4 Server Mode（服务端）与客户端模式（Local / FyraX-Desktop）的核心差异

很多团队在架构评审时会问：**“同样叫 `FyraHarness`，云端 Server Mode 和桌面客户端模式到底有什么区别，什么场景该用哪个？”** 下表给出了最清晰的边界对比：

| 对比维度 | FyraHarness Server Mode（云端无头服务端） | FyraHarness Local（`FyraX-Desktop` 客户端模式） |
| :--- | :--- | :--- |
| **运行载体与部署** | 纯 Node 24 ESM 无头服务（`products/fyrax/server-mode/dsh-server-gateway.mjs`，250 KiB 独立包或容器，统一端口 `:8451`） | 内嵌在 Electron 桌面客户端中的本地 `dsh-desktop-host` 子进程，随客户端安装在员工电脑 |
| **服务对象** | `FyraX-Web`、`FyraX-Desktop-Lite`、`FyraX-Mobile` 及**任意外部 Web/ERP/OA 业务系统** | 需要本地重算力、本机文件与桌面多应用协同的 **`FyraX-Desktop`** 终端用户 |
| **宿主机工具权限** | **严格受限（零宿主机风险）**：Track 2 禁用全部 27 项宿主机 Shell、本地文件系统、PTC 代码执行与插件安装 | **本地优先全能力**：可在本机审批护栏下操作本机文件、本地终端/Python、CAD/BIM 转换、SSH 远程主机与本机 MCP |
| **业务页面与系统联动** | 服务端注入 `workspace_context` / `scope_context` + **Streamable HTTP MCP** + **前端 `client_tools` 双向回路** | 除 MCP 外，独享内嵌 `WebContentsView` 的 **Page Bridge**（优先识别 `data-fyra-field/action/label` 读取和辅助填单，严拒密码/Cookie）与 **本地 Cordis 插件** |
| **并发与隔离模型** | 多租户高并发服务：Track 1（快轨）+ Track 2（哈希目录隔离 Worker 池，4vCPU/4GiB 撑 500 用户），5-Tuple 强隔离 | 单机个人工作空间，按登录租户与工作区隔离本地存储目录 |
| **身份认证方式** | 支持 4 种可插拔 `HARNESS_AUTH_MODE`：`fyraxbase`（Cookie）、`trusted-bff`（HMAC v1/v2）、`oidc`（JWKS）、`open` | 遵循 ADR-017 系统浏览器 PKCE `/desktop-auth` + 可选纯 SVG 扫码，OS `safeStorage` 托管可吊销 `dsk_` 会话 |
| **会话持久与跨端同步** | 集中式 SQLite WAL / JSONL 持久化，兼任跨端云同步中心（`/sync/push` & `/sync/pull`） | **默认完全本地落盘（Default OFF）**；仅当租户策略允许且用户开启云同步时，脱敏后增量同步至 Server Mode，实现桌面与 Web 续聊 |
| **离线与全天候任务** | 适合 7×24 全天候服务、跨团队多端随时访问与统一审计 | 适合离线/弱网本机处理大文件与本地工具链；桌面关闭后本机任务暂停，长时领域任务仍交由独立业务 Runtime 托管 |

### 4.5 外部业务系统接入 FyraHarness 的四大方案与选型决策树

针对外部团队“如何把自己的业务系统接入 `FyraHarness`”的核心诉求，先看 30 秒决策树：

```mermaid
flowchart TD
  Q0["你的业务系统想接入哪种 AI 能力？"] --> Q1{"是否引入 FyraBase 统一底座？"}
  Q1 -->|"否：保留客户自有账号与模型"| Q2{"客户已有成熟的 AI 后端接口吗？"}
  Q2 -->|"是：只缺商业级 AI 聊天界面"| P1["方案 1 · 路线 A1 (Package A)\n仅装 @fyraopen/ai-chat-vue 或 <fyra-ai-chat>\n注入自定义 transport 回调"]
  Q2 -->|"否：需要完整智能体记忆/MCP/编排"| P2["方案 2 · 路线 A2 (Package B)\n独立部署 FyraHarness Server Mode (三适配器)\n+ Trusted-BFF/OIDC/Sidecar + 业务 MCP + AI组件"]

  Q1 -->|"是：融入完整 Fyra 生态"| Q3{"需要操作本机文件/CAD/页面直填吗？"}
  Q3 -->|"否：Web / 移动 / 轻桌面在线协同"| P3["方案 3 · 路线 B (Package C · 云端套件)\n共享 FyraHarness Server Mode (fyraxbase 模式)\n享 R7 模型治理 / 工作区上下文 / 跨端同步"]
  Q3 -->|"是：重型桌面与本地工具协同"| P4["方案 4 · 客户端模式 (FyraX-Desktop)\n目录接入 + data-fyra-* Page Bridge\n或自包含 Cordis Plugin Bundle"]
```

四种方案对应的商业梯度与技术特征总览：

| 方案 / 商业套餐 | 需要 `FyraBase` | 需要 `FyraHarness` | 核心组成 | 前端 SDK 选择 | 后端集成要点 |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **方案 1 · Package A（仅 AI UI）** | 否 | 否 | 商业级 AI 对话 UI 套件 | `@fyraopen/ai-chat-vue` 或 `<fyra-ai-chat>` | 不改现有 AI 接口，前端注入 `transport(req)` 即可对接 Dify / LangChain / FastAPI / Spring AI |
| **方案 2 · Package B（独立 AI 引擎 + UI）** | **否** | **是（独立 Server Mode）** | 独立部署 `FyraHarness Server Mode` + 三适配器 + 前端 AI 组件 | L1 `harness-web-sdk` / L2 `ai-chat-vue` / L3 `ai-chat-widget` | 客户 BFF 签 HMAC（或挂 `Connector Sidecar` 免编码），或配 `oidc` 直连自有 IdP；连自有 OpenAI 兼容模型；按需接 MCP / `client_tools` |
| **方案 3 · Package C（全栈云端套件）** | **是** | **是（共享 Server Mode）** | `FyraBase` + `FyraX` 三端 + `FyraHarness Server Mode` | 同上 + `@fyraopen/fyrax-sdk` + `@fyraopen/auth-kit` | `HARNESS_AUTH_MODE=fyraxbase` 同源 Cookie 反代，自动享 R7 四级模型配额（402 透传）、实时工作区上下文与跨端云同步 |
| **方案 4 · 客户端深度模式（Desktop）** | 是（推荐） | **是（Local 内核）** | `FyraX-Desktop` 多应用宿主 + 本机引擎 | 业务页标注 `data-fyra-*` 或使用 `@fyraopen/harness-plugin-kit` | 零侵入 Page Bridge 页面感知，或开发零 `workspace:*` 的 Cordis Bundle 上架企业私有插件市场 |

### 4.6 脱离 FyraBase 独立集成实战（三适配器、HMAC 签名、Sidecar 与 MCP）

在客户最常见的**方案 2（无 `FyraBase` 独立赋能现有 ERP/OA/工业系统）**中，开发落地只需 4 步：

#### 第 1 步：启动独立版 `FyraHarness Server Mode`（配置三适配器环境变量）

```bash
# 适配器 1：身份认证（trusted-bff 适合自有 Session/BFF；oidc 适合 Keycloak/Auth0/Entra ID）
export HARNESS_AUTH_MODE=trusted-bff
export HARNESS_BFF_HMAC_SECRETS="k1:<至少16位高熵随机密钥1>,k2:<轮换密钥2>"
export HARNESS_BFF_REQUIRE_SIGNED_ROLES=true

# 适配器 2：模型供给（零 FyraBase，直连 DeepSeek / 百炼 / Azure / 私有 vLLM / Ollama）
export HARNESS_LLM_MODE=openai-compatible
export HARNESS_LLM_BASE_URL="http://127.0.0.1:11434/v1"
export HARNESS_LLM_API_KEY=""                      # 无鉴权本地 Ollama/vLLM 可留空
export HARNESS_LLM_MODEL="deepseek-chat"

# 适配器 3：存储、CORS、MCP 白名单与 OBO 断言密钥
export FYRAHARNESS_SESSION_STORAGE=sqlite
export FYRAHARNESS_SESSION_DIR="/var/lib/fyraharness/sessions"
export FYRAHARNESS_SQLITE_FILE="/var/lib/fyraharness/sessions.sqlite"
export HARNESS_ALLOWED_CORS_ORIGINS="https://erp.customer.internal"
export HARNESS_ALLOWED_MCP_ENDPOINTS="http://127.0.0.1:9100/mcp"
export HARNESS_MCP_ASSERTION_SECRET="<至少16位高熵随机密钥>"
export FYRAHARNESS_HOST=127.0.0.1
export FYRAHARNESS_PORT=8451

node products/fyrax/server-mode/dsh-server-gateway.mjs
```

启动后访问 `GET http://127.0.0.1:8451/api/dsh/v1/healthz`，看到 `"standalone_ready": true` 即表示独立三适配器模式就绪（健康接口严禁回显任何密钥）。

#### 第 2 步：客户后端接入（两种路线：自签 BFF 或零编码 `Connector Sidecar`）

- **路线 2a（Go / Node / PHP / Python / Java 自建 BFF）**：在客户后端校验原有用户登录态后，服务端覆盖注入权威 `scope_context`（防浏览器伪造），按统一规范签发 `trusted-bff` 头并零缓冲反代 SSE：
  - v1 签名原文：`${timestamp}.${tenant}.${actor}.${METHOD}.${pathname}`
  - v2 签名原文（推荐，同时防篡改角色，附 `X-Fyra-Signature-Version: v2` 与可选 `X-Fyra-Key-Id`）：`${timestamp}.${tenant}.${actor}.${normalizedRoles}.${METHOD}.${pathname}`
  - 签名值：`X-Fyra-Signature: sha256=<HMAC-SHA256 Hex>`（允许 `±300s` 时钟偏差防重放；Node/Go/PHP/Python 均有官方封装，且全部通过 `contracts/golden-vectors.v1.json` 黄金向量交叉验证）。
- **路线 2b（零编码推荐：部署 `sdks/connector-sidecar`）**：在客户后端同机拉起单二进制 Go Sidecar（默认监听 `127.0.0.1:8790`），将 HMAC 密钥托管在 Sidecar 内部。客户 PHP/Java/.NET/老系统只需通过内网明文 HTTP 传入经校验的 `X-Sidecar-Actor`、`X-Sidecar-Tenant`、`X-Sidecar-Roles`，由 Sidecar 自动剥离浏览器敏感头、签发 v2 HMAC 并以 `FlushInterval: -1` 零缓冲反代 SSE 流！

> **Nginx 反向代理 SSE 关键提醒**：若网关前挂有 Nginx，务必在对应 `location` 配置 `proxy_buffering off; proxy_cache off; proxy_http_version 1.1; proxy_set_header Connection ""; add_header X-Accel-Buffering no;`，否则流式打字机效果会被缓冲成一整段延迟返回。

#### 第 3 步：前端一行嵌入 AI 对话组件（Vue 3 或跨框架 Web Component）

```html
<!-- 任意 React / Angular / JSP / 原生 HTML 老系统：零样式污染，单标签即刻拥有企业级 AI 助手 -->
<script src="/assets/fyra-ai-chat-widget.iife.js"></script>
<fyra-ai-chat
  id="erp-ai"
  api-base="/api/ai"
  mode="drawer"
  show-trigger="true"
  allow-archive="true"
  placeholder="询问当前工单风险或检索历史维修记录..."
></fyra-ai-chat>
<script>
  const el = document.getElementById("erp-ai");
  el.scopeContext = {
    scope_kind: "order",
    scope_id: "WO-2026-0088",
    scope_title: "3号装配线主轴检修工单",
  };
</script>
```

#### 第 4 步：一键发现业务 MCP 工具并校验行级 OBO 身份

业务后端只需暴露标准 **Streamable HTTP MCP Server**（可参考 [`examples/mcp-server-minimal/server.mjs`](../examples/mcp-server-minimal/server.mjs)），并通过本机 Connector Sidecar `:8790`（或带 HMAC v2 签名的 BFF）向网关发起自动发现：

```bash
# 经由 Connector Sidecar (:8790) 自动签发 HMAC v2 调用 discover-mcp（避免直接无签名请求 :8451 返回 401）
curl -X POST http://127.0.0.1:8790/api/dsh/v1/tools/discover-mcp \
  -H "Content-Type: application/json" \
  -H "X-Sidecar-Actor: admin" \
  -H "X-Sidecar-Tenant: default" \
  -H "X-Sidecar-Roles: tenant_admin" \
  -d '{"appId": "acme-erp", "mcpEndpoint": "http://127.0.0.1:9100/mcp"}'
```

当模型决定调用工具时，`FyraHarness` 自动执行 Function Calling 循环，并在请求头携带 60 秒短期签名的 `X-Fyra-MCP-Assertion`。业务 MCP 服务端使用 Node (`@fyraopen/fyrax-sdk/server` `verifyMcpAssertion`)、Go、PHP 或 Python SDK 强制 fail-closed 验签（无签名头或验签失败一律返回 HTTP `401`），提取权威 `actor_id` / `tenant_id` / `roles`，**100% 复用业务系统原有的行级 RBAC 查询数据**；涉及修改数据时仅返回只读提案，由前端人工二次确认后调用业务受控写接口落库。

### 4.7 三种业务联动方式对比：MCP Server vs `client_tools` vs 桌面 Page Bridge

开发人员经常关心：“让 AI 读取和操作我的业务系统，究竟该用服务端 MCP、前端 `client_tools` 还是桌面 Page Bridge？”三者互补且边界清晰：

| 联动机制 | 运行位置与适用形态 | 需要业务方改造什么 | 安全与权限模型 | 最佳适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| **Streamable HTTP MCP Server**（主力推荐） | 服务端（支持 Server Mode Track 1 & Track 2 + Desktop） | 业务后端暴露标准 JSON-RPC MCP 端点（只读/提案型），调 `discover-mcp` 自动注册 | `allowedMcpEndpoints` + SSRF 硬拦 + 60s 签名 `X-Fyra-MCP-Assertion` OBO 验签，复用后端权威 RBAC | **跨系统查库、报表聚合、工单/审批检索、后台异步作业触发（如 `FyraConvert` / `FyraVMS`）** |
| **前端 `client_tools` 双向回路** | 浏览器 / WebView（支持 Server Mode Track 1） | 业务前端在请求中声明受控客户端工具，监听工具调用事件并回传结果（注：与 Track 2 并发传入时会显式返回 `400 incompatible_track_and_client_tools`） | 严格限定在当前用户已渲染的前端视图与页面状态范围内，零跨用户越权风险 | **有前端控制权、不方便改后端，希望 AI 读取当前画布选中项、未保存表单草稿或执行页面局部高亮/跳转** |
| **桌面 Page Bridge（`data-fyra-*`）** | `FyraX-Desktop` 客户端内嵌 `WebContentsView` | 极简零侵入：在业务页面关键 DOM 标注 `data-fyra-field` / `data-fyra-action` / `data-fyra-label`（亦兼容启发式匹配） | 硬性禁止读取密码、密钥、Token、Cookie、隐藏域与文件输入；写操作须用户确认 | **存量 Web 业务系统未提供 API/MCP，但希望桌面端 AI 看懂当前页面、协助填表与核验** |

### 4.8 从独立模式平滑演进到完整 Fyra 套件

由于全生态共用同一套前端组件（`@fyraopen/ai-chat-*`）与线缆协议（`rafter.dsh.sse.v1`），企业完全可以采取**“先小步快跑单点上 AI，后平滑升维全生态”**的低风险演进策略：

1. **阶段一（独立 AI 试点）**：按**方案 2** 独立部署 `FyraHarness Server Mode`（`HARNESS_AUTH_MODE=trusted-bff` + `HARNESS_LLM_MODE=openai-compatible`），一周内给现有 ERP/OA 装上 AI 助手与 MCP 查询；
2. **阶段二（升级完整 Fyra 套件）**：当企业需要统一身份、多租户门户、多模型成本分账与多端协同工作台时，**前端 AI 对话组件 0 行重写**，只需切换服务端 2 个环境变量（`HARNESS_AUTH_MODE=fyraxbase`、`FYRAXBASE_AI_GATEWAY_URL=...`）、下线临时 BFF 签名层，并按需开启模型切换胶囊、跨端云同步与 `FyraX-Web` 门户挂载。

### 4.9 FyraHarness 典型落地场景

1. **老旧 ERP / OA / 财务系统零侵入 AI 赋能**：无需重构后端或替换原有登录系统，通过 `Connector Sidecar` + `<fyra-ai-chat>` Shadow DOM 微件 + 业务只读 MCP，几天内上线工单诊断、合同核查与制度问答助手。
2. **大型工程与工业软件旗舰桌面工作台**：在 `FyraX-Desktop` 中并排承载 `FyraSpan` BIM 模型、`FyraConvert` 转换、`FyraVMS` 监控与本地图纸，用 `FyraHarness Local` 调用本机工具与 `data-fyra-*` Page Bridge 协助填报检查表，并按需开启脱敏云同步在浏览器端继续复盘。
3. **复杂多步骤分析与跨会话团队协作**：在 Server Mode 开启 Track 2（`execution_mode: "agent_runtime"`）与 `@` 跨会话引用，让主智能体拆解计划、并行派发最多 3 个子智能体检索不同模块数据、在共享任务板汇总结果，关键变更前弹出 HITL 人工确认卡。
4. **集团企业私有化 AI 门户与低代码工厂**：结合 `FyraBase` + `FyraXCode Studio` + `FyraHarness`，租户管理员通过自然语言生成受控 `PageIR v2` 门户与业务页面（始终 `canApply: false` 沙箱预览 + 中文 Diff 确认后发布），一键推送至 `FyraX-Web` 与 `FyraX-Desktop-Lite`。
5. **移动端施工现场语音 + AR 巡检副驾驶**：现场工程师通过 `FyraX-Mobile`（`fyra_copilot_module` + `fyra_ar_module`）直连 `FyraHarness Server Mode` `/api/v1/mobile/turns`，边看 6-DoF AR 叠加模型边语音提问，发现偏差一键生成结构化卡片推送至 `FyraChat` 项目群。

---

## 5. 全生态安全红线、合规验收与参考索引

### 5.1 八条工程铁律

无论采用哪种接入方式或 SDK，全生态所有研发与交付团队必须共同遵守以下不可逾越的安全与架构红线：

1. **禁止自绘第二套密码登录页**：接入 `FyraBase` 的业务应用与桌面客户端严禁在业务前端或 Electron 渲染进程绘制密码/短信登录表单；前端统一用 `@fyraopen/auth-kit`，桌面端统一走系统浏览器 PKCE `/desktop-auth` 与可选纯 SVG 扫码。
2. **严禁前端与仓库泄露任何密钥**：`client_secret`、大模型供应商明文 API Key、`HARNESS_BFF_HMAC_SECRET` 绝不进入前端构建产物、日志、SSE 帧或 Git 仓库。
3. **禁止发明容器协议新方言与通配符 Origin**：宿主与子应用统一使用 `fyra.mfe.v1` 超集协议，所有 `postMessage` 与 JSBridge 强制精确 `allowedHostOrigins` 白名单，严禁 `targetOrigin: "*"`。
4. **严格令牌分离与租户边界防越权**：后端 API 必须校验 `alg == "RS256"`（或 Consumer Context `EdDSA`）、`token_use == "access_token"`、`aud == clientId` 以及路由租户与 Token `tenant_id` 一致，严禁把 `id_token` 当作业务 API 凭证；`embed-ticket` 仅限后端原子单次消费。
5. **只读提案硬门禁（`canApply: false`）**：AI 智能体严禁绕过人工确认直接写业务数据库；写操作必须生成只读提案，经人工审阅后通过业务受控 API 执行。
6. **硬壳安全不可变**：AI 定制门户或页面只能输出受 Schema 校验的 `fyra.portal-manifest.v1` 与 `PageIR v2`，严禁 `eval` 或自由脚本触碰鉴权与沙箱。
7. **三端与 AR 共用唯一 AI 管线、移动端严禁跳 PC 登录页**：移动端打开子应用必须同步会话 Cookie + 30s `embed-ticket` + 放行可信 IdP 静默回调；AR 与普通页面统一走 `FyraHarness` / `FyraBase AI Gateway`。
8. **全端零黑话双语认证提示**：面向终端用户的认证错误提示必须经本地化映射层过滤，提供清晰原因与可执行下一步，绝不透传后端原始错误码或协议缩写。

### 5.2 一键合规自检清单（`fyra-doctor`）

在任何业务系统提交联调或上线前，直接运行公开诊断工具 `@fyraopen/doctor`（`fyra-doctor`）执行自动化门禁检查：

```bash
# 1. 应用全栈 fail-closed 合规诊断（未鉴权 API 401、iframe 嵌入头、embed-exchange、MCP 未鉴权 401）
fyra-doctor check-app \
  --url https://erp.example.com \
  --api-path /api/orders \
  --embed-exchange /api/auth/embed-exchange \
  --mcp-url http://127.0.0.1:9100/mcp \
  --host-origin https://fyrax.bimcc.com

# 2. 校验声明式接入清单 fyra.app-manifest.v1
fyra-doctor manifest ./fyra-app.manifest.json

# 3. 探测 FyraHarness Server Mode / Trusted-BFF（健康、CORS、凭据拦截、SSE 零缓冲）
fyra-doctor harness \
  --url http://127.0.0.1:8451 \
  --origin https://erp.example.com \
  --bff-secret "$HARNESS_BFF_HMAC_SECRET" \
  --actor doctor --tenant default --key-id k1

# 4. 探测业务 Streamable HTTP MCP 服务端（未鉴权 401、initialize、tools/list 与 canApply=false 合规性）
fyra-doctor mcp --url http://127.0.0.1:9100/mcp

# 5. 静态扫描前端与仓库零密钥、零 targetOrigin: "*"、零硬编码回环/旧端口与手写桥违规项
fyra-doctor scan ./src

# 6. 一键输出完整验收报告（支持 --json 接入 CI 门禁）
fyra-doctor all --manifest ./fyra-app.manifest.json --harness-url http://127.0.0.1:8451 --mcp-url http://127.0.0.1:9100/mcp --scan-dir ./src
```

此外，前端团队可直接打开公开仓中的零依赖宿主模拟器 `examples/mfe-host-sandbox/index.html`，在不部署 `FyraBase` 与 `FyraX-Web` 的情况下本地完成脱壳态、主题同步、`embed-ticket` 握手、`fyra:mfe:navigate` 与 `set-dirty` 离开拦截的端到端联调。

### 5.3 权威文档与契约索引

- **本公开仓库（`fyrax-sdk`）权威规范与接入指南**：
  - [ADR-011：Fyra 全生态统一身份、宿主容器协议、分级壳体与 AI 智能体收敛总纲](./architecture-convergence-charter.md)
  - [ADR-012：应用作用域（workspaceMode）与三端投放矩阵（surfaces）规范](./architecture-app-scope-and-surfaces.md)
  - [ADR-016：前端认证双套件（`@fyraopen/auth-kit` 与 `@fyraopen/idp-login-ui`）架构规范](./architecture-auth-kit-and-idp-login.md)
  - [ADR-017：桌面端登录强收敛与全端人性化认证错误治理规范](./architecture-desktop-login-convergence.md)
  - [ADR-013：文档与工具三态归属范式](./architecture-document-tool-paradigm.md)
  - [ADR-018：通用 AI 成果生成引擎、多格式编译与两级动态文档演进规范](./architecture-ai-deliverables.md)
  - [AI 能力双轨接入权威指南（无需 FyraBase vs 完整 FyraBase 套件）](./standalone-ai-integration-guide.md)
  - [FyraBase 多语言后端接入指南（Go / Node / Spring Boot 3 / PHP / Python / Sidecar）](./fyraxbase-backend-guide.md)
  - [前端认证 UI 套件集成实战指南](./auth-ui-integration-guide.md)
  - [FyraSLAM 空间计算与实景三维集成指南](./fyraslam-integration-guide.md)
  - [品牌与产品标准术语表与端口速查](./brand-and-product-glossary.md)
  - [外部系统集成路线图与 SDK 矩阵](./external-system-integration-and-sdk-roadmap.md)
- **本公开仓库核心契约 Schema 与免部署示例**：
  - 声明式一键纳管应用清单 Schema：[`contracts/fyra-app-manifest-v1.schema.json`](../contracts/fyra-app-manifest-v1.schema.json)（标准黄金示例：[`contracts/examples/app-manifest-v1.golden.json`](../contracts/examples/app-manifest-v1.golden.json)）
  - 统一宿主容器通信协议 Schema：[`contracts/fyra-mfe-v1.schema.json`](../contracts/fyra-mfe-v1.schema.json)
  - 通用 AI 成果报告中间表示 Schema：[`contracts/report-ir-v1.schema.json`](../contracts/report-ir-v1.schema.json)
  - FyraHarness Server Mode SSE 契约与黄金向量：[`contracts/harness-sse-v1.schema.json`](../contracts/harness-sse-v1.schema.json)、[`contracts/golden-vectors.v1.json`](../contracts/golden-vectors.v1.json)
  - 免部署浏览器宿主联调模拟器：[`examples/mfe-host-sandbox/index.html`](../examples/mfe-host-sandbox/index.html)
  - 脱离 FyraBase 的独立 AI BFF 示例：[`examples/standalone-ai-chat-bff/server.mjs`](../examples/standalone-ai-chat-bff/server.mjs)
  - Go 后端 OIDC 验签、30s 验票、二级模块与铃铛示例：[`examples/go-oidc-embed-bell/main.go`](../examples/go-oidc-embed-bell/main.go)
- **底层平台参考基线**：
  - 控制面主仓 `fyraxbase`：`ADR-001`（四级混合资源供给与分账）、`ADR-005`（四层主体/组织/工作区/团队）、`ADR-014`（应用商店三正交面与离线签名包）、`ADR-015`（门户清单 SSOT 与 `from-manifest` 一键纳管）。
  - 智能体运行时与桌面旗舰仓 `fyraharness`（基线 `dsh-v0.3.0-rc.2`）：`ADR-006`（单核双形态平台）、`ADR-009`（三端工作台与云同步）、`ADR-010`（三层 SDK）、`ADR-012`（独立三适配器 Server Mode）、`ADR-013`（双轨执行引擎）、`ADR-014`（MCP / Page Bridge 零摩擦赋能）。
