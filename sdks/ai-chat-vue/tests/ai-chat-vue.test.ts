import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import {
  DSH_SSE_PROTOCOL,
  FyraActiveModelPill,
  FyraAiChatBox,
  FyraHarnessChat,
  FyraMarkdownContent,
  HarnessClientError,
  assertNoForbiddenCredentialHeaders,
  assertNoProviderApiKeyHeaders,
  createHarnessClient,
  parseSafeMarkdown,
  type ChatContextScope,
  type ChatMoveSessionProjectPayload,
  type ChatNewSessionPayload,
  type ChatPinSessionPayload,
  type ChatRenameSessionPayload,
  type ChatSessionItem,
  type ChatSessionProject,
  type HarnessCustomTransport,
  type HarnessProposal,
  type HarnessToolEventPayload,
} from '../src/index.ts';

function createSseStream(chunks: string[], delayMs = 0): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

async function flush(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
    await nextTick();
  }
}

function mountVue(
  renderFn: () => ReturnType<typeof h>,
): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const Host = defineComponent({
    name: 'TestHost',
    setup() {
      return renderFn;
    },
  });
  const app = createApp(Host);
  app.mount(el);
  return {
    el,
    unmount() {
      app.unmount();
      el.remove();
    },
  };
}

describe('@fyraopen/ai-chat-vue', () => {
  beforeEach(() => {
    try {
      window.localStorage?.clear();
    } catch {
      // ignore
    }
  });

  it('1. Exports all core components & safe markdown parser cleanly', () => {
    expect(FyraAiChatBox).toBeTruthy();
    expect(FyraHarnessChat).toBeTruthy();
    expect(FyraActiveModelPill).toBeTruthy();
    expect(FyraMarkdownContent).toBeTruthy();
    expect(DSH_SSE_PROTOCOL).toBe('rafter.dsh.sse.v1');

    const ast = parseSafeMarkdown('### 标题\n\n- **安全** [链接](javascript:alert(1))');
    expect(ast.length).toBe(2);
    expect(ast[0]?.type).toBe('heading');
    expect(ast[1]?.type).toBe('list');
  });

  it('2. FyraAiChatBox renders compact/dark modes, starters, markdown & emits send/clear/stop', async () => {
    const sent: unknown[] = [];
    let stopped = 0;
    let cleared = 0;
    const chatRef = ref<InstanceType<typeof FyraAiChatBox> | null>(null);
    const streaming = ref(false);
    const messages = ref<Array<Record<string, unknown>>>([]);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        ref: chatRef,
        mode: 'compact',
        theme: 'dark',
        title: '企业 AI 助手',
        showModelPill: false,
        streaming: streaming.value,
        messages: messages.value,
        starters: [{ id: 's1', title: '汇总文档', desc: '按目录统计', prompt: '请汇总当前目录文档' }],
        onSend: (payload: unknown) => sent.push(payload),
        onStop: () => {
          stopped += 1;
        },
        onClear: () => {
          cleared += 1;
        },
      }),
    );

    try {
      await flush();
      const root = mounted.el.querySelector('[data-fyra-chatbox="true"]');
      expect(root).not.toBeNull();
      expect(root?.classList.contains('is-compact')).toBe(true);
      expect(root?.classList.contains('is-dark')).toBe(true);

      const starterBtn = mounted.el.querySelector('[data-chatbox-starter="s1"]') as HTMLButtonElement | null;
      expect(starterBtn).not.toBeNull();
      starterBtn?.click();
      await flush();
      expect(sent).toEqual([{ prompt: '请汇总当前目录文档', attachments: [] }]);

      messages.value = [
        { id: 'u1', role: 'user', content: '**原文保持不解析**' },
        { id: 'a1', role: 'assistant', content: '## 汇总结果\n\n共有 **12 份** 文件。', streaming: true },
      ];
      streaming.value = true;
      await flush();

      expect(mounted.el.querySelector('[data-fyra-markdown="true"] h2')?.textContent).toContain('汇总结果');
      expect(mounted.el.querySelector('[data-chatbox-msg-role="user"] strong')).toBeNull();

      const stopBtn = mounted.el.querySelector('[data-chatbox-stop="true"]') as HTMLButtonElement | null;
      expect(stopBtn).not.toBeNull();
      stopBtn?.click();
      expect(stopped).toBe(1);

      streaming.value = false;
      await flush();
      const clearBtn = mounted.el.querySelector('[data-chatbox-clear="true"]') as HTMLButtonElement | null;
      clearBtn?.click();
      expect(cleared).toBe(1);
    } finally {
      mounted.unmount();
    }
  });

  it('3. harnessClient enforces browser credential guard against Authorization, x-api-key, supplier keys, and sk-* tokens', async () => {
    const syntheticKey = 'sk-' + 'demo'.repeat(7);
    const forbiddenCases: Array<Record<string, string>> = [
      { Authorization: 'Bearer token1234567890' },
      { 'x-api-key': 'any-value' },
      { 'x-openai-api-key': 'any-value' },
      { 'x-anthropic-api-key': 'any-value' },
      { 'X-DeepSeek-API-Key': 'any-value' },
      { 'X-Client-Secret': 'plain' },
      { 'X-Custom-Header': syntheticKey },
    ];

    for (const headers of forbiddenCases) {
      expect(() => assertNoForbiddenCredentialHeaders(headers)).toThrow(HarnessClientError);
      expect(() => createHarnessClient({ headers })).toThrow(/forbidden/i);
    }

    const fetchMock = vi.fn();
    const client = createHarnessClient({ fetchImpl: fetchMock });
    await expect(
      client.listPresets('fyrafilebox', { headers: { 'x-api-key': 'leaked' } }),
    ).rejects.toThrow(HarnessClientError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('4. harnessClient implements listPresets, sessions CRUD, streamChat, streamRun, and cancelRun', async () => {
    const requests: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const parsedBody =
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      requests.push({ url, method, body: parsedBody });

      if (url.includes('/presets')) {
        return new Response(
          JSON.stringify({ presets: [{ id: 'file-copilot', name: '文档知识助手', app_id: 'fyrafilebox' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'GET' && url.endsWith('/sessions?app_id=fyrafilebox')) {
        return new Response(
          JSON.stringify({ sessions: [{ session_id: 'sess-1', title: '图纸问答', turn_count: 2 }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'GET' && url.endsWith('/sessions/sess-1')) {
        return new Response(
          JSON.stringify({
            session: {
              session_id: 'sess-1',
              title: '图纸问答',
              turn_count: 1,
              messages: [{ id: 'm1', role: 'user', content: '查合同' }],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'DELETE' && url.endsWith('/sessions/sess-1')) {
        return new Response(JSON.stringify({ ok: true, cleared: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/runs/run-99/cancel')) {
        return new Response(JSON.stringify({ ok: true, run_id: 'run-99', status: 'cancelling' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/runs')) {
        const sse = createSseStream([
          'event: run.started\ndata: {"run_id":"run-99","session_id":"sess-1"}\n\n',
          'event: proposal.ready\ndata: {"proposal_id":"prop-1","title":"归档提案","summary":"移动 3 个文件","canApply":true}\n\n',
          'event: run.completed\ndata: {"run_id":"run-99"}\n\n',
        ]);
        return new Response(sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1/',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(client.baseUrl).toBe('/api/dsh/v1');

    const presets = await client.listPresets('fyrafilebox');
    expect(presets).toHaveLength(1);
    expect(presets[0]?.id).toBe('file-copilot');

    const sessions = await client.listSessions({ appId: 'fyrafilebox' });
    expect(sessions[0]?.sessionId).toBe('sess-1');

    const detail = await client.getSession('sess-1');
    expect(detail.messages).toHaveLength(1);

    const deleted = await client.deleteSession('sess-1');
    expect(deleted.cleared).toBe(true);

    const runEvents = [];
    for await (const ev of client.streamRun({
      sessionId: 'sess-1',
      prompt: '整理归档',
      appId: 'fyrafilebox',
      activeAppContext: { folderId: 'f-42' },
    })) {
      runEvents.push(ev);
    }

    const proposalEv = runEvents.find((e) => e.type === 'proposal.ready');
    expect(proposalEv?.type).toBe('proposal.ready');
    if (proposalEv?.type === 'proposal.ready') {
      expect(proposalEv.canApply).toBe(false);
      expect(proposalEv.proposal.canApply).toBe(false);
      expect(proposalEv.proposal.sandboxOnly).toBe(true);
    }

    const cancelled = await client.cancelRun('run-99', 'test');
    expect(cancelled.ok).toBe(true);
    expect(cancelled.status).toBe('cancelling');
  });

  it('5. FyraHarnessChat streams SSE chunks, injects async contextProvider + setContext, and renders custom #proposal-confirm slot', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (typeof init?.body === 'string') {
        capturedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }
      expect(url).toMatch(/^\/api\/dsh\/v1\/sessions\/[^/]+\/chat$/);
      expect(init?.credentials).toBe('include');

      const sse = createSseStream([
        ': keepalive\n\n',
        'event: run.started\ndata: {"run_id":"run-chat-1","session_id":"sess-filebox-1","engine":"deepseek-agent"}\n\n',
        'event: tool.call\ndata: {"tool_name":"filebox_search","call_id":"c1","summary":"检索当前目录"}\n\n',
        'event: tool.result\ndata: {"tool_name":"filebox_search","call_id":"c1","ok":true,"summary":"命中 4 份文档"}\n\n',
        'event: message.delta\ndata: {"delta":"共找到 **4 份** 相关文档"}\n\nevent: delta\n',
        'data: {"delta":"，并已生成安全分类提案。"}\n\n',
        'event: proposal.ready\ndata: {"proposal_id":"prop-fb-7","title":"自动打标签提案","summary":"为 4 份安全检查报告添加 [已复核] 标签","diff_lines":["+ 标签: 已复核 (4 文件)"]}\n\n',
        'event: done\ndata: {"engine":"deepseek-agent","memory_turns":1}\n\n',
      ]);
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const proposals: HarnessProposal[] = [];
    const toolEvents: HarnessToolEventPayload[] = [];
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);

    const mounted = mountVue(() =>
      h(
        FyraHarnessChat,
        {
          ref: harnessRef,
          client,
          appId: 'fyrafilebox',
          agentPresetId: 'file-copilot',
          sessionId: 'sess-filebox-1',
          mode: 'compact',
          theme: 'light',
          title: 'FyraFileBox AI 助手',
          suggestedPrompts: [{ label: '总结当前目录', prompt: '总结当前目录核心文档' }],
          contextProvider: async () => ({
            route: '/files/folder-9',
            folderName: '安全巡检归档',
          }),
          onProposal: (p: HarnessProposal) => proposals.push(p),
          onTool: (t: HarnessToolEventPayload) => toolEvents.push(t),
        },
        {
          'proposal-confirm': ({
            proposal,
            dismiss,
          }: {
            proposal: HarnessProposal;
            dismiss: () => void;
          }) =>
            h('div', { 'data-custom-proposal': proposal.proposalId }, [
              h('span', { class: 'custom-title' }, `${proposal.title} (canApply=${String(proposal.canApply)})`),
              h('button', { type: 'button', 'data-dismiss-custom': 'true', onClick: dismiss }, '关闭'),
            ]),
        },
      ),
    );

    try {
      await flush();
      harnessRef.value?.setContext({ selectedFileIds: ['doc-1', 'doc-2'] });
      await harnessRef.value?.sendPrompt('总结当前目录并建议标签');
      await flush(8);

      expect(capturedBodies).toHaveLength(1);
      expect(capturedBodies[0]?.app_id).toBe('fyrafilebox');
      expect(capturedBodies[0]?.agent_preset_id).toBe('file-copilot');
      expect(capturedBodies[0]?.active_app_context).toEqual({
        appId: 'fyrafilebox',
        agentPresetId: 'file-copilot',
        route: '/files/folder-9',
        folderName: '安全巡检归档',
        selectedFileIds: ['doc-1', 'doc-2'],
      });

      expect(mounted.el.textContent).toContain('共找到');
      expect(mounted.el.textContent).toContain('4 份');
      expect(mounted.el.textContent).toContain('并已生成安全分类提案。');
      expect(toolEvents.some((e) => e.phase === 'call' && e.toolName === 'filebox_search')).toBe(true);
      expect(toolEvents.some((e) => e.phase === 'result' && e.ok === true)).toBe(true);
      expect(proposals).toHaveLength(1);
      expect(proposals[0]?.canApply).toBe(false);

      const customCard = mounted.el.querySelector('[data-custom-proposal="prop-fb-7"]');
      expect(customCard).not.toBeNull();
      expect(customCard?.textContent).toContain('自动打标签提案 (canApply=false)');

      const dismissBtn = mounted.el.querySelector('[data-dismiss-custom="true"]') as HTMLButtonElement | null;
      dismissBtn?.click();
      await flush();
      expect(mounted.el.querySelector('[data-custom-proposal="prop-fb-7"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('6. FyraHarnessChat stop() aborts in-flight SSE via AbortController, invokes cancelRun, and preserves partial content', async () => {
    let abortFired = false;
    const cancelCalls: string[] = [];
    let emitSecondChunk: (() => void) | null = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/runs/run-abort-1/cancel')) {
        cancelCalls.push(url);
        return new Response(JSON.stringify({ ok: true, status: 'cancelling' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      init?.signal?.addEventListener('abort', () => {
        abortFired = true;
      });

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'event: run.started\ndata: {"run_id":"run-abort-1","session_id":"sess-abort"}\n\n' +
                'event: delta\ndata: {"delta":"已输出的前半段内容"}\n\n',
            ),
          );
          emitSecondChunk = () => {
            try {
              controller.enqueue(encoder.encode('event: delta\ndata: {"delta":"不应出现"}\n\n'));
              controller.close();
            } catch {
              // stream already cancelled
            }
          };
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    const client = createHarnessClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        appId: 'generic',
        sessionId: 'sess-abort',
      }),
    );

    try {
      await flush();
      const sendPromise = harnessRef.value!.sendPrompt('生成一份很长的报告');
      await flush(8);

      expect(harnessRef.value?.streaming).toBe(true);
      expect(mounted.el.textContent).toContain('已输出的前半段内容');

      harnessRef.value?.stop();
      emitSecondChunk?.();
      await sendPromise;
      await flush(6);

      expect(abortFired).toBe(true);
      expect(cancelCalls).toContain('/api/dsh/v1/runs/run-abort-1/cancel');
      expect(harnessRef.value?.streaming).toBe(false);
      expect(mounted.el.textContent).toContain('已输出的前半段内容');
      expect(mounted.el.textContent).not.toContain('不应出现');
    } finally {
      mounted.unmount();
    }
  });

  it('7. FyraHarnessChat renders built-in sandbox-only proposal card, handles clear() session rotation, and blocks forbidden headers', async () => {
    const sessionChanges: string[] = [];
    const errors: Array<{ code: string; message: string }> = [];

    const fetchMock = vi.fn(async () => {
      const sse = createSseStream([
        'event: run.started\ndata: {"run_id":"run-def-1","session_id":"sess-default-1"}\n\n',
        'event: delta\ndata: {"delta":"已完成分析，请审阅提案。"}\n\n',
        'event: proposal.ready\ndata: {"proposal_id":"prop-def-1","title":"默认提案卡片","summary":"重命名 2 个文件夹","diff_lines":["- old -> new"]}\n\n',
        'event: run.completed\ndata: {"run_id":"run-def-1"}\n\n',
      ]);
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    const client = createHarnessClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        appId: 'fyrafilebox',
        sessionId: 'sess-default-1',
        onSessionChange: (id: string) => sessionChanges.push(id),
      }),
    );

    try {
      await flush();
      expect(harnessRef.value?.getSessionId()).toBe('sess-default-1');
      await harnessRef.value?.sendPrompt('整理文件夹');
      await flush(8);

      const proposalEl = mounted.el.querySelector('[data-harness-proposal="true"]');
      expect(proposalEl).not.toBeNull();
      expect(proposalEl?.getAttribute('data-can-apply')).toBe('false');
      expect(proposalEl?.textContent).toContain('沙箱预览 · 不可自动落库');
      expect(proposalEl?.textContent).toContain('默认提案卡片');

      harnessRef.value?.clear();
      await flush();
      expect(sessionChanges.length).toBeGreaterThanOrEqual(1);
      expect(harnessRef.value?.getSessionId()).not.toBe('sess-default-1');
    } finally {
      mounted.unmount();
    }

    const badRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const badMounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: badRef,
        headers: { Authorization: 'Bearer illegal-token-123456' },
        onError: (e: { code: string; message: string }) => errors.push(e),
      }),
    );
    try {
      await flush();
      await badRef.value?.sendPrompt('测试非法请求头');
      await flush();
      expect(errors).toHaveLength(1);
      expect(errors[0]?.code).toBe('forbidden_credential_header');
    } finally {
      badMounted.unmount();
    }
  });

  it('8. FyraAiChatBox renders collapsible left session sidebar with search, select, new, delete, collapse/expand & cloud sync', async () => {
    const events = {
      selected: [] as string[],
      deleted: [] as string[],
      created: 0,
      synced: 0,
    };
    const nowIso = new Date().toISOString();
    const sessions = ref<ChatSessionItem[]>([
      {
        id: 'sess-a',
        title: 'BIM 进度周报分析',
        preview: '已完成 Q3 关键节点偏差核算',
        updatedAt: nowIso,
        scopeLabel: 'FyraXCode Studio',
        appId: 'fyraxcode-studio',
        messageCount: 8,
        synced: true,
      },
      {
        id: 'sess-b',
        title: '合同归档与标签整理',
        preview: '扫描了 14 份施工补充协议',
        updatedAt: '2026-01-15T09:30:00.000Z',
        scopeLabel: '网盘',
        appId: 'fyrafilebox',
        messageCount: 3,
      },
    ]);
    const activeSessionId = ref('sess-a');
    const mode = ref<'full' | 'compact'>('full');
    const cloudSyncLoading = ref(false);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: mode.value,
        theme: 'dark',
        showModelPill: false,
        showSessionSidebar: true,
        sessions: sessions.value,
        activeSessionId: activeSessionId.value,
        showCloudSync: true,
        cloudSyncLoading: cloudSyncLoading.value,
        'onSelect-session': (id: string) => events.selected.push(id),
        'onNew-session': () => {
          events.created += 1;
        },
        'onDelete-session': (id: string) => events.deleted.push(id),
        'onSync-sessions': () => {
          events.synced += 1;
        },
      }),
    );

    try {
      await flush();
      const root = mounted.el.querySelector('[data-fyra-chatbox="true"]');
      expect(root?.classList.contains('has-sidebar')).toBe(true);
      expect(root?.classList.contains('is-dark')).toBe(true);

      const sidebar = mounted.el.querySelector('[data-chatbox-sidebar="true"]');
      expect(sidebar).not.toBeNull();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(2);
      expect(
        mounted.el.querySelector('[data-chatbox-session-item="sess-a"]')?.getAttribute('data-chatbox-session-active'),
      ).toBe('true');

      const searchInput = mounted.el.querySelector('[data-chatbox-session-search="true"]') as HTMLInputElement | null;
      searchInput!.value = '网盘';
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(1);

      searchInput!.value = '';
      searchInput!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(2);

      const rowBMain = mounted.el.querySelector(
        '[data-chatbox-session-item="sess-b"] .fyra-cb-session-main',
      ) as HTMLButtonElement | null;
      rowBMain?.click();
      await flush();
      expect(events.selected).toEqual(['sess-b']);

      const menuBtnB = mounted.el.querySelector(
        '[data-chatbox-session-menu-trigger="sess-b"]',
      ) as HTMLButtonElement | null;
      expect(menuBtnB).not.toBeNull();
      menuBtnB?.click();
      await flush();
      const delBtn = mounted.el.querySelector('[data-chatbox-delete-session="sess-b"]') as HTMLButtonElement | null;
      delBtn?.click();
      await flush();
      expect(events.deleted).toEqual([]);
      expect(mounted.el.querySelector('[data-chatbox-delete-dialog="true"]')).not.toBeNull();
      const confirmDelBtn = mounted.el.querySelector('[data-chatbox-confirm-delete="true"]') as HTMLButtonElement | null;
      confirmDelBtn?.click();
      await flush();
      expect(events.deleted).toEqual(['sess-b']);

      const newBtn = mounted.el.querySelector('[data-chatbox-new-session="true"]') as HTMLButtonElement | null;
      newBtn?.click();
      await flush();
      expect(events.created).toBe(1);

      const syncBtn = mounted.el.querySelector('[data-chatbox-sync-sessions="true"]') as HTMLButtonElement | null;
      syncBtn?.click();
      await flush();
      expect(events.synced).toBe(1);

      cloudSyncLoading.value = true;
      await flush();
      expect(syncBtn?.disabled).toBe(true);

      const collapseBtn = mounted.el.querySelector('[data-chatbox-toggle-sidebar="true"]') as HTMLButtonElement | null;
      collapseBtn?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).toBeNull();

      const reopenBtn = mounted.el.querySelector(
        '.fyra-cb-header-left [data-chatbox-toggle-sidebar="true"]',
      ) as HTMLButtonElement | null;
      reopenBtn?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).not.toBeNull();

      sessions.value = [];
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-session-empty="true"]')).not.toBeNull();

      mode.value = 'compact';
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('9. FyraAiChatBox Context Scope Picker opens upward, searches (>5 items), selects, dismisses on Escape/outside click, and coexists with attachments & #composer-left slot', async () => {
    const TINY_PNG =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const scopes: ChatContextScope[] = [
      { id: 'ws-global', label: 'AI 工作台', group: '工作台', appId: 'fyrax-web', description: '跨应用通用智能体', badge: '默认' },
      { id: 'app-studio', label: 'FyraXCode Studio', group: '业务应用', appId: 'fyraxcode-studio', description: '低代码画布与应用装配' },
      { id: 'app-filebox', label: 'FyraFileBox 网盘', group: '业务应用', appId: 'fyrafilebox', description: '企业图纸与文档知识库' },
      { id: 'app-chat', label: '消息协作', group: '业务应用', appId: 'fyrachat', description: '团队频道与会议纪要' },
      { id: 'proj-alpha', label: '智慧园区一期', group: '项目', projectKey: 'PROJ-ALPHA', badge: '在建' },
      { id: 'proj-beta', label: '地铁站房二标', group: '项目', projectKey: 'PROJ-BETA', description: '机电管综碰撞排查' },
    ];

    const selectedScopeId = ref('ws-global');
    const selectedEvents: ChatContextScope[] = [];
    const sentPayloads: Array<{ prompt: string; attachments: Array<Record<string, unknown>> }> = [];
    const chatRef = ref<InstanceType<typeof FyraAiChatBox> | null>(null);

    const mounted = mountVue(() =>
      h(
        FyraAiChatBox,
        {
          ref: chatRef,
          mode: 'full',
          theme: 'light',
          showModelPill: false,
          contextScopes: scopes,
          selectedScopeId: selectedScopeId.value,
          'onSelect-scope': (scope: ChatContextScope) => {
            selectedEvents.push(scope);
            selectedScopeId.value = scope.id;
          },
          onSend: (payload: { prompt: string; attachments: Array<Record<string, unknown>> }) => {
            sentPayloads.push(payload);
          },
        },
        {
          'composer-left': () => h('span', { 'data-custom-composer-slot': 'true' }, '自定义工具'),
        },
      ),
    );

    try {
      await flush();

      expect(mounted.el.querySelector('[data-custom-composer-slot="true"]')?.textContent).toBe('自定义工具');
      const trigger = mounted.el.querySelector('[data-chatbox-scope-picker="true"]') as HTMLButtonElement | null;
      trigger?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-scope-menu="true"]')).not.toBeNull();

      const scopeSearch = mounted.el.querySelector('[data-chatbox-scope-search="true"]') as HTMLInputElement | null;
      scopeSearch!.value = '机电管综';
      scopeSearch!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      const filteredOptions = mounted.el.querySelectorAll('[data-chatbox-scope-option]');
      expect(filteredOptions.length).toBe(1);
      (filteredOptions[0] as HTMLButtonElement).click();
      await flush();
      expect(selectedEvents[0]?.id).toBe('proj-beta');
      expect(mounted.el.querySelector('[data-chatbox-scope-menu="true"]')).toBeNull();

      trigger?.click();
      await flush();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-scope-menu="true"]')).toBeNull();

      await chatRef.value?.addFiles([
        { name: 'blueprint.png', type: 'image/png', size: 128, data_url: TINY_PNG },
        { name: 'notes.md', type: 'text/markdown', size: 32, text: async () => '# 现场巡检' },
      ]);
      await flush();
      expect(mounted.el.querySelectorAll('.fyra-cb-pending-item').length).toBe(2);

      const submitBtn = mounted.el.querySelector('[data-chatbox-submit="true"]') as HTMLButtonElement | null;
      submitBtn?.click();
      await flush();
      expect(sentPayloads).toHaveLength(1);
      expect(sentPayloads[0]?.attachments).toHaveLength(2);
    } finally {
      mounted.unmount();
    }
  });

  it('10. harnessClient.listSessions & deleteSession enforce safe headers and parse rich session metadata', async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method });
      if (method === 'GET' && url.includes('/sessions')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                session_id: 'sess-rich-1',
                app_id: 'fyrafilebox',
                title: '图纸审查对话',
                preview: '已定位 3 处标高冲突',
                scope_label: '网盘',
                turn_count: 2,
                message_count: 4,
                updated_at: '2026-12-07T06:00:00.000Z',
                cloud_synced: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'DELETE' && url.endsWith('/sessions/sess-rich-1')) {
        return new Response(null, { status: 204 });
      }
      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const list = await client.listSessions({ appId: 'fyrafilebox', limit: 20 });
    expect(calls[0]).toEqual({ url: '/api/dsh/v1/sessions?app_id=fyrafilebox&limit=20', method: 'GET' });
    expect(list[0]).toMatchObject({
      sessionId: 'sess-rich-1',
      title: '图纸审查对话',
      synced: true,
    });

    const del = await client.deleteSession('sess-rich-1');
    expect(del).toEqual({ ok: true, sessionId: 'sess-rich-1', cleared: true });

    await expect(
      client.listSessions({ limit: 5 }, { headers: { Authorization: 'Bearer illegal-secret-token' } }),
    ).rejects.toThrow(HarnessClientError);
    await expect(
      client.deleteSession('sess-rich-1', { headers: { 'x-api-key': 'sk-' + 'abc'.repeat(9) } }),
    ).rejects.toThrow(HarnessClientError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('11. FyraHarnessChat auto-loads sessions when showSessionSidebar=true, wires CRUD & merges selected scope into active_app_context + scope_context', async () => {
    const chatBodies: Array<Record<string, unknown>> = [];
    const deletedUrls: string[] = [];
    let listCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/sessions?')) {
        listCalls += 1;
        return new Response(
          JSON.stringify({
            sessions: [
              {
                session_id: 'sess-cloud-1',
                app_id: 'fyrax-web',
                title: '既有云端会话',
                preview: '上次总结了 5 条待办',
                scope_label: '工作台',
                turn_count: 1,
                message_count: 2,
                updated_at: '2026-12-07T05:00:00.000Z',
                synced: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'GET' && url.endsWith('/sessions/sess-cloud-1')) {
        return new Response(
          JSON.stringify({
            session: {
              session_id: 'sess-cloud-1',
              title: '既有云端会话',
              turn_count: 1,
              messages: [
                { id: 'h1', role: 'user', content: '列一下今日待办' },
                { id: 'h2', role: 'assistant', content: '今日共有 5 条待办事项。' },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'DELETE' && url.endsWith('/sessions/sess-cloud-1')) {
        deletedUrls.push(url);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'POST' && url.endsWith('/chat')) {
        if (typeof init?.body === 'string') {
          chatBodies.push(JSON.parse(init.body) as Record<string, unknown>);
        }
        const sse = createSseStream([
          'event: run.started\ndata: {"run_id":"run-scope-1","session_id":"sess-cloud-1"}\n\n',
          'event: delta\ndata: {"delta":"已结合所选应用上下文完成分析。"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-scope-1","memory_turns":2}\n\n',
        ]);
        return new Response(sse, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const forwarded = {
      selectSession: [] as string[],
      deleteSession: [] as string[],
      newSession: 0,
      syncSessions: 0,
      selectScope: [] as ChatContextScope[],
    };
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);

    const scopes: ChatContextScope[] = [
      { id: 'scope-wb', label: 'AI 工作台', group: '工作台', appId: 'fyrax-web' },
      { id: 'scope-fb', label: 'FyraFileBox 网盘', group: '业务应用', appId: 'fyrafilebox', projectKey: 'P-100', badge: '文档' },
    ];

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        appId: 'fyrax-web',
        mode: 'full',
        showSessionSidebar: true,
        showCloudSync: true,
        contextScopes: scopes,
        selectedScopeId: 'scope-wb',
        scopeContext: { domain: 'bim-portal' },
        'onSelect-session': (id: string) => forwarded.selectSession.push(id),
        'onDelete-session': (id: string) => forwarded.deleteSession.push(id),
        'onNew-session': () => {
          forwarded.newSession += 1;
        },
        'onSync-sessions': () => {
          forwarded.syncSessions += 1;
        },
        'onSelect-scope': (scope: ChatContextScope) => forwarded.selectScope.push(scope),
      }),
    );

    try {
      await flush(8);
      expect(listCalls).toBe(1);
      expect(mounted.el.querySelector('[data-chatbox-session-item="sess-cloud-1"]')).not.toBeNull();

      const sessionBtn = mounted.el.querySelector(
        '[data-chatbox-session-item="sess-cloud-1"] .fyra-cb-session-main',
      ) as HTMLButtonElement | null;
      sessionBtn?.click();
      await flush(8);
      expect(forwarded.selectSession).toEqual(['sess-cloud-1']);
      expect(mounted.el.textContent).toContain('今日共有 5 条待办事项。');

      const scopeTrigger = mounted.el.querySelector('[data-chatbox-scope-picker="true"]') as HTMLButtonElement | null;
      scopeTrigger?.click();
      await flush();
      const fbOption = mounted.el.querySelector('[data-chatbox-scope-option="scope-fb"]') as HTMLButtonElement | null;
      fbOption?.click();
      await flush();

      await harnessRef.value?.sendPrompt('检索当前项目图纸');
      await flush(8);

      expect(chatBodies).toHaveLength(1);
      expect(chatBodies[0]?.app_id).toBe('fyrafilebox');
      expect(chatBodies[0]?.scope_context).toMatchObject({
        domain: 'bim-portal',
        scopeId: 'scope-fb',
        projectKey: 'P-100',
      });

      const menuBtn = mounted.el.querySelector(
        '[data-chatbox-session-menu-trigger="sess-cloud-1"]',
      ) as HTMLButtonElement | null;
      expect(menuBtn).not.toBeNull();
      menuBtn?.click();
      await flush(2);
      const delBtn = mounted.el.querySelector('[data-chatbox-delete-session="sess-cloud-1"]') as HTMLButtonElement | null;
      delBtn?.click();
      await flush(2);
      const confirmDelBtn = mounted.el.querySelector('[data-chatbox-confirm-delete="true"]') as HTMLButtonElement | null;
      confirmDelBtn?.click();
      await flush(6);
      expect(forwarded.deleteSession).toEqual(['sess-cloud-1']);
      expect(deletedUrls).toEqual(['/api/dsh/v1/sessions/sess-cloud-1']);
    } finally {
      mounted.unmount();
    }
  });

  it('12. Archive vs permanent delete confirmation dialog archives, switches to archived tab, restores, and deletes permanently', async () => {
    const activeSessions = ref<ChatSessionItem[]>([
      { id: 's-1', title: '采购订单排程', preview: 'PO-101 交期分析', messageCount: 4 },
      { id: 's-2', title: '供应商对账', preview: 'Q4 发票核对', messageCount: 2 },
    ]);
    const archivedSessions = ref<ChatSessionItem[]>([]);
    const archiveEvents: string[] = [];
    const restoreEvents: string[] = [];
    const deleteEvents: string[] = [];

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        allowArchive: true,
        sessions: activeSessions.value,
        archivedSessions: archivedSessions.value,
        activeSessionId: 's-1',
        'onArchive-session': (id: string) => {
          archiveEvents.push(id);
          const item = activeSessions.value.find((s) => s.id === id);
          if (item) {
            activeSessions.value = activeSessions.value.filter((s) => s.id !== id);
            archivedSessions.value = [item, ...archivedSessions.value];
          }
        },
        'onRestore-session': (id: string) => {
          restoreEvents.push(id);
          const item = archivedSessions.value.find((s) => s.id === id);
          if (item) {
            archivedSessions.value = archivedSessions.value.filter((s) => s.id !== id);
            activeSessions.value = [item, ...activeSessions.value];
          }
        },
        'onDelete-session': (id: string) => {
          deleteEvents.push(id);
          activeSessions.value = activeSessions.value.filter((s) => s.id !== id);
          archivedSessions.value = archivedSessions.value.filter((s) => s.id !== id);
        },
      }),
    );

    try {
      await flush();

      // 1. Open ··· menu on s-2 -> click 删除… -> confirmation dialog offers BOTH Archive & Permanent Delete
      const menuS2 = mounted.el.querySelector('[data-chatbox-session-menu-trigger="s-2"]') as HTMLButtonElement | null;
      expect(menuS2).not.toBeNull();
      menuS2?.click();
      await flush();
      const delS2 = mounted.el.querySelector('[data-chatbox-delete-session="s-2"]') as HTMLButtonElement | null;
      delS2?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-delete-dialog="true"]')).not.toBeNull();
      const archiveBtn = mounted.el.querySelector('[data-chatbox-confirm-archive="true"]') as HTMLButtonElement | null;
      expect(archiveBtn).not.toBeNull();
      archiveBtn?.click();
      await flush();

      expect(archiveEvents).toEqual(['s-2']);
      expect(deleteEvents).toEqual([]);
      expect(mounted.el.querySelector('[data-chatbox-session-item="s-2"]')).toBeNull();

      // 2. Open View Options popover -> switch on 仅看已归档 -> slim archived bar appears and s-2 is shown
      const viewOptTrigger = mounted.el.querySelector(
        '[data-chatbox-view-options-trigger="true"]',
      ) as HTMLButtonElement | null;
      expect(viewOptTrigger).not.toBeNull();
      viewOptTrigger?.click();
      await flush();
      const archivedSwitch = mounted.el.querySelector(
        '[data-chatbox-archived-toggle="true"]',
      ) as HTMLButtonElement | null;
      expect(archivedSwitch).not.toBeNull();
      expect(archivedSwitch?.getAttribute('role')).toBe('switch');
      expect(archivedSwitch?.getAttribute('aria-checked')).toBe('false');
      archivedSwitch?.click();
      await flush();
      const archivedBanner = mounted.el.querySelector('[data-chatbox-archived-banner="true"]');
      expect(archivedBanner?.textContent).toContain('已归档对话 (1)');
      expect(mounted.el.querySelector('[data-chatbox-session-item="s-2"]')).not.toBeNull();

      // 3. Click delete inside archived view -> dialog shows permanent delete only (no archive button)
      const delArchived = mounted.el.querySelector('[data-chatbox-delete-session="s-2"]') as HTMLButtonElement | null;
      delArchived?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-confirm-archive="true"]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-confirm-delete="true"]')).not.toBeNull();
      // Cancel instead of deleting so we can test Restore
      (mounted.el.querySelector('[data-chatbox-confirm-cancel="true"]') as HTMLButtonElement | null)?.click();
      await flush();

      // 4. Click Restore button -> s-2 returns to Active list and archived banner closes cleanly
      const restoreBtn = mounted.el.querySelector('[data-chatbox-restore-session="s-2"]') as HTMLButtonElement | null;
      expect(restoreBtn).not.toBeNull();
      restoreBtn?.click();
      await flush();
      expect(restoreEvents).toEqual(['s-2']);
      expect(activeSessions.value.some((s) => s.id === 's-2')).toBe(true);
      expect(mounted.el.querySelector('[data-chatbox-archived-banner="true"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('13. FyraHarnessChat custom transport standalone mode works with zero FyraBase & zero Harness backend', async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error('fetch should NEVER be called when custom transport is provided!');
    });
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const capturedScopes: Array<Record<string, unknown> | null> = [];
    let abortObserved = false;
    let resolveSlowTransport: (() => void) | null = null;

    const customTransport: HarnessCustomTransport = async (req) => {
      capturedScopes.push(req.scopeContext);
      if (req.prompt.includes('流式中断')) {
        req.emitDelta('第一段流式输出');
        await new Promise<void>((resolve) => {
          resolveSlowTransport = resolve;
          req.signal.addEventListener('abort', () => {
            abortObserved = true;
            resolve();
          });
        });
        return;
      }
      return {
        text: `来自 ERP 自研后端的回复：已识别工单 ${String(req.scopeContext?.ticketId ?? '')}`,
        model: 'qwen-max',
        provider: 'erp-custom-llm',
      };
    };

    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        mode: 'full',
        title: '独立 ERP 助手',
        showSessionSidebar: true,
        allowArchive: true,
        scopeContext: { domain: 'erp-ticket', ticketId: 'TK-8899' },
        transport: customTransport,
      }),
    );

    try {
      await flush(6);
      // Mounting with showSessionSidebar=true in custom transport mode must NOT call fetch!
      expect(fetchSpy).not.toHaveBeenCalled();

      // 1. One-shot return value { text, model, provider }
      await harnessRef.value?.sendPrompt('排查工单异常');
      await flush(6);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(capturedScopes[0]).toEqual({ domain: 'erp-ticket', ticketId: 'TK-8899' });
      expect(mounted.el.textContent).toContain('来自 ERP 自研后端的回复：已识别工单 TK-8899');
      expect(harnessRef.value?.messages[1]?.model).toBe('qwen-max');
      expect(harnessRef.value?.messages[1]?.provider).toBe('erp-custom-llm');

      // Sidebar tracks the managed local session & supports archive + restore without backend!
      const sid = harnessRef.value!.getSessionId();
      expect(mounted.el.querySelector(`[data-chatbox-session-item="${sid}"]`)).not.toBeNull();
      (mounted.el.querySelector(`[data-chatbox-session-menu-trigger="${sid}"]`) as HTMLButtonElement | null)?.click();
      await flush();
      (mounted.el.querySelector(`[data-chatbox-delete-session="${sid}"]`) as HTMLButtonElement | null)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-confirm-archive="true"]') as HTMLButtonElement | null)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-view-options-trigger="true"]') as HTMLButtonElement | null)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-archived-toggle="true"]')).not.toBeNull();
      expect(mounted.el.querySelector('.fyra-cb-vo-count')?.textContent?.trim()).toBe('1');

      // 2. Streaming emitDelta + stop() aborts AbortSignal cleanly
      const slowPromise = harnessRef.value!.sendPrompt('测试流式中断能力');
      await flush(6);
      expect(harnessRef.value?.streaming).toBe(true);
      expect(mounted.el.textContent).toContain('第一段流式输出');
      harnessRef.value?.stop();
      resolveSlowTransport?.();
      await slowPromise;
      await flush(4);
      expect(abortObserved).toBe(true);
      expect(harnessRef.value?.streaming).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = origFetch;
      mounted.unmount();
    }
  });

  it('14. createHarnessClient forwards credentials, authHeaders/getAuthHeaders (blocking provider keys), and scopeContext as scope_context', async () => {
    const seenRequests: Array<{
      url: string;
      credentials: RequestCredentials | undefined;
      headers: Record<string, string>;
      body?: Record<string, unknown>;
    }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const hdrs: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => {
        hdrs[k.toLowerCase()] = v;
      });
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      seenRequests.push({ url: String(input), credentials: init?.credentials, headers: hdrs, body });
      const sse = createSseStream([
        'event: run.started\ndata: {"run_id":"run-standalone-1","session_id":"sess-s1"}\n\n',
        'event: message.delta\ndata: {"delta":"独立 BFF 鉴权与业务上下文已生效"}\n\n',
        'event: run.completed\ndata: {"run_id":"run-standalone-1"}\n\n',
      ]);
      return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    });

    const client = createHarnessClient({
      baseUrl: 'https://ai.erp.example/api/dsh/v1',
      credentials: 'omit',
      authHeaders: { 'X-App-Source': 'erp-web' },
      getAuthHeaders: async () => ({
        Authorization: 'Bearer host-bff-jwt-token',
        'X-Tenant-Code': 'tenant-erp-01',
      }),
      scopeContext: { domain: 'erp', region: 'cn-east' },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const events = [];
    for await (const ev of client.streamChat({
      sessionId: 'sess-s1',
      prompt: '核查库存',
      scopeContext: { warehouseId: 'WH-09' },
    })) {
      events.push(ev);
    }

    expect(seenRequests).toHaveLength(1);
    expect(seenRequests[0]?.credentials).toBe('omit');
    expect(seenRequests[0]?.headers['authorization']).toBe('Bearer host-bff-jwt-token');
    expect(seenRequests[0]?.headers['x-app-source']).toBe('erp-web');
    expect(seenRequests[0]?.headers['x-tenant-code']).toBe('tenant-erp-01');
    expect(seenRequests[0]?.body?.scope_context).toEqual({
      domain: 'erp',
      region: 'cn-east',
      warehouseId: 'WH-09',
    });
    expect(events.some((e) => e.type === 'delta' && e.delta.includes('独立 BFF'))).toBe(true);

    // Raw LLM provider API keys MUST STILL be blocked in authHeaders and getAuthHeaders!
    const fakeProviderKey = 'sk-' + 'secret'.repeat(5);
    expect(() => assertNoProviderApiKeyHeaders({ 'x-deepseek-api-key': 'raw' })).toThrow(HarnessClientError);
    expect(() => createHarnessClient({ authHeaders: { 'x-openai-api-key': 'raw' } })).toThrow(HarnessClientError);
    expect(() =>
      createHarnessClient({ authHeaders: { Authorization: `Bearer ${fakeProviderKey}` } }),
    ).toThrow(HarnessClientError);

    const badDynamicClient = createHarnessClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      getAuthHeaders: async () => ({ 'x-deepseek-api-key': fakeProviderKey }),
    });
    await expect(badDynamicClient.listSessions()).rejects.toThrow(HarnessClientError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('15. harnessClient supports Wave 99 listModels, patchSession, archiveSession, archive filters, and model/deploymentRef forwarding in chatStream/streamChat', async () => {
    const requests: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      requests.push({ url, method, body });

      if (method === 'GET' && url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                id: 'deepseek-chat',
                model: 'deepseek-chat',
                deployment_ref: 'dep-deepseek-chat',
                display_name: 'DeepSeek Chat',
                provider: 'deepseek',
                available: true,
                is_default: true,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'GET' && url.includes('/sessions?')) {
        return new Response(
          JSON.stringify({
            sessions: [
              {
                session_id: 'sess-w99-1',
                title: '已归档会话',
                archived: true,
                pinned: true,
                turn_count: 3,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'PATCH' && url.endsWith('/sessions/sess-w99-1')) {
        return new Response(
          JSON.stringify({
            ok: true,
            session_id: 'sess-w99-1',
            title: body?.title ?? '已归档会话',
            archived: body?.archived,
            pinned: body?.pinned,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'POST' && url.endsWith('/sessions/sess-w99-1/chat')) {
        const sse = createSseStream([
          'event: run.started\ndata: {"run_id":"run-w99-1","session_id":"sess-w99-1","model":"deepseek-chat"}\n\n',
          'event: message.delta\ndata: {"delta":"指定模型与部署引用已生效"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-w99-1","model":"deepseek-chat"}\n\n',
        ]);
        return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const models = await client.listModels();
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      id: 'deepseek-chat',
      model: 'deepseek-chat',
      deploymentRef: 'dep-deepseek-chat',
      displayName: 'DeepSeek Chat',
      isDefault: true,
    });

    const sessions = await client.listSessions({ includeArchived: true, archived: true });
    expect(requests[1]?.url).toBe('/api/dsh/v1/sessions?include_archived=true&archived=true');
    expect(sessions[0]).toMatchObject({ sessionId: 'sess-w99-1', archived: true, pinned: true });

    const patched = await client.patchSession('sess-w99-1', {
      title: '置顶归档会话',
      archived: true,
      pinned: true,
    });
    expect(patched).toMatchObject({
      ok: true,
      sessionId: 'sess-w99-1',
      title: '置顶归档会话',
      archived: true,
      pinned: true,
    });
    expect(requests[2]?.body).toEqual({ title: '置顶归档会话', archived: true, pinned: true });

    const archived = await client.archiveSession('sess-w99-1');
    expect(archived.archived).toBe(true);
    expect(requests[3]?.body).toEqual({ archived: true });

    const unarchived = await client.archiveSession('sess-w99-1', false);
    expect(unarchived.archived).toBe(false);
    expect(requests[4]?.body).toEqual({ archived: false });

    await expect(client.patchSession('sess-w99-1', {})).rejects.toThrow(HarnessClientError);

    const events = [];
    for await (const ev of client.chatStream({
      sessionId: 'sess-w99-1',
      prompt: '检查模型路由',
      model: 'deepseek-chat',
      deploymentRef: 'dep-deepseek-chat',
    })) {
      events.push(ev);
    }
    expect(requests[5]?.body).toMatchObject({
      prompt: '检查模型路由',
      model: 'deepseek-chat',
      deployment_ref: 'dep-deepseek-chat',
      deploymentRef: 'dep-deepseek-chat',
    });
    expect(events.some((e) => e.type === 'delta' && e.delta.includes('指定模型'))).toBe(true);
  });

  it('18. HANDOFF-004 HarnessClient: parses client_tool.required, enforces guards, and resumes via submitToolOutputs', async () => {
    const captured: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      captured.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, body });

      if (url.endsWith('/sessions/sess-ct-1/chat')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-ct-1","session_id":"sess-ct-1"}\n\n',
            'event: client_tool.required\ndata: {"run_id":"run-ct-1","session_id":"sess-ct-1","round":1,"max_rounds":6,"expires_at":"2026-12-08T08:00:00Z","resume_endpoint":"/api/dsh/v1/runs/run-ct-1/tool-outputs","calls":[{"call_id":"call_1","name":"viewer_query_objects","arguments":{"level":"2F"},"execution_class":"read_only"}]}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }

      if (url.endsWith('/runs/run-ct-1/tool-outputs')) {
        return new Response(
          createSseStream([
            'event: tool.result\ndata: {"tool_name":"viewer_query_objects","call_id":"call_1","ok":true,"attachments_stripped":true}\n\n',
            'event: delta\ndata: {"delta":"已完成二层柱网查询"}\n\n',
            'event: proposal.ready\ndata: {"proposalId":"prop-ct-1","title":"柱网预演","summary":"共 12 根柱","canApply":true,"sandboxOnly":false}\n\n',
            'event: run.completed\ndata: {"run_id":"run-ct-1","session_id":"sess-ct-1","client_tool_rounds":1}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    // Guard check: reject invalid execution_class
    await expect(async () => {
      for await (const _ of client.streamChat({
        sessionId: 'sess-ct-1',
        prompt: 'test',
        clientTools: [
          {
            name: 'bad_write',
            description: 'invalid',
            execution_class: 'direct_write' as 'read_only',
            parameters: { type: 'object', properties: {} },
          },
        ],
      })) {
        // noop
      }
    }).rejects.toThrow(/invalid_client_tool_execution_class/);

    const firstEvents = [];
    for await (const ev of client.streamChat({
      sessionId: 'sess-ct-1',
      prompt: '检查二层柱子',
      clientTools: [
        {
          name: 'viewer_query_objects',
          description: 'Query 3D scene objects',
          execution_class: 'read_only',
          parameters: { type: 'object', properties: { level: { type: 'string' } } },
        },
      ],
      clientToolPolicy: { max_rounds: 6, max_calls_per_round: 4, wait_timeout_ms: 45000, allow_image_attachments: true },
    })) {
      firstEvents.push(ev);
    }

    const reqEv = firstEvents.find((e) => e.type === 'client_tool.required');
    expect(reqEv).toBeTruthy();
    if (reqEv && reqEv.type === 'client_tool.required') {
      expect(reqEv.runId).toBe('run-ct-1');
      expect(reqEv.round).toBe(1);
      expect(reqEv.maxRounds).toBe(6);
      expect(reqEv.calls[0]?.name).toBe('viewer_query_objects');
    }

    const resumedEvents = [];
    for await (const ev of client.submitToolOutputs({
      runId: 'run-ct-1',
      sessionId: 'sess-ct-1',
      round: 1,
      outputs: [
        {
          call_id: 'call_1',
          name: 'viewer_query_objects',
          ok: true,
          output: { count: 12 },
          attachments: [{ name: 'view.png', mime_type: 'image/png', size_bytes: 68, data_url: tinyPng }],
        },
      ],
    })) {
      resumedEvents.push(ev);
    }

    expect(captured[1]?.headers['Idempotency-Key']).toMatch(/^idem-run-ct-1-r1-/);
    const toolRes = resumedEvents.find((e) => e.type === 'tool.result');
    expect(toolRes && toolRes.type === 'tool.result' && toolRes.attachmentsStripped).toBe(true);
    const proposalEv = resumedEvents.find((e) => e.type === 'proposal.ready');
    expect(proposalEv && proposalEv.type === 'proposal.ready' && proposalEv.proposal.canApply).toBe(false);
    expect(proposalEv && proposalEv.type === 'proposal.ready' && proposalEv.proposal.sandboxOnly).toBe(true);
    const completedEv = resumedEvents.find((e) => e.type === 'run.completed');
    expect(completedEv && completedEv.type === 'run.completed' && completedEv.clientToolRounds).toBe(1);
  });

  it('19. HANDOFF-004 FyraHarnessChat: clientToolExecutor multi-round progress UI and stop() cancelRun hookup', async () => {
    const cancelRequests: Array<{ url: string; body: Record<string, unknown> }> = [];
    let notifyRound1Entered!: () => void;
    const round1Entered = new Promise<void>((resolve) => {
      notifyRound1Entered = resolve;
    });
    let releaseRound1!: () => void;
    const round1Gate = new Promise<void>((resolve) => {
      releaseRound1 = resolve;
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};

      if (url.endsWith('/sessions/sess-vue-ct/chat')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-vue-ct-1","session_id":"sess-vue-ct"}\n\n',
            'event: client_tool.required\ndata: {"run_id":"run-vue-ct-1","session_id":"sess-vue-ct","round":1,"max_rounds":6,"expires_at":"2026-12-08T08:00:00Z","resume_endpoint":"/api/dsh/v1/runs/run-vue-ct-1/tool-outputs","calls":[{"call_id":"c1","name":"viewer_get_overview","arguments":{},"execution_class":"read_only"}]}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }

      if (url.endsWith('/runs/run-vue-ct-1/tool-outputs') && body.round === 1) {
        return new Response(
          createSseStream([
            'event: delta\ndata: {"delta":"本地视口分析完成，共 3 个图层。"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-vue-ct-1","session_id":"sess-vue-ct","client_tool_rounds":1}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }

      if (url.endsWith('/runs/run-vue-ct-1/cancel')) {
        cancelRequests.push({ url, body });
        return new Response(JSON.stringify({ ok: true, status: 'cancelled' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const chatRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const seenRequired: number[] = [];

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: chatRef,
        client,
        appId: 'fyraspan',
        sessionId: 'sess-vue-ct',
        clientTools: [
          {
            name: 'viewer_get_overview',
            description: 'Read 3D scene overview',
            execution_class: 'read_only',
            parameters: { type: 'object', properties: {} },
          },
        ],
        clientToolPolicy: { max_rounds: 6, max_calls_per_round: 4, wait_timeout_ms: 45000 },
        clientToolExecutor: async (ev) => {
          seenRequired.push(ev.round);
          notifyRound1Entered();
          await round1Gate;
          return [{ call_id: 'c1', name: 'viewer_get_overview', ok: true, output: { layerCount: 3 } }];
        },
      }),
    );

    try {
      await flush();
      const sendPromise = chatRef.value?.sendPrompt('查看当前 3D 图层');
      await round1Entered;
      await flush(4);

      const progressEl = mounted.el.querySelector('[data-harness-client-tool-progress="true"]');
      expect(progressEl).not.toBeNull();
      expect(progressEl?.textContent).toContain('正在本地执行客户端工具 · 第 1/6 轮');
      expect(seenRequired).toEqual([1]);

      releaseRound1();
      await sendPromise;
      await flush(8);

      expect(mounted.el.querySelector('[data-harness-client-tool-progress="true"]')).toBeNull();
      expect(mounted.el.textContent).toContain('本地视口分析完成，共 3 个图层。');

      // Second run: stop while executor is awaiting -> aborts signal & triggers cancelRun(runId, 'user_stopped')
      let abortedDuringExec = false;
      let notifyCancelExecEntered!: () => void;
      const cancelExecEntered = new Promise<void>((resolve) => {
        notifyCancelExecEntered = resolve;
      });
      const mountedCancel = mountVue(() =>
        h(FyraHarnessChat, {
          client,
          appId: 'fyraspan',
          sessionId: 'sess-vue-ct',
          clientTools: [
            {
              name: 'viewer_get_overview',
              description: 'Read 3D scene overview',
              execution_class: 'read_only',
              parameters: { type: 'object', properties: {} },
            },
          ],
          clientToolExecutor: async (_ev, signal) => {
            notifyCancelExecEntered();
            return new Promise((_resolve, reject) => {
              signal.addEventListener('abort', () => {
                abortedDuringExec = true;
                reject(new DOMException('Aborted', 'AbortError'));
              });
            });
          },
        }),
      );

      try {
        await flush();
        const textarea = mountedCancel.el.querySelector('textarea') as HTMLTextAreaElement | null;
        if (textarea) {
          textarea.value = '触发取消测试';
          textarea.dispatchEvent(new Event('input'));
          textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }
        await cancelExecEntered;
        await flush(4);
        const stopBtn = mountedCancel.el.querySelector('[data-harness-client-tool-stop="true"]') as HTMLButtonElement | null;
        expect(stopBtn).not.toBeNull();
        stopBtn?.click();
        await flush(8);
        expect(abortedDuringExec).toBe(true);
        expect(cancelRequests.length).toBeGreaterThanOrEqual(1);
        expect(cancelRequests[0]?.body).toMatchObject({ run_id: 'run-vue-ct-1', reason: 'user_stopped' });
      } finally {
        mountedCancel.unmount();
      }
    } finally {
      mounted.unmount();
    }
  });

  it('20. Wave 103 FyraAiChatBox: Copy Session ID (sidebar + header + execCommand fallback), pinned & forkedFrom display', async () => {
    const copiedIds: string[] = [];
    const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeTextMock = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const sessions = ref<ChatSessionItem[]>([
      {
        id: 'sess_primary_2026_01',
        title: '主方案评审',
        pinned: true,
        messageCount: 6,
      },
      {
        id: 'sess_fork_2026_02',
        title: '分支探索 B',
        forkedFrom: 'sess_primary_2026_01',
        messageCount: 4,
      },
    ]);

    const showHeaderSessionId = ref(false);
    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        allowCopySessionId: true,
        showHeaderSessionId: showHeaderSessionId.value,
        sessions: sessions.value,
        activeSessionId: 'sess_primary_2026_01',
        'onCopy-session-id': (sid: string) => copiedIds.push(sid),
      }),
    );

    try {
      await flush();

      // Verify crisp SVG pinned & forkedFrom indicators in compact 1-line sidebar rows
      const row1 = mounted.el.querySelector('[data-chatbox-session-item="sess_primary_2026_01"]');
      const row2 = mounted.el.querySelector('[data-chatbox-session-item="sess_fork_2026_02"]');
      expect(row1?.querySelector('svg.fyra-cb-session-pin')).not.toBeNull();
      expect(row2?.querySelector('svg.fyra-cb-session-fork-icon[data-chatbox-session-forked="true"]')).not.toBeNull();

      // Header ID pill is hidden by default for clean header
      expect(mounted.el.querySelector('[data-chatbox-header-copy-session-id]')).toBeNull();

      // 1. Open row ··· menu & click 复制会话 ID -> uses navigator.clipboard.writeText & shows ✓ 已复制
      const menuTrigger2 = mounted.el.querySelector(
        '[data-chatbox-session-menu-trigger="sess_fork_2026_02"]',
      ) as HTMLButtonElement | null;
      expect(menuTrigger2).not.toBeNull();
      menuTrigger2?.click();
      await flush();
      const sidebarCopyBtn = mounted.el.querySelector(
        '[data-chatbox-copy-session-id="sess_fork_2026_02"]',
      ) as HTMLButtonElement | null;
      expect(sidebarCopyBtn).not.toBeNull();
      sidebarCopyBtn?.click();
      await flush();
      expect(writeTextMock).toHaveBeenCalledWith('sess_fork_2026_02');
      expect(copiedIds).toEqual(['sess_fork_2026_02']);
      expect(sidebarCopyBtn?.textContent).toContain('✓ 已复制');

      // 2. Enable optional showHeaderSessionId & simulate failing navigator.clipboard -> execCommand fallback
      showHeaderSessionId.value = true;
      await flush();
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: vi.fn(async () => {
            throw new Error('Clipboard blocked');
          }),
        },
      });
      const origExecCommand = document.execCommand;
      const execCommandSpy = vi.fn(() => true);
      document.execCommand = execCommandSpy;

      try {
        const headerCopyBtn = mounted.el.querySelector(
          '[data-chatbox-header-copy-session-id="sess_primary_2026_01"]',
        ) as HTMLButtonElement | null;
        expect(headerCopyBtn).not.toBeNull();
        headerCopyBtn?.click();
        await flush();
        expect(execCommandSpy).toHaveBeenCalledWith('copy');
        expect(copiedIds).toEqual(['sess_fork_2026_02', 'sess_primary_2026_01']);
        expect(headerCopyBtn?.textContent).toContain('✓ 已复制');
      } finally {
        document.execCommand = origExecCommand;
      }
    } finally {
      if (origClipboard) {
        Object.defineProperty(navigator, 'clipboard', origClipboard);
      } else {
        delete (navigator as unknown as Record<string, unknown>).clipboard;
      }
      mounted.unmount();
    }
  });

  it('21. Wave 103 FyraHarnessChat: managed forkSession switches to forked branch, loads history & refreshes list', async () => {
    const forkedEmits: string[] = [];
    const sessionChanges: string[] = [];
    let hasForked = false;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (method === 'GET' && url.includes('/sessions?')) {
        const list = [
          {
            session_id: 'sess-origin-1',
            title: '原始方案讨论',
            pinned: true,
            turn_count: 1,
            message_count: 2,
          },
          ...(hasForked
            ? [
                {
                  session_id: 'sess-forked-9',
                  title: '原始方案讨论（分支）',
                  forked_from: 'sess-origin-1',
                  turn_count: 1,
                  message_count: 2,
                },
              ]
            : []),
        ];
        return new Response(JSON.stringify({ sessions: list }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (method === 'POST' && url.endsWith('/sessions/sess-origin-1/fork')) {
        hasForked = true;
        return new Response(
          JSON.stringify({
            ok: true,
            session_id: 'sess-forked-9',
            forked_from: 'sess-origin-1',
            title: '原始方案讨论（分支）',
            copied_messages: 2,
            summary: {
              session_id: 'sess-forked-9',
              title: '原始方案讨论（分支）',
              forked_from: 'sess-origin-1',
              turn_count: 1,
              message_count: 2,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'GET' && url.endsWith('/sessions/sess-forked-9')) {
        return new Response(
          JSON.stringify({
            session: {
              session_id: 'sess-forked-9',
              title: '原始方案讨论（分支）',
              forked_from: 'sess-origin-1',
              turn_count: 1,
              messages: [
                { id: 'fm1', role: 'user', content: '对比两种结构方案' },
                { id: 'fm2', role: 'assistant', content: '已载入分支会话的历史结论。' },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        appId: 'fyrax-web',
        sessionId: 'sess-origin-1',
        mode: 'full',
        showSessionSidebar: true,
        allowForkSession: true,
        'onFork-session': (sid: string) => forkedEmits.push(sid),
        'onSession-change': (sid: string) => sessionChanges.push(sid),
      }),
    );

    try {
      await flush(8);
      const menuTrigger = mounted.el.querySelector(
        '[data-chatbox-session-menu-trigger="sess-origin-1"]',
      ) as HTMLButtonElement | null;
      expect(menuTrigger).not.toBeNull();
      menuTrigger?.click();
      await flush(2);
      const forkBtn = mounted.el.querySelector(
        '[data-chatbox-fork-session="sess-origin-1"]',
      ) as HTMLButtonElement | null;
      expect(forkBtn).not.toBeNull();
      forkBtn?.click();
      await flush(10);

      expect(forkedEmits).toEqual(['sess-origin-1']);
      expect(sessionChanges).toContain('sess-forked-9');
      expect(harnessRef.value?.getSessionId()).toBe('sess-forked-9');
      expect(mounted.el.textContent).toContain('已载入分支会话的历史结论。');
      expect(mounted.el.querySelector('[data-chatbox-session-item="sess-forked-9"]')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('22. Wave 103 Cross-Session @ Picker, manual paste ID, chip removal, and referenced_session_ids wire payload', async () => {
    const chatBodies: Array<Record<string, unknown>> = [];
    const refUpdates: string[][] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/chat') && typeof init?.body === 'string') {
        chatBodies.push(JSON.parse(init.body) as Record<string, unknown>);
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-ref-1","session_id":"sess-active"}\n\n',
            'event: tool.result\ndata: {"tool_name":"session_reference_read","call_id":"cr1","ok":true,"summary":"已读取跨会话上下文"}\n\n',
            'event: delta\ndata: {"delta":"已综合两个引用会话给出结论。"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-ref-1","session_id":"sess-active"}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const sessions: ChatSessionItem[] = [
      { id: 'sess-active', title: '当前活跃会话' },
      { id: 'sess-budget-01', title: '预算评审会话' },
      { id: 'sess-clash-02', title: '碰撞检查会话' },
    ];

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        client,
        appId: 'fyrax-web',
        sessionId: 'sess-active',
        mode: 'full',
        showSessionSidebar: true,
        sessions,
        allowSessionReferences: true,
        'onUpdate:referenced-session-ids': (ids: string[]) => refUpdates.push(ids),
      }),
    );

    try {
      await flush(6);

      // 1. Open @ picker popover
      const trigger = mounted.el.querySelector('[data-chatbox-ref-trigger="true"]') as HTMLButtonElement | null;
      expect(trigger).not.toBeNull();
      trigger?.click();
      await flush();

      const picker = mounted.el.querySelector('[data-chatbox-ref-picker="true"]');
      expect(picker).not.toBeNull();
      // Active session must be excluded from pickable list
      expect(picker?.querySelector('[data-chatbox-ref-option="sess-active"]')).toBeNull();

      // 2. Pick sess-budget-01 from list
      (picker?.querySelector('[data-chatbox-ref-option="sess-budget-01"]') as HTMLButtonElement | null)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-ref-chip="sess-budget-01"]')).not.toBeNull();

      // 3. Paste a copied Session ID manually and click 添加
      const refInput = picker?.querySelector('[data-chatbox-ref-input="true"]') as HTMLInputElement | null;
      expect(refInput).not.toBeNull();
      refInput!.value = 'sess_pasted_ext_99';
      refInput!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      (picker?.querySelector('[data-chatbox-ref-add="true"]') as HTMLButtonElement | null)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-ref-chip="sess_pasted_ext_99"]')).not.toBeNull();

      // 4. Also pick sess-clash-02 then remove it via × chip button
      (picker?.querySelector('[data-chatbox-ref-option="sess-clash-02"]') as HTMLButtonElement | null)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-ref-chip="sess-clash-02"]')).not.toBeNull();
      (mounted.el.querySelector('[data-chatbox-ref-remove="sess-clash-02"]') as HTMLButtonElement | null)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-ref-chip="sess-clash-02"]')).toBeNull();

      // 5. Send prompt and verify referenced_session_ids wire payload
      const textarea = mounted.el.querySelector('[data-chatbox-input="true"]') as HTMLTextAreaElement | null;
      textarea!.value = '综合已引用会话给出汇总';
      textarea!.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      (mounted.el.querySelector('[data-chatbox-submit="true"]') as HTMLButtonElement | null)?.click();
      await flush(10);

      expect(chatBodies).toHaveLength(1);
      expect(chatBodies[0]?.referenced_session_ids).toEqual(['sess-budget-01', 'sess_pasted_ext_99']);
      expect(refUpdates[refUpdates.length - 1]).toEqual(['sess-budget-01', 'sess_pasted_ext_99']);
    } finally {
      mounted.unmount();
    }
  });

  it('23. Wave 103 Dual-Track runtime controls (快问/智能体 & 团队协作 toggle) forward execution_mode & agent_team_enabled', async () => {
    const chatBodies: Array<Record<string, unknown>> = [];
    const modeChanges: string[] = [];
    const teamChanges: boolean[] = [];

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (typeof init?.body === 'string') {
        chatBodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }
      return new Response(
        createSseStream([
          'event: run.started\ndata: {"run_id":"run-mode-1","session_id":"sess-mode"}\n\n',
          'event: delta\ndata: {"delta":"已按所选模式执行。"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-mode-1","session_id":"sess-mode"}\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      );
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        sessionId: 'sess-mode',
        mode: 'full',
        showRuntimeControls: true,
        'onUpdate:execution-mode': (m: string) => modeChanges.push(m),
        'onUpdate:agent-team-enabled': (enabled: boolean) => teamChanges.push(enabled),
      }),
    );

    try {
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-runtime-controls="true"]')).not.toBeNull();

      // Select 智能体 + enable 团队协作
      (mounted.el.querySelector('[data-chatbox-mode-option="agent_runtime"]') as HTMLButtonElement | null)?.click();
      (mounted.el.querySelector('[data-chatbox-team-toggle="true"]') as HTMLButtonElement | null)?.click();
      await flush();

      expect(modeChanges).toEqual(['agent_runtime']);
      expect(teamChanges).toEqual([true]);

      await harnessRef.value?.sendPrompt('开启团队协作审查');
      await flush(8);
      expect(chatBodies[0]?.execution_mode).toBe('agent_runtime');
      expect(chatBodies[0]?.agent_team_enabled).toBe(true);

      // Switch to 快问 + disable 团队协作
      (mounted.el.querySelector('[data-chatbox-mode-option="fast"]') as HTMLButtonElement | null)?.click();
      (mounted.el.querySelector('[data-chatbox-team-toggle="true"]') as HTMLButtonElement | null)?.click();
      await flush();

      await harnessRef.value?.sendPrompt('快速问答');
      await flush(8);
      expect(chatBodies[1]?.execution_mode).toBe('fast');
      expect(chatBodies[1]?.agent_team_enabled).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it('24. Wave 103 HITL Approval & Question cards auto-POST decisions and Subagent/Team activity strip renders live SSE updates', async () => {
    const hitlPosts: Array<{ url: string; body: Record<string, unknown> }> = [];
    const emittedApprovals: unknown[] = [];
    const emittedQuestions: unknown[] = [];
    const emittedSubagents: unknown[] = [];
    const emittedTasks: unknown[] = [];

    let releaseAfterApproval!: () => void;
    const approvalGate = new Promise<void>((r) => {
      releaseAfterApproval = r;
    });
    let releaseAfterQuestion!: () => void;
    const questionGate = new Promise<void>((r) => {
      releaseAfterQuestion = r;
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};

      if (url.endsWith('/runs/run-hitl-1/approvals/appr-1')) {
        hitlPosts.push({ url, body });
        releaseAfterApproval();
        return new Response(JSON.stringify({ ok: true, status: 'resolved' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/runs/run-hitl-1/questions/qreq-1')) {
        hitlPosts.push({ url, body });
        releaseAfterQuestion();
        return new Response(JSON.stringify({ ok: true, status: 'answered' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/sessions/sess-hitl/chat')) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(
              encoder.encode(
                'event: run.started\ndata: {"run_id":"run-hitl-1","session_id":"sess-hitl"}\n\n' +
                  'event: subagent.started\ndata: {"run_id":"run-hitl-1","subagent_id":"sub-qa","role":"质量校验员","task":"检查打包结果"}\n\n' +
                  'event: team.task.updated\ndata: {"run_id":"run-hitl-1","task_id":"task-qa","title":"执行构建校验","assignee":"质量校验员","status":"in_progress","progress":40}\n\n' +
                  'event: approval.required\ndata: {"run_id":"run-hitl-1","approval_id":"appr-1","tool_name":"shell_exec","summary":"执行构建测试","risk_level":"medium"}\n\n',
              ),
            );
            await approvalGate;
            controller.enqueue(
              encoder.encode(
                'event: question.required\ndata: {"run_id":"run-hitl-1","request_id":"qreq-1","title":"确认目标环境","questions":[{"id":"q_env","prompt":"选择环境","options":[{"id":"staging","label":"预发环境","value":"staging"},{"id":"prod","label":"生产环境","value":"prod"}]}]}\n\n',
              ),
            );
            await questionGate;
            controller.enqueue(
              encoder.encode(
                'event: team.task.updated\ndata: {"run_id":"run-hitl-1","task_id":"task-qa","status":"completed","progress":100,"summary":"全部通过"}\n\n' +
                  'event: subagent.finished\ndata: {"run_id":"run-hitl-1","subagent_id":"sub-qa","status":"completed","summary":"校验零告警"}\n\n' +
                  'event: delta\ndata: {"delta":"审批与澄清已完成，全部检查通过。"}\n\n' +
                  'event: run.completed\ndata: {"run_id":"run-hitl-1","session_id":"sess-hitl"}\n\n',
              ),
            );
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }

      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);

    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        sessionId: 'sess-hitl',
        mode: 'full',
        'onApproval-required': (p: unknown) => emittedApprovals.push(p),
        'onQuestion-required': (q: unknown) => emittedQuestions.push(q),
        'onSubagent-event': (s: unknown) => emittedSubagents.push(s),
        'onTeam-task-updated': (t: unknown) => emittedTasks.push(t),
      }),
    );

    try {
      await flush();
      const runPromise = harnessRef.value!.sendPrompt('执行智能体构建校验');
      await flush(10);

      // Subagent & team strip rendered
      const strip = mounted.el.querySelector('[data-chatbox-subagent-strip="true"]');
      expect(strip).not.toBeNull();
      expect(strip?.textContent).toContain('质量校验员');
      expect(strip?.textContent).toContain('执行构建校验');

      // Approval card rendered -> click 允许本次
      const approvalCard = mounted.el.querySelector('[data-chatbox-approval-card="true"]');
      expect(approvalCard).not.toBeNull();
      expect(approvalCard?.textContent).toContain('shell_exec');
      (approvalCard?.querySelector('[data-chatbox-approval-allow="true"]') as HTMLButtonElement | null)?.click();
      await flush(10);

      expect(hitlPosts[0]).toEqual({
        url: '/api/dsh/v1/runs/run-hitl-1/approvals/appr-1',
        body: { outcome: 'allow_once', session_id: 'sess-hitl' },
      });

      // Question card rendered -> pick staging option & click 提交回答
      const questionCard = mounted.el.querySelector('[data-chatbox-question-card="true"]');
      expect(questionCard).not.toBeNull();
      (
        questionCard?.querySelector('[data-chatbox-question-option="q_env:staging"]') as HTMLButtonElement | null
      )?.click();
      await flush();
      (questionCard?.querySelector('[data-chatbox-question-submit="true"]') as HTMLButtonElement | null)?.click();
      await runPromise;
      await flush(10);

      expect(hitlPosts[1]).toEqual({
        url: '/api/dsh/v1/runs/run-hitl-1/questions/qreq-1',
        body: { answers: { q_env: 'staging' }, cancelled: false, session_id: 'sess-hitl' },
      });

      expect(emittedApprovals).toHaveLength(1);
      expect(emittedQuestions).toHaveLength(1);
      expect(emittedSubagents).toHaveLength(2);
      expect(emittedTasks).toHaveLength(2);
      expect(mounted.el.querySelector('[data-chatbox-approval-card="true"]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-question-card="true"]')).toBeNull();
      expect(mounted.el.textContent).toContain('审批与澄清已完成，全部检查通过。');
      expect(mounted.el.querySelector('[data-chatbox-subagent-strip="true"]')?.textContent).toContain('校验零告警');
    } finally {
      mounted.unmount();
    }
  });

  it('25. Sidebar compact 1-line default, Advanced 显示摘要与标签 toggle, and localStorage persistence', async () => {
    const prefsKey = 'test_fyra_cb_prefs_25';
    const sessions: ChatSessionItem[] = [
      {
        id: 's-compact-1',
        title: '紧凑行默认测试',
        preview: '这是一段仅在舒适双行模式下显示的摘要内容',
        scopeLabel: '工作台',
        updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      },
    ];

    const mounted1 = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        sidebarPrefsKey: prefsKey,
        sessions,
        activeSessionId: 's-compact-1',
      }),
    );

    try {
      await flush();
      const listEl = mounted1.el.querySelector('[data-chatbox-session-list="true"]');
      expect(listEl?.getAttribute('data-chatbox-density')).toBe('compact');
      expect(mounted1.el.querySelector('.fyra-cb-session-preview')).toBeNull();
      expect(mounted1.el.querySelector('.fyra-cb-session-scope')).toBeNull();
      // Compact time formatted as "5m"
      expect(mounted1.el.querySelector('.fyra-cb-session-time')?.textContent?.trim()).toBe('5m');

      // Open View Options -> expand 高级 -> toggle 显示摘要与标签
      (mounted1.el.querySelector('[data-chatbox-view-options-trigger="true"]') as HTMLButtonElement)?.click();
      await flush();
      expect(mounted1.el.querySelector('[data-chatbox-view-options-popover="true"]')).not.toBeNull();
      (mounted1.el.querySelector('[data-chatbox-advanced-toggle="true"]') as HTMLButtonElement)?.click();
      await flush();
      const detailToggle = mounted1.el.querySelector('[data-chatbox-compact-toggle="true"]') as HTMLButtonElement | null;
      expect(detailToggle?.getAttribute('aria-checked')).toBe('false');
      detailToggle?.click();
      await flush();

      expect(listEl?.getAttribute('data-chatbox-density')).toBe('comfortable');
      expect(mounted1.el.querySelector('.fyra-cb-session-scope')?.textContent?.trim()).toBe('工作台');
      expect(mounted1.el.querySelector('.fyra-cb-session-preview')?.textContent?.trim()).toContain('仅在舒适双行模式下显示');

      // Switch grouping to 'none' and sort to 'title'
      (mounted1.el.querySelector('[data-chatbox-group-by="none"]') as HTMLButtonElement)?.click();
      (mounted1.el.querySelector('[data-chatbox-sort-by="title"]') as HTMLButtonElement)?.click();
      await flush();

      const saved = JSON.parse(window.localStorage.getItem(prefsKey) || '{}');
      expect(saved).toMatchObject({ groupBy: 'none', sortBy: 'title', showDetails: true });
    } finally {
      mounted1.unmount();
    }

    // Remount and verify persisted preferences restore automatically
    const mounted2 = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        sidebarPrefsKey: prefsKey,
        sessions,
        activeSessionId: 's-compact-1',
      }),
    );
    try {
      await flush();
      const listEl = mounted2.el.querySelector('[data-chatbox-session-list="true"]');
      expect(listEl?.getAttribute('data-chatbox-density')).toBe('comfortable');
      expect(listEl?.getAttribute('data-chatbox-group-mode')).toBe('none');
      expect(mounted2.el.querySelector('.fyra-cb-session-preview')).not.toBeNull();
    } finally {
      mounted2.unmount();
    }
  });

  it('26. Multi-dimensional grouping (project/time/app/none), empty project + action, and sorting (updated/created/title + pinned)', async () => {
    const now = Date.now();
    const DAY = 86_400_000;
    const projects: ChatSessionProject[] = [
      { id: 'proj-alpha', name: 'fyraharness' },
      { id: 'proj-empty', name: 'fyrasheetx' },
      { id: 'proj-beta', name: 'fyrax-mobile' },
    ];
    const sessions: ChatSessionItem[] = [
      {
        id: 's-p-beta',
        title: 'Zeta 移动端适配',
        projectId: 'proj-beta',
        scopeLabel: '移动端',
        updatedAt: new Date(now - 2 * 60_000).toISOString(),
        createdAt: new Date(now - 10 * DAY).toISOString(),
      },
      {
        id: 's-p-alpha-1',
        title: 'Alpha 会话 A',
        projectId: 'proj-alpha',
        scopeLabel: 'Harness',
        updatedAt: new Date(now - 2 * DAY).toISOString(),
        createdAt: new Date(now - 2 * DAY).toISOString(),
      },
      {
        id: 's-p-alpha-pin',
        title: 'Beta 置顶规范',
        projectId: 'proj-alpha',
        scopeLabel: 'Harness',
        pinned: true,
        updatedAt: new Date(now - 20 * DAY).toISOString(),
        createdAt: new Date(now - 20 * DAY).toISOString(),
      },
      {
        id: 's-general',
        title: '通用咨询对话',
        scopeLabel: '网盘',
        updatedAt: new Date(now - DAY).toISOString(),
        createdAt: new Date(now - 1 * 60_000).toISOString(),
      },
    ];

    const newSessionEvents: Array<ChatNewSessionPayload | undefined> = [];
    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        projects,
        sessions,
        'onNew-session': (payload?: ChatNewSessionPayload) => newSessionEvents.push(payload),
      }),
    );

    try {
      await flush();

      // Auto defaults to project grouping when projects exist
      const groups = Array.from(mounted.el.querySelectorAll('[data-chatbox-session-group]')).map((el) =>
        el.getAttribute('data-chatbox-session-group'),
      );
      // Groups with sessions sorted by latest activity first (proj-beta, proj-alpha), then empty (proj-empty), then __general__
      expect(groups).toEqual(['project:proj-beta', 'project:proj-alpha', 'project:proj-empty', '__general__']);

      // Within proj-alpha, pinned item appears first even though older
      const alphaItems = Array.from(
        mounted.el.querySelectorAll('[data-chatbox-session-group="project:proj-alpha"] [data-chatbox-session-item]'),
      ).map((el) => el.getAttribute('data-chatbox-session-item'));
      expect(alphaItems).toEqual(['s-p-alpha-pin', 's-p-alpha-1']);

      // Clicking + on empty project emits new-session with { projectId, projectName }
      (mounted.el.querySelector('[data-chatbox-group-new-session="proj-empty"]') as HTMLButtonElement)?.click();
      // Clicking + on 通用对话 emits { projectId: '', projectName: '' }
      (mounted.el.querySelector('[data-chatbox-group-new-session=""]') as HTMLButtonElement)?.click();
      await flush();
      expect(newSessionEvents).toEqual([
        { projectId: 'proj-empty', projectName: 'fyrasheetx' },
        { projectId: '', projectName: '' },
      ]);

      // Searching hides empty project groups
      const searchInput = mounted.el.querySelector('[data-chatbox-session-search="true"]') as HTMLInputElement;
      searchInput.value = '移动端';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-session-group="project:proj-empty"]')).toBeNull();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(1);
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();

      // Switch to time grouping -> 已置顶 bucket + 今天 + 昨天 + 近 7 天
      (mounted.el.querySelector('[data-chatbox-view-options-trigger="true"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-group-by="time"]') as HTMLButtonElement)?.click();
      await flush();
      const timeGroups = Array.from(mounted.el.querySelectorAll('[data-chatbox-session-group]')).map((el) =>
        el.getAttribute('data-chatbox-session-group'),
      );
      expect(timeGroups).toEqual(['time:__pinned__', 'time:today', 'time:yesterday', 'time:7d']);

      // Collapse all & expand all in Advanced
      (mounted.el.querySelector('[data-chatbox-advanced-toggle="true"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-collapse-all="true"]') as HTMLButtonElement)?.click();
      await flush();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(0);
      (mounted.el.querySelector('[data-chatbox-expand-all="true"]') as HTMLButtonElement)?.click();
      await flush();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-item]').length).toBe(4);

      // Switch to app grouping -> 已置顶 + 移动端 + FyraFileBox 网盘 + Harness
      (mounted.el.querySelector('[data-chatbox-group-by="app"]') as HTMLButtonElement)?.click();
      await flush();
      const appGroups = Array.from(mounted.el.querySelectorAll('[data-chatbox-session-group]')).map((el) =>
        el.getAttribute('data-chatbox-session-group'),
      );
      expect(appGroups).toEqual(['app:__pinned__', 'app:移动端', 'app:FyraFileBox 网盘', 'app:Harness']);

      // Switch to none (flat) + sort by created -> pinned first, then s-general (newest createdAt)
      (mounted.el.querySelector('[data-chatbox-group-by="none"]') as HTMLButtonElement)?.click();
      (mounted.el.querySelector('[data-chatbox-sort-by="created"]') as HTMLButtonElement)?.click();
      await flush();
      expect(mounted.el.querySelectorAll('[data-chatbox-session-group]').length).toBe(0);
      const createdOrder = Array.from(mounted.el.querySelectorAll('[data-chatbox-session-item]')).map((el) =>
        el.getAttribute('data-chatbox-session-item'),
      );
      expect(createdOrder).toEqual(['s-p-alpha-pin', 's-general', 's-p-alpha-1', 's-p-beta']);

      // Sort by title -> pinned first, then Alpha before Zeta
      (mounted.el.querySelector('[data-chatbox-sort-by="title"]') as HTMLButtonElement)?.click();
      await flush();
      const titleOrder = Array.from(mounted.el.querySelectorAll('[data-chatbox-session-item]')).map((el) =>
        el.getAttribute('data-chatbox-session-item'),
      );
      expect(titleOrder[0]).toBe('s-p-alpha-pin');
      expect(titleOrder.indexOf('s-p-alpha-1')).toBeLessThan(titleOrder.indexOf('s-p-beta'));
    } finally {
      mounted.unmount();
    }
  });

  it('27. Row overflow menu: inline rename (Enter commit / Esc cancel), quick & menu pin, move to project, and direct archive', async () => {
    const renamed: ChatRenameSessionPayload[] = [];
    const pinned: ChatPinSessionPayload[] = [];
    const moved: ChatMoveSessionProjectPayload[] = [];
    const archived: string[] = [];

    const projects: ChatSessionProject[] = [
      { id: 'p1', name: '项目甲' },
      { id: 'p2', name: '项目乙' },
    ];
    const sessions = ref<ChatSessionItem[]>([
      { id: 'sess-1', title: '原始标题', projectId: 'p1', pinned: false },
    ]);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        allowArchive: true,
        projects,
        sessions: sessions.value,
        'onRename-session': (p: ChatRenameSessionPayload) => renamed.push(p),
        'onPin-session': (p: ChatPinSessionPayload) => pinned.push(p),
        'onMove-session-project': (p: ChatMoveSessionProjectPayload) => moved.push(p),
        'onArchive-session': (id: string) => archived.push(id),
      }),
    );

    try {
      await flush();

      // 1. Quick pin button in overlay
      (mounted.el.querySelector('[data-chatbox-pin-session="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      expect(pinned).toEqual([{ id: 'sess-1', pinned: true }]);

      // 2. Open menu -> 重命名 -> press Esc cancels without emitting
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-rename-session="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      const inputEsc = mounted.el.querySelector('[data-chatbox-rename-input="sess-1"]') as HTMLInputElement | null;
      expect(inputEsc).not.toBeNull();
      inputEsc!.value = '被取消的标题';
      inputEsc!.dispatchEvent(new Event('input', { bubbles: true }));
      inputEsc!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flush();
      expect(renamed).toEqual([]);
      expect(mounted.el.querySelector('[data-chatbox-rename-input]')).toBeNull();

      // 3. Open menu -> 重命名 -> type & press Enter commits rename
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-rename-session="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      const inputOk = mounted.el.querySelector('[data-chatbox-rename-input="sess-1"]') as HTMLInputElement;
      inputOk.value = '架构评审纪要';
      inputOk.dispatchEvent(new Event('input', { bubbles: true }));
      inputOk.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flush();
      expect(renamed).toEqual([{ id: 'sess-1', title: '架构评审纪要' }]);

      // 4. Open menu -> 移动至项目 -> move to p2 & move to ungrouped
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-move-project-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-move-project-list="sess-1"]')).not.toBeNull();
      (mounted.el.querySelector('[data-chatbox-move-project-option="p2"]') as HTMLButtonElement)?.click();
      await flush();
      expect(moved).toEqual([{ id: 'sess-1', projectId: 'p2', projectName: '项目乙' }]);

      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-move-project-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-move-project-option=""]') as HTMLButtonElement)?.click();
      await flush();
      expect(moved[1]).toEqual({ id: 'sess-1', projectId: '', projectName: '' });

      // 5. Open menu -> direct 归档会话 emits archive-session directly
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-archive-session="sess-1"]') as HTMLButtonElement)?.click();
      await flush();
      expect(archived).toEqual(['sess-1']);
    } finally {
      mounted.unmount();
    }
  });

  it('28. De-cluttered composer & top header: icon-only @ trigger, hidden hint/ID/memory by default, #composer-left slot placement, and conditional header fork', async () => {
    const messages = ref<Array<Record<string, unknown>>>([]);
    const showComposerHint = ref(false);
    const showMemoryPill = ref(false);
    const referencedIds = ref<string[]>([]);

    const mounted = mountVue(() =>
      h(
        FyraAiChatBox,
        {
          mode: 'full',
          showModelPill: false,
          showSessionSidebar: true,
          allowForkSession: true,
          allowCopySessionId: true,
          allowSessionReferences: true,
          showRuntimeControls: true,
          showComposerHint: showComposerHint.value,
          showMemoryPill: showMemoryPill.value,
          memoryTurnCount: 3,
          activeSessionId: 'sess-clean-1',
          sessions: [
            { id: 'sess-clean-1', title: '当前对话' },
            { id: 'sess-ref-2', title: '历史参考对话' },
          ],
          referencedSessionIds: referencedIds.value,
          messages: messages.value,
        },
        {
          'composer-left': () => h('button', { type: 'button', 'data-model-switcher-slot': 'true' }, 'DeepSeek Chat'),
        },
      ),
    );

    try {
      await flush();

      // 1. Icon-only @ button has SVG, NO "引用会话" text, and no badge when 0 refs
      const refTrigger = mounted.el.querySelector('[data-chatbox-ref-trigger="true"]') as HTMLButtonElement | null;
      expect(refTrigger).not.toBeNull();
      expect(refTrigger?.querySelector('svg')).not.toBeNull();
      expect(refTrigger?.textContent?.trim()).toBe('');
      expect(refTrigger?.textContent).not.toContain('引用会话');
      expect(refTrigger?.querySelector('[data-chatbox-ref-count="true"]')).toBeNull();

      // When a reference is added, shows only compact numeric badge "1"
      referencedIds.value = ['sess-ref-2'];
      await flush();
      expect(refTrigger?.querySelector('[data-chatbox-ref-count="true"]')?.textContent?.trim()).toBe('1');
      expect(refTrigger?.textContent).not.toContain('引用会话');

      // 2. #composer-left slot sits directly after @ button and before runtime controls
      const toolbarLeft = mounted.el.querySelector('.fyra-cb-toolbar-left');
      const children = Array.from(toolbarLeft?.children ?? []);
      const refIdx = children.findIndex((c) => c.classList.contains('fyra-cb-ref-picker-wrap'));
      const slotIdx = children.findIndex((c) => c.hasAttribute('data-model-switcher-slot'));
      const runtimeIdx = children.findIndex((c) => c.hasAttribute('data-chatbox-runtime-controls'));
      expect(refIdx).toBeGreaterThanOrEqual(0);
      expect(slotIdx).toBe(refIdx + 1);
      expect(runtimeIdx).toBe(slotIdx + 1);

      // 3. Composer hint, header ID pill, memory pill, and empty-state header fork are hidden by default
      expect(mounted.el.querySelector('.fyra-cb-hint')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-copy-session-id]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-memory="true"]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-fork-session="true"]')).toBeNull();

      // 4. Adding messages reveals header fork; opting in reveals hint & memory pill
      messages.value = [{ id: 'm1', role: 'user', content: '你好' }];
      showComposerHint.value = true;
      showMemoryPill.value = true;
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-header-fork-session="true"]')).not.toBeNull();
      expect(mounted.el.querySelector('.fyra-cb-hint')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-memory="true"]')?.textContent).toContain('记忆 3 轮');
    } finally {
      mounted.unmount();
    }
  });

  it('29. Compact Antigravity relative timestamps (刚刚, Xm, Xh, Xd, MM/DD, YY/MM) with full datetime title', async () => {
    const now = new Date();
    const sameYearOlder =
      now.getMonth() >= 2
        ? new Date(now.getFullYear(), 0, 5, 10, 30, 0)
        : new Date(now.getFullYear(), 0, 1, 10, 30, 0);
    const sessions: ChatSessionItem[] = [
      { id: 't-now', title: '刚刚', updatedAt: new Date(now.getTime() - 10_000).toISOString() },
      { id: 't-min', title: '分钟', updatedAt: new Date(now.getTime() - 12 * 60_000).toISOString() },
      { id: 't-hr', title: '小时', updatedAt: new Date(now.getTime() - 3 * 3_600_000).toISOString() },
      { id: 't-day', title: '天', updatedAt: new Date(now.getTime() - 5 * 86_400_000).toISOString() },
      { id: 't-prev-year', title: '去年', updatedAt: '2024-08-19T14:25:00.000Z' },
      ...(now.getTime() - sameYearOlder.getTime() >= 30 * 86_400_000
        ? [{ id: 't-same-year', title: '今年较早', updatedAt: sameYearOlder.toISOString() }]
        : []),
    ];

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        defaultGroupBy: 'none',
        sessions,
      }),
    );

    try {
      await flush();
      const getTime = (id: string) =>
        mounted.el.querySelector(`[data-chatbox-session-item="${id}"] .fyra-cb-session-time`);
      expect(getTime('t-now')?.textContent?.trim()).toBe('刚刚');
      expect(getTime('t-min')?.textContent?.trim()).toBe('12m');
      expect(getTime('t-hr')?.textContent?.trim()).toBe('3h');
      expect(getTime('t-day')?.textContent?.trim()).toBe('5d');
      expect(getTime('t-prev-year')?.textContent?.trim()).toBe('24/08');
      expect(getTime('t-prev-year')?.getAttribute('title')).toMatch(/^2024-08-\d{2} \d{2}:\d{2}$/);
      if (now.getTime() - sameYearOlder.getTime() >= 30 * 86_400_000) {
        expect(getTime('t-same-year')?.textContent?.trim()).toBe('01/05');
      }
    } finally {
      mounted.unmount();
    }
  });

  it('30. Unified 14px linear SVG icons across project/app/time/general groups, pretty app labels & SVG composer icons', async () => {
    const now = new Date().toISOString();
    const projects: ChatSessionProject[] = [{ id: 'p-1', name: 'fyraharness' }];
    const sessions: ChatSessionItem[] = [
      { id: 's-mob', title: '移动端联调', appId: 'fyrax-mobile', projectId: 'p-1', updatedAt: now },
      { id: 's-chat', title: '消息频道汇总', appId: 'fyrachat', updatedAt: now },
      { id: 's-3d', title: 'BIM 视口检查', appId: 'fyraspan', updatedAt: now },
      { id: 's-files', title: '图纸资料归档', appId: 'fyrafilebox', updatedAt: now },
      { id: 's-ai', title: '工作台问答', appId: 'fyrax-web', updatedAt: now },
      { id: 's-custom', title: '自定义应用', appId: 'custom-erp', scopeLabel: 'ERP 审批', updatedAt: now },
      { id: 's-gen', title: '无应用对话', updatedAt: now },
    ];

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        projects,
        sessions,
      }),
    );

    try {
      await flush();

      // 1. Project mode: project folder icon + general icon
      expect(
        mounted.el.querySelector('[data-chatbox-session-group="project:p-1"] svg[data-chatbox-group-icon="project"]'),
      ).not.toBeNull();
      expect(
        mounted.el.querySelector('[data-chatbox-session-group="__general__"] svg[data-chatbox-group-icon="general"]'),
      ).not.toBeNull();

      // 2. App mode: pretty display names + matching linear SVG icons on EVERY app group
      (mounted.el.querySelector('[data-chatbox-view-options-trigger="true"]') as HTMLButtonElement)?.click();
      await flush();
      (mounted.el.querySelector('[data-chatbox-group-by="app"]') as HTMLButtonElement)?.click();
      await flush();

      const assertAppGroup = (label: string, iconKind: string) => {
        const groupEl = mounted.el.querySelector(`[data-chatbox-session-group="app:${label}"]`);
        expect(groupEl).not.toBeNull();
        expect(groupEl?.querySelector(`svg[data-chatbox-group-icon="${iconKind}"]`)).not.toBeNull();
      };
      assertAppGroup('FyraX Mobile', 'mobile');
      assertAppGroup('FyraChat 消息', 'chat');
      assertAppGroup('FyraSpan 3D', '3d');
      assertAppGroup('FyraFileBox 网盘', 'files');
      assertAppGroup('AI 对话', 'ai');
      assertAppGroup('ERP 审批', 'app');
      assertAppGroup('通用对话', 'general');

      // 3. Time mode: clock SVG icon
      (mounted.el.querySelector('[data-chatbox-group-by="time"]') as HTMLButtonElement)?.click();
      await flush();
      expect(
        mounted.el.querySelector('[data-chatbox-session-group="time:today"] svg[data-chatbox-group-icon="time"]'),
      ).not.toBeNull();

      // 4. Composer screenshot & attach buttons use crisp SVG icons (no raw emoji)
      const shotBtn = mounted.el.querySelector('[data-chatbox-action="screenshot"]');
      const attBtn = mounted.el.querySelector('[data-chatbox-action="attach-file"]');
      expect(shotBtn?.querySelector('svg')).not.toBeNull();
      expect(shotBtn?.textContent).not.toContain('📷');
      expect(attBtn?.querySelector('svg')).not.toBeNull();
      expect(attBtn?.textContent).not.toContain('📎');
    } finally {
      mounted.unmount();
    }
  });

  it('31. Fixed sidebar agent status slot renders running/awaiting/completed/error/idle/draft + live active overrides', async () => {
    const now = new Date().toISOString();
    const streaming = ref(false);
    const pendingApproval = ref<Record<string, unknown> | null>(null);
    const sessions = ref<ChatSessionItem[]>([
      { id: 'st-run', title: '正在运行任务', status: 'running', updatedAt: now },
      { id: 'st-wait', title: '等待审批任务', status: 'awaiting', updatedAt: now },
      { id: 'st-done', title: '已完成且未读', status: 'completed', unread: true, updatedAt: now },
      { id: 'st-err', title: '执行失败任务', status: 'error', updatedAt: now },
      { id: 'st-idle', title: '历史空闲任务', messageCount: 4, updatedAt: now },
      { id: 'st-draft', title: '空白草稿对话', messageCount: 0, updatedAt: now },
    ]);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        defaultGroupBy: 'none',
        sessions: sessions.value,
        activeSessionId: 'st-idle',
        streaming: streaming.value,
        pendingApproval: pendingApproval.value,
      }),
    );

    try {
      await flush();

      const row = (id: string) => mounted.el.querySelector(`[data-chatbox-session-item="${id}"]`);
      expect(row('st-run')?.querySelector('[data-chatbox-session-status="running"] svg.fyra-cb-status-spinner')).not.toBeNull();
      expect(row('st-run')?.querySelector('[data-chatbox-session-live-tag="running"]')?.textContent?.trim()).toBe('运行中');

      expect(row('st-wait')?.querySelector('[data-chatbox-session-status="awaiting"] .fyra-cb-status-amber-dot')).not.toBeNull();
      expect(row('st-wait')?.querySelector('[data-chatbox-session-live-tag="awaiting"]')?.textContent?.trim()).toBe('待确认');

      const doneSlot = row('st-done')?.querySelector('[data-chatbox-session-status="completed"]');
      expect(doneSlot).not.toBeNull();
      expect(doneSlot?.classList.contains('is-unread')).toBe(true);

      expect(row('st-err')?.querySelector('[data-chatbox-session-status="error"]')).not.toBeNull();
      expect(row('st-idle')?.querySelector('[data-chatbox-session-status="idle"]')).not.toBeNull();
      expect(row('st-draft')?.querySelector('[data-chatbox-session-status="draft"]')).not.toBeNull();

      // Active session transitions dynamically when streaming / awaiting approval
      streaming.value = true;
      await flush();
      expect(row('st-idle')?.querySelector('[data-chatbox-session-status="running"]')).not.toBeNull();
      expect(row('st-idle')?.querySelector('[data-chatbox-session-live-tag="running"]')).not.toBeNull();

      pendingApproval.value = { approvalId: 'a1', toolName: 'deploy_preview', summary: '确认发布' };
      await flush();
      expect(row('st-idle')?.querySelector('[data-chatbox-session-status="awaiting"]')).not.toBeNull();
      expect(row('st-idle')?.querySelector('[data-chatbox-session-live-tag="awaiting"]')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('32. Main header live status (draft/running/awaiting/error/completed), message status indicators, and assistantName prop', async () => {
    const messages = ref<Array<Record<string, unknown>>>([]);
    const streaming = ref(false);
    const streamingStatusText = ref('');
    const errorMessage = ref('');
    const pendingApproval = ref<Record<string, unknown> | null>(null);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        title: '你都项目名称是什么',
        assistantName: 'FyraX AI',
        messages: messages.value,
        streaming: streaming.value,
        streamingStatusText: streamingStatusText.value,
        errorMessage: errorMessage.value,
        pendingApproval: pendingApproval.value,
      }),
    );

    try {
      await flush();
      // 1. Draft when empty
      expect(mounted.el.querySelector('[data-chatbox-header-status="draft"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-status-pill]')).toBeNull();

      // 2. Running while streaming
      streaming.value = true;
      streamingStatusText.value = '正在检索项目列表…';
      messages.value = [
        { id: 'u1', role: 'user', content: '你都项目名称是什么' },
        { id: 'a1', role: 'assistant', content: '正在查询', streaming: true, statusText: '调用工具中…' },
      ];
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-header-status="running"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-status-pill="running"]')?.textContent?.trim()).toBe('正在检索项目列表…');
      // Assistant speaker name uses assistantName ("FyraX AI"), NOT conversation title!
      const assistantEl = mounted.el.querySelector('[data-chatbox-msg-role="assistant"]');
      expect(assistantEl?.querySelector('.fyra-cb-msg-author')?.textContent?.trim()).toBe('FyraX AI');
      expect(assistantEl?.querySelector('[data-chatbox-msg-status="running"]')?.textContent).toContain('调用工具中…');

      // 3. Awaiting when approval pending
      pendingApproval.value = { approvalId: 'ap-1', toolName: 'fs_write' };
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-header-status="awaiting"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-status-pill="awaiting"]')?.textContent?.trim()).toBe('待确认');

      // 4. Error when errorMessage set
      pendingApproval.value = null;
      streaming.value = false;
      errorMessage.value = '网关超时';
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-header-status="error"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-status-pill="error"]')?.textContent?.trim()).toBe('执行异常');

      // 5. Completed when messages exist & no error/streaming
      errorMessage.value = '';
      messages.value = [
        { id: 'u1', role: 'user', content: '你都项目名称是什么' },
        { id: 'a1', role: 'assistant', content: '共有 3 个项目：fyraharness、fyrasheetx、fyrax-mobile。' },
      ];
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-header-status="completed"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-status-pill]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-msg-role="assistant"] [data-chatbox-msg-status="completed"]')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('33. Official brandIconUrl & appIconUrls render sanitized brand <img> in empty/header/messages/app-groups/scope-picker and block unsafe URLs', async () => {
    const brandIconUrl = ref('/brand-icons/fyrax.svg');
    const messages = ref<Array<Record<string, unknown>>>([]);
    const now = new Date().toISOString();
    const sessions: ChatSessionItem[] = [
      { id: 'b-chat', title: '消息协作', appId: 'fyrachat', updatedAt: now },
      { id: 'b-3d', title: '三维审查', appId: 'fyraspan', updatedAt: now },
      { id: 'b-erp', title: '未映射应用', appId: 'custom-erp', scopeLabel: 'ERP 系统', updatedAt: now },
    ];
    const scopes: ChatContextScope[] = [
      { id: 'sc-chat', label: 'FyraChat 消息', group: '业务应用', appId: 'fyrachat' },
      { id: 'sc-custom', label: '自定义', group: '业务应用', iconUrl: 'https://cdn.example.com/custom.svg' },
      { id: 'sc-bad', label: '非法图标', group: '业务应用', iconUrl: 'javascript:alert(1)' },
    ];
    const appIconUrls: Record<string, string> = {
      fyrachat: '/brand-icons/fyrachat.svg',
      fyraspan: '/brand-icons/fyraspan.svg',
      'custom-erp': 'javascript:alert(1)',
    };

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        defaultGroupBy: 'app',
        title: '新建对话',
        assistantName: 'FyraX AI',
        brandIconUrl: brandIconUrl.value,
        appIconUrls,
        sessions,
        contextScopes: scopes,
        selectedScopeId: 'sc-chat',
        messages: messages.value,
      }),
    );

    try {
      await flush();

      // 1. Empty screen & draft header show official brand <img>
      const emptyImg = mounted.el.querySelector('[data-chatbox-empty-brand-icon="true"]') as HTMLImageElement | null;
      const headerImg = mounted.el.querySelector('[data-chatbox-header-brand-icon="true"]') as HTMLImageElement | null;
      expect(emptyImg?.getAttribute('src')).toBe('/brand-icons/fyrax.svg');
      expect(headerImg?.getAttribute('src')).toBe('/brand-icons/fyrax.svg');

      // 2. App groups render official brand <img> for mapped safe URLs and fall back to linear SVG for unsafe/unmapped
      const chatGroupImg = mounted.el.querySelector(
        '[data-chatbox-session-group="app:FyraChat 消息"] img[data-chatbox-group-brand-icon="true"]',
      ) as HTMLImageElement | null;
      const spanGroupImg = mounted.el.querySelector(
        '[data-chatbox-session-group="app:FyraSpan 3D"] img[data-chatbox-group-brand-icon="true"]',
      ) as HTMLImageElement | null;
      expect(chatGroupImg?.getAttribute('src')).toBe('/brand-icons/fyrachat.svg');
      expect(spanGroupImg?.getAttribute('src')).toBe('/brand-icons/fyraspan.svg');

      const erpGroup = mounted.el.querySelector('[data-chatbox-session-group="app:ERP 系统"]');
      expect(erpGroup?.querySelector('img[data-chatbox-group-brand-icon="true"]')).toBeNull();
      expect(erpGroup?.querySelector('svg[data-chatbox-group-icon="app"]')).not.toBeNull();

      // 3. Scope picker trigger & dropdown options render sanitized brand <img>
      const triggerImg = mounted.el.querySelector('[data-chatbox-scope-trigger-icon="true"]') as HTMLImageElement | null;
      expect(triggerImg?.getAttribute('src')).toBe('/brand-icons/fyrachat.svg');
      (mounted.el.querySelector('[data-chatbox-scope-picker="true"]') as HTMLButtonElement)?.click();
      await flush();
      expect(
        mounted.el
          .querySelector('[data-chatbox-scope-option="sc-custom"] img[data-chatbox-scope-option-icon="true"]')
          ?.getAttribute('src'),
      ).toBe('https://cdn.example.com/custom.svg');
      expect(
        mounted.el.querySelector('[data-chatbox-scope-option="sc-bad"] img[data-chatbox-scope-option-icon="true"]'),
      ).toBeNull();

      // 4. Assistant message header shows brand <img>, user message does NOT
      messages.value = [
        { id: 'u1', role: 'user', content: '你好' },
        { id: 'a1', role: 'assistant', content: '您好，我是 FyraX AI。' },
      ];
      await flush();
      expect(
        mounted.el.querySelector('[data-chatbox-msg-role="user"] [data-chatbox-msg-brand-icon="true"]'),
      ).toBeNull();
      expect(
        mounted.el
          .querySelector('[data-chatbox-msg-role="assistant"] [data-chatbox-msg-brand-icon="true"]')
          ?.getAttribute('src'),
      ).toBe('/brand-icons/fyrax.svg');

      // 5. Reject unsafe brandIconUrl (javascript:, protocol-relative //)
      messages.value = [];
      brandIconUrl.value = 'javascript:alert(1)';
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-empty-brand-icon="true"]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-header-brand-icon="true"]')).toBeNull();

      brandIconUrl.value = '//evil.example/logo.svg';
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-empty-brand-icon="true"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('34. Wave 110 Collapsible reasoning accordion expands while thinking, collapses when answered, and toggles on click', async () => {
    const messages = ref<Array<Record<string, unknown>>>([
      { id: 'u-r1', role: 'user', content: '推导结构载荷', reasoningContent: '不应渲染在用户消息中' },
      {
        id: 'a-r1',
        role: 'assistant',
        content: '',
        streaming: true,
        reasoningContent: '第一步：核查二层楼板荷载标准值。\n第二步：校核梁柱节点配筋。',
      },
    ]);

    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        messages: messages.value,
      }),
    );

    try {
      await flush();

      // User message never renders reasoning accordion
      expect(mounted.el.querySelector('[data-chatbox-msg-role="user"] [data-chatbox-reasoning-box]')).toBeNull();

      // While streaming with no final answer yet -> expanded by default with "深度思考中…"
      const box = mounted.el.querySelector('[data-chatbox-msg-role="assistant"] [data-chatbox-reasoning-box="true"]');
      expect(box).not.toBeNull();
      expect(box?.getAttribute('data-chatbox-reasoning-open')).toBe('true');
      expect(box?.textContent).toContain('深度思考中…');
      expect(box?.querySelector('[data-chatbox-reasoning-body="true"]')?.textContent).toContain('核查二层楼板荷载标准值');

      // Once final answer content arrives -> collapses automatically & switches label to "深度思考过程"
      messages.value = [
        messages.value[0]!,
        {
          id: 'a-r1',
          role: 'assistant',
          content: '荷载校核完成，满足规范要求。',
          streaming: false,
          reasoning: '第一步：核查二层楼板荷载标准值。\n第二步：校核梁柱节点配筋。',
        },
      ];
      await flush();
      expect(box?.getAttribute('data-chatbox-reasoning-open')).toBe('false');
      expect(box?.textContent).toContain('深度思考过程');
      expect(box?.querySelector('[data-chatbox-reasoning-body="true"]')).toBeNull();

      // Clicking toggle manually expands & then collapses cleanly
      const toggleBtn = box?.querySelector('[data-chatbox-reasoning-toggle="true"]') as HTMLButtonElement | null;
      toggleBtn?.click();
      await flush();
      expect(box?.getAttribute('data-chatbox-reasoning-open')).toBe('true');
      expect(box?.querySelector('[data-chatbox-reasoning-body="true"]')?.textContent).toContain('校核梁柱节点配筋');

      toggleBtn?.click();
      await flush();
      expect(box?.getAttribute('data-chatbox-reasoning-open')).toBe('false');
    } finally {
      mounted.unmount();
    }
  });

  it('35. Wave 110 Responsive narrow sidebar starts collapsed, opens as overlay drawer with backdrop, and auto-closes on backdrop/session click', async () => {
    const origWidthDesc = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 640 });

    const selected: string[] = [];
    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: 'full',
        showModelPill: false,
        showSessionSidebar: true,
        sessions: [
          { id: 'n-1', title: '窄屏会话 A' },
          { id: 'n-2', title: '窄屏会话 B' },
        ],
        activeSessionId: 'n-1',
        'onSelect-session': (id: string) => selected.push(id),
      }),
    );

    try {
      await flush();
      const root = mounted.el.querySelector('[data-fyra-chatbox="true"]');
      expect(root?.getAttribute('data-chatbox-narrow')).toBe('true');
      expect(root?.classList.contains('is-narrow')).toBe(true);
      // Starts collapsed on narrow layout so chat area gets 100% width
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-sidebar-backdrop="true"]')).toBeNull();

      // Click expand button -> sidebar renders as overlay with backdrop
      const openBtn = mounted.el.querySelector('[data-chatbox-toggle-sidebar="true"]') as HTMLButtonElement | null;
      expect(openBtn).not.toBeNull();
      openBtn?.click();
      await flush();

      const sidebar = mounted.el.querySelector('[data-chatbox-sidebar="true"]');
      const backdrop = mounted.el.querySelector('[data-chatbox-sidebar-backdrop="true"]') as HTMLDivElement | null;
      expect(sidebar?.classList.contains('is-overlay')).toBe(true);
      expect(sidebar?.getAttribute('data-chatbox-sidebar-overlay')).toBe('true');
      expect(backdrop).not.toBeNull();

      // Clicking backdrop closes drawer cleanly
      backdrop?.click();
      await flush();
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).toBeNull();

      // Reopen and click session B -> emits select-session & auto-closes drawer
      (mounted.el.querySelector('[data-chatbox-toggle-sidebar="true"]') as HTMLButtonElement)?.click();
      await flush();
      (
        mounted.el.querySelector('[data-chatbox-session-item="n-2"] .fyra-cb-session-main') as HTMLButtonElement | null
      )?.click();
      await flush();
      expect(selected).toEqual(['n-2']);
      expect(mounted.el.querySelector('[data-chatbox-sidebar="true"]')).toBeNull();
    } finally {
      mounted.unmount();
      if (origWidthDesc) {
        Object.defineProperty(window, 'innerWidth', origWidthDesc);
      } else {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
      }
    }
  });

  it('36. Wave 110 Full-mode centered composer shell structure and compact-mode flush compatibility', async () => {
    const mode = ref<'full' | 'compact'>('full');
    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        mode: mode.value,
        showModelPill: false,
      }),
    );

    try {
      await flush();
      const root = mounted.el.querySelector('[data-fyra-chatbox="true"]');
      const shell = mounted.el.querySelector('[data-chatbox-composer-shell="true"]');
      expect(root?.classList.contains('is-full')).toBe(true);
      expect(shell).not.toBeNull();
      expect(shell?.querySelector('form.fyra-cb-composer')).not.toBeNull();

      mode.value = 'compact';
      await flush();
      expect(root?.classList.contains('is-compact')).toBe(true);
      expect(mounted.el.querySelector('[data-chatbox-composer-shell="true"] form.fyra-cb-composer')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('37. Wave 110 Per-turn combined attachment payload budget (8 MB) rejects overflow with clear friendly notice', async () => {
    const chatRef = ref<InstanceType<typeof FyraAiChatBox> | null>(null);
    const mounted = mountVue(() =>
      h(FyraAiChatBox, {
        ref: chatRef,
        mode: 'full',
        showModelPill: false,
        maxAttachments: 4,
      }),
    );

    try {
      await flush();
      // Create two 4.5 MB base64 PNG payloads (each under 10 MB individual cap, combined > 8 MB total budget)
      const bigPayload = 'data:image/png;base64,' + 'A'.repeat(4_600_000);
      const added1 = await chatRef.value?.addFiles([
        { name: 'shot-1.png', type: 'image/png', size: 3_400_000, data_url: bigPayload },
      ]);
      await flush();
      expect(added1).toHaveLength(1);
      expect(mounted.el.querySelector('[data-chatbox-attachment-error="true"]')).toBeNull();

      const added2 = await chatRef.value?.addFiles([
        { name: 'shot-2.png', type: 'image/png', size: 3_400_000, data_url: bigPayload },
      ]);
      await flush();
      expect(added2).toHaveLength(0);
      expect(mounted.el.querySelectorAll('.fyra-cb-pending-item')).toHaveLength(1);
      const errBanner = mounted.el.querySelector('[data-chatbox-attachment-error="true"]');
      expect(errBanner?.textContent).toContain('当前附件总大小超出 8 MB 上限');
    } finally {
      mounted.unmount();
    }
  });

  it('38. ADR-014 harnessClient: forkSession wire parity, strict approval outcomes, reasoning.delta/status & FyraAIx v0.3 models', async () => {
    const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
      calls.push({ url, method, body });

      if (method === 'POST' && url.endsWith('/sessions/sess-1/fork')) {
        return new Response(
          JSON.stringify({
            ok: true,
            source_session_id: 'sess-1',
            session_id: body?.new_session_id,
            forked_from: 'sess-1',
            forked_message_count: 4,
            workspace_id: body?.workspace_id,
            workspace_name: body?.workspace_name,
            scope_key: body?.scope_key,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'GET' && url.endsWith('/models?workspace_id=ws-1')) {
        return new Response(
          JSON.stringify({
            source: 'fyraaix-v0.3',
            default_model: 'deepseek-r1',
            models: [
              {
                id: 'deepseek-r1',
                model: 'deepseek-r1',
                provider: 'fyraaix',
                provider_name: 'FyraAIx',
                label: 'DeepSeek R1',
                status: 'active',
                context_window: 131072,
                max_output_tokens: 8192,
                supports_tools: true,
                supports_vision: false,
                supports_reasoning: true,
                reasoning_efforts: ['low', 'medium', 'high'],
                default_reasoning_effort: 'medium',
                sort_order: 2,
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'POST' && url.endsWith('/runs/r1/approvals/a1')) {
        return new Response(JSON.stringify({ ok: true, run_id: 'r1', approval_id: 'a1', outcome: body?.outcome }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/sessions/sess-1/chat')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"r-think","session_id":"sess-1"}\n\n',
            'event: status\ndata: {"run_id":"r-think","phase":"reasoning","message":"正在深度思考…"}\n\n',
            'event: reasoning.delta\ndata: {"run_id":"r-think","delta":"步骤1：校验边界"}\n\n',
            'event: message.delta\ndata: {"delta":"结论已就绪。"}\n\n',
            'event: run.completed\ndata: {"run_id":"r-think","session_id":"sess-1"}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const fork = await client.forkSession('sess-1', {
      newSessionId: 'sess-fork-2',
      title: '分支 2',
      upToMessageCount: 4,
      workspaceId: 'ws-1',
      workspaceName: '项目一',
      scopeKey: 'app:ws-1',
    });
    expect(fork.sourceSessionId).toBe('sess-1');
    expect(fork.sessionId).toBe('sess-fork-2');
    expect(fork.forkedMessageCount).toBe(4);
    expect(fork.copiedMessages).toBe(4);
    expect(fork.workspaceId).toBe('ws-1');
    expect(calls[0]?.body).toMatchObject({
      new_session_id: 'sess-fork-2',
      up_to_message_count: 4,
      workspace_id: 'ws-1',
      workspace_name: '项目一',
      scope_key: 'app:ws-1',
    });

    await expect(
      client.respondToApproval('r1', 'a1', { outcome: 'allow_session' as unknown as 'allow_once' }),
    ).rejects.toThrow(/invalid_approval_outcome/);
    const okAppr = await client.respondToApproval('r1', 'a1', { outcome: 'allowed-once' });
    expect(okAppr.outcome).toBe('allowed-once');

    const models = await client.listModels('ws-1');
    expect(models).toHaveLength(1);
    expect(models[0]).toMatchObject({
      source: 'fyraaix-v0.3',
      defaultModel: 'deepseek-r1',
      providerName: 'FyraAIx',
      label: 'DeepSeek R1',
      contextWindow: 131072,
      maxOutputTokens: 8192,
      supportsTools: true,
      supportsReasoning: true,
      reasoningEfforts: ['low', 'medium', 'high'],
      defaultReasoningEffort: 'medium',
      sortOrder: 2,
    });

    const events = [];
    for await (const ev of client.streamChat({
      sessionId: 'sess-1',
      prompt: '深度分析',
      model: 'deepseek-r1',
      deploymentRef: 'dep-r1',
      reasoningEffort: 'high',
    })) {
      events.push(ev);
    }
    expect(events.some((e) => e.type === 'status' && e.label === '正在深度思考…')).toBe(true);
    expect(events.some((e) => e.type === 'reasoning.delta' && e.delta === '步骤1：校验边界')).toBe(true);
    const chatCall = calls.find((c) => c.url.endsWith('/chat'));
    expect(chatCall?.body?.reasoning_effort).toBe('high');
  });

  it('39. ADR-014 FyraHarnessChat: wires live reasoning.delta to accordion, forwards model/deploymentRef/reasoningEffort, persists archive/restore/move-project & loads archived sessions', async () => {
    const patches: Array<{ url: string; body: Record<string, unknown> }> = [];
    const chatBodies: Array<Record<string, unknown>> = [];
    let listUrlSeen = '';

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};

      if (method === 'GET' && url.includes('/sessions?')) {
        listUrlSeen = url;
        return new Response(
          JSON.stringify({
            sessions: [
              { session_id: 'sess-live-1', title: '活跃会话', turn_count: 1, message_count: 2, archived: false },
              { session_id: 'sess-arch-1', title: '历史归档会话', turn_count: 2, message_count: 4, archived: true },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'PATCH' && url.includes('/sessions/')) {
        patches.push({ url, body });
        return new Response(JSON.stringify({ ok: true, session_id: 'sess-live-1', ...body }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/chat')) {
        chatBodies.push(body);
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-live-r","session_id":"sess-live-1","model":"deepseek-r1"}\n\n',
            'event: status\ndata: {"phase":"vision_routing","message":"自动切换识图模型"}\n\n',
            'event: reasoning.delta\ndata: {"delta":"第一段推理链；"}\n\n',
            'event: reasoning.delta\ndata: {"delta":"第二段推理链。"}\n\n',
            'event: message.delta\ndata: {"delta":"完整答案输出。"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-live-r","session_id":"sess-live-1"}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const harnessRef = ref<InstanceType<typeof FyraHarnessChat> | null>(null);
    const mounted = mountVue(() =>
      h(FyraHarnessChat, {
        ref: harnessRef,
        client,
        appId: 'erp',
        sessionId: 'sess-live-1',
        model: 'deepseek-r1',
        deploymentRef: 'dep-r1',
        reasoningEffort: 'high',
        mode: 'full',
        showSessionSidebar: true,
        allowArchive: true,
        projects: [{ id: 'ws-p2', name: '二期项目' }],
      }),
    );

    try {
      await flush(8);
      // 1. Loaded both active & archived sessions when allowArchive is enabled
      expect(listUrlSeen).toContain('include_archived=true');
      expect(mounted.el.querySelector('[data-chatbox-session-item="sess-live-1"]')).not.toBeNull();
      expect(mounted.el.querySelector('[data-chatbox-session-item="sess-arch-1"]')).toBeNull();

      // 2. Send prompt -> forwards model/deploymentRef/reasoningEffort & renders reasoning accordion live
      await harnessRef.value?.sendPrompt('测试实时思考流');
      await flush(8);
      expect(chatBodies[0]).toMatchObject({
        model: 'deepseek-r1',
        deployment_ref: 'dep-r1',
        reasoning_effort: 'high',
      });
      expect(harnessRef.value?.messages[1]?.reasoningContent).toBe('第一段推理链；第二段推理链。');
      expect(mounted.el.querySelector('[data-chatbox-reasoning-box="true"]')).not.toBeNull();

      // 3. Move session to project -> persists workspace_id & workspace_name via PATCH
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-live-1"]') as HTMLButtonElement | null)?.click();
      await flush(2);
      (mounted.el.querySelector('[data-chatbox-move-project-trigger="sess-live-1"]') as HTMLButtonElement | null)?.click();
      await flush(2);
      const moveBtn = mounted.el.querySelector(
        '[data-chatbox-move-project-option="ws-p2"]',
      ) as HTMLButtonElement | null;
      expect(moveBtn).not.toBeNull();
      moveBtn?.click();
      await flush(6);
      expect(
        patches.some(
          (p) =>
            p.url.endsWith('/sessions/sess-live-1') &&
            p.body.workspace_id === 'ws-p2' &&
            p.body.workspace_name === '二期项目',
        ),
      ).toBe(true);

      // 4. Archive session -> persists { archived: true } via PATCH
      (mounted.el.querySelector('[data-chatbox-session-menu-trigger="sess-live-1"]') as HTMLButtonElement | null)?.click();
      await flush(2);
      const archiveBtn = mounted.el.querySelector(
        '[data-chatbox-archive-session="sess-live-1"]',
      ) as HTMLButtonElement | null;
      expect(archiveBtn).not.toBeNull();
      archiveBtn?.click();
      await flush(6);
      expect(patches.some((p) => p.url.endsWith('/sessions/sess-live-1') && p.body.archived === true)).toBe(true);

      // 5. Open archived view & restore sess-arch-1 -> persists { archived: false } via PATCH
      (mounted.el.querySelector('[data-chatbox-view-options-trigger="true"]') as HTMLButtonElement | null)?.click();
      await flush(2);
      (mounted.el.querySelector('[data-chatbox-archived-toggle="true"]') as HTMLButtonElement | null)?.click();
      await flush(4);
      const restoreBtn = mounted.el.querySelector(
        '[data-chatbox-restore-session="sess-arch-1"]',
      ) as HTMLButtonElement | null;
      expect(restoreBtn).not.toBeNull();
      restoreBtn?.click();
      await flush(6);
      expect(patches.some((p) => p.url.endsWith('/sessions/sess-arch-1') && p.body.archived === false)).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it('40. Interop: parseErrorMessage extracts nested sendAuthError { error: { code, message } }', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'invalid_bff_signature',
          error: {
            code: 'invalid_bff_signature',
            message: 'X-Fyra-Signature HMAC verification failed.',
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    await expect(client.listSessions()).rejects.toThrow(
      /invalid_bff_signature: X-Fyra-Signature HMAC verification failed\./,
    );
  });
});
