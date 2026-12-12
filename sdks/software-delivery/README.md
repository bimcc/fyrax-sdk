# 统一软件更新与在线模块权益（试点）

零运行时依赖，ESM，Node.js 20+，附 [TypeScript 类型](src/index.d.ts)。本包处于源码试点阶段，尚未发布 npm。可从 SDK 仓库根目录执行 `npm --prefix sdks/software-delivery test`，或在业务仓通过本地 `file:` 依赖接入 `@fyraopen/software-delivery`。

## 1. 匿名检查公开版本

```sh
node examples/software-delivery/check-update.mjs https://releases.example fyraxconvert-desktop 1.0.0 windows x64 stable
```

示例中的 `.example` 域名需替换为实际服务源地址（协议、主机及可选端口）。使用 HTTPS，本机联调允许 HTTP 回环地址。客户端从可信配置读取发布中心地址；不要复用附带用户登录态的 HTTP 客户端。

| 安装包 `package` | FyraBase `appKey` | 官网 ID | 本地许可产品 ID |
| --- | --- | --- | --- |
| `fyraxconvert-desktop` | `fyraconvert` | `fyraxconvert` | `fyrax3d-convert` |
| `fyraspan-desktop` | `fyraspan` | `fyraspan` | `fyraspan` |
| `fyrax-desktop` | `fyrax` | `fyrax` | 暂未映射 |

`DELIVERY_TARGETS` 只用于产品标识对照。产品、模块、输入输出能力包、许可版本与并发席位分别判断；例如企业并发版不能推断为旗舰版。

```js
import { checkForUpdate } from "@fyraopen/software-delivery";

const update = await checkForUpdate({
  origin: releaseOrigin, package: "fyraxconvert-desktop", version: installedVersion,
  platform: "windows", arch: "x64", channel: "stable",
});
if (update.updateAvailable) {
  const { release } = update;
  const download = new URL(release.downloadUrl, releaseOrigin);
  download.searchParams.set("source", "client");
  showUpdate(release.version, release.notes.zh, download.href);
}
```

`GET /api/v1/updates/check` 按 `package`、`platform`（`windows` / `linux` / `macos`）、`arch`（`x64` / `arm64`）、`channel`（默认 `stable`，可显式选 `beta`）和 `version`（例如 `1.0.0`）检查。发布中心按语义化版本比较。无更新返回 `{updateAvailable:false}`，有更新返回 `{updateAvailable:true,release}`。接口失败应显示“检查失败”，不能当作“已是最新版”。

客户端仅在用户决定下载时请求 `downloadUrl`。官网读取 `GET /api/v1/catalog` 的 `releases`，下载来源用 `source=website`。下载请求数与安装成功数分开统计。临时存储跳转地址不能持久化。更新说明仅按文本渲染。`checkForUpdate` 仅查询元数据；自行下载时核对文件大小、SHA-256（小写十六进制）和 SHA-512（Base64）。

### Node.js / Electron 主进程下载

在主进程中使用 Node.js 20+ 的原生 `fetch`。从应用可信配置读取发布中心、对象存储来源和本地目录，勿让渲染进程直接指定文件路径或下载来源。

```js
import { downloadUpdate } from "@fyraopen/software-delivery/node";

const controller = new AbortController(); // 用户取消时调用 controller.abort()
const result = await downloadUpdate({
  origin: "https://releases.example", package: "fyraxconvert-desktop", version: installedVersion,
  platform: "windows", arch: "x64", channel: "stable", directory: privateUpdateDirectory,
  allowedDownloadOrigins: ["https://objects.example"], signal: controller.signal,
});
if (result.updateAvailable) {
  // result.path 为已核验文件的绝对路径，result.release 为本次下载对应的公开版本。
  await verifyPublisherSignature(result.path); // 宿主提供平台签名校验
}
```

`downloadUpdate` 会重新查更，无更新返回 `{updateAvailable:false}`。有更新时，通过 `source=client` 匿名下载，流式核对大小和两种摘要，成功返回 `{updateAvailable:true,release,path}`。只保存文件，不执行安装。请按实际下载的版本展示信息，安装前由宿主校验受信任的发布者签名。

- 发布中心直下可省略 `allowedDownloadOrigins`。RustFS 等签名下载仅允许一次跳转，目标来源须精确列入数组，包括协议、主机和非默认端口。填写实际文件来源（按桶域名访问时须包括桶名），不填路径、查询参数或管理控制台地址。HTTPS 不允许降级为 HTTP；本机开发可用 `http://127.0.0.1:端口`。
- 使用应用专属且支持硬链接的本地目录。文件校验通过后才以 `release.filename` 原子创建，不覆盖已有文件。重名时由宿主选择其他目录或处理旧文件。失败、取消或校验错误会清理本次临时文件。
- 默认查更超时 10 秒，文件传输超时 15 分钟。传入 `signal` 时由调用方控制整个操作的取消和超时；取消会抛出 `AbortError`。对象存储签名跳转地址不出现在返回结果或错误消息中。

## 2. 已登录用户的在线权益

复用 [FyraBase 登录](../../docs/fyraxbase-backend-guide.md)，从可信会话提取租户 UUID `tenantId` 和十进制字符串 `userId`，切换账号或租户后重建客户端。使用 OIDC 时，用户访问令牌必须属于目标 `appKey` 对应的客户端。只读示例通过进程环境注入 `FYRA_TENANT_ID`、`FYRA_USER_ID` 和短期 `FYRA_ACCESS_TOKEN`，不在命令行传入令牌。

```sh
node examples/software-delivery/check-module.mjs https://base.example fyraconvert pack:bim-rvt
node examples/software-delivery/check-module.mjs https://base.example fyraspan viewer-lite
```

```js
import { createModuleRewardsClient } from "@fyraopen/software-delivery";

const rewards = createModuleRewardsClient({
  origin: baseOrigin, tenantId, userId, getAccessToken: () => session.userAccessToken(),
});
const target = { appKey: "fyraconvert", moduleKey: "pack:bim-rvt" };
const offer = await rewards.get(target);
if (!offer.allowed && offer.pointsCost > 0 && offer.balance >= offer.pointsCost) {
  showRedemptionOffer(offer.pointsCost, offer.durationSeconds);
}

// 仅在用户确认兑换后调用。每次确认生成并保存一个 UUID，超时重试复用原值。
async function redeemConfirmed(requestId) {
  await rewards.redeem({ ...target, requestId });
  return rewards.get(target);
}
```

| 客户端方法 | 触发条件 | 结果 |
| --- | --- | --- |
| `get(target)` | 准备使用模块时实时查询 | `source` 为 `none`、`login_free` 或 `points`；积分权益还包含 `validUntil` |
| `checkIn()` | 登录成功后或用户主动签到 | 北京时间每日只记一次，`credited` 为本次实际增加的积分 |
| `bindReferral(inviteCode)` | 被邀请人首次有效使用之前接受邀请 | 绑定一次，分享点击、登录或下载安装均不发奖 |
| `redeem({ ...target, requestId })` | 用户明确确认后 | 相同请求号重试返回原回执，回执不代表当前可用 |

真实使用成功后，只有已登记的业务后端可以上报使用事件。业务后端应复核原有业务权限，并以当前登录者身份重新查询租户、用户、应用和模块的权益。活动返回 `allowed:true` 只允许在线使用该模块，不能替代数据访问权限。活动未开通、请求失败、身份不匹配或权益已过期时不新增活动权益，已购授权仍按原有规则生效。

离线试用及付费单机授权需要有效本地许可；企业并发授权由 License Server 管理。禁止将下载记录、签到积分或在线查询结果转换为离线许可。活动积分与现金、AI 点数和转换额度分账。

接口的非 200 状态会抛出 `DeliveryError`，可读取 `status`；格式异常抛出 `TypeError` 或 JSON 解析错误。默认超时 10 秒，也可由调用方提供 `AbortSignal` 控制取消和超时。
