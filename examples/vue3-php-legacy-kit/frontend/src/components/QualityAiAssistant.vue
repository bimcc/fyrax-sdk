<template>
  <section class="quality-ai-assistant" :data-mode="mode" :data-module="moduleKey">
    <FyraHarnessChat
      :api-base-url="resolvedApiBaseUrl"
      app-id="legacy-quality-php"
      agent-preset-id="quality-inspection-assistant"
      :mode="mode === 'embedded' ? 'compact' : 'full'"
      :theme="theme"
      :title="moduleKey === 'safety' ? '安全隐患治理 AI 助手' : '工程质量巡检 AI 助手'"
      subtitle="只读查询台账 · 沙箱建议不自动落库"
      credentials="include"
      :scope-context="scopeContext"
      :suggested-prompts="suggestedPrompts"
    />
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { FyraHarnessChat } from "@fyraopen/ai-chat-vue";
import type { LegacyModuleKey } from "../fyraEmbed";

const props = withDefaults(
  defineProps<{
    /** `"embedded"` when hosted inside FyraX iframe; `"standalone"` when running directly via PHP BFF. */
    mode?: "standalone" | "embedded";
    moduleKey?: LegacyModuleKey;
    workspaceId: string;
    workspaceName?: string;
    tenantId?: string;
    theme?: "light" | "dark";
    /** Override PHP BFF proxy path (defaults to same-origin PHP Trusted-BFF proxy). */
    bffBaseUrl?: string;
  }>(),
  {
    mode: "standalone",
    moduleKey: "quality",
    workspaceName: "",
    tenantId: "",
    theme: "light",
    bffBaseUrl: "/api/harness-bff-proxy.php/api/dsh/v1",
  }
);

const resolvedApiBaseUrl = computed(() => props.bffBaseUrl);

const scopeContext = computed(() => ({
  domain: "construction_quality_safety",
  module_key: props.moduleKey,
  workspace_id: props.workspaceId,
  ...(props.workspaceName ? { workspace_name: props.workspaceName } : {}),
  ...(props.tenantId ? { tenant_id: props.tenantId } : {}),
  runtime_mode: props.mode,
}));

const suggestedPrompts = computed(() =>
  props.moduleKey === "safety"
    ? [
        "汇总当前项目部未闭环的高风险安全隐患",
        "列出本周逾期未复核的安全整改单",
      ]
    : [
        "查询当前标段最近 7 天未闭环的质量巡检问题",
        "按工序统计本月质量验收一次通过率",
      ]
);
</script>

<style scoped>
.quality-ai-assistant {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 520px;
}
</style>
