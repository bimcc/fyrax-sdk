# `@fyraopen/theme-tokens`（ADR-011 L1.5 轻量样式令牌包）

适用于**不采用 Fyra 工作台外壳、但希望与 FyraX 生态保持视觉风格与明暗主题一致**的第三方系统（零框架依赖，Vue / React / Angular / 原生 HTML 通用）。

```bash
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/theme-tokens
```

```ts
import "@fyraopen/theme-tokens/tokens.css";
import { applyFyraThemeTokens } from "@fyraopen/theme-tokens";
import { createFyraEmbedBridge } from "@fyraopen/fyrax-sdk/embed";

createFyraEmbedBridge({
  allowedHostOrigins: ["https://fyrax.bimcc.com", "https://fyra.bimcc.com:8444"],
  onInitContext(ctx) {
    applyFyraThemeTokens({
      theme: ctx.theme,
      accentColor: ctx.accentColor,
      tokens: ctx.themeTokens,
    });
  },
  onThemeChange(theme, _origin, accentColor) {
    applyFyraThemeTokens({ theme, accentColor });
  },
});
```
