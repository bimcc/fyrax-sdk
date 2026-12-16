# `@fyraopen/ai-chat-widget`

Zero-framework, Shadow DOM encapsulated AI Chat Web Component (`<fyra-ai-chat>`) — drop into **any HTML / React / Angular / jQuery / server-rendered page** with a single `<script>` tag and **zero FyraBase dependency**.

## Single-Script Quick Start (Zero Framework, Zero FyraBase)

```html
<script src="fyra-ai-chat-widget.iife.js"></script>

<fyra-ai-chat
  id="erp-ai"
  api-base="/api/dsh/v1"
  app-id="erp-workorder"
  credentials="same-origin"
  mode="drawer"
  show-trigger="true"
  trigger-label="AI 助手"
  allow-archive="true"
  scope-context='{"domain":"erp","orderId":"WO-2026-0088"}'
></fyra-ai-chat>

<script>
  const chat = document.getElementById("erp-ai");
  // Optional: inject host BFF/JWT auth headers dynamically (provider API keys remain blocked)
  chat.getAuthHeaders = async () => ({
    Authorization: "Bearer " + window.myAppSessionJwt,
  });
  // Optional: or plug in your own non-Harness AI backend directly via chat.transport
  // chat.transport = async (req) => ({ text: "Custom reply for " + req.prompt });
</script>
```

## Installation (ESM / Bundler)

```bash
# Public GitLab fyraopen registry (no token required):
npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/ai-chat-widget
# Note: Both the default ESM entry and the standalone IIFE bundle embed Vue internally
# with zero external "vue" imports — safe in React, Angular, Svelte, or vanilla Vite apps.
```

```ts
import { registerFyraAiChatElement } from "@fyraopen/ai-chat-widget";
registerFyraAiChatElement();
```

## Supported Standalone Attributes & JS Properties

| Attribute / Property | Description |
| :--- | :--- |
| `api-base` | BFF or FyraHarness Server Mode base URL (default `/api/dsh/v1`) |
| `credentials` | Fetch credential mode: `include` (default), `same-origin`, or `omit` |
| `scope-context` / `el.scopeContext` | JSON string attribute or JS object forwarded as `scope_context` |
| `auth-headers` / `el.authHeaders` | Host-app BFF/JWT auth headers (raw LLM provider API keys blocked) |
| `el.getAuthHeaders` | Async/sync getter returning per-request host auth headers |
| `allow-archive` | Enable archive vs permanent delete confirmation dialog (default `true`) |
| `show-session-sidebar` | Enable collapsible session sidebar in `inline` mode (default `false`) |
| `el.transport` | Custom AI backend transport for UI-only usage without FyraHarness |

## License

[MIT](LICENSE)
