---
name: Agent 跨仓交付回执 (Agent Integration Receipt)
about: FyraBase / FyraX-Web / FyraHarness 底座侧编程代理完成接入支持并跑通全部门禁后的标准化交付回执
labels: agent-handoff, ready-for-consumer
---

```yaml
schema: fyra.agent-handoff.receipt.v1
request_issue: "#<issue-number>"
base_repo: "liao/fyraxbase" # liao/fyraxbase | liao/fyrabox | liao/fyraharness
commit_sha: "<full-or-short-git-sha>"
release_tag: "" # 如 v2-core-rXX 或 sdk/go/v1.x.x
sdk_versions:
  go_sdk: "git.bimcc.com/liao/fyraxbase/sdk/go@v1.0.0"
  ts_sdk: "@fyraxbase/sdk@2.0.0"
staging_base_url: "https://fyra.bimcc.com:8444"
openapi_contract_path: "backend/contracts/openapi-v2-core.yaml"
status: "ready" # ready | partial | rejected
```

### 1. 已完成变更摘要
- 变更文件与端点：
- 数据库迁移（如有）：
- 配置/白名单生效情况（严禁在 Issue 中粘贴明文 `client_secret` 或生产密钥，密钥通过安全渠道另行交付）：

### 2. 门禁与实测证据
- [ ] `npm run gate:go` PASS
- [ ] `npm run gate:openapi` PASS
- [ ] `npm run gate:web` PASS
- [ ] 联调环境实测输出：
```text
# 粘贴脱敏后的实测命令与关键输出
```

### 3. 消费方代理下一步操作指引
1. 升级 SDK / 拉取最新契约：`...`
2. 配置环境变量（`FYRA_BASE_URL`、`FYRA_CLIENT_ID`、`FYRA_CLIENT_SECRET`）
3. 执行接入验收并在本 Issue 回复闭环结果。
