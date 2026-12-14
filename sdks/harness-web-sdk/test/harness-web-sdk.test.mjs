import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  FORBIDDEN_BROWSER_HEADERS,
  FORBIDDEN_PROVIDER_API_KEY_HEADERS,
  assertSafeAuthHeaders,
  assertSafeBrowserHeaders,
  buildTrustedBffCanonicalPayload,
  createHarnessSessionController,
  createHarnessWebClient,
  parseSseStream,
  signTrustedBffHeaders,
  validateAttachment,
} from '../dist/index.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = resolve(__dirname, '..')

function makeChunkedSseResponse(chunks) {
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk)
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
  })
}

function makeTextSseResponse(frames) {
  const encoder = new TextEncoder()
  return makeChunkedSseResponse(frames.map(f => encoder.encode(f)))
}

test('1. Purity: zero node:* imports or require() in src/', () => {
  for (const relPath of ['src/index.ts', 'src/types.ts']) {
    const source = readFileSync(resolve(PKG_ROOT, relPath), 'utf8')
    assert.doesNotMatch(source, /['"]node:/u, relPath)
    assert.doesNotMatch(source, /\brequire\s*\(/u, relPath)
  }
})

test('2. Strict header guards block credentials in headers and block provider API keys even in authHeaders/getAuthHeaders', async () => {
  assert.ok(FORBIDDEN_BROWSER_HEADERS.includes('authorization'))
  assert.ok(FORBIDDEN_BROWSER_HEADERS.includes('x-deepseek-api-key'))
  assert.ok(FORBIDDEN_PROVIDER_API_KEY_HEADERS.includes('x-deepseek-api-key'))
  assert.ok(FORBIDDEN_PROVIDER_API_KEY_HEADERS.includes('x-openai-api-key'))

  const fakeProviderKey = 'sk-' + 'demo'.repeat(7)

  const forbiddenOrdinary = [
    { Authorization: 'Bearer host-jwt-123' },
    { 'x-api-key': 'any-key' },
    { 'x-openai-api-key': fakeProviderKey },
    { 'x-deepseek-api-key': fakeProviderKey },
    { 'x-my-secret': 'hidden' },
    { 'x-custom': fakeProviderKey },
  ]
  for (const hdrs of forbiddenOrdinary) {
    assert.throws(() => assertSafeBrowserHeaders(hdrs), /Forbidden credential/i)
    assert.throws(() => createHarnessWebClient({ headers: hdrs }), /Forbidden credential/i)
  }

  // Host BFF/JWT headers ARE allowed via explicit authHeaders / getAuthHeaders
  assert.doesNotThrow(() =>
    assertSafeAuthHeaders({
      Authorization: 'Bearer host-app-session-jwt',
      'X-CSRF-Token': 'csrf-abc',
      'X-Tenant-Code': 'erp-acme',
    }),
  )

  // Raw LLM provider API keys are STILL blocked in authHeaders / getAuthHeaders
  for (const badAuth of [
    { 'x-deepseek-api-key': 'raw-key' },
    { 'x-openai-api-key': 'raw-key' },
    { 'x-api-key': 'raw-key' },
    { Authorization: `Bearer ${fakeProviderKey}` },
  ]) {
    assert.throws(() => assertSafeAuthHeaders(badAuth), /Forbidden provider API key/i)
    assert.throws(() => createHarnessWebClient({ authHeaders: badAuth }), /Forbidden provider API key/i)
  }

  let fetchCalled = false
  const clientWithBadDynamicAuth = createHarnessWebClient({
    fetchImpl: async () => {
      fetchCalled = true
      return new Response('{}', { status: 200 })
    },
    getAuthHeaders: async () => ({ 'x-deepseek-api-key': fakeProviderKey }),
  })
  await assert.rejects(() => clientWithBadDynamicAuth.healthz(), /Forbidden provider API key/i)
  assert.equal(fetchCalled, false)
})

test('3. validateAttachment enforces safe names, MIME allowlist, extension blocklist, size limits, and dataUrl', () => {
  assert.deepEqual(
    validateAttachment({
      name: 'diagram.png',
      mimeType: 'image/png',
      sizeBytes: 256 * 1024,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    }),
    { ok: true },
  )
  assert.deepEqual(
    validateAttachment({ name: 'spec.pdf', mimeType: 'application/pdf', sizeBytes: 10 * 1024 * 1024 }),
    { ok: true },
  )
  assert.equal(validateAttachment({ name: 'big.png', mimeType: 'image/png', sizeBytes: 2 * 1024 * 1024 + 1 }).ok, false)
  assert.equal(validateAttachment({ name: 'run.exe', mimeType: 'text/plain', sizeBytes: 16 }).ok, false)
  assert.equal(validateAttachment({ name: 'page.html', mimeType: 'text/html', sizeBytes: 16 }).ok, false)
  assert.equal(validateAttachment({ name: '../secret.txt', mimeType: 'text/plain', sizeBytes: 16 }).ok, false)
  assert.equal(
    validateAttachment({ name: 'img.png', mimeType: 'image/png', sizeBytes: 64, dataUrl: 'javascript:alert(1)' }).ok,
    false,
  )
})

test('4. parseSseStream decodes multibyte UTF-8 split across chunks, CRLF/LF, multiline data, [DONE], and AbortSignal', async () => {
  const encoder = new TextEncoder()
  const payload = [
    ': keep-alive\r\n\r\n',
    'event: run.started\r\ndata: {"run_id":"run-1","app_id":"erp"}\r\n\r\n',
    'event: message.delta\ndata: {"delta":"独立部署非FyraBase场景分析"}\n\n',
    'event: note\ndata: line one\ndata: line two\n\n',
    'data: [DONE]\n\n',
    'event: ignored\ndata: {"nope":true}\n\n',
  ].join('')

  const bytes = encoder.encode(payload)
  const chunks = []
  for (let i = 0; i < bytes.length; i += 3) {
    chunks.push(bytes.slice(i, i + 3))
  }

  const events = []
  await parseSseStream(makeChunkedSseResponse(chunks), ev => events.push(ev))
  assert.deepEqual(events.map(e => e.event), ['run.started', 'message.delta', 'note'])
  assert.deepEqual(events[1].data, { delta: '独立部署非FyraBase场景分析' })
  assert.equal(events[2].data, 'line one\nline two')

  // Abort mid-stream
  const ac = new AbortController()
  let count = 0
  const endless = new ReadableStream({
    pull(controller) {
      count += 1
      controller.enqueue(encoder.encode(`event: delta\ndata: {"delta":"c-${count}"}\n\n`))
    },
  })
  const abortedEvents = []
  await parseSseStream(
    new Response(endless, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    (ev) => {
      abortedEvents.push(ev)
      if (abortedEvents.length === 2) ac.abort()
    },
    ac.signal,
  )
  assert.equal(abortedEvents.length, 2)
})

test('5. createHarnessWebClient supports standalone credentials, getAuthHeaders, scopeContext, workspaceContext, and CRUD/SSE', async () => {
  const recorded = []
  const fetchMock = async (url, init) => {
    const hdrs = Object.fromEntries(new Headers(init?.headers).entries())
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    recorded.push({ url, method: init?.method ?? 'GET', credentials: init?.credentials, headers: hdrs, body })

    if (url.endsWith('/healthz')) {
      return new Response(JSON.stringify({ status: 'ok', service: 'fyraharness', protocol: 'rafter.dsh.sse.v1', mode: 'server', dsh_base_version: '1.0.0', session_store: 'sqlite' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.includes('/sessions/sess-erp-1/chat')) {
      return makeTextSseResponse([
        'event: run.started\ndata: {"run_id":"run-erp-1","app_id":"erp-workorder","engine":"openai-compat"}\n\n',
        'event: tool.call\ndata: {"tool_name":"erp_order_lookup","call_id":"c1"}\n\n',
        'event: tool.result\ndata: {"tool_name":"erp_order_lookup","call_id":"c1","ok":true,"summary":"工单 WO-42 缺件 2 项"}\n\n',
        'event: message.delta\ndata: {"delta":"工单 WO-42 当前缺少 2 项核心备件。"}\n\n',
        'event: run.completed\ndata: {"run_id":"run-erp-1"}\n\n',
      ])
    }
    if (url.endsWith('/runs')) {
      return makeTextSseResponse([
        'event: run.started\ndata: {"run_id":"run-prop-1"}\n\n',
        'event: proposal.ready\ndata: {"proposal_id":"prop-1","canApply":true,"summaryZh":"建议创建补货申请单","operations":[{"op":"create_po"}]}\n\n',
        'event: run.completed\ndata: {"run_id":"run-prop-1"}\n\n',
      ])
    }
    if (url.endsWith('/runs/run-erp-1/cancel')) {
      return new Response(JSON.stringify({ ok: true, run_id: 'run-erp-1', cancelled: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.includes('/sessions?')) {
      return new Response(JSON.stringify({ sessions: [{ session_id: 'sess-erp-1', page_id: 'wo-42', title: '工单分析', turn_count: 1, message_count: 2, preview: '缺少 2 项', created_at: null, updated_at: null }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.endsWith('/sessions/sess-erp-1') && init?.method === 'DELETE') {
      return new Response(JSON.stringify({ ok: true, session_id: 'sess-erp-1', cleared: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response('{}', { status: 404 })
  }

  let tokenSeq = 0
  const client = createHarnessWebClient({
    baseUrl: 'https://bff.erp.local/api/dsh/v1/',
    credentials: 'omit',
    appId: 'erp-workorder',
    authHeaders: { 'X-Host-System': 'acme-erp' },
    getAuthHeaders: async () => {
      tokenSeq += 1
      return { Authorization: `Bearer erp-jwt-token-${tokenSeq}` }
    },
    scopeContext: { domain: 'erp', tenantCode: 'acme' },
    workspaceContext: { workspace_id: 'ws-legacy-1' },
    fetchImpl: fetchMock,
  })

  const health = await client.healthz()
  assert.equal(health.status, 'ok')
  assert.equal(recorded[0].credentials, 'omit')
  assert.equal(recorded[0].headers['authorization'], 'Bearer erp-jwt-token-1')
  assert.equal(recorded[0].headers['x-host-system'], 'acme-erp')
  assert.equal(recorded[0].headers['x-fyra-app-id'], 'erp-workorder')

  const deltas = []
  const chatRes = await client.streamChat({
    sessionId: 'sess-erp-1',
    prompt: '分析工单缺件情况',
    scopeContext: { orderId: 'WO-42' },
    onDelta: d => deltas.push(d),
  })
  assert.equal(chatRes.ok, true)
  assert.equal(chatRes.text, '工单 WO-42 当前缺少 2 项核心备件。')
  assert.equal(deltas.join(''), chatRes.text)
  assert.equal(chatRes.toolTraces.length, 1)
  assert.equal(chatRes.toolTraces[0].status, 'completed')

  // Verify scope_context & workspace_context both forwarded cleanly
  assert.deepEqual(recorded[1].body.scope_context, {
    domain: 'erp',
    tenantCode: 'acme',
    orderId: 'WO-42',
  })
  assert.deepEqual(recorded[1].body.workspace_context, {
    workspace_id: 'ws-legacy-1',
  })

  // streamRun clamps proposal.canApply to false and sandboxOnly to true
  const runRes = await client.streamRun({
    sessionId: 'sess-erp-1',
    pageId: 'wo-42',
    prompt: '生成采购单提案',
  })
  assert.equal(runRes.proposal?.proposalId, 'prop-1')
  assert.equal(runRes.proposal?.canApply, false)
  assert.equal(runRes.proposal?.sandboxOnly, true)

  const cancelled = await client.cancelRun('run-erp-1', 'done')
  assert.equal(cancelled.cancelled, true)

  const sessions = await client.listSessions({ appId: 'erp-workorder' })
  assert.equal(sessions.length, 1)

  const del = await client.deleteSession('sess-erp-1')
  assert.equal(del.cleared, true)
})

test('6. createHarnessSessionController manages reactive messages, proposals, stop, and clear', async () => {
  const cancelledIds = []
  const deletedIds = []

  const fakeClient = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      if (url.endsWith('/runs')) {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-c-1"}\n\n',
          'event: message.delta\ndata: {"delta":"已完成风险核查。"}\n\n',
          'event: proposal.ready\ndata: {"proposal_id":"prop-c-1","summaryZh":"调整审批流","canApply":true,"operations":[{"op":"patch"}]}\n\n',
          'event: run.completed\ndata: {"run_id":"run-c-1"}\n\n',
        ])
      }
      if (url.includes('/cancel')) {
        cancelledIds.push(url)
        return new Response(JSON.stringify({ ok: true, run_id: 'run-c-1', cancelled: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (init?.method === 'DELETE') {
        deletedIds.push(url)
        return new Response(JSON.stringify({ ok: true, session_id: 'ctrl-1', cleared: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ sessions: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    },
  })

  const decisions = []
  const ctrl = createHarnessSessionController({
    client: fakeClient,
    initialSessionId: 'ctrl-1',
    appId: 'erp-approval',
    onProposalResolved: (p, d) => decisions.push({ id: p.proposalId, decision: d }),
  })

  const res = await ctrl.send('检查当前审批流瓶颈', {
    mode: 'run',
    scopeContext: { workflowId: 'wf-9' },
  })
  assert.equal(res.ok, true)
  assert.equal(ctrl.getState().messages.length, 2)
  assert.equal(ctrl.getState().proposals.length, 1)

  const resolved = ctrl.resolveProposal('prop-c-1', 'accepted')
  assert.equal(resolved?.status, 'accepted')
  assert.equal(resolved?.canApply, false)
  assert.deepEqual(decisions, [{ id: 'prop-c-1', decision: 'accepted' }])

  await ctrl.clear()
  assert.deepEqual(ctrl.getState().messages, [])
  assert.deepEqual(ctrl.getState().proposals, [])
  assert.equal(deletedIds.length, 1)
})

test('7. Wave 99 methods: listModels, patchSession, archiveSession, listSessions archive filters, and model/deploymentRef in streamChat & chatStream', async () => {
  const calls = []
  const client = createHarnessWebClient({
    baseUrl: 'https://bff.erp.local/api/dsh/v1',
    credentials: 'same-origin',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ url, method: init?.method ?? 'GET', body })

      if (url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              { id: 'deepseek-chat', model: 'deepseek-chat', deploymentRef: 'dep-ds-chat', provider: 'deepseek', available: true, isDefault: true },
              { id: 'qwen-max', model: 'qwen-max', deploymentRef: 'dep-qwen-max', provider: 'dashscope', available: true },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('/sessions?')) {
        return new Response(
          JSON.stringify({
            sessions: [
              { session_id: 's-arch-1', page_id: 'p1', title: '已归档工单', archived: true, pinned: true, turn_count: 2, message_count: 4, preview: '归档摘要', created_at: null, updated_at: null },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.endsWith('/sessions/s-arch-1') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            ok: true,
            session_id: 's-arch-1',
            title: body?.title ?? '已归档工单',
            archived: body?.archived ?? false,
            pinned: body?.pinned ?? false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.endsWith('/sessions/s-arch-1/chat') && init?.method === 'POST') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-m-1","session_id":"s-arch-1","model":"deepseek-chat"}\n\n',
          'event: message.delta\ndata: {"delta":"模型路由成功"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-m-1","model":"deepseek-chat"}\n\n',
        ])
      }
      return new Response('{}', { status: 404 })
    },
  })

  const models = await client.listModels()
  assert.equal(models.length, 2)
  assert.equal(models[0].id, 'deepseek-chat')
  assert.equal(models[0].deploymentRef, 'dep-ds-chat')

  const archivedList = await client.listSessions({ appId: 'erp', includeArchived: true, archived: true })
  assert.equal(archivedList.length, 1)
  assert.equal(archivedList[0].archived, true)
  assert.equal(archivedList[0].pinned, true)
  assert.match(calls[1].url, /app_id=erp/)
  assert.match(calls[1].url, /include_archived=true/)
  assert.match(calls[1].url, /archived=true/)

  const patched = await client.patchSession('s-arch-1', { title: '重要工单', archived: true, pinned: true })
  assert.equal(patched.ok, true)
  assert.equal(patched.archived, true)
  assert.equal(patched.pinned, true)
  assert.deepEqual(calls[2].body, { title: '重要工单', archived: true, pinned: true })

  const archivedRes = await client.archiveSession('s-arch-1')
  assert.equal(archivedRes.archived, true)
  assert.deepEqual(calls[3].body, { archived: true })

  const restoredRes = await client.archiveSession('s-arch-1', false)
  assert.equal(restoredRes.archived, false)
  assert.deepEqual(calls[4].body, { archived: false })

  await assert.rejects(() => client.patchSession('s-arch-1', {}), /at least one/i)

  const streamRes = await client.chatStream({
    sessionId: 's-arch-1',
    prompt: '测试指定模型',
    model: 'deepseek-chat',
    deploymentRef: 'dep-ds-chat',
  })
  assert.equal(streamRes.ok, true)
  assert.equal(streamRes.model, 'deepseek-chat')
  assert.equal(streamRes.text, '模型路由成功')
  assert.equal(calls[5].body.model, 'deepseek-chat')
  assert.equal(calls[5].body.deployment_ref, 'dep-ds-chat')
  assert.equal(calls[5].body.deploymentRef, 'dep-ds-chat')
})

test('8. Cross-language Golden Contract Vectors (contracts/golden-vectors.v1.json) match signTrustedBffHeaders, SSE frames, and session_archive_patch', async () => {
  const vectorsPath = resolve(PKG_ROOT, '..', '..', 'contracts', 'golden-vectors.v1.json')
  const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8'))

  // 8a. Trusted-BFF HMAC-SHA256 vector
  const hmacVec = vectors.trusted_bff_hmac
  const built = buildTrustedBffCanonicalPayload({
    actor: hmacVec.actor,
    tenant: hmacVec.tenant,
    method: hmacVec.method,
    pathname: hmacVec.pathname,
    timestamp: hmacVec.timestamp,
  })
  assert.equal(built.canonical, hmacVec.canonical)

  const signed = await signTrustedBffHeaders({
    secret: hmacVec.secret,
    actor: hmacVec.actor,
    tenant: hmacVec.tenant,
    method: hmacVec.method,
    pathname: hmacVec.pathname,
    timestamp: hmacVec.timestamp,
  })
  assert.equal(signed['X-Fyra-Signature'], hmacVec.expected_signature)
  assert.deepEqual(signed, hmacVec.expected_headers)

  // 8b. Canonical rafter.dsh.sse.v1 frames (incl. scope_context_read)
  const rawFrames = vectors.sse_frames.map(f => f.raw)
  const parsedEvents = []
  await parseSseStream(makeTextSseResponse(rawFrames), ev => parsedEvents.push(ev))
  assert.deepEqual(
    parsedEvents.map(e => e.event),
    ['run.started', 'tool.call', 'tool.result', 'message.delta', 'run.completed'],
  )
  assert.deepEqual(parsedEvents[2].data, vectors.sse_frames[2].data)
  assert.equal(parsedEvents[2].data.tool_name, 'scope_context_read')

  // 8c. End-to-end client verification for SSE frames & session_archive_patch
  const patchVec = vectors.session_archive_patch
  let capturedPatch = null
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      if (init?.method === 'PATCH' && url === patchVec.pathname) {
        capturedPatch = JSON.parse(init.body)
        return new Response(
          JSON.stringify({ ok: true, session_id: patchVec.session_id, ...capturedPatch }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (init?.method === 'POST' && url === hmacVec.pathname) {
        return makeTextSseResponse(rawFrames)
      }
      return new Response('{}', { status: 404 })
    },
  })

  const chatResult = await client.chatStream({ sessionId: patchVec.session_id, prompt: '核查工单状态' })
  assert.equal(chatResult.ok, true)
  assert.equal(chatResult.runId, 'run-gv-1')
  assert.equal(chatResult.model, 'deepseek-chat')
  assert.equal(chatResult.toolTraces.length, 1)
  assert.equal(chatResult.toolTraces[0].toolName, 'scope_context_read')
  assert.equal(chatResult.toolTraces[0].status, 'completed')
  assert.equal(chatResult.text, vectors.sse_frames[3].data.delta)

  const patchResult = await client.patchSession(patchVec.session_id, patchVec.payload)
  assert.deepEqual(capturedPatch, patchVec.payload)
  assert.equal(patchResult.archived, true)
  assert.equal(patchResult.pinned, true)
})

test('9. HANDOFF-004 Client-Side Tool Loop: 2-round Golden Vector replay, submitToolOutputs Idempotency-Key, proposal invariants & healthz flag', async () => {
  const vectorsPath = resolve(PKG_ROOT, '..', '..', 'contracts', 'golden-vectors.v1.json')
  const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8'))
  const ctVectors = vectors.client_tool_vectors
  assert.ok(ctVectors, 'golden-vectors.v1.json must define client_tool_vectors')

  const requiredVectorNames = [
    'client_tool_two_round_success',
    'client_tool_name_collision_400',
    'client_tool_principal_mismatch_403',
    'client_tool_wait_expired_409',
    'client_tool_duplicate_round_409',
    'client_tool_non_vision_graceful_strip',
    'client_tool_max_rounds_auto_converge',
    'client_tool_cancel_while_awaiting',
  ]
  for (const name of requiredVectorNames) {
    assert.ok(ctVectors[name], `Missing required golden vector: ${name}`)
  }

  const gv = ctVectors.client_tool_two_round_success
  const toRawFrames = frames => frames.map(f => `event: ${f.event}\ndata: ${JSON.stringify(f.data)}\n\n`)
  const captured = []

  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    appId: 'fyraspan',
    fetchImpl: async (url, init) => {
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined
      captured.push({ url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: parsedBody })

      if (url === '/api/dsh/v1/healthz') {
        return new Response(
          JSON.stringify({
            status: 'ok',
            service: 'fyraharness',
            protocol: 'rafter.dsh.sse.v1',
            mode: 'server',
            dsh_base_version: '2.1.0',
            session_store: 'sqlite',
            client_tool_delegation_supported: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === gv.step_1_request.path) {
        return makeTextSseResponse(toRawFrames(gv.step_1_sse_expected.frames))
      }
      if (url === gv.step_2_resume_round_1.path && parsedBody?.round === 1) {
        return makeTextSseResponse(toRawFrames(gv.step_2_resume_round_1.sse_expected_frames))
      }
      if (url === gv.step_3_resume_round_2_and_complete.path && parsedBody?.round === 2) {
        return makeTextSseResponse(toRawFrames(gv.step_3_resume_round_2_and_complete.sse_expected_frames))
      }
      return new Response('{}', { status: 404 })
    },
  })

  const health = await client.healthz()
  assert.equal(health.client_tool_delegation_supported, true)

  const requiredEvents = []
  const round1Pause = await client.streamChat({
    sessionId: gv.principal.session_id,
    prompt: gv.step_1_request.body.prompt,
    agentPresetId: gv.step_1_request.body.agent_preset_id,
    scopeContext: gv.step_1_request.body.scope_context,
    clientTools: gv.step_1_request.body.client_tools,
    clientToolPolicy: gv.step_1_request.body.client_tool_policy,
    onClientToolRequired: ev => requiredEvents.push(ev),
  })
  assert.equal(round1Pause.ok, true)
  assert.equal(round1Pause.awaitingClientTools, true)
  assert.equal(round1Pause.pendingClientTools?.round, 1)
  assert.equal(round1Pause.pendingClientTools?.calls[0]?.name, 'viewer_query_objects')
  assert.equal(requiredEvents.length, 1)

  // Resume round 1 with explicit Idempotency-Key -> pauses at round 2
  const round2Pause = await client.submitToolOutputs({
    runId: round1Pause.pendingClientTools.run_id,
    sessionId: gv.principal.session_id,
    round: 1,
    outputs: gv.step_2_resume_round_1.body.outputs,
    idempotencyKey: gv.step_2_resume_round_1.headers['Idempotency-Key'],
  })
  assert.equal(round2Pause.awaitingClientTools, true)
  assert.equal(round2Pause.pendingClientTools?.round, 2)
  assert.equal(round2Pause.pendingClientTools?.calls.length, 2)

  // Resume round 2 with auto-generated Idempotency-Key + PNG attachment -> proposal.ready + run.completed
  let receivedProposal = null
  const finalResult = await client.submitToolOutputs({
    runId: round2Pause.pendingClientTools.run_id,
    sessionId: gv.principal.session_id,
    round: 2,
    outputs: gv.step_3_resume_round_2_and_complete.body.outputs,
    onProposal: p => {
      receivedProposal = p
    },
  })
  assert.equal(finalResult.ok, true)
  assert.equal(finalResult.awaitingClientTools, undefined)
  assert.equal(finalResult.clientToolRounds, 2)
  assert.ok(finalResult.proposal)
  assert.equal(finalResult.proposal.canApply, false)
  assert.equal(finalResult.proposal.sandboxOnly, true)
  assert.equal(receivedProposal?.proposalId, 'prop_01JFYRA_SBX_01')

  // Verify explicit + auto-generated Idempotency-Key headers
  assert.equal(captured[2].headers['Idempotency-Key'], gv.step_2_resume_round_1.headers['Idempotency-Key'])
  assert.match(captured[3].headers['Idempotency-Key'], /^idem-run_01JFYRA_GV_001-r2-[A-Za-z0-9]+$/)
})

test('10. HANDOFF-004 preflight guards reject oversized schemas, >32 tools, invalid execution_class, oversized outputs, bad image attachments & provider keys', async () => {
  let fetchCalled = false
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async () => {
      fetchCalled = true
      return new Response('{}', { status: 200 })
    },
  })

  const makeTool = idx => ({
    name: `tool_${idx}`,
    description: 'Safe read-only tool',
    execution_class: 'read_only',
    parameters: { type: 'object', properties: {} },
  })

  // > 32 tools
  await assert.rejects(
    () => client.streamChat({
      sessionId: 's1',
      prompt: 'hi',
      clientTools: Array.from({ length: 33 }, (_, i) => makeTool(i)),
    }),
    /client_tools_limit_exceeded/,
  )

  // Schema > 16 KiB
  await assert.rejects(
    () => client.streamChat({
      sessionId: 's1',
      prompt: 'hi',
      clientTools: [{
        name: 'big_schema_tool',
        description: 'Too big',
        execution_class: 'read_only',
        parameters: { type: 'object', properties: { blob: { type: 'string', description: 'x'.repeat(17000) } } },
      }],
    }),
    /client_tool_schema_too_large/,
  )

  // Invalid execution_class
  await assert.rejects(
    () => client.streamChat({
      sessionId: 's1',
      prompt: 'hi',
      clientTools: [{
        name: 'bad_exec_tool',
        description: 'Forbidden write class',
        execution_class: 'direct_write',
        parameters: { type: 'object', properties: {} },
      }],
    }),
    /invalid_client_tool_execution_class/,
  )

  // Policy out of range
  await assert.rejects(
    () => client.streamChat({
      sessionId: 's1',
      prompt: 'hi',
      clientTools: [makeTool(1)],
      clientToolPolicy: { max_rounds: 13 },
    }),
    /invalid_client_tool_policy/,
  )

  // Output JSON > 256 KiB
  await assert.rejects(
    () => client.submitToolOutputs({
      runId: 'run-1',
      sessionId: 's1',
      round: 1,
      outputs: [{ call_id: 'c1', name: 'tool_1', ok: true, output: { dump: 'a'.repeat(270_000) } }],
    }),
    /tool_output_too_large/,
  )

  // Non-whitelisted MIME (SVG)
  await assert.rejects(
    () => client.submitToolOutputs({
      runId: 'run-1',
      sessionId: 's1',
      round: 1,
      outputs: [{
        call_id: 'c1',
        name: 'capture',
        ok: true,
        attachments: [{
          name: 'xss.svg',
          mime_type: 'image/svg+xml',
          size_bytes: 32,
          data_url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        }],
      }],
    }),
    /unsupported_attachment_mime/,
  )

  // Spoofed PNG magic bytes
  await assert.rejects(
    () => client.submitToolOutputs({
      runId: 'run-1',
      sessionId: 's1',
      round: 1,
      outputs: [{
        call_id: 'c1',
        name: 'fake.png',
        ok: true,
        attachments: [{
          name: 'fake.png',
          mime_type: 'image/png',
          size_bytes: 16,
          data_url: 'data:image/png;base64,bm90LWEtcG5nLWZpbGU=',
        }],
      }],
    }),
    /unsupported_attachment_mime/,
  )

  // > 2 attachments
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  await assert.rejects(
    () => client.submitToolOutputs({
      runId: 'run-1',
      sessionId: 's1',
      round: 1,
      outputs: [{
        call_id: 'c1',
        name: 'capture',
        ok: true,
        attachments: [
          { name: 'a.png', mime_type: 'image/png', size_bytes: 68, data_url: tinyPng },
          { name: 'b.png', mime_type: 'image/png', size_bytes: 68, data_url: tinyPng },
          { name: 'c.png', mime_type: 'image/png', size_bytes: 68, data_url: tinyPng },
        ],
      }],
    }),
    /too_many_attachments/,
  )

  // Provider API key header blocked on submitToolOutputs
  await assert.rejects(
    () => client.submitToolOutputs({
      runId: 'run-1',
      sessionId: 's1',
      round: 1,
      headers: { 'x-deepseek-api-key': 'raw-secret' },
      outputs: [{ call_id: 'c1', name: 'tool_1', ok: true, output: {} }],
    }),
    /Forbidden credential/i,
  )

  assert.equal(fetchCalled, false, 'Preflight guards must reject before invoking fetch')
})

test('11. HarnessSessionController retains activeRunId while awaiting client tools and stop() cancels with user_stopped', async () => {
  const cancelCalls = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      if (url === '/api/dsh/v1/sessions/sess-ctrl-ct/chat') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-await-99","session_id":"sess-ctrl-ct"}\n\n',
          'event: client_tool.required\ndata: {"run_id":"run-await-99","session_id":"sess-ctrl-ct","round":1,"max_rounds":6,"expires_at":"2026-12-08T08:00:00Z","resume_endpoint":"/api/dsh/v1/runs/run-await-99/tool-outputs","calls":[{"call_id":"call_1","name":"viewer_get_overview","arguments":{},"execution_class":"read_only"}]}\n\n',
        ])
      }
      if (url === '/api/dsh/v1/runs/run-await-99/cancel') {
        cancelCalls.push(JSON.parse(String(init?.body ?? '{}')))
        return new Response(
          JSON.stringify({ ok: true, run_id: 'run-await-99', cancelled: true, status: 'cancelled' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('{}', { status: 404 })
    },
  })

  const controller = createHarnessSessionController({
    client,
    initialSessionId: 'sess-ctrl-ct',
  })

  const paused = await controller.send('检查三维视口', {
    clientTools: [{
      name: 'viewer_get_overview',
      description: 'Read scene overview',
      execution_class: 'read_only',
      parameters: { type: 'object', properties: {} },
    }],
  })
  assert.equal(paused.awaitingClientTools, true)
  assert.equal(controller.getState().awaitingClientTools, true)
  assert.equal(controller.getState().activeRunId, 'run-await-99')

  await controller.stop()
  assert.equal(cancelCalls.length, 1)
  assert.deepEqual(cancelCalls[0], { reason: 'user_stopped' })
  assert.equal(controller.getState().awaitingClientTools, false)
  assert.equal(controller.getState().activeRunId, null)
  assert.equal(controller.getState().pendingClientTools, null)
})

test('12. Wave 103 multi-session collaboration: forkSession, referenced_session_ids validation, execution_mode & agent_team_enabled', async () => {
  const requests = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    appId: 'fyrax-web',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      requests.push({ url, method: init?.method ?? 'GET', body })
      if (url === '/api/dsh/v1/sessions/sess-main/fork' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            session_id: 'sess-branch-1',
            forked_from: 'sess-main',
            title: body?.title ?? '分支对话',
            copied_messages: 3,
            summary: {
              session_id: 'sess-branch-1',
              page_id: 'p1',
              title: body?.title ?? '分支对话',
              forked_from: 'sess-main',
              turn_count: 1,
              message_count: 3,
              preview: '分支摘要',
              created_at: null,
              updated_at: null,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/dsh/v1/sessions/sess-branch-1/chat' || url === '/api/dsh/v1/runs') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-collab-1","session_id":"sess-branch-1"}\n\n',
          'event: message.delta\ndata: {"delta":"已完成跨会话综合推理。"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-collab-1","session_id":"sess-branch-1"}\n\n',
        ])
      }
      return new Response('{}', { status: 404 })
    },
  })

  // Preflight guards: >4 unique referencedSessionIds, invalid ID, invalid executionMode
  await assert.rejects(
    () => client.streamChat({
      sessionId: 'sess-branch-1',
      prompt: 'hi',
      referencedSessionIds: ['s1', 's2', 's3', 's4', 's5'],
    }),
    /referenced_sessions_limit_exceeded/,
  )
  await assert.rejects(
    () => client.streamChat({
      sessionId: 'sess-branch-1',
      prompt: 'hi',
      referencedSessionIds: ['../escape'],
    }),
    /invalid_referenced_session_id/,
  )
  await assert.rejects(
    () => client.streamChat({
      sessionId: 'sess-branch-1',
      prompt: 'hi',
      executionMode: 'invalid_mode',
    }),
    /invalid_execution_mode/,
  )
  assert.equal(requests.length, 0)

  const forked = await client.forkSession('sess-main', {
    title: '分支探索 A',
    upToMessageId: 'msg-3',
    copyMemorySummary: true,
  })
  assert.equal(forked.ok, true)
  assert.equal(forked.session_id, 'sess-branch-1')
  assert.equal(forked.sessionId, 'sess-branch-1')
  assert.equal(forked.forked_from, 'sess-main')
  assert.equal(forked.forkedFrom, 'sess-main')
  assert.equal(forked.copied_messages, 3)
  assert.equal(forked.summary?.forked_from, 'sess-main')
  assert.deepEqual(requests[0].body, {
    title: '分支探索 A',
    up_to_message_id: 'msg-3',
    copy_memory_summary: true,
    app_id: 'fyrax-web',
  })

  const chatRes = await client.streamChat({
    sessionId: 'sess-branch-1',
    prompt: '结合两个会话分析',
    referencedSessionIds: ['sess-ref-1', 'sess-ref-2', 'sess-ref-1'],
    executionMode: 'agent_runtime',
    agentTeamEnabled: true,
  })
  assert.equal(chatRes.ok, true)
  assert.deepEqual(requests[1].body.referenced_session_ids, ['sess-ref-1', 'sess-ref-2'])
  assert.equal(requests[1].body.execution_mode, 'agent_runtime')
  assert.equal(requests[1].body.agent_team_enabled, true)
  assert.equal(chatRes.dualTrack?.executionMode, 'agent_runtime')
  assert.equal(chatRes.dualTrack?.agentTeamEnabled, true)

  const runRes = await client.streamRun({
    sessionId: 'sess-branch-1',
    pageId: 'page-1',
    prompt: '快速校验提案',
    referencedSessionIds: ['sess-ref-1'],
    executionMode: 'fast',
    agentTeamEnabled: false,
  })
  assert.equal(runRes.ok, true)
  assert.deepEqual(requests[2].body.referenced_session_ids, ['sess-ref-1'])
  assert.equal(requests[2].body.execution_mode, 'fast')
  assert.equal(requests[2].body.agent_team_enabled, false)
})

test('13. Wave 103 dual-track SSE events & HITL responses: approval.required, question.required, subagent.* & team.task.updated', async () => {
  const posted = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      posted.push({ url, method: init?.method ?? 'GET', body })

      if (url === '/api/dsh/v1/sessions/sess-dt/chat') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","engine":"dsh-agent-runtime"}\n\n',
          'event: approval.required\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","approval_id":"appr-9","tool_name":"shell_exec","summary":"执行测试脚本","risk_level":"medium","arguments":{"cmd":"pnpm test"}}\n\n',
          'event: question.required\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","request_id":"qreq-9","title":"确认范围","questions":[{"id":"q1","prompt":"选择模块","options":[{"id":"sdk","label":"SDK"},{"id":"web","label":"Web"}]}]}\n\n',
          'event: subagent.started\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","subagent_id":"sub-1","role":"安全审计员","task":"检查边界条件"}\n\n',
          'event: team.task.updated\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","team_id":"team-1","task_id":"task-1","title":"边界审计","assignee":"安全审计员","status":"in_progress","progress":60}\n\n',
          'event: team.task.updated\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","team_id":"team-1","task_id":"task-1","title":"边界审计","assignee":"安全审计员","status":"completed","progress":100}\n\n',
          'event: subagent.finished\ndata: {"run_id":"run-dt-9","session_id":"sess-dt","subagent_id":"sub-1","role":"安全审计员","status":"completed","summary":"审计通过","duration_ms":850}\n\n',
          'event: message.delta\ndata: {"delta":"双轨智能体任务已全部完成。"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-dt-9","session_id":"sess-dt"}\n\n',
        ])
      }
      if (url === '/api/dsh/v1/runs/run-dt-9/approvals/appr-9') {
        return new Response(
          JSON.stringify({ ok: true, run_id: 'run-dt-9', approval_id: 'appr-9', outcome: body?.outcome, status: 'resolved' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/dsh/v1/runs/run-dt-9/questions/qreq-9') {
        return new Response(
          JSON.stringify({ ok: true, run_id: 'run-dt-9', request_id: 'qreq-9', status: 'answered' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('{}', { status: 404 })
    },
  })

  const approvals = []
  const questions = []
  const subStarts = []
  const subFinishes = []
  const teamUpdates = []

  const res = await client.streamChat({
    sessionId: 'sess-dt',
    prompt: '执行多智能体审计',
    executionMode: 'agent_runtime',
    agentTeamEnabled: true,
    onApprovalRequired: p => approvals.push(p),
    onQuestionRequired: q => questions.push(q),
    onSubagentStarted: s => subStarts.push(s),
    onSubagentFinished: s => subFinishes.push(s),
    onTeamTaskUpdated: t => teamUpdates.push(t),
  })

  assert.equal(res.ok, true)
  assert.equal(approvals.length, 1)
  assert.equal(approvals[0].approvalId, 'appr-9')
  assert.equal(approvals[0].toolName, 'shell_exec')
  assert.equal(questions.length, 1)
  assert.equal(questions[0].requestId, 'qreq-9')
  assert.equal(questions[0].questions[0].options?.length, 2)
  assert.equal(subStarts.length, 1)
  assert.equal(subStarts[0].status, 'running')
  assert.equal(subFinishes.length, 1)
  assert.equal(subFinishes[0].status, 'completed')
  assert.equal(subFinishes[0].durationMs, 850)
  assert.equal(teamUpdates.length, 2)
  assert.equal(teamUpdates[1].status, 'completed')
  assert.equal(res.dualTrack?.approvalRequests.length, 1)
  assert.equal(res.dualTrack?.questionRequests.length, 1)
  assert.equal(res.dualTrack?.subagents.length, 2)
  assert.equal(res.dualTrack?.teamTasks.length, 2)

  const apprRes = await client.respondToApproval('run-dt-9', 'appr-9', {
    outcome: 'allow_once',
    reason: '已核对命令',
    sessionId: 'sess-dt',
  })
  assert.equal(apprRes.ok, true)
  assert.equal(apprRes.outcome, 'allow_once')
  assert.deepEqual(posted[1].body, { outcome: 'allow_once', reason: '已核对命令', session_id: 'sess-dt' })

  const qRes = await client.respondToQuestion('run-dt-9', 'qreq-9', {
    answers: { q1: 'sdk' },
    cancelled: false,
    sessionId: 'sess-dt',
  })
  assert.equal(qRes.ok, true)
  assert.equal(qRes.status, 'answered')
  assert.deepEqual(posted[2].body, { answers: { q1: 'sdk' }, cancelled: false, session_id: 'sess-dt' })
})

test('14. Wave 103 Golden Contract Vectors (contracts/golden-vectors.v1.json multi_session_collab_vectors) replay cleanly', async () => {
  const vectorsPath = resolve(PKG_ROOT, '..', '..', 'contracts', 'golden-vectors.v1.json')
  const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8'))
  const msc = vectors.multi_session_collab_vectors
  assert.ok(msc, 'golden-vectors.v1.json must define multi_session_collab_vectors')

  const refVec = msc.session_reference_chat_request
  const forkVec = msc.session_fork_exchange
  const apprVec = msc.dual_track_approval_required
  const qVec = msc.dual_track_question_required
  const teamVec = msc.dual_track_subagent_and_team

  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      if (url === refVec.request.path && init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        assert.deepEqual(body.referenced_session_ids, refVec.request.body.referenced_session_ids)
        return makeTextSseResponse(refVec.sse_expected_frames.map(f => f.raw))
      }
      if (url === forkVec.request.path && init?.method === 'POST') {
        return new Response(JSON.stringify(forkVec.expected_response.body), {
          status: forkVec.expected_response.http_status,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === apprVec.chat_request.path && init?.method === 'POST') {
        return makeTextSseResponse([apprVec.sse_frame.raw])
      }
      if (url === apprVec.decision_request.path && init?.method === 'POST') {
        return new Response(JSON.stringify(apprVec.decision_expected_response.body), {
          status: apprVec.decision_expected_response.http_status,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/dsh/v1/sessions/sess_dt_02/chat' && init?.method === 'POST') {
        return makeTextSseResponse([qVec.sse_frame.raw])
      }
      if (url === qVec.answer_request.path && init?.method === 'POST') {
        return new Response(JSON.stringify(qVec.answer_expected_response.body), {
          status: qVec.answer_expected_response.http_status,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === teamVec.chat_request.path && init?.method === 'POST') {
        return makeTextSseResponse(teamVec.sse_expected_frames.map(f => f.raw))
      }
      return new Response('{}', { status: 404 })
    },
  })

  // 14a. session_reference_chat_request
  const refRes = await client.streamChat({
    sessionId: 'sess_collab_main',
    prompt: refVec.request.body.prompt,
    referencedSessionIds: refVec.request.body.referenced_session_ids,
    executionMode: refVec.request.body.execution_mode,
  })
  assert.equal(refRes.toolTraces[0]?.toolName, 'session_reference_read')
  assert.equal(refRes.toolTraces[0]?.status, 'completed')

  // 14b. session_fork_exchange
  const forkRes = await client.forkSession('sess_collab_main', {
    title: forkVec.request.body.title,
    up_to_message_id: forkVec.request.body.up_to_message_id,
    copy_memory_summary: forkVec.request.body.copy_memory_summary,
  })
  assert.equal(forkRes.session_id, forkVec.expected_response.body.session_id)
  assert.equal(forkRes.forked_from, forkVec.expected_response.body.forked_from)

  // 14c. dual_track_approval_required
  let seenApproval = null
  await client.streamChat({
    sessionId: 'sess_dt_01',
    prompt: apprVec.chat_request.body.prompt,
    executionMode: apprVec.chat_request.body.execution_mode,
    onApprovalRequired: p => { seenApproval = p },
  })
  assert.equal(seenApproval?.approval_id, apprVec.sse_frame.data.approval_id)
  const apprAck = await client.respondToApproval(
    seenApproval.run_id,
    seenApproval.approval_id,
    apprVec.decision_request.body,
  )
  assert.equal(apprAck.status, 'resolved')

  // 14d. dual_track_question_required
  let seenQuestion = null
  await client.streamChat({
    sessionId: 'sess_dt_02',
    prompt: '部署核查',
    executionMode: 'agent_runtime',
    onQuestionRequired: q => { seenQuestion = q },
  })
  assert.equal(seenQuestion?.request_id, qVec.sse_frame.data.request_id)
  const qAck = await client.respondToQuestion(
    seenQuestion.run_id,
    seenQuestion.request_id,
    qVec.answer_request.body,
  )
  assert.equal(qAck.status, 'answered')

  // 14e. dual_track_subagent_and_team
  const teamEvents = []
  const subEvents = []
  const teamRes = await client.streamChat({
    sessionId: 'sess_dt_03',
    prompt: teamVec.chat_request.body.prompt,
    executionMode: teamVec.chat_request.body.execution_mode,
    agentTeamEnabled: teamVec.chat_request.body.agent_team_enabled,
    onSubagentStarted: s => subEvents.push(s),
    onSubagentFinished: s => subEvents.push(s),
    onTeamTaskUpdated: t => teamEvents.push(t),
  })
  assert.equal(teamRes.ok, true)
  assert.equal(subEvents.length, 2)
  assert.equal(teamEvents.length, 2)
  assert.equal(subEvents[0].type, 'started')
  assert.equal(subEvents[1].type, 'finished')
  assert.equal(teamEvents[1].status, 'completed')
})

test('15. ADR-014 wire parity: forkSession new fields, approval outcome validation, reasoning.delta/status/reasoningEffort, FyraAIx v0.3 /models & tools CRUD', async () => {
  const requests = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    appId: 'erp-wo',
    reasoningEffort: 'medium',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      requests.push({ url, method: init?.method ?? 'GET', body })

      if (url === '/api/dsh/v1/sessions/sess-src/fork' && init?.method === 'POST') {
        return new Response(JSON.stringify({
          ok: true,
          storage: 'sqlite',
          source_session_id: 'sess-src',
          session_id: body.new_session_id,
          forked_from: 'sess-src',
          forked_message_count: 6,
          title: body.title,
          workspace_id: body.workspace_id,
          workspace_name: body.workspace_name,
          scope_key: body.scope_key,
          summary: {
            session_id: body.new_session_id,
            page_id: 'p1',
            title: body.title,
            workspace_id: body.workspace_id,
            workspace_name: body.workspace_name,
            scope_key: body.scope_key,
            turn_count: 3,
            message_count: 6,
            preview: '分支',
            created_at: null,
            updated_at: null,
          },
        }), { status: 201, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/models?workspace_id=ws-alpha') {
        return new Response(JSON.stringify({
          ok: true,
          source: 'fyraaix-v0.3',
          default_model: '@default/reasoner',
          models: [{
            id: '@default/reasoner',
            model: 'deepseek-r1',
            deployment_ref: 'dep-r1',
            provider: 'fyraaix',
            provider_name: 'FyraAIx Gateway',
            label: 'DeepSeek R1 深度推理',
            status: 'active',
            is_default: true,
            context_window: 131072,
            max_output_tokens: 16384,
            supports_tools: true,
            supports_vision: true,
            supports_reasoning: true,
            reasoning_efforts: ['low', 'medium', 'high'],
            default_reasoning_effort: 'high',
            sort_order: 1,
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/tools/register' && init?.method === 'POST') {
        return new Response(JSON.stringify({
          ok: true,
          tool: { ...body, canApply: false, builtin: false },
        }), { status: 201, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/tools/erp.wo.read' && init?.method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true, id: 'erp.wo.read', deleted: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/dsh/v1/tools/discover-mcp' && init?.method === 'POST') {
        return new Response(JSON.stringify({
          ok: true,
          app_id: 'erp-wo',
          mcp_endpoint: body.mcpEndpoint,
          discovered_count: 1,
          registered_count: 1,
          tools: [{ id: 'erp.list_orders', appId: 'erp-wo', name: 'list_orders', description: 'List ERP orders', mode: 'read_only', canApply: false }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/sessions?workspace_id=ws-alpha') {
        return new Response(JSON.stringify({
          sessions: [{ session_id: 's-ws-1', page_id: 'p1', title: 'WS会话', workspace_id: 'ws-alpha', workspace_name: 'Alpha项目', scope_key: 'erp:ws-alpha', turn_count: 1, message_count: 2, preview: 'ok', created_at: null, updated_at: null }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/sessions/s-ws-1' && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ok: true, session_id: 's-ws-1', ...body }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/dsh/v1/sessions/sess-reason/chat') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-r-1","session_id":"sess-reason","model":"deepseek-r1"}\n\n',
          'event: status\ndata: {"run_id":"run-r-1","phase":"vision_routing","message":"已切换至推理通道"}\n\n',
          'event: reasoning.delta\ndata: {"run_id":"run-r-1","delta":"先分析约束条件，"}\n\n',
          'event: reasoning.delta\ndata: {"run_id":"run-r-1","delta":"再推导结论。"}\n\n',
          'event: message.delta\ndata: {"delta":"最终回答完成。"}\n\n',
          'event: run.completed\ndata: {"run_id":"run-r-1","session_id":"sess-reason"}\n\n',
        ])
      }
      if (url === '/api/dsh/v1/runs/run-a-1/approvals/appr-1') {
        return new Response(JSON.stringify({ ok: true, run_id: 'run-a-1', approval_id: 'appr-1', outcome: body.outcome }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    },
  })

  // Fork with live Server Mode fields
  const forked = await client.forkSession('sess-src', {
    newSessionId: 'sess-fork-custom',
    title: '深度推演分支',
    upToMessageCount: 6,
    workspaceId: 'ws-alpha',
    workspaceName: 'Alpha项目',
    scopeKey: 'erp:ws-alpha',
  })
  assert.equal(forked.source_session_id, 'sess-src')
  assert.equal(forked.session_id, 'sess-fork-custom')
  assert.equal(forked.forked_message_count, 6)
  assert.equal(forked.copied_messages, 6)
  assert.equal(forked.workspace_id, 'ws-alpha')
  assert.equal(forked.workspace_name, 'Alpha项目')
  assert.equal(forked.scope_key, 'erp:ws-alpha')
  assert.equal(requests[0].body.new_session_id, 'sess-fork-custom')
  assert.equal(requests[0].body.up_to_message_count, 6)
  assert.equal(requests[0].body.workspace_id, 'ws-alpha')

  // Approval outcome validation: reject unsupported 'allow_session'/'approved', accept 'allowed-once'/'cancelled'
  await assert.rejects(() => client.respondToApproval('run-a-1', 'appr-1', { outcome: 'allow_session' }), /invalid_approval_outcome/)
  await assert.rejects(() => client.respondToApproval('run-a-1', 'appr-1', { outcome: 'approved' }), /invalid_approval_outcome/)
  const apprOk = await client.respondToApproval('run-a-1', 'appr-1', { outcome: 'allowed-once' })
  assert.equal(apprOk.outcome, 'allowed-once')
  const apprCancel = await client.respondToApproval('run-a-1', 'appr-1', { outcome: 'cancelled' })
  assert.equal(apprCancel.outcome, 'cancelled')

  // FyraAIx v0.3 /models with workspaceId
  const models = await client.listModels('ws-alpha')
  assert.equal(models.length, 1)
  assert.equal(models[0].source, 'fyraaix-v0.3')
  assert.equal(models[0].default_model, '@default/reasoner')
  assert.equal(models[0].provider_name, 'FyraAIx Gateway')
  assert.equal(models[0].label, 'DeepSeek R1 深度推理')
  assert.equal(models[0].context_window, 131072)
  assert.equal(models[0].max_output_tokens, 16384)
  assert.equal(models[0].supports_tools, true)
  assert.equal(models[0].supports_vision, true)
  assert.equal(models[0].supports_reasoning, true)
  assert.deepEqual(models[0].reasoning_efforts, ['low', 'medium', 'high'])
  assert.equal(models[0].default_reasoning_effort, 'high')
  assert.equal(models[0].sort_order, 1)

  // Tools CRUD + discover-mcp
  const reg = await client.registerTool({
    id: 'erp.wo.read',
    name: 'wo_read',
    description: 'Read ERP work order',
    mode: 'read_only',
    mcpEndpoint: 'https://erp.internal/mcp',
  })
  assert.equal(reg.ok, true)
  const disc = await client.discoverMcpTools({ mcpEndpoint: 'https://erp.internal/mcp' })
  assert.equal(disc.registeredCount, 1)
  assert.equal(disc.tools[0].id, 'erp.list_orders')
  const delTool = await client.deleteTool('erp.wo.read')
  assert.equal(delTool.deleted, true)

  // Sessions workspace filter & patch
  const wsSessions = await client.listSessions({ workspaceId: 'ws-alpha' })
  assert.equal(wsSessions[0].workspace_id, 'ws-alpha')
  const wsPatch = await client.patchSession('s-ws-1', { workspaceId: 'ws-beta', workspaceName: 'Beta', scopeKey: 'erp:ws-beta' })
  assert.equal(wsPatch.workspace_id, 'ws-beta')

  // Live reasoning.delta, status & reasoningEffort
  const reasoningChunks = []
  const statuses = []
  const chatRes = await client.streamChat({
    sessionId: 'sess-reason',
    prompt: '推导工单排期',
    reasoningEffort: 'high',
    onReasoningDelta: d => reasoningChunks.push(d),
    onStatus: s => statuses.push(s),
  })
  assert.equal(chatRes.text, '最终回答完成。')
  assert.equal(chatRes.reasoningText, '先分析约束条件，再推导结论。')
  assert.deepEqual(reasoningChunks, ['先分析约束条件，', '再推导结论。'])
  assert.equal(statuses.length, 1)
  assert.equal(statuses[0].phase, 'vision_routing')
  const chatReq = requests.find(r => r.url.endsWith('/sess-reason/chat'))
  assert.equal(chatReq.body.reasoning_effort, 'high')
})

test('16. signTrustedBffHeaders supports keyId (X-Fyra-Key-Id) and v2 signed roles canonical payload matching golden vector', async () => {
  const vectorsPath = resolve(PKG_ROOT, '..', '..', 'contracts', 'golden-vectors.v1.json')
  const vectors = JSON.parse(readFileSync(vectorsPath, 'utf8'))
  const hv2 = vectors.trusted_bff_hmac_v2
  assert.ok(hv2, 'golden-vectors.v1.json must define trusted_bff_hmac_v2')

  const v2Payload = buildTrustedBffCanonicalPayload({
    actor: hv2.actor,
    tenant: hv2.tenant,
    method: hv2.method,
    pathname: hv2.pathname,
    timestamp: hv2.timestamp,
    keyId: hv2.key_id,
    signatureVersion: 'v2',
    roles: hv2.roles,
  })
  assert.equal(v2Payload.signatureVersion, 'v2')
  assert.equal(v2Payload.pathname, hv2.expected_pathname)
  assert.equal(v2Payload.normalizedRoles, hv2.expected_normalized_roles)
  assert.equal(v2Payload.canonical, hv2.canonical)

  const signedV2 = await signTrustedBffHeaders({
    secret: hv2.secret,
    actor: hv2.actor,
    tenant: hv2.tenant,
    method: hv2.method,
    pathname: hv2.pathname,
    timestamp: hv2.timestamp,
    keyId: hv2.key_id,
    signatureVersion: 'v2',
    roles: hv2.roles,
  })
  assert.deepEqual(signedV2, hv2.expected_headers)

  // Verify root trailing slashes collapse to "/" and roles cap at 16
  const twentyRoles = Array.from({ length: 20 }, (_, i) => `role_${String(i + 1).padStart(2, '0')}`)
  const rootPayload = buildTrustedBffCanonicalPayload({
    actor: 'alice.chen',
    tenant: 'acme-erp',
    method: 'GET',
    pathname: '///?x=1',
    timestamp: 1765111200,
    signatureVersion: 'v2',
    roles: twentyRoles,
  })
  assert.equal(rootPayload.pathname, '/')
  assert.equal(rootPayload.normalizedRoles?.split(',').length, 16)
})

test('17. HarnessSessionController tracks HITL state (approval/question/subagents/teamTasks), reasoningContent & session actions', async () => {
  const recorded = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      recorded.push({ url, method: init?.method ?? 'GET', body })
      if (url === '/api/dsh/v1/sessions/sess-hitl/chat') {
        return makeTextSseResponse([
          'event: run.started\ndata: {"run_id":"run-hitl-1","session_id":"sess-hitl"}\n\n',
          'event: reasoning.delta\ndata: {"run_id":"run-hitl-1","delta":"核对执行计划"}\n\n',
          'event: approval.required\ndata: {"run_id":"run-hitl-1","session_id":"sess-hitl","approval_id":"appr-c1","tool_name":"shell_exec"}\n\n',
          'event: question.required\ndata: {"run_id":"run-hitl-1","session_id":"sess-hitl","request_id":"qreq-c1","questions":[{"id":"q1","prompt":"选择环境"}]}\n\n',
          'event: subagent.started\ndata: {"run_id":"run-hitl-1","subagent_id":"sub-c1","role":"Reviewer"}\n\n',
          'event: team.task.updated\ndata: {"run_id":"run-hitl-1","task_id":"task-c1","title":"Review","status":"completed","progress":100}\n\n',
          'event: subagent.finished\ndata: {"run_id":"run-hitl-1","subagent_id":"sub-c1","status":"completed","summary":"ok"}\n\n',
          'event: message.delta\ndata: {"delta":"任务完成"}\n\n',
        ])
      }
      if (url === '/api/dsh/v1/runs/run-hitl-1/approvals/appr-c1') {
        return new Response(JSON.stringify({ ok: true, run_id: 'run-hitl-1', approval_id: 'appr-c1', outcome: body.outcome }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/runs/run-hitl-1/questions/qreq-c1') {
        return new Response(JSON.stringify({ ok: true, run_id: 'run-hitl-1', request_id: 'qreq-c1', status: 'answered' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      if (url === '/api/dsh/v1/sessions/sess-hitl/fork') {
        return new Response(JSON.stringify({ ok: true, source_session_id: 'sess-hitl', session_id: 'sess-hitl-fork', forked_from: 'sess-hitl', forked_message_count: 2 }), { status: 201, headers: { 'Content-Type': 'application/json' } })
      }
      if (url.startsWith('/api/dsh/v1/sessions/sess-hitl-fork') && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ok: true, storage: 'sqlite', session_id: 'sess-hitl-fork', title: body.title ?? 'Renamed', archived: body.archived ?? false, summary: { session_id: 'sess-hitl-fork', page_id: 'p1', title: body.title ?? 'Renamed', turn_count: 1, message_count: 2, preview: '', created_at: null, updated_at: null }, session: { session_id: 'sess-hitl-fork', page_id: 'p1', title: body.title ?? 'Renamed', messages: [], memory_summary_zh: '', turn_count: 1, created_at: null, updated_at: null, storage: 'sqlite' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response('{}', { status: 404 })
    },
  })

  const ctrl = createHarnessSessionController({ client, initialSessionId: 'sess-hitl' })
  let seenApprovalDuringStream = null
  let seenQuestionDuringStream = null
  await ctrl.send('执行安全复核', {
    reasoningEffort: 'low',
    onApprovalRequired: () => {
      seenApprovalDuringStream = ctrl.getState().pendingApproval
    },
    onQuestionRequired: () => {
      seenQuestionDuringStream = ctrl.getState().pendingQuestion
    },
  })

  assert.equal(seenApprovalDuringStream?.approvalId, 'appr-c1')
  assert.equal(seenQuestionDuringStream?.requestId, 'qreq-c1')
  assert.equal(ctrl.getState().messages[1].reasoningContent, '核对执行计划')
  assert.equal(ctrl.getState().subagents?.length, 1)
  assert.equal(ctrl.getState().subagents?.[0].status, 'completed')
  assert.equal(ctrl.getState().teamTasks?.length, 1)
  assert.equal(ctrl.getState().teamTasks?.[0].progress, 100)

  const apprRes = await ctrl.respondToApproval('appr-c1', { outcome: 'allowed-once' }, 'run-hitl-1')
  assert.equal(apprRes.outcome, 'allowed-once')
  const qRes = await ctrl.respondToQuestion('qreq-c1', { answers: { q1: 'prod' } }, 'run-hitl-1')
  assert.equal(qRes.status, 'answered')

  const forkRes = await ctrl.forkSession({ title: '复核分支' })
  assert.equal(forkRes.session_id, 'sess-hitl-fork')
  assert.equal(ctrl.getState().sessionId, 'sess-hitl-fork')

  const renamed = await ctrl.renameSession('新名称')
  assert.equal(renamed.title, '新名称')

  const archived = await ctrl.archiveSession()
  assert.equal(archived.archived, true)
})

test('18. Interop: extracts nested sendAuthError { code, message } and forwards scope on tool register/discover/delete', async () => {
  const seen = []
  const client = createHarnessWebClient({
    baseUrl: '/api/dsh/v1',
    fetchImpl: async (url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      seen.push({ url, method: init?.method ?? 'GET', body })
      if (url === '/api/dsh/v1/sessions') {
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
        )
      }
      if (url === '/api/dsh/v1/tools/register') {
        return new Response(JSON.stringify({ ok: true, tool: { id: body.id, appId: 'erp', name: body.name, description: body.description, mode: body.mode, canApply: false } }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/dsh/v1/tools/discover-mcp') {
        return new Response(JSON.stringify({ ok: true, tools: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/dsh/v1/tools/erp.wo.read?scope=global' && init?.method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true, id: 'erp.wo.read', deleted: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 404 })
    },
  })

  await assert.rejects(
    () => client.listSessions(),
    /invalid_bff_signature: X-Fyra-Signature HMAC verification failed\./,
  )

  await client.registerTool({
    id: 'erp.wo.read',
    name: 'wo_read',
    description: 'Read ERP work order',
    mode: 'read_only',
    scope: 'global',
  })
  await client.discoverMcpTools({ mcpEndpoint: 'https://erp.example/mcp', scope: 'tenant' })
  const delRes = await client.deleteTool('erp.wo.read', { scope: 'global' })
  assert.equal(delRes.deleted, true)

  assert.equal(seen[1].body.scope, 'global')
  assert.equal(seen[2].body.scope, 'tenant')
  assert.equal(seen[3].url, '/api/dsh/v1/tools/erp.wo.read?scope=global')
})
