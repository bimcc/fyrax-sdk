# `@fyraopen/ai-chat-vue`

Commercial-grade Vue 3 AI Chat component library (`FyraAiChatBox`, `FyraHarnessChat`, `FyraMarkdownContent`, `FyraActiveModelPill`) and zero-dependency `createHarnessClient` SSE client — **zero FyraBase coupling**.

## Three Ways to Use

1. **UI-Only with Any Custom AI Backend (`transport` prop — Zero FyraBase, Zero FyraHarness)**:
   Plug in your own REST/SSE/OpenAI/LangChain/Dify/FastGPT backend via `<FyraHarnessChat :transport="myTransport" />` while keeping the complete commercial UI (session sidebar, archive vs permanent delete confirmation dialog, archived sessions tab, context scope picker, multimodal attachments, safe Markdown renderer, streaming stop).
2. **Standalone FyraHarness Server Mode (Zero FyraBase)**:
   Use `credentials`, `authHeaders` / `getAuthHeaders()`, and generic `scopeContext` (`scope_context`) with your own BFF (`HARNESS_AUTH_MODE=trusted-bff` HMAC or OIDC). Raw LLM provider API keys (`x-deepseek-api-key`, `x-openai-api-key`, `x-api-key`, `sk-...`) remain strictly blocked in browser code.
3. **Full Fyra Suite**:
   Connect directly to same-origin BFF with `credentials="include"` and optional `show-model-pill` (`FyraActiveModelPill`).

## Installation

```bash
# Public GitLab fyraopen registry (no token required):
# npm config set @fyraopen:registry https://git.bimcc.com/api/v4/groups/693/-/packages/npm/
npm install @fyraopen/ai-chat-vue vue
```

```ts
import { FyraHarnessChat } from "@fyraopen/ai-chat-vue";
import "@fyraopen/ai-chat-vue/style.css";
```

### Example: Standalone Custom Transport (No FyraBase / No Harness Required)

```vue
<template>
  <FyraHarnessChat
    mode="full"
    title="ERP 智能助手"
    :show-session-sidebar="true"
    :allow-archive="true"
    :scope-context="{ domain: 'erp', orderId: 'WO-2026-0088' }"
    :transport="customTransport"
  />
</template>

<script setup lang="ts">
import { FyraHarnessChat, type HarnessCustomTransport } from "@fyraopen/ai-chat-vue";
import "@fyraopen/ai-chat-vue/style.css";

const customTransport: HarnessCustomTransport = async (req) => {
  const res = await fetch("/my-erp-ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: req.prompt,
      sessionId: req.sessionId,
      scope: req.scopeContext,
    }),
    signal: req.signal,
  });
  const data = await res.json();
  return { text: data.answer, model: data.model, provider: "my-erp-ai" };
};
</script>
```

## License

[MIT](LICENSE)
