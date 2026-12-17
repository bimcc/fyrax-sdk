# ADR-018：通用 AI 成果生成引擎、多格式编译与两级动态文档演进规范（公开镜像）

- **状态**：定稿生效（Approved & Active — v1.0）
- **Authoritative Source**：`fyraxbase/docs/architecture/ADR-018-ai-deliverable-generation-and-two-tier-dynamic-documents.md`
- **机器可读契约**：[`contracts/report-ir-v1.schema.json`](../contracts/report-ir-v1.schema.json)
- **关联规范**：[`ADR-011`](architecture-convergence-charter.md)、[`ADR-012`](architecture-app-scope-and-surfaces.md)、[`ADR-013`](architecture-document-tool-paradigm.md)、[`ADR-017`](architecture-desktop-login-convergence.md)

---

## 1. 核心架构定位

将工作台与 AI 助手的报告生成能力从「固定模板 PPT 插件」抽象为全生态通用的 **AI 成果生成与交付管道**：

1. **统一结构化中间表示 (`fyra.report-ir.v1`)**：将「确定性业务数据采集 + AI 叙事编排」与「多格式文档渲染」解耦。AI 只负责组织章节结构、提炼执行摘要与给出风险建议，**严禁编造或篡改任何真实业务数字**。
2. **三类标准交付载体**：
   - **PPT 简报（`fyra.deck.v1`）**：交互式 16:9 演示、独立 `.html` 离线包、`.fdeck.json` 结构包与 A4 横版 PDF 打印；
   - **Word 报告（`.docx`）**：符合 ECMA-376 WordprocessingML 标准，内嵌 CJK 字体、结构化表格与 `docProps/custom.xml` 血缘配方；
   - **Excel 台账（`.xlsx`）**：符合 ECMA-376 SpreadsheetML 标准，含多工作表、表头样式、冻结窗格与真实可执行 `=SUM(...)` / `=COUNTA(...)` 公式。
3. **显式目录直存 `FyraFileBox`**：通过标准 `embed-ticket` → `/api/filebox/auth/embed-exchange` → `/api/filebox/v1/spaces` & `/containers/{id}/entries` → `/api/filebox/v1/ecosystem/import-artifact` 事务链，将成果直接写入用户选定的个人或工作区网盘目录。

---

## 2. 两级动态演进模型（严格对齐 ADR-013）

| 动态级别 | 对应 ADR-013 归属层 | 机制说明 | 承载系统 |
|---|---|---|---|
| **级别 A · 配方按需重算 (`Recipe-Backed Refresh`)** | Tier 1 个人云盘 / Tier 2A 工作区普通目录（`file_backed`） | 在产物内嵌 `fyra.report-recipe.v1`（工作区、数据来源、筛选意图与时间），普通文件即可随时下载外发，下次打开时支持一键拉取最新数据生成新版本，不破坏历史档案 | `FyraX-Web`、`FyraHarness`、`FyraFileBox` |
| **级别 B · 受控活文档实体 (`Live Governed Entity`)** | Tier 2B 工作区受控业务实体（`domain_governed`） | 显式升格至 `FyraOffice` 受控域：Word 通过 `FyraWord` `{{fieldId}}` 绑定工作区数据源，Excel 通过 `FyraXSheet` `DataAccessHub` 连接器实时刷新；审批定版后自动投影不可变交付件至工作区 FileBox 归档目录 | `FyraOffice`（`FyraWord` + `FyraXSheet`） |

---

## 3. 接入契约要点

- **文件血缘属性**：写入 `.docx` / `.xlsx` 的 `docProps/custom.xml` 统一携带 `fyra_report_schema`、`fyra_report_preset`、`fyra_workspace_id`、`fyra_generated_at`、`fyra_recipe_json` 属性，不破坏 Microsoft Office / WPS 打开兼容性。
- **权限与作用域红线**：
  - 严禁静默跨工作区上传或将本机/工作区数据无提示写入非目标空间；
  - 所有网盘读写必须走调用方当前登录身份的实时 ACL 与配额校验；
  - 面向终端用户的界面不得暴露内部协议名、字段代码或架构黑话。
