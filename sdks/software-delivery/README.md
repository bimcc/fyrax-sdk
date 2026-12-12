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

客户端仅在用户决定下载时请求 `downloadUrl`。官网读取 `GET /api/v1/catalog` 的 `releases`，下载来源用 `source=website`。下载请求数与安装成功数分开统计。临时存储跳转地址不能持久化。更新说明仅按文本渲染。安装前由宿主核对文件大小、SHA-256（小写十六进制）、SHA-512（Base64）和受信任的发布者签名。SDK 仅查询元数据，不执行下载或安装。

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
