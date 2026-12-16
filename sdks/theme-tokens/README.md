# `@fyraopen/theme-tokens`（ADR-011 L1.5 轻量样式令牌包）

适用于**不采用 Fyra 工作台外壳、但希望与 FyraX 生态保持视觉风格与明暗主题一致**的第三方系统（零框架依赖，Vue / React / Angular / 原生 HTML 通用）。

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/theme-tokens
```

```ts
import "@fyraopen/theme-tokens/tokens.css";
import { applyFyraThemeTokens } from "@fyraopen/theme-tokens";
import {
  createFyraEmbedAuthController,
  FYRA_DESKTOP_APP_ORIGIN,
} from "@fyraopen/fyrax-sdk/embed";

const embedAuth = createFyraEmbedAuthController({
  allowedHostOrigins: ["https://fyrax.bimcc.com", FYRA_DESKTOP_APP_ORIGIN],
  async exchangeTicket(ticket, ctx) {
    applyFyraThemeTokens({
      theme: ctx?.theme ?? "light",
      accentColor: ctx?.accentColor,
      tokens: ctx?.themeTokens,
    });
    const res = await fetch("/api/auth/embed-exchange", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, workspaceId: ctx?.workspaceId }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },
  onThemeChange(theme, _origin, accentColor) {
    applyFyraThemeTokens({ theme, accentColor });
  },
});

await embedAuth.bootstrap();
```
