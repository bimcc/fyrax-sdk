import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { createHarnessClient } from '@fyraopen/ai-chat-vue';
import {
  DEFAULT_WIDGET_TAG_NAME,
  FyraAiChatCustomElement,
  registerFyraAiChatElement,
  type WidgetCustomTransport,
} from '../src/index.ts';

function createSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

async function flush(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
    await nextTick();
  }
}

describe('@fyraopen/ai-chat-widget (<fyra-ai-chat>)', () => {
  it('1. Registers <fyra-ai-chat> idempotently and rejects invalid custom element tag names', () => {
    expect(() => registerFyraAiChatElement('invalidtag')).toThrow(/hyphen/i);

    const tag1 = registerFyraAiChatElement();
    const tag2 = registerFyraAiChatElement(DEFAULT_WIDGET_TAG_NAME);
    expect(tag1).toBe('fyra-ai-chat');
    expect(tag2).toBe('fyra-ai-chat');
    expect(customElements.get('fyra-ai-chat')).toBe(FyraAiChatCustomElement);
  });

  it('2. Renders Shadow DOM encapsulated styles, attributes, FAB trigger, openDrawer/closeDrawer/toggleDrawer & composed open-change events', async () => {
    registerFyraAiChatElement();
    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement;
    el.setAttribute('app-id', 'fyrafilebox');
    el.setAttribute('theme', 'dark');
    el.setAttribute('mode', 'drawer');
    el.setAttribute('position', 'left');
    el.setAttribute('title', 'FyraFileBox 知识助手');
    el.setAttribute('subtitle', '基于当前目录实时检索');
    el.setAttribute('show-trigger', 'true');
    el.setAttribute('trigger-label', '打开文档 AI');
    el.setAttribute(
      'suggested-prompts',
      JSON.stringify([{ label: '分析目录', prompt: '分析当前目录文件结构' }]),
    );

    const openEvents: Array<{ open: boolean; bubbles: boolean; composed: boolean }> = [];
    const onOpenChange = (evt: Event) => {
      const ce = evt as CustomEvent<{ open: boolean }>;
      openEvents.push({
        open: ce.detail.open,
        bubbles: ce.bubbles,
        composed: ce.composed,
      });
    };
    document.body.addEventListener('fyra-chat:open-change', onOpenChange);
    document.body.appendChild(el);

    try {
      await flush();
      const shadow = el.shadowRoot;
      expect(shadow).not.toBeNull();

      // Verify Shadow DOM injects both widget styles AND @fyraopen/ai-chat-vue styles
      const styleTexts = Array.from(shadow?.querySelectorAll('style') ?? [])
        .map((s) => s.textContent ?? '')
        .join('\n');
      expect(styleTexts).toContain('.fyra-widget-drawer');
      expect(styleTexts).toContain('.fyra-chatbox');

      const root = shadow?.querySelector('[data-fyra-ai-chat-widget="true"]');
      expect(root?.getAttribute('data-widget-theme')).toBe('dark');
      expect(root?.getAttribute('data-widget-position')).toBe('left');
      expect(root?.getAttribute('data-widget-open')).toBe('false');

      const fab = shadow?.querySelector('[data-widget-trigger="true"]') as HTMLButtonElement | null;
      expect(fab).not.toBeNull();
      expect(fab?.textContent).toContain('打开文档 AI');

      el.openDrawer();
      await flush();
      expect(root?.getAttribute('data-widget-open')).toBe('true');
      expect(openEvents).toEqual([{ open: true, bubbles: true, composed: true }]);

      const closeBtn = shadow?.querySelector('[data-widget-close="true"]') as HTMLButtonElement | null;
      expect(closeBtn).not.toBeNull();
      closeBtn?.click();
      await flush();
      expect(root?.getAttribute('data-widget-open')).toBe('false');
      expect(openEvents[openEvents.length - 1]).toEqual({ open: false, bubbles: true, composed: true });

      el.toggleDrawer();
      await flush();
      expect(root?.getAttribute('data-widget-open')).toBe('true');

      el.closeDrawer();
      await flush();
      expect(root?.getAttribute('data-widget-open')).toBe('false');
    } finally {
      document.body.removeEventListener('fyra-chat:open-change', onOpenChange);
      el.remove();
    }
  });

  it('3. Handles pre-mount setContext(), sendPrompt() SSE streaming inside Shadow DOM, composed tool/proposal events, and clearSession()', async () => {
    registerFyraAiChatElement();
    const postedBodies: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (typeof init?.body === 'string') {
        postedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }
      const sse = createSseStream([
        'event: run.started\ndata: {"run_id":"run-w-1","session_id":"sess-w-1","engine":"deepseek-agent"}\n\n',
        'event: tool.call\ndata: {"tool_name":"filebox_list_folder","call_id":"tc-1","summary":"列出 5 份文件"}\n\n',
        'event: tool.result\ndata: {"tool_name":"filebox_list_folder","call_id":"tc-1","ok":true,"summary":"完成"}\n\n',
        'event: delta\ndata: {"delta":"当前目录包含 **5 份合同文件**。"}\n\n',
        'event: proposal.ready\ndata: {"proposal_id":"prop-w-1","title":"批量重命名提案","summary":"统一增加日期前缀","canApply":true}\n\n',
        'event: run.completed\ndata: {"run_id":"run-w-1"}\n\n',
      ]);
      return new Response(sse, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });

    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement;
    el.setAttribute('app-id', 'fyrafilebox');
    el.setAttribute('agent-preset', 'file-copilot');
    el.setAttribute('mode', 'drawer');

    (el as unknown as { client: ReturnType<typeof createHarnessClient> }).client =
      createHarnessClient({ fetchImpl: fetchMock as unknown as typeof fetch });
    el.setContext({ currentFolderId: 'folder-2026', folderPath: '/财务合同' });

    const receivedProposals: Array<{ detail: { proposalId: string; canApply: boolean }; composed: boolean }> = [];
    const receivedTools: Array<{ toolName: string; phase: string }> = [];

    const onProposal = (evt: Event) => {
      const ce = evt as CustomEvent<{ proposalId: string; canApply: boolean }>;
      receivedProposals.push({ detail: ce.detail, composed: ce.composed });
    };
    const onTool = (evt: Event) => {
      const ce = evt as CustomEvent<{ toolName: string; phase: string }>;
      receivedTools.push({ toolName: ce.detail.toolName, phase: ce.detail.phase });
    };

    document.body.addEventListener('fyra-chat:proposal', onProposal);
    document.body.addEventListener('fyra-chat:tool', onTool);
    document.body.appendChild(el);

    try {
      await flush();
      const initialSessionId = el.getSessionId();
      expect(initialSessionId).toBeTruthy();

      await el.sendPrompt('列出本目录合同并给整理建议');
      await flush(10);

      expect(el.shadowRoot?.querySelector('[data-fyra-ai-chat-widget="true"]')?.getAttribute('data-widget-open')).toBe(
        'true',
      );
      expect(postedBodies).toHaveLength(1);
      expect(postedBodies[0]?.app_id).toBe('fyrafilebox');
      expect(postedBodies[0]?.agent_preset_id).toBe('file-copilot');
      expect(postedBodies[0]?.active_app_context).toEqual({
        appId: 'fyrafilebox',
        agentPresetId: 'file-copilot',
        currentFolderId: 'folder-2026',
        folderPath: '/财务合同',
      });

      const shadowText = el.shadowRoot?.textContent ?? '';
      expect(shadowText).toContain('5 份合同文件');
      expect(shadowText).toContain('批量重命名提案');
      expect(shadowText).toContain('沙箱预览 · 不可自动落库');

      expect(receivedTools.some((t) => t.toolName === 'filebox_list_folder' && t.phase === 'call')).toBe(true);
      expect(receivedProposals).toHaveLength(1);
      expect(receivedProposals[0]?.composed).toBe(true);
      expect(receivedProposals[0]?.detail.proposalId).toBe('prop-w-1');
      expect(receivedProposals[0]?.detail.canApply).toBe(false);

      el.clearSession();
      await flush();
      expect(el.getSessionId()).not.toBe(initialSessionId);
      expect(el.shadowRoot?.textContent ?? '').not.toContain('5 份合同文件');
    } finally {
      document.body.removeEventListener('fyra-chat:proposal', onProposal);
      document.body.removeEventListener('fyra-chat:tool', onTool);
      el.remove();
    }
  });

  it('4. Renders inline mode directly without drawer backdrop', async () => {
    registerFyraAiChatElement();
    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement;
    el.setAttribute('mode', 'inline');
    el.setAttribute('title', '内嵌 AI 面板');
    document.body.appendChild(el);

    try {
      await flush();
      const shadow = el.shadowRoot;
      expect(shadow?.querySelector('[data-widget-inline="true"]')).not.toBeNull();
      expect(shadow?.querySelector('[data-widget-drawer="true"]')).toBeNull();
      expect(shadow?.textContent ?? '').toContain('内嵌 AI 面板');
    } finally {
      el.remove();
    }
  });

  it('5. Standalone entry auto-registers <fyra-ai-chat> and attaches window.FyraAiChatWidget', async () => {
    const mod = await import('../src/standalone.ts');
    expect(typeof mod.registerFyraAiChatElement).toBe('function');
    expect(window.FyraAiChatWidget).toBeTruthy();
    expect(typeof window.FyraAiChatWidget?.register).toBe('function');
    expect(customElements.get('fyra-ai-chat')).toBe(FyraAiChatCustomElement);
  });

  it('6. Exposes standalone non-FyraBase props (credentials, scope-context, authHeaders/getAuthHeaders, allow-archive, transport)', async () => {
    registerFyraAiChatElement();

    // 6a) BFF mode with credentials="omit", scope-context JSON attribute, authHeaders & getAuthHeaders
    const capturedCalls: Array<{
      credentials?: RequestCredentials;
      headers: Record<string, string>;
      body?: Record<string, unknown>;
    }> = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const hdrs: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => {
        hdrs[k.toLowerCase()] = v;
      });
      capturedCalls.push({
        credentials: init?.credentials,
        headers: hdrs,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
      });
      const sse = createSseStream([
        'event: run.started\ndata: {"run_id":"run-standalone-w1"}\n\n',
        'event: delta\ndata: {"delta":"ERP 独立助手已响应"}\n\n',
        'event: run.completed\ndata: {"run_id":"run-standalone-w1"}\n\n',
      ]);
      return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }) as unknown as typeof fetch;

    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement & {
      authHeaders?: Record<string, string>;
      getAuthHeaders?: () => Promise<Record<string, string>>;
      scopeContext?: Record<string, unknown>;
      transport?: WidgetCustomTransport;
    };
    el.setAttribute('mode', 'inline');
    el.setAttribute('api-base', 'https://erp.example/api/dsh/v1');
    el.setAttribute('app-id', 'erp-workorder');
    el.setAttribute('credentials', 'omit');
    el.setAttribute('allow-archive', 'true');
    el.setAttribute('scope-context', JSON.stringify({ domain: 'erp', orderId: 'WO-88' }));
    el.authHeaders = { 'X-Host-App': 'acme-erp' };
    el.getAuthHeaders = async () => ({ Authorization: 'Bearer erp-session-jwt' });
    document.body.appendChild(el);

    try {
      await flush();
      await el.sendPrompt('分析工单状态');
      await flush(10);

      expect(capturedCalls).toHaveLength(1);
      expect(capturedCalls[0]?.credentials).toBe('omit');
      expect(capturedCalls[0]?.headers['authorization']).toBe('Bearer erp-session-jwt');
      expect(capturedCalls[0]?.headers['x-host-app']).toBe('acme-erp');
      expect(capturedCalls[0]?.body?.scope_context).toEqual({ domain: 'erp', orderId: 'WO-88' });
      expect(el.shadowRoot?.textContent ?? '').toContain('ERP 独立助手已响应');

      // 6b) Switch to custom transport + JS property scopeContext -> zero fetch calls!
      const transportScopes: Array<Record<string, unknown> | null> = [];
      el.scopeContext = { domain: 'crm', customerId: 'CUST-99' };
      el.transport = async (req) => {
        transportScopes.push(req.scopeContext);
        return { text: `直连自定义后端：客户 ${String(req.scopeContext?.customerId ?? '')}` };
      };
      await flush();
      await el.sendPrompt('查看客户画像');
      await flush(8);

      expect(capturedCalls).toHaveLength(1); // fetch NOT called again!
      expect(transportScopes).toEqual([{ domain: 'crm', customerId: 'CUST-99' }]);
      expect(el.shadowRoot?.textContent ?? '').toContain('直连自定义后端：客户 CUST-99');
    } finally {
      globalThis.fetch = origFetch;
      el.remove();
    }
  });

  it('7. HANDOFF-004 <fyra-ai-chat> supports clientTools, clientToolPolicy, clientToolExecutor & composed fyra-chat:client-tool-required event', async () => {
    registerFyraAiChatElement();
    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement & {
      clientTools?: unknown;
      clientToolPolicy?: unknown;
      clientToolExecutor?: unknown;
      client?: unknown;
    };
    el.setAttribute('mode', 'inline');
    el.setAttribute('app-id', 'fyraspan');
    el.setAttribute('session-id', 'sess-widget-ct');

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/sessions/sess-widget-ct/chat')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-wct-1","session_id":"sess-widget-ct"}\n\n',
            'event: client_tool.required\ndata: {"run_id":"run-wct-1","session_id":"sess-widget-ct","round":1,"max_rounds":4,"expires_at":"2026-12-08T08:00:00Z","resume_endpoint":"/api/dsh/v1/runs/run-wct-1/tool-outputs","calls":[{"call_id":"wc1","name":"viewer_get_overview","arguments":{},"execution_class":"read_only"}]}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      if (url.endsWith('/runs/run-wct-1/tool-outputs')) {
        return new Response(
          createSseStream([
            'event: delta\ndata: {"delta":"Web Component 客户端工具闭环完成"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-wct-1","session_id":"sess-widget-ct","client_tool_rounds":1}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    el.client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    el.clientTools = [
      {
        name: 'viewer_get_overview',
        description: 'Read 3D scene overview',
        execution_class: 'read_only',
        parameters: { type: 'object', properties: {} },
      },
    ];
    el.clientToolPolicy = { max_rounds: 4, max_calls_per_round: 2, wait_timeout_ms: 30000 };
    el.clientToolExecutor = async () => [
      { call_id: 'wc1', name: 'viewer_get_overview', ok: true, output: { layerCount: 2 } },
    ];

    const requiredDetails: Array<Record<string, unknown>> = [];
    const onReq = (evt: Event) => {
      requiredDetails.push((evt as CustomEvent<Record<string, unknown>>).detail);
    };
    document.body.addEventListener('fyra-chat:client-tool-required', onReq);
    document.body.appendChild(el);

    try {
      await flush();
      await el.sendPrompt('读取当前 3D 视口');
      await flush(12);

      expect(requiredDetails).toHaveLength(1);
      expect(requiredDetails[0]).toMatchObject({
        runId: 'run-wct-1',
        round: 1,
        maxRounds: 4,
      });
      expect(el.shadowRoot?.textContent ?? '').toContain('Web Component 客户端工具闭环完成');
    } finally {
      document.body.removeEventListener('fyra-chat:client-tool-required', onReq);
      el.remove();
    }
  });

  it('8. Wave 103 <fyra-ai-chat> forwards multi-session & dual-track props and dispatches all 6 composed CustomEvents', async () => {
    registerFyraAiChatElement();
    const postedBodies: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      postedBodies.push({ url, body });

      if (url.includes('/sessions?')) {
        return new Response(
          JSON.stringify({
            sessions: [
              { session_id: 'sess-w103-main', title: '主会话', turn_count: 1, message_count: 2 },
              { session_id: 'sess-w103-ref', title: '引用会话', turn_count: 1, message_count: 2 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/sessions/sess-w103-main/fork')) {
        return new Response(
          JSON.stringify({
            ok: true,
            session_id: 'sess-w103-fork',
            forked_from: 'sess-w103-main',
            title: '主会话（分支）',
            copied_messages: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/sessions/sess-w103-fork')) {
        return new Response(
          JSON.stringify({
            session: {
              session_id: 'sess-w103-fork',
              title: '主会话（分支）',
              forked_from: 'sess-w103-main',
              turn_count: 1,
              messages: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/chat')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-w103-1","session_id":"sess-w103-main"}\n\n',
            'event: subagent.started\ndata: {"run_id":"run-w103-1","subagent_id":"sub-w1","role":"代码审查员","task":"检查组件事件"}\n\n',
            'event: team.task.updated\ndata: {"run_id":"run-w103-1","task_id":"task-w1","title":"校验自定义事件","assignee":"代码审查员","status":"in_progress","progress":50}\n\n',
            'event: approval.required\ndata: {"run_id":"run-w103-1","approval_id":"appr-w1","tool_name":"shell_exec","summary":"执行校验"}\n\n',
            'event: question.required\ndata: {"run_id":"run-w103-1","request_id":"qreq-w1","title":"确认目标","questions":[{"id":"q1","prompt":"选择环境","options":[{"label":"Staging","value":"staging"}]}]}\n\n',
            'event: subagent.finished\ndata: {"run_id":"run-w103-1","subagent_id":"sub-w1","status":"completed","summary":"已通过"}\n\n',
            'event: delta\ndata: {"delta":"Wave 103 Widget 协作事件流已完成。"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-w103-1","session_id":"sess-w103-main"}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement & {
      client?: unknown;
    };
    el.setAttribute('mode', 'inline');
    el.setAttribute('app-id', 'fyrax-web');
    el.setAttribute('session-id', 'sess-w103-main');
    el.setAttribute('show-session-sidebar', 'true');
    el.setAttribute('allow-copy-session-id', 'true');
    el.setAttribute('allow-fork-session', 'true');
    el.setAttribute('allow-session-references', 'true');
    el.setAttribute('show-runtime-controls', 'true');
    el.setAttribute('execution-mode', 'agent_runtime');
    el.setAttribute('agent-team-enabled', 'true');
    el.client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const received = {
      copySessionId: [] as Array<{ detail: unknown; composed: boolean }>,
      forkSession: [] as Array<{ detail: unknown; composed: boolean }>,
      approvalRequired: [] as Array<{ detail: unknown; composed: boolean }>,
      questionRequired: [] as Array<{ detail: unknown; composed: boolean }>,
      subagentEvent: [] as Array<{ detail: unknown; composed: boolean }>,
      teamTaskUpdated: [] as Array<{ detail: unknown; composed: boolean }>,
    };

    const listeners: Array<[string, (e: Event) => void]> = [
      ['fyra-chat:copy-session-id', (e) => received.copySessionId.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
      ['fyra-chat:fork-session', (e) => received.forkSession.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
      ['fyra-chat:approval-required', (e) => received.approvalRequired.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
      ['fyra-chat:question-required', (e) => received.questionRequired.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
      ['fyra-chat:subagent-event', (e) => received.subagentEvent.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
      ['fyra-chat:team-task-updated', (e) => received.teamTaskUpdated.push({ detail: (e as CustomEvent).detail, composed: e.composed })],
    ];
    for (const [name, fn] of listeners) {
      document.body.addEventListener(name, fn);
    }
    document.body.appendChild(el);

    try {
      await flush(10);
      const shadow = el.shadowRoot;
      expect(shadow?.querySelector('[data-chatbox-runtime-controls="true"]')).not.toBeNull();
      expect(shadow?.querySelector('[data-chatbox-ref-trigger="true"]')).not.toBeNull();

      // 1. Open sidebar row ··· menu & click 复制会话 ID -> dispatches composed fyra-chat:copy-session-id
      const menuTrigger = shadow?.querySelector(
        '[data-chatbox-session-menu-trigger="sess-w103-main"]',
      ) as HTMLButtonElement | null;
      expect(menuTrigger).not.toBeNull();
      menuTrigger?.click();
      await flush();
      const copyBtn = shadow?.querySelector(
        '[data-chatbox-copy-session-id="sess-w103-main"]',
      ) as HTMLButtonElement | null;
      expect(copyBtn).not.toBeNull();
      copyBtn?.click();
      await flush();
      expect(received.copySessionId).toEqual([
        { detail: { sessionId: 'sess-w103-main' }, composed: true },
      ]);

      // 2. Send prompt -> forwards execution_mode & agent_team_enabled and dispatches 4 dual-track CustomEvents
      await el.sendPrompt('触发双轨协作事件流');
      await flush(12);
      const chatPost = postedBodies.find((r) => r.url.endsWith('/chat'));
      expect(chatPost?.body?.execution_mode).toBe('agent_runtime');
      expect(chatPost?.body?.agent_team_enabled).toBe(true);
      expect(received.approvalRequired).toHaveLength(1);
      expect(received.approvalRequired[0]?.composed).toBe(true);
      expect(received.questionRequired).toHaveLength(1);
      expect(received.questionRequired[0]?.composed).toBe(true);
      expect(received.subagentEvent).toHaveLength(2);
      expect(received.subagentEvent[0]?.composed).toBe(true);
      expect(received.teamTaskUpdated).toHaveLength(1);
      expect(received.teamTaskUpdated[0]?.composed).toBe(true);

      // 3. Click header fork button -> dispatches composed fyra-chat:fork-session
      const forkBtn = shadow?.querySelector(
        '[data-chatbox-header-fork-session="true"]',
      ) as HTMLButtonElement | null;
      expect(forkBtn).not.toBeNull();
      forkBtn?.click();
      await flush(10);
      expect(received.forkSession).toEqual([
        { detail: { sessionId: 'sess-w103-main' }, composed: true },
      ]);
      expect(el.getSessionId()).toBe('sess-w103-fork');
    } finally {
      for (const [name, fn] of listeners) {
        document.body.removeEventListener(name, fn);
      }
      el.remove();
    }
  });

  it('9. ADR-014 <fyra-ai-chat> forwards model/deploymentRef/reasoningEffort/streamEndpoint/contextProvider/agentTeamSupported/placeholder/empty* and exposes forkSession/respondToApproval/respondToQuestion', async () => {
    registerFyraAiChatElement();
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      calls.push({ url, method, body });

      if (url.endsWith('/runs')) {
        return new Response(
          createSseStream([
            'event: run.started\ndata: {"run_id":"run-w9","session_id":"sess-w9"}\n\n',
            'event: reasoning.delta\ndata: {"delta":"分析提案差异"}\n\n',
            'event: delta\ndata: {"delta":"已完成提案预演。"}\n\n',
            'event: run.completed\ndata: {"run_id":"run-w9","session_id":"sess-w9"}\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      if (url.endsWith('/sessions/sess-w9/fork')) {
        return new Response(
          JSON.stringify({
            ok: true,
            source_session_id: 'sess-w9',
            session_id: 'sess-w9-fork',
            forked_from: 'sess-w9',
            forked_message_count: 2,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/sessions/sess-w9-fork')) {
        return new Response(
          JSON.stringify({ session: { session_id: 'sess-w9-fork', title: '分支', messages: [] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/runs/run-w9/approvals/appr-w9')) {
        return new Response(
          JSON.stringify({ ok: true, run_id: 'run-w9', approval_id: 'appr-w9', outcome: body.outcome }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/runs/run-w9/questions/qreq-w9')) {
        return new Response(
          JSON.stringify({ ok: true, run_id: 'run-w9', request_id: 'qreq-w9', status: 'answered' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const el = document.createElement('fyra-ai-chat') as FyraAiChatCustomElement & {
      client?: unknown;
      contextProvider?: (() => Record<string, unknown>) | null;
    };
    el.setAttribute('mode', 'inline');
    el.setAttribute('session-id', 'sess-w9');
    el.setAttribute('model', 'deepseek-r1');
    el.setAttribute('deployment-ref', 'dep-r1');
    el.setAttribute('reasoning-effort', 'high');
    el.setAttribute('stream-endpoint', 'run');
    el.setAttribute('agent-team-supported', 'false');
    el.setAttribute('placeholder', '请输入工程核查指令…');
    el.setAttribute('empty-title', '工程审图助手');
    el.setAttribute('empty-subtitle', '支持规范条文与三维沙盒校验');
    el.contextProvider = () => ({ pageId: 'page-drawing-9', routePath: '/drawings/9' });
    el.client = createHarnessClient({
      baseUrl: '/api/dsh/v1',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    document.body.appendChild(el);

    try {
      await flush(8);
      const shadow = el.shadowRoot;
      expect(shadow?.textContent).toContain('工程审图助手');
      expect(shadow?.textContent).toContain('支持规范条文与三维沙盒校验');
      const textarea = shadow?.querySelector('textarea') as HTMLTextAreaElement | null;
      expect(textarea?.getAttribute('placeholder')).toBe('请输入工程核查指令…');

      await el.sendPrompt('核查图纸规范');
      await flush(10);
      const runCall = calls.find((c) => c.url.endsWith('/runs'));
      expect(runCall).toBeDefined();
      expect(runCall?.body).toMatchObject({
        model: 'deepseek-r1',
        deployment_ref: 'dep-r1',
        reasoning_effort: 'high',
        page_id: 'page-drawing-9',
      });
      expect(shadow?.querySelector('[data-chatbox-reasoning-box="true"]')).not.toBeNull();

      const appr = await el.respondToApproval('appr-w9', { outcome: 'allowed-once' }, 'run-w9');
      expect(appr?.outcome).toBe('allowed-once');

      const qRes = await el.respondToQuestion('qreq-w9', { answers: { env: 'prod' } }, 'run-w9');
      expect(qRes?.status).toBe('answered');

      const forked = await el.forkSession({ title: '图纸分支' });
      expect(forked?.sessionId).toBe('sess-w9-fork');
      expect(el.getSessionId()).toBe('sess-w9-fork');
    } finally {
      el.remove();
    }
  });

  it('10. Zero-framework ESM bundle dist/index.js bundles vue cleanly with zero external "vue" imports', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const bundlePath = path.resolve(process.cwd(), 'dist/index.js');
    if (fs.existsSync(bundlePath)) {
      const code = fs.readFileSync(bundlePath, 'utf8');
      expect(code).not.toMatch(/from\s*["']vue["']/);
      expect(code).not.toMatch(/import\s*["']vue["']/);
    }
  });
});
