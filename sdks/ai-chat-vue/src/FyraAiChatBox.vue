<template>
  <div
    class="fyra-chatbox"
    :class="{
      'is-full': mode !== 'compact',
      'is-compact': mode === 'compact',
      'is-dark': theme === 'dark',
      'is-dragging': isDragActive,
      'is-disabled': disabled,
      'has-sidebar': isSidebarEnabled,
      'is-sidebar-collapsed': isSidebarEnabled && isSidebarCollapsed
    }"
    data-fyra-chatbox="true"
    :data-chatbox-mode="mode"
    :data-chatbox-theme="theme"
    data-chatbox-dropzone="true"
    @dragenter="handleDragEnter"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
  >
    <!-- Drag-and-drop overlay -->
    <div v-if="isDragActive && allowAttachments && !disabled" class="fyra-cb-drop-overlay" aria-hidden="true">
      <div class="fyra-cb-drop-card">
        <span class="fyra-cb-drop-icon">📎</span>
        <strong class="fyra-cb-drop-title">松开鼠标即可附加文件</strong>
        <span class="fyra-cb-drop-sub">支持截图/图片、代码与文本（≤2MB）、PDF/Word/Excel（≤10MB）</span>
      </div>
    </div>

    <!-- Collapsible Left Session Sidebar (opt-in, full mode only) -->
    <aside
      v-if="isSidebarEnabled && !isSidebarCollapsed"
      class="fyra-cb-sidebar"
      data-chatbox-sidebar="true"
      aria-label="会话列表"
    >
      <div class="fyra-cb-sidebar-top">
        <button
          type="button"
          class="fyra-cb-new-session-btn"
          data-chatbox-new-session="true"
          :disabled="disabled"
          @click="emit('new-session')"
        >
          <span class="fyra-cb-new-session-plus" aria-hidden="true">+</span>
          <span>新建对话</span>
        </button>
        <button
          type="button"
          class="fyra-cb-sidebar-icon-btn"
          data-chatbox-toggle-sidebar="true"
          title="收起会话列表"
          aria-label="收起会话列表"
          @click="toggleSidebar"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.35" />
            <path d="M6 2.5V13.5" stroke="currentColor" stroke-width="1.35" />
            <path d="M10.5 6.25L8.75 8L10.5 9.75" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>

      <div class="fyra-cb-sidebar-search-wrap">
        <svg class="fyra-cb-search-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="7.25" cy="7.25" r="4.75" stroke="currentColor" stroke-width="1.4" />
          <path d="M11 11L13.75 13.75" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
        <input
          :value="sessionSearchQuery"
          type="search"
          class="fyra-cb-sidebar-search"
          placeholder="搜索会话标题或范围…"
          data-chatbox-session-search="true"
          aria-label="搜索会话"
          @input="handleSessionSearchInput"
        />
        <button
          v-if="sessionSearchQuery"
          type="button"
          class="fyra-cb-search-clear"
          aria-label="清除搜索"
          @click="sessionSearchQuery = ''"
        >
          ×
        </button>
      </div>

      <!-- Active / Archived Tabs when archived sessions exist -->
      <div
        v-if="allowArchive && normalizedArchivedSessions.length > 0"
        class="fyra-cb-sidebar-tabs"
        role="tablist"
        aria-label="会话分类"
      >
        <button
          type="button"
          role="tab"
          class="fyra-cb-sidebar-tab"
          :class="{ 'is-active': !showArchivedTab }"
          :aria-selected="!showArchivedTab"
          data-chatbox-active-tab="true"
          @click="showArchivedTab = false"
        >
          活跃 ({{ normalizedSessions.length }})
        </button>
        <button
          type="button"
          role="tab"
          class="fyra-cb-sidebar-tab"
          :class="{ 'is-active': showArchivedTab }"
          :aria-selected="showArchivedTab"
          data-chatbox-archived-toggle="true"
          @click="showArchivedTab = true"
        >
          已归档 ({{ normalizedArchivedSessions.length }})
        </button>
      </div>

      <div class="fyra-cb-session-list" data-chatbox-session-list="true" role="list">
        <div v-if="sessionsLoading && displayedSessions.length === 0" class="fyra-cb-session-empty">
          <span class="fyra-cb-sidebar-spinner" aria-hidden="true"></span>
          <span>正在加载会话…</span>
        </div>
        <div v-else-if="displayedSessions.length === 0" class="fyra-cb-session-empty" data-chatbox-session-empty="true">
          <span class="fyra-cb-session-empty-title">
            {{
              sessionSearchQuery.trim()
                ? '未找到匹配的会话'
                : showArchivedTab
                  ? '暂无已归档会话'
                  : '暂无历史对话'
            }}
          </span>
          <span class="fyra-cb-session-empty-sub">
            {{
              sessionSearchQuery.trim()
                ? '尝试更换关键词'
                : showArchivedTab
                  ? '归档的会话会保留在此处，随时可恢复'
                  : '点击上方「+ 新建对话」开始提问'
            }}
          </span>
        </div>
        <div
          v-for="sess in displayedSessions"
          :key="sess.id"
          role="listitem"
          class="fyra-cb-session-row"
          :class="{ 'is-active': !showArchivedTab && sess.id === activeSessionId }"
          :data-chatbox-session-item="sess.id"
          :data-chatbox-session-active="!showArchivedTab && sess.id === activeSessionId ? 'true' : undefined"
        >
          <button
            type="button"
            class="fyra-cb-session-main"
            :title="sess.title"
            @click="showArchivedTab ? emit('restore-session', sess.id) : emit('select-session', sess.id)"
          >
            <div class="fyra-cb-session-title-line">
              <span
                v-if="sess.pinned"
                class="fyra-cb-session-pin"
                title="已置顶会话"
                aria-label="已置顶"
              >📌</span>
              <span class="fyra-cb-session-title">{{ sess.title }}</span>
              <span
                v-if="sess.forkedFrom"
                class="fyra-cb-session-fork-badge"
                :title="`分支自 ${sess.forkedFrom}`"
              >分支</span>
              <span
                v-if="sess.synced"
                class="fyra-cb-session-sync-dot"
                title="已云端同步"
                aria-label="已云端同步"
              ></span>
            </div>
            <p v-if="sess.preview" class="fyra-cb-session-preview">{{ sess.preview }}</p>
            <div class="fyra-cb-session-meta">
              <span v-if="sess.scopeLabel" class="fyra-cb-session-scope">{{ sess.scopeLabel }}</span>
              <span v-if="sess.messageCount !== null" class="fyra-cb-session-count">
                {{ sess.messageCount }} 条
              </span>
              <span v-if="sess.updatedAt" class="fyra-cb-session-time">
                {{ formatSessionTime(sess.updatedAt) }}
              </span>
            </div>
          </button>
          <div class="fyra-cb-session-row-actions">
            <button
              v-if="allowCopySessionId"
              type="button"
              class="fyra-cb-session-action-btn"
              :class="{ 'is-copied': copiedSessionId === sess.id }"
              :data-chatbox-copy-session-id="sess.id"
              :disabled="disabled"
              title="复制会话 ID"
              aria-label="复制会话 ID"
              @click.stop="handleCopySessionId(sess.id)"
            >
              {{ copiedSessionId === sess.id ? '✓ 已复制' : 'ID' }}
            </button>
            <button
              v-if="allowForkSession && !showArchivedTab"
              type="button"
              class="fyra-cb-session-action-btn"
              :data-chatbox-fork-session="sess.id"
              :disabled="disabled"
              title="从该会话创建分支"
              aria-label="从该会话创建分支"
              @click.stop="emit('fork-session', sess.id)"
            >
              ⑂
            </button>
            <button
              v-if="showArchivedTab"
              type="button"
              class="fyra-cb-session-restore"
              :data-chatbox-restore-session="sess.id"
              :disabled="disabled"
              title="恢复至活跃会话"
              aria-label="恢复会话"
              @click.stop="emit('restore-session', sess.id)"
            >
              恢复
            </button>
            <button
              type="button"
              class="fyra-cb-session-del"
              :data-chatbox-delete-session="sess.id"
              :disabled="disabled"
              :title="showArchivedTab ? '彻底删除会话' : '归档或删除会话'"
              :aria-label="showArchivedTab ? '彻底删除会话' : '归档或删除会话'"
              @click.stop="requestDeleteSession(sess, showArchivedTab)"
            >
              ×
            </button>
          </div>
        </div>
      </div>

      <div v-if="showCloudSync" class="fyra-cb-sidebar-foot">
        <button
          type="button"
          class="fyra-cb-sync-btn"
          data-chatbox-sync-sessions="true"
          :disabled="disabled || cloudSyncLoading"
          @click="emit('sync-sessions')"
        >
          <span class="fyra-cb-sync-icon" :class="{ 'is-spinning': cloudSyncLoading }" aria-hidden="true">↻</span>
          <span>{{ cloudSyncLoading ? '同步中…' : '同步云端会话' }}</span>
        </button>
      </div>
    </aside>

    <!-- Main chat column -->
    <div class="fyra-cb-main">
      <!-- Floating reopen trigger when header is hidden and sidebar is collapsed -->
      <button
        v-if="!showHeader && isSidebarEnabled && isSidebarCollapsed"
        type="button"
        class="fyra-cb-sidebar-icon-btn is-reopen is-floating"
        data-chatbox-toggle-sidebar="true"
        title="展开会话列表"
        aria-label="展开会话列表"
        @click="toggleSidebar"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.35" />
          <path d="M6 2.5V13.5" stroke="currentColor" stroke-width="1.35" />
          <path d="M8.75 6.25L10.5 8L8.75 9.75" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <!-- Header bar -->
      <header v-if="showHeader" class="fyra-cb-header">
        <div class="fyra-cb-header-left">
          <button
            v-if="isSidebarEnabled && isSidebarCollapsed"
            type="button"
            class="fyra-cb-sidebar-icon-btn is-reopen"
            data-chatbox-toggle-sidebar="true"
            title="展开会话列表"
            aria-label="展开会话列表"
            @click="toggleSidebar"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="currentColor" stroke-width="1.35" />
              <path d="M6 2.5V13.5" stroke="currentColor" stroke-width="1.35" />
              <path d="M8.75 6.25L10.5 8L8.75 9.75" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <div class="fyra-cb-title-group">
          <span class="fyra-cb-brand-dot" aria-hidden="true"></span>
          <span class="fyra-cb-title">{{ title }}</span>
          <span v-if="subtitle && mode !== 'compact'" class="fyra-cb-subtitle" :title="subtitle">{{ subtitle }}</span>
        </div>
        <span
          v-if="subtitle && mode === 'compact'"
          class="fyra-cb-subtitle is-compact-sub"
          :title="subtitle"
        >
          {{ subtitle }}
        </span>
        <span
          v-if="statsText"
          class="fyra-cb-stats"
          :data-copilot-stats="isCopilotPrefix ? 'true' : undefined"
          v-bind="customPrefixBind('stats', 'true')"
          data-chatbox-stats="true"
        >
          {{ statsText }}
        </span>
      </div>
      <div class="fyra-cb-header-right">
        <button
          v-if="allowCopySessionId && activeSessionId"
          type="button"
          class="fyra-cb-header-action-btn"
          :class="{ 'is-copied': copiedSessionId === activeSessionId }"
          :data-chatbox-header-copy-session-id="activeSessionId"
          title="复制会话 ID"
          aria-label="复制当前会话 ID"
          @click="handleCopySessionId(activeSessionId)"
        >
          {{ copiedSessionId === activeSessionId ? '✓ 已复制' : `ID: ${shortSessionId(activeSessionId)}` }}
        </button>
        <button
          v-if="allowForkSession && activeSessionId"
          type="button"
          class="fyra-cb-header-action-btn"
          :data-chatbox-fork-session="activeSessionId"
          data-chatbox-header-fork-session="true"
          :disabled="disabled || loading || streaming"
          title="从该会话创建分支"
          aria-label="从当前会话创建分支"
          @click="emit('fork-session', activeSessionId)"
        >
          ⑂ 分支
        </button>
        <FyraActiveModelPill
          v-if="showModelPill"
          :api-base-url="modelApiBaseUrl"
          :theme="theme"
          :compact="mode === 'compact'"
        />
        <span
          v-if="memoryTurnCount > 0"
          class="fyra-cb-memory-pill"
          data-chatbox-memory="true"
          :title="`已保留 ${memoryTurnCount} 轮多轮上下文记忆`"
        >
          记忆 {{ memoryTurnCount }} 轮
        </span>
        <button
          v-if="messages.length > 0"
          type="button"
          class="fyra-cb-clear-btn"
          :disabled="disabled || loading || streaming"
          :data-copilot-clear="isCopilotPrefix ? 'true' : undefined"
          v-bind="customPrefixBind('clear', 'true')"
          data-chatbox-clear="true"
          @click="emit('clear')"
        >
          {{ mode === 'compact' ? '清空' : '清空对话' }}
        </button>
        <slot name="header-extra" />
      </div>
    </header>

    <!-- Conversation body -->
    <div ref="messagesViewportRef" class="fyra-cb-body" @scroll="handleBodyScroll">
      <!-- Empty starter state -->
      <div v-if="messages.length === 0" class="fyra-cb-empty">
        <slot name="empty" :starters="starters" :select-starter="handleStarterClick">
          <div class="fyra-cb-empty-badge" aria-hidden="true">✨</div>
          <h2 class="fyra-cb-empty-title">{{ emptyTitle }}</h2>
          <p v-if="resolvedEmptySub" class="fyra-cb-empty-sub">{{ resolvedEmptySub }}</p>
          <div v-if="starters.length > 0" class="fyra-cb-starters">
            <button
              v-for="starter in starters"
              :key="starter.id || starter.title"
              type="button"
              class="fyra-cb-starter-card"
              :data-copilot-starter="isCopilotPrefix ? starter.id : undefined"
              v-bind="customPrefixBind('starter', starter.id)"
              :data-chatbox-starter="starter.id"
              :disabled="disabled || loading || streaming"
              @click="handleStarterClick(starter)"
            >
              <strong class="fyra-cb-starter-title">{{ starter.title }}</strong>
              <span v-if="starter.desc" class="fyra-cb-starter-desc">{{ starter.desc }}</span>
            </button>
          </div>
        </slot>
      </div>

      <!-- Multi-turn messages -->
      <div
        v-else
        class="fyra-cb-messages"
        :data-copilot-messages="isCopilotPrefix ? 'true' : undefined"
        v-bind="customPrefixBind('messages', 'true')"
        data-chatbox-messages="true"
      >
        <article
          v-for="(msg, msgIdx) in messages"
          :key="msg.id || `msg-${msgIdx}`"
          class="fyra-cb-msg"
          :class="[
            msg.role === 'user' ? 'is-user' : 'is-assistant',
            msg.kind ? `is-kind-${sanitizeClassToken(msg.kind)}` : '',
            msg.streaming ? 'is-streaming' : ''
          ]"
          :data-copilot-msg-role="isCopilotPrefix ? msg.role : undefined"
          v-bind="customPrefixBind('msg-role', msg.role)"
          :data-chatbox-msg-role="msg.role"
          :data-chatbox-msg-streaming="msg.streaming ? 'true' : undefined"
        >
          <div class="fyra-cb-msg-head">
            <div class="fyra-cb-msg-meta">
              <span class="fyra-cb-msg-author">
                {{ msg.role === 'user' ? '我' : (title || 'FyraHarness AI 助手') }}
              </span>
              <span
                v-if="msg.role === 'assistant' && msg.engine"
                class="fyra-cb-engine-pill"
                :class="isLlmEngine(msg.engine) ? 'is-llm' : 'is-local'"
              >
                {{ formatEngineLabel(msg.engine) }}
              </span>
              <span v-if="msg.createdAt" class="fyra-cb-msg-time">
                {{ formatTimestamp(msg.createdAt) }}
              </span>
            </div>

            <div class="fyra-cb-msg-utils">
              <button
                v-if="msg.content"
                type="button"
                class="fyra-cb-util-btn"
                data-chatbox-copy-msg="true"
                :title="copiedMsgId === (msg.id || msgIdx) ? '已复制' : '复制内容'"
                @click="copyMessageContent(msg, msgIdx)"
              >
                {{ copiedMsgId === (msg.id || msgIdx) ? '✓ 已复制' : '复制' }}
              </button>
              <button
                v-if="msg.role === 'assistant' && msgIdx === messages.length - 1 && !loading && !streaming && !disabled"
                type="button"
                class="fyra-cb-util-btn"
                data-chatbox-regenerate="true"
                title="重新生成回复"
                @click="emit('regenerate', msg)"
              >
                ↻ 重试
              </button>
            </div>
          </div>

          <!-- Tool call pills -->
          <div v-if="Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0" class="fyra-cb-tools">
            <slot name="tool-card" :tool-calls="msg.toolCalls" :message="msg">
              <span
                v-for="(tc, tcIdx) in msg.toolCalls"
                :key="`${tc.tool || 'tool'}-${tcIdx}`"
                class="fyra-cb-tool-pill"
                :data-copilot-tool-call="isCopilotPrefix ? tc.tool : undefined"
                v-bind="customPrefixBind('tool-call', tc.tool)"
                :data-chatbox-tool-call="tc.tool"
              >
                ✓ {{ tc.tool }}<template v-if="tc.summary"> · {{ tc.summary }}</template>
              </span>
            </slot>
          </div>

          <!-- Message attachments (images & files) -->
          <div
            v-if="Array.isArray(msg.attachments) && msg.attachments.length > 0"
            class="fyra-cb-msg-attachments"
          >
            <template v-for="(att, attIdx) in msg.attachments" :key="att.id || `att-${attIdx}`">
              <button
                v-if="att.kind === 'image' && safeImageDataUrl(att.data_url)"
                type="button"
                class="fyra-cb-img-thumb-btn"
                :title="`点击放大查看：${att.name || '图片'}`"
                @click="openLightbox(att)"
              >
                <img
                  :src="safeImageDataUrl(att.data_url)"
                  :alt="att.name || '附件图片'"
                  class="fyra-cb-img-thumb"
                />
                <span class="fyra-cb-img-caption">{{ att.name || '图片' }}</span>
              </button>
              <div
                v-else
                class="fyra-cb-file-chip"
                :title="att.text_excerpt ? att.text_excerpt.slice(0, 140) : (att.name || '附件')"
              >
                <span class="fyra-cb-file-chip-icon" aria-hidden="true">
                  {{ att.kind === 'text' ? '📄' : '📎' }}
                </span>
                <span class="fyra-cb-file-chip-name">{{ att.name || '未命名附件' }}</span>
                <span v-if="att.size_bytes" class="fyra-cb-file-chip-size">
                  {{ formatFileSize(att.size_bytes) }}
                </span>
              </div>
            </template>
          </div>

          <!-- Live tool-status progress pill during streaming -->
          <div
            v-if="msg.streaming && msg.statusText"
            class="fyra-cb-status-pill"
            role="status"
            data-chatbox-status-pill="true"
          >
            <span class="fyra-cb-status-dot" aria-hidden="true"></span>
            <span class="fyra-cb-status-text">{{ msg.statusText }}</span>
          </div>

          <!-- User messages render verbatim plain text; assistant messages render safe structured Markdown -->
          <p v-if="msg.role === 'user' && (msg.content || msg.streaming)" class="fyra-cb-msg-content">
            <span>{{ msg.content }}</span><span v-if="msg.streaming" class="fyra-stream-caret" aria-hidden="true" />
          </p>
          <div
            v-else-if="msg.role !== 'user' && msg.content"
            class="fyra-cb-msg-content is-markdown"
            data-chatbox-markdown="true"
          >
            <FyraMarkdownContent
              :content="msg.content"
              :streaming="Boolean(msg.streaming)"
              :theme="theme"
            />
          </div>
          <p v-else-if="msg.role !== 'user' && msg.streaming" class="fyra-cb-msg-content">
            <span class="fyra-stream-caret" aria-hidden="true" />
          </p>

          <!-- Optional host-supplied message extra (e.g. proposal confirmation preview card) -->
          <slot name="message-extra" :message="msg" :index="msgIdx" />

          <!-- Clickable suggested actions -->
          <div v-if="Array.isArray(msg.actions) && msg.actions.length > 0" class="fyra-cb-actions">
            <button
              v-for="(act, actIdx) in msg.actions"
              :key="`${act.type || 'act'}:${act.target || ''}:${act.label || actIdx}`"
              type="button"
              class="fyra-cb-action-btn"
              :data-copilot-action="isCopilotPrefix ? act.type : undefined"
              :data-copilot-target="isCopilotPrefix ? act.target : undefined"
              v-bind="customPrefixActionBind(act)"
              :data-chatbox-action-type="act.type"
              :data-chatbox-action-target="act.target"
              @click="emit('action', act)"
            >
              {{ act.label }} →
            </button>
          </div>
        </article>

        <!-- Thinking / streaming status -->
        <div v-if="(loading || streaming) && !hasStreamingMessage" class="fyra-cb-thinking" role="status">
          <span class="fyra-cb-thinking-dot" aria-hidden="true"></span>
          <span>
            {{ streamingStatusText || (streaming ? '正在实时生成回复…' : '正在调用智能诊断工具与 DeepSeek Agent 分析…') }}
          </span>
        </div>
      </div>
    </div>

    <!-- Collapsible Subagent & Team Activity Strip -->
    <section
      v-if="normalizedSubagentActivities.length > 0 || normalizedTeamTasks.length > 0"
      class="fyra-cb-subagent-strip"
      data-chatbox-subagent-strip="true"
      aria-label="子智能体与团队进度"
    >
      <button
        type="button"
        class="fyra-cb-subagent-header"
        data-chatbox-subagent-toggle="true"
        :aria-expanded="isSubagentStripExpanded ? 'true' : 'false'"
        @click="isSubagentStripExpanded = !isSubagentStripExpanded"
      >
        <span class="fyra-cb-subagent-title">
          🤖 协作进度
          <template v-if="normalizedSubagentActivities.length > 0">
            · {{ normalizedSubagentActivities.length }} 个子智能体
          </template>
          <template v-if="normalizedTeamTasks.length > 0">
            · {{ normalizedTeamTasks.length }} 项团队任务
          </template>
        </span>
        <span class="fyra-cb-subagent-chevron" aria-hidden="true">
          {{ isSubagentStripExpanded ? '▾' : '▸' }}
        </span>
      </button>
      <div v-if="isSubagentStripExpanded" class="fyra-cb-subagent-body">
        <div
          v-for="sub in normalizedSubagentActivities"
          :key="sub.subagentId"
          class="fyra-cb-activity-row"
          :data-chatbox-subagent-item="sub.subagentId"
        >
          <span class="fyra-cb-activity-badge" :class="`is-${sub.status}`">
            {{ formatActivityStatus(sub.status) }}
          </span>
          <strong class="fyra-cb-activity-name">{{ sub.role || sub.title || sub.subagentId }}</strong>
          <span v-if="sub.summary || sub.task" class="fyra-cb-activity-detail">
            {{ sub.summary || sub.task }}
          </span>
        </div>
        <div
          v-for="task in normalizedTeamTasks"
          :key="task.taskId"
          class="fyra-cb-activity-row"
          :data-chatbox-team-task="task.taskId"
        >
          <span class="fyra-cb-activity-badge" :class="`is-${task.status}`">
            {{ formatActivityStatus(task.status) }}
          </span>
          <strong class="fyra-cb-activity-name">{{ task.title || task.taskId }}</strong>
          <span v-if="task.assignee" class="fyra-cb-activity-assignee">@{{ task.assignee }}</span>
          <span v-if="task.progress !== null" class="fyra-cb-activity-progress">{{ task.progress }}%</span>
          <span v-if="task.summary" class="fyra-cb-activity-detail">{{ task.summary }}</span>
        </div>
      </div>
    </section>

    <!-- Human-in-the-Loop Approval Card -->
    <section
      v-if="normalizedPendingApproval"
      class="fyra-cb-hitl-card is-approval"
      role="region"
      aria-label="人工审批请求"
      data-chatbox-approval-card="true"
      :data-approval-id="normalizedPendingApproval.approvalId"
    >
      <div class="fyra-cb-hitl-head">
        <span class="fyra-cb-hitl-badge is-warn">需要人工审批</span>
        <strong class="fyra-cb-hitl-title">{{ normalizedPendingApproval.toolName }}</strong>
        <span v-if="normalizedPendingApproval.riskLevel" class="fyra-cb-hitl-risk">
          风险: {{ normalizedPendingApproval.riskLevel }}
        </span>
      </div>
      <p v-if="normalizedPendingApproval.summary" class="fyra-cb-hitl-desc">
        {{ normalizedPendingApproval.summary }}
      </p>
      <pre v-if="normalizedPendingApproval.argumentsText" class="fyra-cb-hitl-args">{{ normalizedPendingApproval.argumentsText }}</pre>
      <div class="fyra-cb-hitl-actions">
        <button
          type="button"
          class="fyra-cb-hitl-btn is-primary"
          data-chatbox-approval-allow="true"
          :disabled="disabled"
          @click="submitApprovalDecision('allow_once')"
        >
          允许本次
        </button>
        <button
          type="button"
          class="fyra-cb-hitl-btn is-danger"
          data-chatbox-approval-deny="true"
          :disabled="disabled"
          @click="submitApprovalDecision('deny')"
        >
          拒绝
        </button>
      </div>
    </section>

    <!-- Human-in-the-Loop Question Card -->
    <section
      v-if="normalizedPendingQuestion"
      class="fyra-cb-hitl-card is-question"
      role="region"
      aria-label="智能体澄清问题"
      data-chatbox-question-card="true"
      :data-question-request-id="normalizedPendingQuestion.requestId"
    >
      <div class="fyra-cb-hitl-head">
        <span class="fyra-cb-hitl-badge is-info">请补充确认</span>
        <strong class="fyra-cb-hitl-title">{{ normalizedPendingQuestion.title || '智能体需要更多信息' }}</strong>
      </div>
      <p v-if="normalizedPendingQuestion.description" class="fyra-cb-hitl-desc">
        {{ normalizedPendingQuestion.description }}
      </p>
      <div class="fyra-cb-question-list">
        <div
          v-for="q in normalizedPendingQuestion.questions"
          :key="q.id"
          class="fyra-cb-question-item"
          :data-chatbox-question-item="q.id"
        >
          <div class="fyra-cb-question-prompt">
            <span v-if="q.header" class="fyra-cb-question-header">{{ q.header }}</span>
            <span>{{ q.prompt }}</span>
          </div>
          <div v-if="q.options.length > 0" class="fyra-cb-question-options">
            <button
              v-for="opt in q.options"
              :key="opt.value"
              type="button"
              class="fyra-cb-question-opt"
              :class="{ 'is-selected': isQuestionOptionSelected(q.id, opt.value, q.multiSelect) }"
              :data-chatbox-question-option="`${q.id}:${opt.value}`"
              :aria-pressed="isQuestionOptionSelected(q.id, opt.value, q.multiSelect) ? 'true' : 'false'"
              @click="toggleQuestionOption(q.id, opt.value, q.multiSelect)"
            >
              {{ opt.label }}
            </button>
          </div>
          <input
            v-if="q.options.length === 0 || q.allowFreeText"
            type="text"
            class="fyra-cb-question-input"
            :data-chatbox-question-input="q.id"
            :value="typeof questionAnswers[q.id] === 'string' ? questionAnswers[q.id] : ''"
            placeholder="输入自定义回答…"
            @input="handleQuestionTextInput(q.id, $event)"
          />
        </div>
      </div>
      <div class="fyra-cb-hitl-actions">
        <button
          type="button"
          class="fyra-cb-hitl-btn is-primary"
          data-chatbox-question-submit="true"
          :disabled="disabled"
          @click="submitQuestionResponse(false)"
        >
          提交回答
        </button>
        <button
          type="button"
          class="fyra-cb-hitl-btn is-ghost"
          data-chatbox-question-cancel="true"
          :disabled="disabled"
          @click="submitQuestionResponse(true)"
        >
          取消
        </button>
      </div>
    </section>

    <!-- Non-blocking screenshot hint toast -->
    <div v-if="captureHint" class="fyra-cb-toast" role="status" data-chatbox-capture-hint="true">
      <span class="fyra-cb-toast-text">💡 {{ captureHint }}</span>
      <button
        type="button"
        class="fyra-cb-toast-close"
        aria-label="关闭提示"
        @click="clearCaptureHint"
      >
        ×
      </button>
    </div>

    <!-- Inline attachment validation notice -->
    <div
      v-if="attachmentError"
      class="fyra-cb-notice"
      role="alert"
      data-chatbox-attachment-error="true"
    >
      <span>{{ attachmentError }}</span>
      <button
        type="button"
        class="fyra-cb-toast-close"
        aria-label="关闭附件错误提示"
        @click="attachmentError = ''"
      >
        ×
      </button>
    </div>

    <!-- External error banner -->
    <div
      v-if="errorMessage"
      class="fyra-cb-error"
      role="alert"
      :data-copilot-error="isCopilotPrefix ? 'true' : undefined"
      v-bind="customPrefixBind('error', 'true')"
      data-chatbox-error="true"
    >
      {{ errorMessage }}
    </div>

    <!-- Pending attachment tray -->
    <div
      v-if="pendingAttachments.length > 0"
      class="fyra-cb-attachments"
      v-bind="customPrefixBind('attachments', 'true')"
      data-chatbox-attachments="true"
    >
      <div
        v-for="att in pendingAttachments"
        :key="att.id"
        class="fyra-cb-pending-item"
        :data-chatbox-attachment-kind="att.kind"
      >
        <button
          v-if="att.kind === 'image' && safeImageDataUrl(att.data_url)"
          type="button"
          class="fyra-cb-pending-thumb-btn"
          :title="`点击预览：${att.name}`"
          @click="openLightbox(att)"
        >
          <img
            :src="safeImageDataUrl(att.data_url)"
            :alt="att.name"
            class="fyra-cb-pending-thumb"
          />
        </button>
        <span v-else class="fyra-cb-pending-badge" aria-hidden="true">
          {{ att.kind === 'text' ? 'TXT' : 'FILE' }}
        </span>
        <div class="fyra-cb-pending-meta">
          <span class="fyra-cb-pending-name" :title="att.name">{{ att.name }}</span>
          <span class="fyra-cb-pending-size">{{ formatFileSize(att.size_bytes) }}</span>
        </div>
        <button
          type="button"
          class="fyra-cb-pending-remove"
          aria-label="移除附件"
          data-chatbox-remove-attachment="true"
          @click="removeAttachment(att.id)"
        >
          ×
        </button>
      </div>
    </div>

    <!-- Cross-Session Referenced Chips Tray -->
    <div
      v-if="allowSessionReferences && effectiveReferencedSessionIds.length > 0"
      class="fyra-cb-ref-tray"
      data-chatbox-ref-tray="true"
    >
      <span class="fyra-cb-ref-tray-label">@ 引用会话</span>
      <span
        v-for="refId in effectiveReferencedSessionIds"
        :key="refId"
        class="fyra-cb-ref-chip"
        :data-chatbox-ref-chip="refId"
        :title="refId"
      >
        <span class="fyra-cb-ref-chip-text">@{{ resolveSessionRefLabel(refId) }}</span>
        <button
          type="button"
          class="fyra-cb-ref-chip-remove"
          :data-chatbox-ref-remove="refId"
          aria-label="移除引用会话"
          @click="removeReferencedSession(refId)"
        >
          ×
        </button>
      </span>
    </div>

    <!-- Multimodal composer -->
    <form class="fyra-cb-composer" @submit="handleFormSubmit">
      <input
        ref="fileInputRef"
        type="file"
        class="fyra-cb-file-input"
        multiple
        accept="image/*,.txt,.md,.json,.csv,.sql,.yaml,.yml,.xml,.log,.pdf,.docx,.xlsx"
        data-chatbox-file-input="true"
        @change="handleFileInputChange"
      />

      <textarea
        :id="textareaId || undefined"
        ref="textareaRef"
        :value="draftInput"
        class="fyra-cb-textarea"
        :rows="mode === 'compact' ? 2 : 3"
        :placeholder="placeholder"
        :disabled="disabled"
        :data-copilot-input="isCopilotPrefix ? 'true' : undefined"
        v-bind="customPrefixBind('input', 'true')"
        data-chatbox-input="true"
        @input="handleTextareaInput"
        @keydown="handleTextareaKeydown"
        @paste="handlePaste"
      ></textarea>

      <div class="fyra-cb-toolbar">
        <div class="fyra-cb-toolbar-left">
          <button
            v-if="allowScreenshot"
            type="button"
            class="fyra-cb-tool-btn"
            data-chatbox-action="screenshot"
            :disabled="disabled || loading || streaming || capturingScreenshot"
            title="截取当前页面或窗口画面"
            @click="captureScreenshot"
          >
            📷 {{ capturingScreenshot ? '截图中…' : '截图' }}
          </button>

          <button
            v-if="allowAttachments"
            type="button"
            class="fyra-cb-tool-btn"
            data-chatbox-action="attach-file"
            :disabled="disabled || loading || streaming"
            title="上传图片、文本代码或文档附件"
            @click="triggerFilePicker"
          >
            📎 附件<template v-if="pendingAttachments.length > 0"> ({{ pendingAttachments.length }}/{{ normalizedMaxAttachments }})</template>
          </button>

          <!-- Application / Project Context Scope Picker -->
          <div
            v-if="normalizedContextScopes.length > 0"
            ref="scopePickerRef"
            class="fyra-cb-scope-picker"
            :class="{ 'is-open': isScopeMenuOpen }"
          >
            <button
              ref="scopeTriggerRef"
              type="button"
              class="fyra-cb-scope-trigger"
              :class="{ 'has-selection': Boolean(activeScopeItem) }"
              data-chatbox-scope-picker="true"
              :data-chatbox-selected-scope="activeScopeItem ? activeScopeItem.id : ''"
              aria-haspopup="listbox"
              :aria-expanded="isScopeMenuOpen ? 'true' : 'false'"
              :disabled="disabled"
              :title="activeScopeItem ? (activeScopeItem.description || activeScopeItem.label) : scopePickerPlaceholder"
              @click.stop="toggleScopeMenu"
            >
              <svg class="fyra-cb-scope-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2L14 5.2L8 8.4L2 5.2L8 2Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round" />
                <path d="M2 8.4L8 11.6L14 8.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                <path d="M2 11.4L8 14.4L14 11.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="fyra-cb-scope-label">
                {{ activeScopeItem ? activeScopeItem.label : scopePickerPlaceholder }}
              </span>
              <span v-if="activeScopeItem && activeScopeItem.badge" class="fyra-cb-scope-pill-badge">
                {{ activeScopeItem.badge }}
              </span>
              <span class="fyra-cb-scope-chevron" aria-hidden="true">{{ isScopeMenuOpen ? '▴' : '▾' }}</span>
            </button>

            <div
              v-if="isScopeMenuOpen"
              class="fyra-cb-scope-popover"
              data-chatbox-scope-menu="true"
              role="listbox"
              :aria-label="scopePickerPlaceholder"
              @click.stop
            >
              <div v-if="normalizedContextScopes.length > 5" class="fyra-cb-scope-search-wrap">
                <input
                  ref="scopeSearchInputRef"
                  :value="scopeSearchQuery"
                  type="search"
                  class="fyra-cb-scope-search"
                  placeholder="筛选应用或项目…"
                  data-chatbox-scope-search="true"
                  aria-label="筛选应用或项目上下文"
                  @input="handleScopeSearchInput"
                  @keydown.esc.stop="closeScopeMenu(true)"
                />
              </div>

              <div class="fyra-cb-scope-list">
                <div v-if="groupedContextScopes.length === 0" class="fyra-cb-scope-empty">
                  无匹配的应用或项目上下文
                </div>
                <div
                  v-for="group in groupedContextScopes"
                  :key="group.key"
                  class="fyra-cb-scope-group"
                >
                  <div v-if="group.label" class="fyra-cb-scope-group-head">
                    {{ group.label }}
                  </div>
                  <button
                    v-for="scope in group.items"
                    :key="scope.id"
                    type="button"
                    role="option"
                    class="fyra-cb-scope-option"
                    :class="{ 'is-active': scope.id === activeScopeId }"
                    :aria-selected="scope.id === activeScopeId ? 'true' : 'false'"
                    :data-chatbox-scope-option="scope.id"
                    @click="selectScopeItem(scope)"
                  >
                    <span class="fyra-cb-scope-option-main">
                      <span class="fyra-cb-scope-option-top">
                        <span class="fyra-cb-scope-option-label">{{ scope.label }}</span>
                        <span v-if="scope.badge" class="fyra-cb-scope-option-badge">{{ scope.badge }}</span>
                      </span>
                      <span v-if="scope.description" class="fyra-cb-scope-option-desc">
                        {{ scope.description }}
                      </span>
                    </span>
                    <span v-if="scope.id === activeScopeId" class="fyra-cb-scope-check" aria-hidden="true">✓</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Cross-Session @ Reference Picker -->
          <div
            v-if="allowSessionReferences && (normalizedSessions.length > 0 || effectiveReferencedSessionIds.length > 0)"
            ref="refPickerRef"
            class="fyra-cb-ref-picker-wrap"
            :class="{ 'is-open': isRefPickerOpen }"
          >
            <button
              ref="refTriggerRef"
              type="button"
              class="fyra-cb-tool-btn"
              :class="{ 'is-active': effectiveReferencedSessionIds.length > 0 || isRefPickerOpen }"
              data-chatbox-ref-trigger="true"
              aria-haspopup="dialog"
              :aria-expanded="isRefPickerOpen ? 'true' : 'false'"
              :disabled="disabled"
              title="跨会话引用历史上下文（最多 4 个）"
              @click.stop="toggleRefPicker"
            >
              @ 引用会话<template v-if="effectiveReferencedSessionIds.length > 0"> ({{ effectiveReferencedSessionIds.length }}/{{ normalizedMaxReferencedSessions }})</template>
            </button>

            <div
              v-if="isRefPickerOpen"
              class="fyra-cb-ref-popover"
              data-chatbox-ref-picker="true"
              role="dialog"
              aria-label="选择或粘贴引用会话"
              @click.stop
            >
              <div class="fyra-cb-ref-manual-row">
                <input
                  ref="refInputRef"
                  :value="refManualInput"
                  type="text"
                  class="fyra-cb-ref-input"
                  placeholder="粘贴会话 ID 或搜索会话…"
                  data-chatbox-ref-input="true"
                  aria-label="粘贴或搜索会话 ID"
                  @input="handleRefInput"
                  @keydown.enter.prevent="addManualReferencedSession"
                  @keydown.esc.stop="closeRefPicker(true)"
                />
                <button
                  type="button"
                  class="fyra-cb-ref-add-btn"
                  data-chatbox-ref-add="true"
                  :disabled="!canAddManualRef"
                  @click="addManualReferencedSession"
                >
                  添加
                </button>
              </div>
              <div v-if="refPickerError" class="fyra-cb-ref-error" role="alert">
                {{ refPickerError }}
              </div>
              <div class="fyra-cb-ref-list">
                <div v-if="pickableReferenceSessions.length === 0" class="fyra-cb-ref-empty">
                  暂无可选其他会话，可直接粘贴会话 ID 添加
                </div>
                <button
                  v-for="sess in pickableReferenceSessions"
                  :key="sess.id"
                  type="button"
                  class="fyra-cb-ref-option"
                  :class="{ 'is-selected': effectiveReferencedSessionIds.includes(sess.id) }"
                  :data-chatbox-ref-option="sess.id"
                  :disabled="!effectiveReferencedSessionIds.includes(sess.id) && effectiveReferencedSessionIds.length >= normalizedMaxReferencedSessions"
                  @click="toggleReferencedSession(sess.id)"
                >
                  <span class="fyra-cb-ref-option-main">
                    <span class="fyra-cb-ref-option-title">{{ sess.title }}</span>
                    <span class="fyra-cb-ref-option-id">{{ sess.id }}</span>
                  </span>
                  <span
                    v-if="effectiveReferencedSessionIds.includes(sess.id)"
                    class="fyra-cb-ref-option-check"
                    aria-hidden="true"
                  >✓</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Dual-Track Execution Mode & Agent Team Controls -->
          <div
            v-if="showRuntimeControls"
            class="fyra-cb-runtime-controls"
            data-chatbox-runtime-controls="true"
          >
            <div class="fyra-cb-mode-segment" role="group" aria-label="执行模式切换">
              <button
                type="button"
                class="fyra-cb-mode-btn"
                :class="{ 'is-active': effectiveExecutionMode === 'fast' }"
                data-chatbox-mode-option="fast"
                :aria-pressed="effectiveExecutionMode === 'fast' ? 'true' : 'false'"
                :disabled="disabled"
                title="快问模式：低延迟响应"
                @click="selectExecutionMode('fast')"
              >
                快问
              </button>
              <button
                type="button"
                class="fyra-cb-mode-btn"
                :class="{ 'is-active': effectiveExecutionMode === 'agent_runtime' }"
                data-chatbox-mode-option="agent_runtime"
                :aria-pressed="effectiveExecutionMode === 'agent_runtime' ? 'true' : 'false'"
                :disabled="disabled"
                title="智能体模式：支持审批确认、澄清追问与子智能体协作"
                @click="selectExecutionMode('agent_runtime')"
              >
                智能体
              </button>
            </div>
            <button
              v-if="agentTeamSupported"
              type="button"
              class="fyra-cb-team-toggle"
              :class="{ 'is-active': effectiveAgentTeamEnabled }"
              data-chatbox-team-toggle="true"
              :aria-pressed="effectiveAgentTeamEnabled ? 'true' : 'false'"
              :disabled="disabled"
              title="开启多智能体团队协作（会增加 Token 消耗与执行耗时）"
              @click="toggleAgentTeam"
            >
              团队协作
            </button>
          </div>

          <slot name="composer-left" />

          <span class="fyra-cb-hint">Enter 发送 · Shift+Enter 换行 · Ctrl+V 粘贴截图</span>
        </div>

        <div class="fyra-cb-toolbar-right">
          <button
            v-if="streaming"
            type="button"
            class="fyra-cb-stop-btn ai-wf-stop-btn"
            data-chatbox-stop="true"
            @click="emit('stop')"
          >
            ⏹ 停止
          </button>

          <button
            v-if="secondarySubmitLabel && !streaming"
            type="button"
            class="fyra-cb-secondary-btn"
            data-chatbox-secondary-submit="true"
            :disabled="!canSend"
            @click="submitSecondary"
          >
            {{ secondarySubmitLabel }}
          </button>

          <button
            type="submit"
            class="fyra-cb-send-btn"
            :disabled="!canSend"
            :data-copilot-submit="isCopilotPrefix ? 'true' : undefined"
            v-bind="customPrefixBind('submit', 'true')"
            data-chatbox-submit="true"
            @click="handleSubmitButtonClick"
          >
            {{ loading || streaming ? '分析中…' : submitLabel }}
          </button>
        </div>
      </div>
    </form>
    </div>

    <!-- Image Lightbox Modal -->
    <div
      v-if="lightboxAttachment"
      class="fyra-cb-lightbox"
      data-chatbox-lightbox="true"
      role="dialog"
      aria-modal="true"
      :aria-label="lightboxAttachment.name || '图片预览'"
      @click.self="closeLightbox"
    >
      <div class="fyra-cb-lightbox-panel">
        <div class="fyra-cb-lightbox-head">
          <div class="fyra-cb-lightbox-meta">
            <strong class="fyra-cb-lightbox-name">{{ lightboxAttachment.name || '图片预览' }}</strong>
            <span v-if="lightboxAttachment.size_bytes" class="fyra-cb-lightbox-size">
              {{ formatFileSize(lightboxAttachment.size_bytes) }}
            </span>
          </div>
          <button
            type="button"
            class="fyra-cb-lightbox-close"
            data-chatbox-lightbox-close="true"
            aria-label="关闭大图预览"
            @click="closeLightbox"
          >
            ×
          </button>
        </div>
        <div class="fyra-cb-lightbox-stage">
          <img
            :src="safeImageDataUrl(lightboxAttachment.data_url)"
            :alt="lightboxAttachment.name || '附件图片预览'"
            class="fyra-cb-lightbox-img"
          />
        </div>
      </div>
    </div>

    <!-- Archive vs Permanent Delete Session Confirmation Dialog -->
    <div
      v-if="pendingDeleteSession"
      class="fyra-cb-confirm-backdrop"
      data-chatbox-delete-dialog="true"
      role="dialog"
      aria-modal="true"
      aria-label="处理会话确认"
      @click.self="cancelDeleteSession"
      @keydown.esc.stop="cancelDeleteSession"
    >
      <div class="fyra-cb-confirm-card">
        <div class="fyra-cb-confirm-head">
          <h3 class="fyra-cb-confirm-title">
            {{ pendingDeleteSession.fromArchived ? '彻底删除已归档会话？' : '归档还是彻底删除会话？' }}
          </h3>
          <button
            type="button"
            class="fyra-cb-confirm-close"
            aria-label="关闭弹窗"
            @click="cancelDeleteSession"
          >
            ×
          </button>
        </div>
        <p class="fyra-cb-confirm-target">
          会话：<strong>{{ pendingDeleteSession.title }}</strong>
        </p>
        <p v-if="!pendingDeleteSession.fromArchived && allowArchive" class="fyra-cb-confirm-desc">
          选择<strong>「归档会话」</strong>会将该对话移入已归档列表，保留历史记录并支持随时恢复；选择<strong>「彻底删除」</strong>将永久清除云端与本地聊天记录，不可撤销。
        </p>
        <p v-else class="fyra-cb-confirm-desc">
          彻底删除后，该会话的云端与本地聊天记录将被永久清除，无法恢复。
        </p>
        <div class="fyra-cb-confirm-actions">
          <button
            type="button"
            class="fyra-cb-confirm-btn is-cancel"
            data-chatbox-confirm-cancel="true"
            @click="cancelDeleteSession"
          >
            取消
          </button>
          <button
            v-if="!pendingDeleteSession.fromArchived && allowArchive"
            type="button"
            class="fyra-cb-confirm-btn is-archive"
            data-chatbox-confirm-archive="true"
            @click="confirmArchiveSession"
          >
            归档会话
          </button>
          <button
            type="button"
            class="fyra-cb-confirm-btn is-danger"
            data-chatbox-confirm-delete="true"
            @click="confirmPermanentDeleteSession"
          >
            彻底删除
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import FyraActiveModelPill from './FyraActiveModelPill.vue';
import FyraMarkdownContent from './FyraMarkdownContent.vue';

const MAX_IMAGE_EDGE_PX = 1024;
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_BINARY_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_EXCERPT_CHARS = 3000;
const CAPTURE_FALLBACK_HINT = '可按 Ctrl+V 直接粘贴系统截图，或点击 📎 上传图片';

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'json', 'csv', 'sql', 'yaml', 'yml', 'xml', 'log']);
const BINARY_DOC_EXTENSIONS = new Set(['pdf', 'docx', 'xlsx']);
const BINARY_DOC_MIMES = new Map([
  ['pdf', 'application/pdf'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
]);
const TEXT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/xml',
  'text/yaml',
  'application/json',
  'application/xml',
  'application/sql',
  'application/x-yaml'
]);

const SCRIPT_BLOCK_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const SCRIPT_TAG_RE = /<\/?script\b[^>]*>/gi;
const UNSAFE_SCHEME_RE = /(?:javascript|vbscript)\s*:/gi;
const SECRET_TOKEN_RE = /\b(?:sk-[a-z0-9_-]{8,}|ghp_[a-z0-9]{16,}|AKIA[0-9A-Z]{16}|Bearer\s+[a-z0-9._~+/=-]{8,}|eyJ[a-z0-9_-]{6,}\.[a-z0-9_-]{6,}\.[a-z0-9_-]{6,})\b/gi;

const props = defineProps({
  messages: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  streaming: { type: Boolean, default: false },
  streamingStatusText: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' },
  mode: { type: String, default: 'full' },
  theme: { type: String, default: 'light' },
  title: { type: String, default: 'FyraHarness AI 助手' },
  subtitle: { type: String, default: '' },
  statsText: { type: String, default: '' },
  memoryTurnCount: { type: Number, default: 0 },
  placeholder: { type: String, default: '输入消息、Ctrl+V 粘贴截图或拖拽上传附件…' },
  starters: { type: Array, default: () => [] },
  emptyTitle: { type: String, default: '智能助手' },
  emptySub: { type: String, default: '' },
  emptySubtitle: { type: String, default: '' },
  submitLabel: { type: String, default: '发送' },
  secondarySubmitLabel: { type: String, default: '' },
  showHeader: { type: Boolean, default: true },
  showModelPill: { type: Boolean, default: true },
  modelApiBaseUrl: { type: String, default: '/api/v1/ai-models' },
  allowScreenshot: { type: Boolean, default: true },
  allowAttachments: { type: Boolean, default: true },
  maxAttachments: { type: Number, default: 4 },
  captureTargetSelector: { type: String, default: '' },
  textareaId: { type: String, default: '' },
  keepDraftOnShortcut: { type: Boolean, default: false },
  testIdPrefix: { type: String, default: 'copilot' },
  showSessionSidebar: { type: Boolean, default: false },
  sessions: { type: Array, default: () => [] },
  archivedSessions: { type: Array, default: () => [] },
  allowArchive: { type: Boolean, default: true },
  activeSessionId: { type: String, default: '' },
  sessionsLoading: { type: Boolean, default: false },
  showCloudSync: { type: Boolean, default: false },
  cloudSyncLoading: { type: Boolean, default: false },
  contextScopes: { type: Array, default: () => [] },
  selectedScopeId: { type: String, default: '' },
  scopePickerPlaceholder: { type: String, default: '选择应用/项目上下文' },
  allowCopySessionId: { type: Boolean, default: true },
  allowForkSession: { type: Boolean, default: false },
  allowSessionReferences: { type: Boolean, default: true },
  referencedSessionIds: { type: Array, default: () => [] },
  maxReferencedSessions: { type: Number, default: 4 },
  showRuntimeControls: { type: Boolean, default: false },
  executionMode: { type: String, default: 'auto' },
  agentTeamEnabled: { type: Boolean, default: false },
  agentTeamSupported: { type: Boolean, default: true },
  pendingApproval: { type: Object, default: null },
  pendingQuestion: { type: Object, default: null },
  subagentActivities: { type: Array, default: () => [] },
  teamTasks: { type: Array, default: () => [] }
});

const emit = defineEmits([
  'send',
  'secondary-send',
  'action',
  'clear',
  'stop',
  'regenerate',
  'select-session',
  'new-session',
  'archive-session',
  'restore-session',
  'delete-session',
  'sync-sessions',
  'select-scope',
  'copy-session-id',
  'fork-session',
  'update:referenced-session-ids',
  'update:execution-mode',
  'update:agent-team-enabled',
  'approval-decision',
  'question-response'
]);

const draftInput = ref('');
const pendingAttachments = ref([]);
const isDragActive = ref(false);
const dragDepth = ref(0);
const capturingScreenshot = ref(false);
const captureHint = ref('');
const attachmentError = ref('');
const lightboxAttachment = ref(null);
const copiedMsgId = ref(null);
const copiedSessionId = ref(null);
const isNearBottom = ref(true);

const isSidebarCollapsed = ref(false);
const sessionSearchQuery = ref('');
const showArchivedTab = ref(false);
const pendingDeleteSession = ref(null);

const isScopeMenuOpen = ref(false);
const scopeSearchQuery = ref('');
const scopePickerRef = ref(null);
const scopeTriggerRef = ref(null);
const scopeSearchInputRef = ref(null);
let scopeListenersAttached = false;

const internalReferencedSessionIds = ref([]);
const isRefPickerOpen = ref(false);
const refManualInput = ref('');
const refMentionQuery = ref('');
const openedRefByMention = ref(false);
const refPickerError = ref('');
const refPickerRef = ref(null);
const refTriggerRef = ref(null);
const refInputRef = ref(null);
let refPickerListenersAttached = false;

const internalExecutionMode = ref(String(props.executionMode || 'auto'));
const internalAgentTeamEnabled = ref(Boolean(props.agentTeamEnabled));
const isSubagentStripExpanded = ref(true);
const questionAnswers = ref({});

const fileInputRef = ref(null);
const textareaRef = ref(null);
const messagesViewportRef = ref(null);

let hintTimerId = null;
let copyTimerId = null;
let copySessionTimerId = null;
let idSeq = 0;

const SAFE_REF_SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy textarea execCommand fallback.
  }
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return false;
  }
  let textarea = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    const hostParent = document.body || document.documentElement;
    if (!hostParent) return false;
    hostParent.appendChild(textarea);
    textarea.focus();
    textarea.select();
    if (typeof textarea.setSelectionRange === 'function') {
      textarea.setSelectionRange(0, value.length);
    }
    return typeof document.execCommand === 'function' ? Boolean(document.execCommand('copy')) : false;
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

function shortSessionId(id) {
  const raw = String(id || '').trim();
  if (raw.length <= 14) return raw;
  return `${raw.slice(0, 6)}…${raw.slice(-5)}`;
}

async function handleCopySessionId(sessionId) {
  const sid = String(sessionId || '').trim();
  if (!sid) return;
  await copyTextToClipboard(sid);
  copiedSessionId.value = sid;
  emit('copy-session-id', sid);
  if (copySessionTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copySessionTimerId);
    copySessionTimerId = null;
  }
  if (typeof setTimeout === 'function') {
    copySessionTimerId = setTimeout(() => {
      copiedSessionId.value = null;
      copySessionTimerId = null;
    }, 1800);
  }
}

const isSidebarEnabled = computed(() => Boolean(props.showSessionSidebar && props.mode !== 'compact'));

function normalizeSessionList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || item.sessionId || item.session_id || '').trim();
    if (!id) continue;
    const title = String(item.title || '').trim() || '新对话';
    const preview = String(item.preview || '').trim();
    const scopeLabel = String(item.scopeLabel || item.scope_label || '').trim();
    const appId = String(item.appId || item.app_id || '').trim();
    const rawCount = item.messageCount ?? item.message_count ?? item.turnCount ?? item.turn_count;
    const messageCount =
      typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 0
        ? Math.floor(rawCount)
        : null;
    const updatedAt = item.updatedAt ?? item.updated_at ?? null;
    const synced = Boolean(item.synced);
    const pinned = Boolean(item.pinned);
    const forkedFrom = String(item.forkedFrom || item.forked_from || '').trim();
    out.push({ id, title, preview, scopeLabel, appId, messageCount, updatedAt, synced, pinned, forkedFrom });
  }
  return out;
}

const normalizedSessions = computed(() => normalizeSessionList(props.sessions));
const normalizedArchivedSessions = computed(() => normalizeSessionList(props.archivedSessions));

watch(
  () => normalizedArchivedSessions.value.length,
  (len) => {
    if (len === 0 && showArchivedTab.value) {
      showArchivedTab.value = false;
    }
  }
);

const displayedSessions = computed(() => {
  const source = showArchivedTab.value ? normalizedArchivedSessions.value : normalizedSessions.value;
  const q = sessionSearchQuery.value.trim().toLowerCase();
  if (!q) return source;
  return source.filter((sess) => {
    const hay = `${sess.title} ${sess.preview} ${sess.scopeLabel} ${sess.appId}`.toLowerCase();
    return hay.includes(q);
  });
});

function requestDeleteSession(sess, fromArchived = false) {
  if (!sess || !sess.id) return;
  pendingDeleteSession.value = {
    id: sess.id,
    title: sess.title || '新对话',
    fromArchived: Boolean(fromArchived)
  };
}

function cancelDeleteSession() {
  pendingDeleteSession.value = null;
}

function confirmArchiveSession() {
  const target = pendingDeleteSession.value;
  pendingDeleteSession.value = null;
  if (!target?.id) return;
  emit('archive-session', target.id);
}

function confirmPermanentDeleteSession() {
  const target = pendingDeleteSession.value;
  pendingDeleteSession.value = null;
  if (!target?.id) return;
  emit('delete-session', target.id);
}

function toggleSidebar() {
  isSidebarCollapsed.value = !isSidebarCollapsed.value;
}

function handleSessionSearchInput(event) {
  sessionSearchQuery.value = event?.target?.value ?? '';
}

function formatSessionTime(ts) {
  if (!ts) return '';
  try {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    if (diffMs >= 0 && diffMs < 60_000) return '刚刚';
    if (diffMs >= 60_000 && diffMs < 3_600_000) {
      return `${Math.floor(diffMs / 60_000)}分钟前`;
    }
    const pad = (v) => String(v).padStart(2, '0');
    const sameYear = d.getFullYear() === now.getFullYear();
    const sameDay = sameYear && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) {
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    if (sameYear) {
      return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
    }
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  } catch {
    return '';
  }
}

const normalizedContextScopes = computed(() => {
  if (!Array.isArray(props.contextScopes)) return [];
  const out = [];
  for (const item of props.contextScopes) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    const label = String(item.label || '').trim();
    if (!id || !label) continue;
    out.push({
      id,
      label,
      group: String(item.group || '').trim(),
      appId: String(item.appId || item.app_id || '').trim(),
      projectKey: String(item.projectKey || item.project_key || '').trim(),
      description: String(item.description || '').trim(),
      badge: String(item.badge || '').trim(),
      raw: item
    });
  }
  return out;
});

const activeScopeId = computed(() => String(props.selectedScopeId || '').trim());

const activeScopeItem = computed(() => {
  if (!activeScopeId.value) return null;
  return normalizedContextScopes.value.find((s) => s.id === activeScopeId.value) || null;
});

const groupedContextScopes = computed(() => {
  const q = scopeSearchQuery.value.trim().toLowerCase();
  const list = q
    ? normalizedContextScopes.value.filter((scope) => {
        const hay = `${scope.label} ${scope.group} ${scope.description} ${scope.badge} ${scope.appId} ${scope.projectKey} ${scope.id}`.toLowerCase();
        return hay.includes(q);
      })
    : normalizedContextScopes.value;

  if (list.length === 0) return [];
  const hasNamedGroup = list.some((item) => Boolean(item.group));
  const groups = [];
  const groupMap = new Map();

  for (const item of list) {
    const groupLabel = item.group || (hasNamedGroup ? '其他' : '');
    const key = groupLabel || '__default__';
    let bucket = groupMap.get(key);
    if (!bucket) {
      bucket = { key, label: groupLabel, items: [] };
      groupMap.set(key, bucket);
      groups.push(bucket);
    }
    bucket.items.push(item);
  }
  return groups;
});

function handleScopeOutsideEvent(event) {
  if (!isScopeMenuOpen.value) return;
  const root = scopePickerRef.value;
  if (root && typeof root.contains === 'function' && event?.target && root.contains(event.target)) {
    return;
  }
  closeScopeMenu(false);
}

function handleScopeDocumentKeydown(event) {
  if (!isScopeMenuOpen.value) return;
  if (event?.key === 'Escape') {
    closeScopeMenu(true);
  }
}

function attachScopeListeners() {
  if (scopeListenersAttached) return;
  scopeListenersAttached = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', handleScopeOutsideEvent);
    document.addEventListener('click', handleScopeOutsideEvent);
    document.addEventListener('keydown', handleScopeDocumentKeydown);
  }
}

function detachScopeListeners() {
  if (!scopeListenersAttached) return;
  scopeListenersAttached = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('mousedown', handleScopeOutsideEvent);
    document.removeEventListener('click', handleScopeOutsideEvent);
    document.removeEventListener('keydown', handleScopeDocumentKeydown);
  }
}

function openScopeMenu() {
  if (props.disabled || normalizedContextScopes.value.length === 0) return;
  isScopeMenuOpen.value = true;
  scopeSearchQuery.value = '';
  attachScopeListeners();
  if (normalizedContextScopes.value.length > 5) {
    nextTick(() => {
      if (scopeSearchInputRef.value && typeof scopeSearchInputRef.value.focus === 'function') {
        try {
          scopeSearchInputRef.value.focus();
        } catch {
          // ignore headless focus errors
        }
      }
    });
  }
}

function closeScopeMenu(restoreFocus = false) {
  if (!isScopeMenuOpen.value) return;
  isScopeMenuOpen.value = false;
  scopeSearchQuery.value = '';
  detachScopeListeners();
  if (restoreFocus && scopeTriggerRef.value && typeof scopeTriggerRef.value.focus === 'function') {
    try {
      scopeTriggerRef.value.focus();
    } catch {
      // ignore headless focus errors
    }
  }
}

function toggleScopeMenu() {
  if (isScopeMenuOpen.value) {
    closeScopeMenu(false);
  } else {
    openScopeMenu();
  }
}

function handleScopeSearchInput(event) {
  scopeSearchQuery.value = event?.target?.value ?? '';
}

function selectScopeItem(scope) {
  if (!scope) return;
  const payload = scope.raw && typeof scope.raw === 'object' ? { ...scope.raw } : {
    id: scope.id,
    label: scope.label,
    ...(scope.group ? { group: scope.group } : {}),
    ...(scope.appId ? { appId: scope.appId } : {}),
    ...(scope.projectKey ? { projectKey: scope.projectKey } : {}),
    ...(scope.description ? { description: scope.description } : {}),
    ...(scope.badge ? { badge: scope.badge } : {})
  };
  emit('select-scope', payload);
  closeScopeMenu(false);
}

const normalizedMaxReferencedSessions = computed(() => {
  const num = Number(props.maxReferencedSessions);
  if (!Number.isFinite(num) || num < 1) return 4;
  return Math.min(8, Math.floor(num));
});

function normalizeReferencedIdList(list) {
  if (!Array.isArray(list)) return [];
  const limit = normalizedMaxReferencedSessions.value;
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const id = String(raw || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

internalReferencedSessionIds.value = normalizeReferencedIdList(props.referencedSessionIds);

watch(
  () => props.referencedSessionIds,
  (next) => {
    internalReferencedSessionIds.value = normalizeReferencedIdList(next);
  },
  { deep: true }
);

watch(
  () => props.executionMode,
  (next) => {
    internalExecutionMode.value = String(next || 'auto');
  }
);

watch(
  () => props.agentTeamEnabled,
  (next) => {
    internalAgentTeamEnabled.value = Boolean(next);
  }
);

const effectiveReferencedSessionIds = computed(() => internalReferencedSessionIds.value);
const effectiveExecutionMode = computed(() => internalExecutionMode.value);
const effectiveAgentTeamEnabled = computed(() => internalAgentTeamEnabled.value);

const pickableReferenceSessions = computed(() => {
  const activeId = String(props.activeSessionId || '').trim();
  const q = (refManualInput.value || refMentionQuery.value).trim().toLowerCase();
  const all = [...normalizedSessions.value, ...normalizedArchivedSessions.value].filter(
    (s) => s.id && s.id !== activeId
  );
  if (!q) return all;
  return all.filter((s) => `${s.title} ${s.id} ${s.scopeLabel}`.toLowerCase().includes(q));
});

const canAddManualRef = computed(() => {
  const candidate = refManualInput.value.trim();
  if (!candidate) return false;
  if (candidate === String(props.activeSessionId || '').trim()) return false;
  if (effectiveReferencedSessionIds.value.includes(candidate)) return false;
  return effectiveReferencedSessionIds.value.length < normalizedMaxReferencedSessions.value;
});

function resolveSessionRefLabel(refId) {
  const found =
    normalizedSessions.value.find((s) => s.id === refId) ||
    normalizedArchivedSessions.value.find((s) => s.id === refId);
  if (found && found.title) {
    return `${found.title} (${shortSessionId(refId)})`;
  }
  return shortSessionId(refId);
}

function setReferencedSessionIds(nextIds) {
  const normalized = normalizeReferencedIdList(nextIds);
  internalReferencedSessionIds.value = normalized;
  emit('update:referenced-session-ids', [...normalized]);
}

function addReferencedSessionId(rawId) {
  const id = String(rawId || '').trim();
  refPickerError.value = '';
  if (!id) return false;
  if (!SAFE_REF_SESSION_ID_RE.test(id)) {
    refPickerError.value = '会话 ID 格式无效（仅支持字母、数字及 . _ : -）';
    return false;
  }
  if (id === String(props.activeSessionId || '').trim()) {
    refPickerError.value = '无需引用当前正在对话的会话';
    return false;
  }
  if (effectiveReferencedSessionIds.value.includes(id)) {
    return true;
  }
  if (effectiveReferencedSessionIds.value.length >= normalizedMaxReferencedSessions.value) {
    refPickerError.value = `最多可引用 ${normalizedMaxReferencedSessions.value} 个会话`;
    return false;
  }
  setReferencedSessionIds([...effectiveReferencedSessionIds.value, id]);
  return true;
}

function removeReferencedSession(refId) {
  setReferencedSessionIds(effectiveReferencedSessionIds.value.filter((id) => id !== refId));
}

function stripTrailingMentionToken() {
  if (!openedRefByMention.value) return;
  draftInput.value = draftInput.value.replace(/(^|\s)@[A-Za-z0-9._:-]*$/, '$1');
  refMentionQuery.value = '';
  openedRefByMention.value = false;
}

function toggleReferencedSession(sessionId) {
  if (effectiveReferencedSessionIds.value.includes(sessionId)) {
    removeReferencedSession(sessionId);
  } else {
    if (addReferencedSessionId(sessionId)) {
      stripTrailingMentionToken();
      refManualInput.value = '';
    }
  }
}

function addManualReferencedSession() {
  const candidate = refManualInput.value.trim();
  if (!candidate) return;
  if (addReferencedSessionId(candidate)) {
    refManualInput.value = '';
    refPickerError.value = '';
    stripTrailingMentionToken();
  }
}

function handleRefInput(event) {
  refManualInput.value = event?.target?.value ?? '';
  refPickerError.value = '';
}

function handleRefPickerOutsideEvent(event) {
  if (!isRefPickerOpen.value) return;
  const root = refPickerRef.value;
  if (root && typeof root.contains === 'function' && event?.target && root.contains(event.target)) {
    return;
  }
  if (textareaRef.value && event?.target === textareaRef.value && openedRefByMention.value) {
    return;
  }
  closeRefPicker(false);
}

function handleRefPickerDocumentKeydown(event) {
  if (!isRefPickerOpen.value) return;
  if (event?.key === 'Escape') {
    closeRefPicker(true);
  }
}

function attachRefPickerListeners() {
  if (refPickerListenersAttached) return;
  refPickerListenersAttached = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', handleRefPickerOutsideEvent);
    document.addEventListener('click', handleRefPickerOutsideEvent);
    document.addEventListener('keydown', handleRefPickerDocumentKeydown);
  }
}

function detachRefPickerListeners() {
  if (!refPickerListenersAttached) return;
  refPickerListenersAttached = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('mousedown', handleRefPickerOutsideEvent);
    document.removeEventListener('click', handleRefPickerOutsideEvent);
    document.removeEventListener('keydown', handleRefPickerDocumentKeydown);
  }
}

function openRefPicker(fromMention = false) {
  if (props.disabled || !props.allowSessionReferences) return;
  isRefPickerOpen.value = true;
  openedRefByMention.value = Boolean(fromMention);
  refPickerError.value = '';
  attachRefPickerListeners();
  if (!fromMention) {
    nextTick(() => {
      if (refInputRef.value && typeof refInputRef.value.focus === 'function') {
        try {
          refInputRef.value.focus();
        } catch {
          // ignore headless focus errors
        }
      }
    });
  }
}

function closeRefPicker(restoreFocus = false) {
  if (!isRefPickerOpen.value) return;
  isRefPickerOpen.value = false;
  openedRefByMention.value = false;
  refMentionQuery.value = '';
  refPickerError.value = '';
  detachRefPickerListeners();
  if (restoreFocus && refTriggerRef.value && typeof refTriggerRef.value.focus === 'function') {
    try {
      refTriggerRef.value.focus();
    } catch {
      // ignore headless focus errors
    }
  }
}

function toggleRefPicker() {
  if (isRefPickerOpen.value) {
    closeRefPicker(false);
  } else {
    openRefPicker(false);
  }
}

function selectExecutionMode(mode) {
  if (props.disabled) return;
  internalExecutionMode.value = mode;
  emit('update:execution-mode', mode);
}

function toggleAgentTeam() {
  if (props.disabled) return;
  const next = !internalAgentTeamEnabled.value;
  internalAgentTeamEnabled.value = next;
  emit('update:agent-team-enabled', next);
}

const normalizedPendingApproval = computed(() => {
  const raw = props.pendingApproval;
  if (!raw || typeof raw !== 'object') return null;
  const approvalId = String(raw.approvalId || raw.approval_id || raw.id || '').trim();
  const toolName = String(raw.toolName || raw.tool_name || raw.tool || '').trim();
  if (!approvalId || !toolName) return null;
  const summary = String(raw.summary || raw.reason || raw.description || '').trim();
  const riskLevel = String(raw.riskLevel || raw.risk_level || '').trim();
  let argumentsText = '';
  if (raw.arguments && typeof raw.arguments === 'object') {
    try {
      const serialized = JSON.stringify(raw.arguments, null, 2);
      if (serialized && serialized !== '{}') {
        argumentsText = serialized.slice(0, 600);
      }
    } catch {
      // ignore serialization failure
    }
  }
  return { approvalId, toolName, summary, riskLevel, argumentsText };
});

function submitApprovalDecision(outcome) {
  const appr = normalizedPendingApproval.value;
  if (!appr) return;
  emit('approval-decision', { approvalId: appr.approvalId, outcome });
}

const normalizedPendingQuestion = computed(() => {
  const raw = props.pendingQuestion;
  if (!raw || typeof raw !== 'object') return null;
  const requestId = String(raw.requestId || raw.request_id || raw.id || '').trim();
  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
  if (!requestId || rawQuestions.length === 0) return null;
  const questions = rawQuestions
    .filter((q) => q && typeof q === 'object')
    .map((q, idx) => {
      const id = String(q.id || `q_${idx + 1}`).trim();
      const prompt = String(q.prompt || q.question || '').trim();
      const header = String(q.header || '').trim();
      const multiSelect = Boolean(q.multiSelect ?? q.multi_select);
      const allowFreeText = q.allowFreeText !== false && q.allow_free_text !== false;
      const options = Array.isArray(q.options)
        ? q.options
            .map((opt) => {
              if (typeof opt === 'string') {
                return { label: opt, value: opt };
              }
              if (!opt || typeof opt !== 'object') return null;
              const label = String(opt.label || opt.title || opt.value || opt.id || '').trim();
              const value = String(opt.value || opt.id || label).trim();
              return label ? { label, value } : null;
            })
            .filter(Boolean)
        : [];
      return { id, prompt, header, multiSelect, allowFreeText, options };
    })
    .filter((q) => q.prompt);
  if (questions.length === 0) return null;
  return {
    requestId,
    title: String(raw.title || '').trim(),
    description: String(raw.description || '').trim(),
    questions
  };
});

watch(
  () => normalizedPendingQuestion.value?.requestId,
  () => {
    questionAnswers.value = {};
  }
);

function isQuestionOptionSelected(questionId, value, multiSelect) {
  const current = questionAnswers.value[questionId];
  if (multiSelect) {
    return Array.isArray(current) && current.includes(value);
  }
  return current === value;
}

function toggleQuestionOption(questionId, value, multiSelect) {
  const next = { ...questionAnswers.value };
  if (multiSelect) {
    const prev = Array.isArray(next[questionId]) ? [...next[questionId]] : [];
    const idx = prev.indexOf(value);
    if (idx >= 0) prev.splice(idx, 1);
    else prev.push(value);
    next[questionId] = prev;
  } else {
    next[questionId] = value;
  }
  questionAnswers.value = next;
}

function handleQuestionTextInput(questionId, event) {
  questionAnswers.value = {
    ...questionAnswers.value,
    [questionId]: event?.target?.value ?? ''
  };
}

function submitQuestionResponse(cancelled) {
  const q = normalizedPendingQuestion.value;
  if (!q) return;
  emit('question-response', {
    requestId: q.requestId,
    answers: cancelled ? {} : { ...questionAnswers.value },
    cancelled: Boolean(cancelled)
  });
}

const normalizedSubagentActivities = computed(() => {
  if (!Array.isArray(props.subagentActivities)) return [];
  return props.subagentActivities
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => ({
      subagentId: String(item.subagentId || item.subagent_id || item.child_session_id || item.childSessionId || item.id || `sub-${idx}`),
      role: String(item.role || item.name || '').trim(),
      title: String(item.title || item.label || item.name || '').trim(),
      task: String(item.task || '').trim(),
      status: String(item.status || item.stop_reason || item.stopReason || 'running').trim(),
      summary: String(item.summary || item.error || '').trim()
    }));
});

const normalizedTeamTasks = computed(() => {
  if (!Array.isArray(props.teamTasks)) return [];
  return props.teamTasks
    .filter((item) => item && typeof item === 'object')
    .map((raw, idx) => {
      const item = raw.task && typeof raw.task === 'object' ? { ...raw, ...raw.task } : raw;
      return {
        taskId: String(item.taskId || item.task_id || item.id || `task-${idx}`),
        title: String(item.title || item.subject || '').trim(),
        assignee: String(item.assignee || item.owner_name || item.owner_id || item.owner || '').trim(),
        status: String(item.status || 'pending').trim(),
        summary: String(item.summary || item.description || '').trim(),
        progress: typeof item.progress === 'number' && Number.isFinite(item.progress)
          ? Math.max(0, Math.min(100, Math.round(item.progress)))
          : null
      };
    });
});

function formatActivityStatus(status) {
  switch (String(status || '').toLowerCase()) {
    case 'running':
    case 'in_progress':
      return '进行中';
    case 'completed':
      return '已完成';
    case 'failed':
      return '失败';
    case 'cancelled':
      return '已取消';
    case 'blocked':
      return '阻塞';
    default:
      return '待开始';
  }
}

const EMPTY_ATTRS = Object.freeze({});

const normalizedPrefix = computed(() => {
  const raw = String(props.testIdPrefix || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return raw || 'copilot';
});
const isCopilotPrefix = computed(() => normalizedPrefix.value === 'copilot');
const resolvedEmptySub = computed(() => String(props.emptySub || props.emptySubtitle || '').trim());

function customPrefixBind(suffix, value) {
  if (isCopilotPrefix.value || normalizedPrefix.value === 'chatbox') return EMPTY_ATTRS;
  if (value === undefined || value === null || value === false) return EMPTY_ATTRS;
  return { [`data-${normalizedPrefix.value}-${suffix}`]: value };
}

function customPrefixActionBind(act) {
  if (isCopilotPrefix.value || normalizedPrefix.value === 'chatbox' || !act) return EMPTY_ATTRS;
  const out = {};
  if (act.type !== undefined && act.type !== null) {
    out[`data-${normalizedPrefix.value}-action`] = act.type;
  }
  if (act.target !== undefined && act.target !== null) {
    out[`data-${normalizedPrefix.value}-target`] = act.target;
  }
  return out;
}
const normalizedMaxAttachments = computed(() => {
  const num = Number(props.maxAttachments);
  if (!Number.isFinite(num) || num < 1) return 4;
  return Math.min(12, Math.floor(num));
});
const canSend = computed(() => {
  if (props.disabled || props.loading || props.streaming) return false;
  return draftInput.value.trim().length > 0 || pendingAttachments.value.length > 0;
});

function makeId(prefix = 'att') {
  idSeq += 1;
  return `${prefix}-${Date.now()}-${idSeq}-${Math.random().toString(36).slice(2, 6)}`;
}

function sanitizeClassToken(value) {
  return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
}

function safeImageDataUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || !SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return '';
  return trimmed;
}

function sanitizeTextExcerpt(raw) {
  if (typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(SCRIPT_BLOCK_RE, '')
    .replace(SCRIPT_TAG_RE, '')
    .replace(UNSAFE_SCHEME_RE, '')
    .replace(SECRET_TOKEN_RE, '[REDACTED]')
    .replace(/\r\n/g, '\n')
    .trim();
  if (cleaned.length > MAX_TEXT_EXCERPT_CHARS) {
    const suffix = '\n…(已截断)';
    cleaned = cleaned.slice(0, MAX_TEXT_EXCERPT_CHARS - suffix.length) + suffix;
  }
  return cleaned;
}

function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(ts) {
  if (!ts) return '';
  try {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

function makeTimestampStamp() {
  const now = new Date();
  const pad = (v) => String(v).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function isLlmEngine(engine) {
  const s = String(engine || '').toLowerCase();
  return s.includes('deepseek') || s.includes('llm') || s.includes('agent') || s.includes('dsh');
}

function formatEngineLabel(engine) {
  const raw = String(engine || '').trim();
  if (!raw) return '';
  if (raw === 'deepseek-agent') return 'DeepSeek Agent';
  if (raw === 'local-diagnostic-fallback') return '工作区只读诊断';
  if (raw === 'runtime-local-fallback') return '运行态智能诊断';
  return raw;
}

function getFileExtension(name) {
  const str = String(name || '').trim();
  const idx = str.lastIndexOf('.');
  if (idx < 0 || idx === str.length - 1) return '';
  return str.slice(idx + 1).toLowerCase();
}

function estimateBase64Bytes(dataUrl) {
  const idx = String(dataUrl || '').indexOf(',');
  if (idx < 0) return 0;
  const b64 = dataUrl.slice(idx + 1).replace(/\s+/g, '');
  return Math.max(0, Math.round((b64.length * 3) / 4));
}

function showCaptureHint(message = CAPTURE_FALLBACK_HINT) {
  captureHint.value = message;
  if (hintTimerId && typeof clearTimeout === 'function') {
    clearTimeout(hintTimerId);
    hintTimerId = null;
  }
  if (typeof setTimeout === 'function') {
    hintTimerId = setTimeout(() => {
      captureHint.value = '';
      hintTimerId = null;
    }, 6000);
  }
}

function clearCaptureHint() {
  captureHint.value = '';
  if (hintTimerId && typeof clearTimeout === 'function') {
    clearTimeout(hintTimerId);
    hintTimerId = null;
  }
}

function readFileAsDataUrl(file) {
  if (file && typeof file.data_url === 'string' && safeImageDataUrl(file.data_url)) {
    return Promise.resolve(file.data_url);
  }
  if (typeof FileReader === 'undefined') {
    return Promise.reject(new Error('当前运行环境不支持 FileReader 读取文件'));
  }
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.readAsDataURL(file);
    } catch (err) {
      reject(err);
    }
  });
}

function readFileAsText(file) {
  if (file && typeof file.text === 'function') {
    return file.text();
  }
  if (typeof FileReader === 'undefined') {
    return Promise.reject(new Error('当前运行环境不支持 FileReader 读取文本'));
  }
  return new Promise((resolve, reject) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('文本文件读取失败'));
      reader.readAsText(file, 'utf-8');
    } catch (err) {
      reject(err);
    }
  });
}

async function downscaleImageDataUrlIfNeeded(dataUrl, mimeType = 'image/png') {
  const valid = safeImageDataUrl(dataUrl);
  if (!valid) return { dataUrl: '', mimeType };
  if (
    typeof document === 'undefined' ||
    typeof document.createElement !== 'function' ||
    typeof Image === 'undefined'
  ) {
    return { dataUrl: valid, mimeType };
  }
  if (mimeType === 'image/gif') {
    return { dataUrl: valid, mimeType };
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 0;
          const h = img.naturalHeight || img.height || 0;
          if (!w || !h || (w <= MAX_IMAGE_EDGE_PX && h <= MAX_IMAGE_EDGE_PX)) {
            resolve({ dataUrl: valid, mimeType });
            return;
          }
          const scale = Math.min(MAX_IMAGE_EDGE_PX / w, MAX_IMAGE_EDGE_PX / h);
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext && canvas.getContext('2d');
          if (!ctx) {
            resolve({ dataUrl: valid, mimeType });
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const outMime = mimeType === 'image/jpeg' || mimeType === 'image/webp' ? mimeType : 'image/png';
          const outUrl = canvas.toDataURL(outMime, outMime === 'image/png' ? undefined : 0.88);
          resolve({ dataUrl: safeImageDataUrl(outUrl) || valid, mimeType: outMime });
        } catch {
          resolve({ dataUrl: valid, mimeType });
        }
      };
      img.onerror = () => resolve({ dataUrl: valid, mimeType });
      img.src = valid;
    } catch {
      resolve({ dataUrl: valid, mimeType });
    }
  });
}

async function processSingleFile(file, fallbackName = '') {
  if (!file) return null;
  const rawName = String(file.name || fallbackName || '未命名附件').trim() || '未命名附件';
  const rawMime = String(file.type || '').toLowerCase().trim();
  const ext = getFileExtension(rawName);
  const sizeBytes = Number.isFinite(Number(file.size)) ? Number(file.size) : 0;

  // 1. Image attachment
  const isImage =
    IMAGE_MIME_TYPES.has(rawMime) ||
    (!rawMime && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext));
  if (isImage) {
    if (sizeBytes > MAX_BINARY_FILE_BYTES) {
      return { error: `图片「${rawName}」超过 10MB 限制` };
    }
    const normalizedMime =
      rawMime === 'image/jpg'
        ? 'image/jpeg'
        : IMAGE_MIME_TYPES.has(rawMime)
          ? rawMime
          : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'webp'
              ? 'image/webp'
              : ext === 'gif'
                ? 'image/gif'
                : 'image/png';
    const rawDataUrl = await readFileAsDataUrl(file);
    const { dataUrl, mimeType } = await downscaleImageDataUrlIfNeeded(rawDataUrl, normalizedMime);
    if (!dataUrl) {
      return { error: `图片「${rawName}」格式不受支持或内容无效` };
    }
    return {
      attachment: {
        id: makeId('img'),
        name: rawName,
        mime_type: mimeType,
        size_bytes: sizeBytes || estimateBase64Bytes(dataUrl),
        kind: 'image',
        data_url: dataUrl
      }
    };
  }

  // 2. Text / code / structured data file
  const isText = TEXT_EXTENSIONS.has(ext) || TEXT_MIMES.has(rawMime);
  if (isText) {
    if (sizeBytes > MAX_TEXT_FILE_BYTES) {
      return { error: `文本文件「${rawName}」超过 2MB 限制` };
    }
    const rawText = await readFileAsText(file);
    const excerpt = sanitizeTextExcerpt(rawText);
    return {
      attachment: {
        id: makeId('txt'),
        name: rawName,
        mime_type: rawMime || 'text/plain',
        size_bytes: sizeBytes || rawText.length,
        kind: 'text',
        text_excerpt: excerpt
      }
    };
  }

  // 3. Binary document metadata (.pdf, .docx, .xlsx)
  const isBinaryDoc =
    BINARY_DOC_EXTENSIONS.has(ext) ||
    Array.from(BINARY_DOC_MIMES.values()).includes(rawMime);
  if (isBinaryDoc) {
    if (sizeBytes > MAX_BINARY_FILE_BYTES) {
      return { error: `文档「${rawName}」超过 10MB 限制` };
    }
    const resolvedMime = rawMime || BINARY_DOC_MIMES.get(ext) || 'application/octet-stream';
    return {
      attachment: {
        id: makeId('doc'),
        name: rawName,
        mime_type: resolvedMime,
        size_bytes: sizeBytes,
        kind: 'file'
      }
    };
  }

  return { error: `暂不支持附件类型「${rawName}」` };
}

async function addFiles(fileList, defaultBaseName = '') {
  if (!props.allowAttachments || props.disabled) return [];
  const files = Array.from(fileList || []).filter(Boolean);
  if (files.length === 0) return [];

  attachmentError.value = '';
  const errors = [];
  const added = [];
  const maxCount = normalizedMaxAttachments.value;

  for (let i = 0; i < files.length; i += 1) {
    if (pendingAttachments.value.length >= maxCount) {
      errors.push(`最多可附加 ${maxCount} 个附件，超出部分已忽略`);
      break;
    }
    const file = files[i];
    const fallbackName = defaultBaseName
      ? `${defaultBaseName}-${makeTimestampStamp()}${files.length > 1 ? `-${i + 1}` : ''}.png`
      : '';
    try {
      const result = await processSingleFile(file, fallbackName);
      if (result?.error) {
        errors.push(result.error);
      } else if (result?.attachment) {
        pendingAttachments.value = [...pendingAttachments.value, result.attachment];
        added.push(result.attachment);
      }
    } catch (err) {
      errors.push(err?.message || `读取附件「${file?.name || '文件'}」失败`);
    }
  }

  if (errors.length > 0) {
    attachmentError.value = errors[0];
  }
  return added;
}

function removeAttachment(attId) {
  pendingAttachments.value = pendingAttachments.value.filter((a) => a.id !== attId);
  if (lightboxAttachment.value && lightboxAttachment.value.id === attId) {
    closeLightbox();
  }
}

function clearPendingAttachments() {
  pendingAttachments.value = [];
  attachmentError.value = '';
}

function triggerFilePicker() {
  if (!props.allowAttachments || props.disabled || props.loading || props.streaming) return;
  if (fileInputRef.value && typeof fileInputRef.value.click === 'function') {
    fileInputRef.value.click();
  }
}

async function handleFileInputChange(event) {
  const input = event?.target;
  const files = input?.files;
  if (files && files.length > 0) {
    await addFiles(files);
  }
  if (input && 'value' in input) {
    try {
      input.value = '';
    } catch {
      // ignore in synthetic test inputs
    }
  }
}

async function handlePaste(event) {
  if (!props.allowAttachments || props.disabled) return;
  const items = event?.clipboardData?.items;
  if (!items || !items.length) return;
  const imageFiles = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item && typeof item.type === 'string' && item.type.toLowerCase().startsWith('image/')) {
      const file = typeof item.getAsFile === 'function' ? item.getAsFile() : item.file || null;
      if (file) imageFiles.push(file);
    }
  }
  if (imageFiles.length === 0) return;
  if (typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  await addFiles(imageFiles, '粘贴截图');
}

function handleDragEnter(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (!props.allowAttachments || props.disabled) return;
  dragDepth.value += 1;
  isDragActive.value = true;
}

function handleDragOver(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  if (!props.allowAttachments || props.disabled) return;
  isDragActive.value = true;
}

function handleDragLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1);
  if (dragDepth.value === 0) {
    isDragActive.value = false;
  }
}

async function handleDrop(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  dragDepth.value = 0;
  isDragActive.value = false;
  if (!props.allowAttachments || props.disabled) return;
  const files = event?.dataTransfer?.files;
  if (files && files.length > 0) {
    await addFiles(files);
  }
}

function tryCaptureCanvasBySelector() {
  if (!props.captureTargetSelector) return null;
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null;
  try {
    const el = document.querySelector(props.captureTargetSelector);
    if (!el || typeof el.toDataURL !== 'function') return null;
    const rawUrl = el.toDataURL('image/png');
    const valid = safeImageDataUrl(rawUrl);
    if (!valid) return null;
    return {
      id: makeId('shot'),
      name: `页面截图-${makeTimestampStamp()}.png`,
      mime_type: 'image/png',
      size_bytes: estimateBase64Bytes(valid),
      kind: 'image',
      data_url: valid
    };
  } catch {
    return null;
  }
}

async function captureScreenshot() {
  if (!props.allowScreenshot || props.disabled || props.loading || props.streaming || capturingScreenshot.value) {
    return null;
  }
  if (pendingAttachments.value.length >= normalizedMaxAttachments.value) {
    attachmentError.value = `最多可附加 ${normalizedMaxAttachments.value} 个附件`;
    return null;
  }

  attachmentError.value = '';
  clearCaptureHint();

  const canDisplayMedia =
    typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function' &&
    typeof document !== 'undefined' &&
    typeof document.createElement === 'function';

  if (!canDisplayMedia) {
    const canvasShot = tryCaptureCanvasBySelector();
    if (canvasShot) {
      pendingAttachments.value = [...pendingAttachments.value, canvasShot];
      return canvasShot;
    }
    showCaptureHint(CAPTURE_FALLBACK_HINT);
    return null;
  }

  capturingScreenshot.value = true;
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { preferCurrentTab: true },
      audio: false
    });
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    await new Promise((resolve, reject) => {
      let settled = false;
      let timerId = null;
      const done = (fn, arg) => {
        if (settled) return;
        settled = true;
        if (timerId && typeof clearTimeout === 'function') {
          clearTimeout(timerId);
          timerId = null;
        }
        fn(arg);
      };
      video.onloadedmetadata = () => done(resolve);
      video.onerror = () => done(reject, new Error('无法读取屏幕画面帧'));
      if (video.readyState >= 2) {
        done(resolve);
        return;
      }
      if (typeof setTimeout === 'function') {
        timerId = setTimeout(() => done(resolve), 1500);
      }
    });

    if (typeof video.play === 'function') {
      await video.play().catch(() => {});
    }

    const srcW = Number(video.videoWidth) || MAX_IMAGE_EDGE_PX;
    const srcH = Number(video.videoHeight) || Math.round((srcW * 9) / 16);
    const scale = srcW > MAX_IMAGE_EDGE_PX ? MAX_IMAGE_EDGE_PX / srcW : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) {
      throw new Error('当前浏览器不支持离屏画布截图');
    }
    ctx.drawImage(video, 0, 0, targetW, targetH);

    let mimeType = 'image/png';
    let dataUrl = canvas.toDataURL('image/png');
    if (dataUrl.length > 1_200_000) {
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.85);
      if (safeImageDataUrl(jpegUrl)) {
        dataUrl = jpegUrl;
        mimeType = 'image/jpeg';
      }
    }

    const validUrl = safeImageDataUrl(dataUrl);
    if (!validUrl) {
      throw new Error('截图数据无效');
    }

    const ext = mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const shot = {
      id: makeId('shot'),
      name: `页面截图-${makeTimestampStamp()}.${ext}`,
      mime_type: mimeType,
      size_bytes: estimateBase64Bytes(validUrl),
      kind: 'image',
      data_url: validUrl
    };
    pendingAttachments.value = [...pendingAttachments.value, shot];
    return shot;
  } catch {
    showCaptureHint(CAPTURE_FALLBACK_HINT);
    return null;
  } finally {
    if (stream && typeof stream.getTracks === 'function') {
      try {
        for (const track of stream.getTracks()) {
          if (track && typeof track.stop === 'function') {
            track.stop();
          }
        }
      } catch {
        // ignore stop errors
      }
    }
    capturingScreenshot.value = false;
  }
}

function buildSendPayload(overridePrompt = '') {
  const prompt = String(overridePrompt || draftInput.value || '').trim();
  const attachments = pendingAttachments.value.map((item) => ({ ...item }));
  if (props.allowSessionReferences && effectiveReferencedSessionIds.value.length > 0) {
    return {
      prompt,
      attachments,
      referencedSessionIds: [...effectiveReferencedSessionIds.value]
    };
  }
  return { prompt, attachments };
}

function handleFormSubmit(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  submitPrimary();
}

function handleSubmitButtonClick(event) {
  if (event && typeof event.preventDefault === 'function') {
    event.preventDefault();
  }
  submitPrimary();
}

function handleTextareaInput(event) {
  const nextVal = event?.target?.value ?? '';
  draftInput.value = nextVal;
  if (props.allowSessionReferences && normalizedSessions.value.length > 0) {
    const match = /(?:^|\s)@([A-Za-z0-9._:-]*)$/.exec(nextVal);
    if (match) {
      refMentionQuery.value = match[1] || '';
      if (!isRefPickerOpen.value) {
        openRefPicker(true);
      }
    } else if (openedRefByMention.value && isRefPickerOpen.value) {
      closeRefPicker(false);
    }
  }
}

function handleTextareaKeydown(event) {
  if (!event) return;
  const isPlainEnter = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing;
  const isModEnter = event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.isComposing;
  if (isPlainEnter || isModEnter) {
    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (isModEnter && props.keepDraftOnShortcut) {
      const savedDraft = draftInput.value;
      submitPrimary();
      draftInput.value = savedDraft;
    } else {
      submitPrimary();
    }
  }
}

function submitPrimary() {
  if (!canSend.value) return;
  const payload = buildSendPayload();
  draftInput.value = '';
  pendingAttachments.value = [];
  attachmentError.value = '';
  emit('send', payload);
}

function submitSecondary() {
  if (!canSend.value) return;
  const payload = buildSendPayload();
  draftInput.value = '';
  pendingAttachments.value = [];
  attachmentError.value = '';
  emit('secondary-send', payload);
}

function handleStarterClick(starter) {
  if (props.disabled || props.loading || props.streaming) return;
  const prompt = String(starter?.prompt || '').trim();
  if (!prompt) return;
  const attachments = pendingAttachments.value.map((item) => ({ ...item }));
  pendingAttachments.value = [];
  attachmentError.value = '';
  const payload =
    props.allowSessionReferences && effectiveReferencedSessionIds.value.length > 0
      ? { prompt, attachments, referencedSessionIds: [...effectiveReferencedSessionIds.value] }
      : { prompt, attachments };
  emit('send', payload);
}

async function copyMessageContent(msg, msgIdx) {
  const text = String(msg?.content || '');
  if (!text) return;
  const key = msg?.id || msgIdx;
  await copyTextToClipboard(text);
  copiedMsgId.value = key;
  if (copyTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copyTimerId);
    copyTimerId = null;
  }
  if (typeof setTimeout === 'function') {
    copyTimerId = setTimeout(() => {
      copiedMsgId.value = null;
      copyTimerId = null;
    }, 1800);
  }
}

function openLightbox(att) {
  if (!att || !safeImageDataUrl(att.data_url)) return;
  lightboxAttachment.value = att;
}

function closeLightbox() {
  lightboxAttachment.value = null;
}

function focusInput() {
  if (textareaRef.value && typeof textareaRef.value.focus === 'function') {
    textareaRef.value.focus();
  }
}

const hasStreamingMessage = computed(
  () => Array.isArray(props.messages) && props.messages.some((m) => Boolean(m?.streaming))
);

const lastMessageSignature = computed(() => {
  const list = props.messages;
  if (!Array.isArray(list) || list.length === 0) return '';
  const last = list[list.length - 1];
  return `${last?.id || ''}:${String(last?.content || '').length}:${last?.statusText || ''}:${last?.streaming ? 1 : 0}`;
});

function handleBodyScroll() {
  const el = messagesViewportRef.value;
  if (!el || typeof el.scrollHeight !== 'number' || typeof el.clientHeight !== 'number') {
    isNearBottom.value = true;
    return;
  }
  const distanceFromBottom = el.scrollHeight - (Number(el.scrollTop || 0) + el.clientHeight);
  isNearBottom.value = distanceFromBottom <= 64;
}

async function scrollToBottomIfPinned(force = false) {
  await nextTick();
  if (!force && !isNearBottom.value) return;
  const el = messagesViewportRef.value;
  if (el && typeof el.scrollHeight === 'number') {
    try {
      el.scrollTop = el.scrollHeight;
    } catch {
      // ignore in synthetic nodes
    }
  }
}

watch(
  () => props.messages.length,
  async (nextLen, prevLen) => {
    const grew = nextLen > (prevLen || 0);
    if (grew) {
      const last = props.messages[nextLen - 1];
      if (last?.role === 'user') {
        isNearBottom.value = true;
      }
    }
    await scrollToBottomIfPinned(grew && isNearBottom.value);
  }
);

watch(
  () => [lastMessageSignature.value, props.loading, props.streaming],
  async () => {
    await scrollToBottomIfPinned(false);
  }
);

watch(
  () => [props.disabled, normalizedContextScopes.value.length],
  ([isDisabled, scopeCount]) => {
    if (isDisabled || scopeCount === 0) {
      closeScopeMenu(false);
    }
  }
);

onBeforeUnmount(() => {
  detachScopeListeners();
  detachRefPickerListeners();
  if (hintTimerId && typeof clearTimeout === 'function') {
    clearTimeout(hintTimerId);
    hintTimerId = null;
  }
  if (copyTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copyTimerId);
    copyTimerId = null;
  }
  if (copySessionTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copySessionTimerId);
    copySessionTimerId = null;
  }
});

defineExpose({
  draftInput,
  pendingAttachments,
  lightboxAttachment,
  captureHint,
  attachmentError,
  isNearBottom,
  isSidebarCollapsed,
  isScopeMenuOpen,
  isRefPickerOpen,
  copiedSessionId,
  toggleSidebar,
  closeScopeMenu,
  closeRefPicker,
  copyTextToClipboard,
  addFiles,
  removeAttachment,
  clearPendingAttachments,
  captureScreenshot,
  openLightbox,
  closeLightbox,
  focusInput,
  sanitizeTextExcerpt
});
</script>

<style scoped>
.fyra-chatbox {
  --cb-bg: var(--wb-surface, #ffffff);
  --cb-surface-subtle: var(--wb-surface-muted, #f8fafc);
  --cb-surface-elevated: #ffffff;
  --cb-border: var(--wb-border, #e2e8f0);
  --cb-border-strong: var(--wb-border-strong, #cbd5e1);
  --cb-text: var(--wb-text, #0f172a);
  --cb-text-secondary: var(--wb-text-secondary, #475569);
  --cb-text-muted: var(--wb-text-muted, #64748b);
  --cb-primary: var(--wb-primary, #387ffc);
  --cb-primary-hover: #2563eb;
  --cb-primary-soft: var(--wb-primary-soft, #eff6ff);
  --cb-header-bg: linear-gradient(90deg, rgba(56, 127, 252, 0.06), rgba(124, 58, 237, 0.04));
  --cb-user-bg: var(--wb-primary-soft, #eff6ff);
  --cb-user-border: rgba(56, 127, 252, 0.28);
  --cb-assistant-bg: var(--wb-surface-muted, #f8fafc);
  --cb-error-bg: #fef2f2;
  --cb-error-border: #fecaca;
  --cb-error-text: #dc2626;
  --cb-toast-bg: #eff6ff;
  --cb-toast-border: #bfdbfe;
  --cb-toast-text: #1d4ed8;
  --cb-notice-bg: #fffbeb;
  --cb-notice-border: #fde68a;
  --cb-notice-text: #b45309;

  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  box-sizing: border-box;
  background: var(--cb-bg);
  color: var(--cb-text);
  border-radius: 12px;
  border: 1px solid var(--cb-border);
  overflow: hidden;
  font-size: 13px;
}

.fyra-chatbox *,
.fyra-chatbox *::before,
.fyra-chatbox *::after {
  box-sizing: border-box;
}

.fyra-chatbox.is-full {
  min-height: 360px;
}

.fyra-chatbox.is-compact {
  min-height: 260px;
  border-radius: 10px;
  font-size: 12px;
}

.fyra-chatbox.is-dark {
  --cb-bg: #111827;
  --cb-surface-subtle: #1e293b;
  --cb-surface-elevated: #0f172a;
  --cb-border: #273449;
  --cb-border-strong: #3b4b63;
  --cb-text: #f1f5f9;
  --cb-text-secondary: #cbd5e1;
  --cb-text-muted: #94a3b8;
  --cb-primary: #387ffc;
  --cb-primary-hover: #60a5fa;
  --cb-primary-soft: rgba(56, 127, 252, 0.16);
  --cb-header-bg: linear-gradient(90deg, rgba(56, 127, 252, 0.14), rgba(124, 58, 237, 0.08));
  --cb-user-bg: rgba(56, 127, 252, 0.16);
  --cb-user-border: rgba(96, 165, 250, 0.35);
  --cb-assistant-bg: #182234;
  --cb-error-bg: rgba(220, 38, 38, 0.14);
  --cb-error-border: rgba(248, 113, 113, 0.35);
  --cb-error-text: #fca5a5;
  --cb-toast-bg: rgba(56, 127, 252, 0.15);
  --cb-toast-border: rgba(96, 165, 250, 0.35);
  --cb-toast-text: #93c5fd;
  --cb-notice-bg: rgba(217, 119, 6, 0.16);
  --cb-notice-border: rgba(251, 191, 36, 0.35);
  --cb-notice-text: #fcd34d;
}

.fyra-chatbox.is-dragging {
  border-color: var(--cb-primary);
  box-shadow: 0 0 0 2px rgba(56, 127, 252, 0.2);
}

.fyra-cb-drop-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(2px);
  pointer-events: none;
}

.fyra-cb-drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 22px 28px;
  border-radius: 12px;
  border: 2px dashed var(--cb-primary);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  text-align: center;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
}

.fyra-cb-drop-icon {
  font-size: 24px;
}

.fyra-cb-drop-title {
  font-size: 14px;
  font-weight: 700;
}

.fyra-cb-drop-sub {
  font-size: 12px;
  color: var(--cb-text-muted);
}

/* Header */
.fyra-cb-header {
  position: relative;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--cb-border);
  background: var(--cb-header-bg);
  flex-shrink: 0;
}

.fyra-chatbox.is-compact .fyra-cb-header {
  padding: 9px 12px;
  flex-wrap: nowrap;
  gap: 8px;
}

.fyra-cb-header-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
  flex: 1 1 auto;
}

.fyra-chatbox.is-compact .fyra-cb-header-left {
  flex-direction: column;
  align-items: flex-start;
  flex-wrap: nowrap;
  gap: 2px;
}

.fyra-cb-title-group {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  max-width: 100%;
}

.fyra-cb-brand-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--cb-primary);
  box-shadow: 0 0 0 2px var(--cb-primary-soft);
  flex-shrink: 0;
}

.fyra-cb-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--cb-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-subtitle {
  font-size: 11.5px;
  color: var(--cb-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.fyra-cb-subtitle.is-compact-sub {
  display: block;
  font-size: 11px;
  line-height: 1.3;
  max-width: 100%;
}

.fyra-cb-stats {
  font-size: 12px;
  color: var(--cb-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.fyra-cb-header-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  white-space: nowrap;
}

.fyra-cb-memory-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  border: 1px solid var(--cb-user-border);
  white-space: nowrap;
  flex-shrink: 0;
}

.fyra-cb-clear-btn {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  color: var(--cb-text-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.fyra-chatbox.is-compact .fyra-cb-clear-btn {
  padding: 3px 8px;
  font-size: 11px;
}

.fyra-cb-clear-btn:hover:not(:disabled) {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-clear-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Body */
.fyra-cb-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 18px 20px;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.42) transparent;
}

.fyra-cb-body::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}

.fyra-cb-body::-webkit-scrollbar-track {
  background: transparent;
}

.fyra-cb-body::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.38);
  border-radius: 999px;
}

.fyra-cb-body::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.56);
}

.fyra-chatbox.is-compact .fyra-cb-body {
  padding: 10px 12px;
}

/* Empty & Starters */
.fyra-cb-empty {
  max-width: 780px;
  width: 100%;
  margin: auto;
  padding: 20px 12px;
  text-align: center;
}

.fyra-chatbox.is-compact .fyra-cb-empty {
  max-width: none;
  margin: auto;
  padding: 20px 14px;
}

.fyra-cb-empty-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-bottom: 10px;
  border-radius: 10px;
  border: 1px solid rgba(56, 127, 252, 0.22);
  background: linear-gradient(135deg, rgba(56, 127, 252, 0.14), rgba(124, 58, 237, 0.09));
  color: var(--cb-primary);
  font-size: 17px;
  box-shadow: 0 2px 8px rgba(56, 127, 252, 0.1);
}

.fyra-chatbox.is-dark .fyra-cb-empty-badge {
  border-color: rgba(96, 165, 250, 0.32);
  background: linear-gradient(135deg, rgba(56, 127, 252, 0.24), rgba(124, 58, 237, 0.18));
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.24);
}

.fyra-cb-empty-title {
  margin: 0 0 8px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--cb-text);
}

.fyra-chatbox.is-compact .fyra-cb-empty-title {
  margin: 0 0 6px;
  font-size: 14px;
}

.fyra-cb-empty-sub {
  margin: 0 auto 18px;
  max-width: 560px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--cb-text-muted);
}

.fyra-cb-empty-sub:last-child {
  margin-bottom: 0;
}

.fyra-chatbox.is-compact .fyra-cb-empty-sub {
  font-size: 12px;
  line-height: 1.5;
  max-width: 272px;
  margin: 0 auto 12px;
}

.fyra-chatbox.is-compact .fyra-cb-empty-sub:last-child {
  margin-bottom: 0;
}

.fyra-cb-starters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  text-align: left;
}

.fyra-chatbox.is-compact .fyra-cb-starters {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.fyra-cb-starter-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 13px 15px;
  border-radius: 10px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  cursor: pointer;
  text-align: left;
  transition: border-color 0.14s ease, background-color 0.14s ease, transform 0.14s ease, box-shadow 0.14s ease;
}

.fyra-chatbox.is-compact .fyra-cb-starter-card {
  padding: 8px 11px;
  border-radius: 8px;
  gap: 2px;
}

.fyra-cb-starter-card:hover:not(:disabled) {
  border-color: var(--cb-primary);
  background: var(--cb-bg);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(56, 127, 252, 0.12);
}

.fyra-cb-starter-card:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.fyra-cb-starter-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--cb-text);
  line-height: 1.35;
}

.fyra-chatbox.is-compact .fyra-cb-starter-title {
  font-size: 12px;
}

.fyra-cb-starter-desc {
  font-size: 12px;
  line-height: 1.45;
  color: var(--cb-text-muted);
}

.fyra-chatbox.is-compact .fyra-cb-starter-desc {
  font-size: 11px;
  line-height: 1.4;
}

/* Messages */
.fyra-cb-messages {
  display: flex;
  flex-direction: column;
  flex: 1 0 auto;
  min-height: 0;
  width: 100%;
  gap: 14px;
  max-width: 880px;
  margin: 0 auto;
}

.fyra-chatbox.is-compact .fyra-cb-messages {
  gap: 10px;
  max-width: none;
}

.fyra-cb-msg {
  min-width: 0;
  max-width: 100%;
  padding: 12px 15px;
  border-radius: 12px;
  border: 1px solid var(--cb-border);
}

.fyra-chatbox.is-compact .fyra-cb-msg {
  padding: 10px 12px;
  border-radius: 10px;
}

.fyra-cb-msg.is-user {
  align-self: flex-end;
  max-width: 82%;
  background: var(--cb-user-bg);
  border-color: var(--cb-user-border);
  box-shadow: 0 1px 2px rgba(56, 127, 252, 0.08);
}

.fyra-chatbox.is-compact .fyra-cb-msg.is-user {
  max-width: 92%;
}

.fyra-cb-msg.is-assistant {
  background: var(--cb-assistant-bg);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.fyra-cb-msg.is-streaming {
  border-color: var(--cb-user-border);
}

.fyra-cb-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  margin-bottom: 8px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--cb-user-border);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.35;
}

.fyra-cb-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--cb-primary);
  flex-shrink: 0;
  animation: fyra-cb-pulse 1.1s ease-in-out infinite;
}

.fyra-cb-status-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-stream-caret {
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 2px;
  vertical-align: -0.15em;
  border-radius: 1px;
  background: var(--cb-primary);
  animation: fyra-stream-blink 0.9s steps(2, start) infinite;
}

@keyframes fyra-stream-blink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.fyra-chatbox.is-dark .fyra-cb-msg.is-assistant {
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);
}

.fyra-cb-msg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.fyra-cb-msg-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
}

.fyra-cb-msg-author {
  font-size: 12px;
  font-weight: 700;
  color: var(--cb-text-secondary);
}

.fyra-cb-engine-pill {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  font-weight: 600;
}

.fyra-cb-engine-pill.is-llm {
  background: rgba(56, 127, 252, 0.14);
  color: var(--cb-primary);
}

.fyra-cb-engine-pill.is-local {
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
}

.fyra-chatbox.is-dark .fyra-cb-engine-pill.is-local {
  color: #34d399;
}

.fyra-cb-msg-time {
  font-size: 11px;
  color: var(--cb-text-muted);
}

.fyra-cb-msg-utils {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.fyra-cb-util-btn {
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 11px;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.fyra-cb-util-btn:hover {
  background: var(--cb-bg);
  border-color: var(--cb-border);
  color: var(--cb-text);
}

/* Tool calls */
.fyra-cb-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 7px;
}

.fyra-cb-tool-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  font-size: 11px;
  line-height: 1.35;
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: rgba(148, 163, 184, 0.14);
  color: var(--cb-text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-wrap: anywhere;
}

/* Message attachments */
.fyra-cb-msg-attachments {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.fyra-cb-img-thumb-btn {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--cb-border);
  background: var(--cb-bg);
  cursor: zoom-in;
  max-width: 148px;
  text-align: left;
  transition: border-color 0.14s ease, transform 0.14s ease;
}

.fyra-cb-img-thumb-btn:hover {
  border-color: var(--cb-primary);
  transform: translateY(-1px);
}

.fyra-cb-img-thumb {
  width: 138px;
  height: 86px;
  object-fit: cover;
  border-radius: 5px;
  display: block;
}

.fyra-cb-img-caption {
  font-size: 11px;
  color: var(--cb-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 138px;
}

.fyra-cb-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid var(--cb-border);
  background: var(--cb-bg);
  max-width: 240px;
}

.fyra-cb-file-chip-icon {
  font-size: 13px;
  flex-shrink: 0;
}

.fyra-cb-file-chip-name {
  font-size: 12px;
  color: var(--cb-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-file-chip-size {
  font-size: 11px;
  color: var(--cb-text-muted);
  flex-shrink: 0;
}

/* Message text */
.fyra-cb-msg-content {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--cb-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.fyra-cb-msg-content.is-markdown {
  white-space: normal;
  min-width: 0;
  max-width: 100%;
}

.fyra-chatbox.is-compact .fyra-cb-msg-content {
  font-size: 12.5px;
  line-height: 1.55;
}

/* Action chips */
.fyra-cb-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 9px;
}

.fyra-cb-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 11px;
  border-radius: 7px;
  border: 1px solid rgba(56, 127, 252, 0.36);
  background: var(--cb-bg);
  color: var(--cb-primary);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, transform 0.12s ease, box-shadow 0.14s ease;
}

.fyra-chatbox.is-compact .fyra-cb-action-btn {
  padding: 4px 9px;
  font-size: 11.5px;
}

.fyra-cb-action-btn:hover {
  background: var(--cb-primary-soft);
  border-color: var(--cb-primary);
  transform: translateY(-0.5px);
  box-shadow: 0 2px 6px rgba(56, 127, 252, 0.14);
}

/* Thinking indicator */
.fyra-cb-thinking {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--cb-text-muted);
  padding: 6px 10px;
}

.fyra-cb-thinking-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--cb-primary);
  animation: fyra-cb-pulse 1.2s ease-in-out infinite;
}

@keyframes fyra-cb-pulse {
  0%, 100% { opacity: 0.35; transform: scale(0.9); }
  50% { opacity: 1; transform: scale(1.1); }
}

/* Toasts & Notices */
.fyra-cb-toast,
.fyra-cb-notice,
.fyra-cb-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0 14px 8px;
  padding: 7px 12px;
  border-radius: 8px;
  font-size: 12px;
  flex-shrink: 0;
}

.fyra-cb-toast {
  background: var(--cb-toast-bg);
  border: 1px solid var(--cb-toast-border);
  color: var(--cb-toast-text);
}

.fyra-cb-notice {
  background: var(--cb-notice-bg);
  border: 1px solid var(--cb-notice-border);
  color: var(--cb-notice-text);
}

.fyra-cb-error {
  background: var(--cb-error-bg);
  border: 1px solid var(--cb-error-border);
  color: var(--cb-error-text);
}

.fyra-cb-toast-close {
  border: none;
  background: transparent;
  color: inherit;
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}

/* Pending attachments tray */
.fyra-cb-attachments {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 14px 4px;
  border-top: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  flex-shrink: 0;
}

.fyra-chatbox.is-compact .fyra-cb-attachments {
  padding: 6px 10px 4px;
}

.fyra-cb-pending-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px 4px 5px;
  border-radius: 8px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  max-width: 230px;
}

.fyra-cb-pending-thumb-btn {
  padding: 0;
  border: none;
  background: transparent;
  cursor: zoom-in;
  flex-shrink: 0;
  display: block;
}

.fyra-cb-pending-thumb {
  width: 34px;
  height: 34px;
  object-fit: cover;
  border-radius: 5px;
  display: block;
}

.fyra-cb-pending-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 5px;
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
}

.fyra-cb-pending-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fyra-cb-pending-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--cb-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-pending-size {
  font-size: 10.5px;
  color: var(--cb-text-muted);
}

.fyra-cb-pending-remove {
  border: none;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 15px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
  cursor: pointer;
  flex-shrink: 0;
}

.fyra-cb-pending-remove:hover {
  background: var(--cb-surface-subtle);
  color: var(--cb-error-text);
}

/* Composer */
.fyra-cb-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--cb-border);
  background: var(--cb-bg);
  flex-shrink: 0;
}

.fyra-chatbox.is-compact .fyra-cb-composer {
  padding: 8px 10px 9px;
  gap: 4px;
}

.fyra-cb-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
  overflow: hidden;
}

.fyra-cb-textarea {
  width: 100%;
  min-height: 68px;
  max-height: 160px;
  overflow-y: auto;
  box-sizing: border-box;
  resize: none;
  padding: 8px 11px;
  border-radius: 8px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  font-size: 13px;
  line-height: 1.5;
  font-family: inherit;
  outline: none;
  scrollbar-width: thin;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-textarea::placeholder {
  color: var(--cb-text-muted);
  opacity: 0.78;
}

.fyra-chatbox.is-compact .fyra-cb-textarea {
  min-height: 54px;
  max-height: 132px;
  font-size: 12px;
  line-height: 1.5;
  padding: 7px 10px;
}

.fyra-cb-textarea:focus {
  border-color: var(--cb-primary);
  box-shadow: 0 0 0 2px rgba(56, 127, 252, 0.14);
}

.fyra-cb-textarea:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.fyra-cb-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
}

.fyra-cb-toolbar-left,
.fyra-cb-toolbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
}

.fyra-cb-toolbar-right {
  margin-left: auto;
}

.fyra-cb-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-subtle);
  color: var(--cb-text-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease, transform 0.12s ease;
}

.fyra-chatbox.is-compact .fyra-cb-tool-btn {
  height: 26px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 11px;
}

.fyra-cb-tool-btn:hover:not(:disabled) {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
  transform: translateY(-0.5px);
}

.fyra-cb-tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.fyra-cb-hint {
  font-size: 11px;
  color: var(--cb-text-muted);
  margin-left: 4px;
}

.fyra-chatbox.is-compact .fyra-cb-hint {
  display: none;
}

.fyra-cb-stop-btn,
.fyra-cb-secondary-btn,
.fyra-cb-send-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 30px;
  padding: 0 13px;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.12s ease, box-shadow 0.14s ease, opacity 0.14s ease;
}

.fyra-chatbox.is-compact .fyra-cb-stop-btn,
.fyra-chatbox.is-compact .fyra-cb-secondary-btn,
.fyra-chatbox.is-compact .fyra-cb-send-btn {
  height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  font-size: 11.5px;
}

.fyra-cb-stop-btn {
  border: 1px solid var(--cb-error-border);
  background: var(--cb-error-bg);
  color: var(--cb-error-text);
}

.fyra-cb-secondary-btn {
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
}

.fyra-cb-secondary-btn:hover:not(:disabled) {
  border-color: var(--cb-primary);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  transform: translateY(-0.5px);
}

.fyra-cb-send-btn {
  border: 1px solid transparent;
  background: var(--cb-primary);
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(37, 99, 235, 0.24);
}

.fyra-cb-send-btn:hover:not(:disabled) {
  background: var(--cb-primary-hover);
  transform: translateY(-0.5px);
  box-shadow: 0 3px 8px rgba(37, 99, 235, 0.28);
}

.fyra-cb-send-btn:active:not(:disabled),
.fyra-cb-secondary-btn:active:not(:disabled),
.fyra-cb-tool-btn:active:not(:disabled) {
  transform: translateY(0);
}

.fyra-cb-secondary-btn:disabled,
.fyra-cb-send-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
  box-shadow: none;
  transform: none;
}

/* Lightbox Modal */
.fyra-cb-lightbox {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.78);
  backdrop-filter: blur(3px);
}

.fyra-cb-lightbox-panel {
  display: flex;
  flex-direction: column;
  max-width: min(92vw, 980px);
  max-height: 90vh;
  border-radius: 12px;
  overflow: hidden;
  background: var(--cb-surface-elevated);
  border: 1px solid var(--cb-border-strong);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.4);
}

.fyra-cb-lightbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--cb-border);
}

.fyra-cb-lightbox-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.fyra-cb-lightbox-name {
  font-size: 13px;
  color: var(--cb-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-lightbox-size {
  font-size: 11.5px;
  color: var(--cb-text-muted);
  flex-shrink: 0;
}

.fyra-cb-lightbox-close {
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
  width: 28px;
  height: 28px;
  border-radius: 6px;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.fyra-cb-lightbox-close:hover {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
}

.fyra-cb-lightbox-stage {
  padding: 16px;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.04);
}

.fyra-cb-lightbox-img {
  max-width: 100%;
  max-height: 75vh;
  object-fit: contain;
  border-radius: 6px;
  display: block;
}

/* Sidebar + Main Column Flex Layout */
.fyra-chatbox.has-sidebar {
  flex-direction: row;
}

.fyra-cb-main {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}

.fyra-cb-sidebar {
  display: flex;
  flex-direction: column;
  width: 256px;
  flex-shrink: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--cb-surface-subtle);
  border-right: 1px solid var(--cb-border);
}

.fyra-chatbox.is-dark .fyra-cb-sidebar {
  background: #0d1424;
  border-right-color: #1f2d42;
}

.fyra-cb-sidebar-top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 8px;
  flex-shrink: 0;
}

.fyra-cb-new-session-btn {
  flex: 1 1 auto;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--cb-primary);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(37, 99, 235, 0.22);
  transition: background-color 0.14s ease, transform 0.12s ease, box-shadow 0.14s ease;
}

.fyra-cb-new-session-btn:hover:not(:disabled) {
  background: var(--cb-primary-hover);
  transform: translateY(-0.5px);
  box-shadow: 0 3px 8px rgba(37, 99, 235, 0.28);
}

.fyra-cb-new-session-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  transform: none;
  box-shadow: none;
}

.fyra-cb-new-session-plus {
  font-size: 15px;
  line-height: 1;
  font-weight: 700;
}

.fyra-cb-sidebar-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 8px;
  border: 1px solid var(--cb-border);
  background: var(--cb-bg);
  color: var(--cb-text-secondary);
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-sidebar-icon-btn.is-reopen {
  width: 28px;
  height: 28px;
  border-radius: 7px;
}

.fyra-cb-sidebar-icon-btn.is-floating {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 8;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.1);
}

.fyra-cb-sidebar-icon-btn:hover {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-sidebar-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
  margin: 0 10px 8px;
  flex-shrink: 0;
}

.fyra-cb-search-icon {
  position: absolute;
  left: 9px;
  color: var(--cb-text-muted);
  pointer-events: none;
}

.fyra-cb-sidebar-search {
  width: 100%;
  height: 30px;
  padding: 0 26px 0 28px;
  border-radius: 7px;
  border: 1px solid var(--cb-border);
  background: var(--cb-bg);
  color: var(--cb-text);
  font-size: 12px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.fyra-cb-sidebar-search::placeholder {
  color: var(--cb-text-muted);
  opacity: 0.78;
}

.fyra-cb-sidebar-search:focus {
  border-color: var(--cb-primary);
  box-shadow: 0 0 0 2px rgba(56, 127, 252, 0.14);
}

.fyra-cb-search-clear {
  position: absolute;
  right: 5px;
  border: none;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 14px;
  line-height: 1;
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 4px;
  cursor: pointer;
}

.fyra-cb-search-clear:hover {
  color: var(--cb-text);
  background: var(--cb-surface-subtle);
}

.fyra-cb-session-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  scrollbar-width: thin;
  scrollbar-color: rgba(148, 163, 184, 0.36) transparent;
}

.fyra-cb-session-list::-webkit-scrollbar {
  width: 4px;
}

.fyra-cb-session-list::-webkit-scrollbar-track {
  background: transparent;
}

.fyra-cb-session-list::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.36);
  border-radius: 999px;
}

.fyra-cb-session-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 28px 12px;
  text-align: center;
  color: var(--cb-text-muted);
  font-size: 12px;
}

.fyra-cb-session-empty-title {
  font-weight: 600;
  color: var(--cb-text-secondary);
}

.fyra-cb-session-empty-sub {
  font-size: 11px;
  line-height: 1.45;
  color: var(--cb-text-muted);
}

.fyra-cb-sidebar-spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid var(--cb-border-strong);
  border-top-color: var(--cb-primary);
  animation: fyra-cb-spin 0.8s linear infinite;
}

.fyra-cb-session-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  border-radius: 8px;
  border: 1px solid transparent;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.fyra-cb-session-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 7px;
  bottom: 7px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: transparent;
  transition: background-color 0.14s ease;
}

.fyra-cb-session-row:hover {
  background: rgba(148, 163, 184, 0.11);
}

.fyra-cb-session-row.is-active {
  background: var(--cb-primary-soft);
  border-color: var(--cb-user-border);
}

.fyra-cb-session-row.is-active::before {
  background: var(--cb-primary);
}

.fyra-cb-session-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 26px 8px 10px;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-session-title-line {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.fyra-cb-session-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--cb-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
  min-width: 0;
}

.fyra-cb-session-row.is-active .fyra-cb-session-title {
  color: var(--cb-primary);
}

.fyra-cb-session-sync-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  flex-shrink: 0;
}

.fyra-cb-session-preview {
  margin: 0;
  font-size: 11px;
  line-height: 1.4;
  color: var(--cb-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-session-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin-top: 1px;
  font-size: 10.5px;
  color: var(--cb-text-muted);
}

.fyra-cb-session-scope {
  display: inline-flex;
  align-items: center;
  max-width: 118px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(56, 127, 252, 0.1);
  color: var(--cb-primary);
  font-weight: 600;
  font-size: 10px;
}

.fyra-chatbox.is-dark .fyra-cb-session-scope {
  background: rgba(96, 165, 250, 0.16);
  color: #93c5fd;
}

.fyra-cb-session-count,
.fyra-cb-session-time {
  white-space: nowrap;
}

.fyra-cb-session-time {
  margin-left: auto;
}

.fyra-cb-session-del {
  position: absolute;
  top: 6px;
  right: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.fyra-cb-session-row:hover .fyra-cb-session-del,
.fyra-cb-session-row:focus-within .fyra-cb-session-del {
  opacity: 1;
}

.fyra-cb-session-row.is-active .fyra-cb-session-del {
  opacity: 0.55;
}

.fyra-cb-session-row.is-active:hover .fyra-cb-session-del,
.fyra-cb-session-del:focus-visible {
  opacity: 1;
}

.fyra-cb-session-del:hover:not(:disabled) {
  background: var(--cb-error-bg);
  color: var(--cb-error-text);
}

.fyra-cb-session-del:disabled {
  cursor: not-allowed;
}

.fyra-cb-sidebar-foot {
  padding: 8px 10px 10px;
  border-top: 1px solid var(--cb-border);
  flex-shrink: 0;
}

.fyra-cb-sync-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  color: var(--cb-text-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-sync-btn:hover:not(:disabled) {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-sync-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.fyra-cb-sync-icon {
  display: inline-block;
  font-size: 13px;
  line-height: 1;
}

.fyra-cb-sync-icon.is-spinning {
  animation: fyra-cb-spin 0.9s linear infinite;
}

@keyframes fyra-cb-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* Application / Project Context Scope Picker */
.fyra-cb-scope-picker {
  position: relative;
  display: inline-flex;
  max-width: 100%;
}

.fyra-cb-scope-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  max-width: 220px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-subtle);
  color: var(--cb-text-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease, transform 0.12s ease;
}

.fyra-chatbox.is-compact .fyra-cb-scope-trigger {
  height: 26px;
  max-width: 168px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 11px;
}

.fyra-cb-scope-trigger.has-selection {
  border-color: var(--cb-user-border);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

.fyra-cb-scope-trigger:hover:not(:disabled),
.fyra-cb-scope-picker.is-open .fyra-cb-scope-trigger {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-scope-trigger:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.fyra-cb-scope-icon {
  flex-shrink: 0;
  opacity: 0.9;
}

.fyra-cb-scope-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-scope-pill-badge {
  padding: 1px 5px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  background: rgba(56, 127, 252, 0.14);
  color: var(--cb-primary);
  flex-shrink: 0;
}

.fyra-chatbox.is-dark .fyra-cb-scope-pill-badge {
  background: rgba(96, 165, 250, 0.22);
  color: #bfdbfe;
}

.fyra-cb-scope-chevron {
  font-size: 10px;
  opacity: 0.78;
  flex-shrink: 0;
}

.fyra-cb-scope-popover {
  position: absolute;
  left: 0;
  bottom: calc(100% + 6px);
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 280px;
  max-width: min(320px, calc(100vw - 32px));
  max-height: 290px;
  border-radius: 10px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

.fyra-chatbox.is-compact .fyra-cb-scope-popover {
  width: 248px;
  max-height: 200px;
}

.fyra-chatbox.is-dark .fyra-cb-scope-popover {
  background: #0f172a;
  border-color: #334155;
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.52), 0 4px 12px rgba(0, 0, 0, 0.34);
}

.fyra-cb-scope-search-wrap {
  padding: 8px 8px 6px;
  border-bottom: 1px solid var(--cb-border);
  flex-shrink: 0;
}

.fyra-cb-scope-search {
  width: 100%;
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
  font-size: 12px;
  font-family: inherit;
  outline: none;
}

.fyra-cb-scope-search:focus {
  border-color: var(--cb-primary);
  box-shadow: 0 0 0 2px rgba(56, 127, 252, 0.14);
}

.fyra-cb-scope-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 5px;
  scrollbar-width: thin;
}

.fyra-cb-scope-empty {
  padding: 18px 10px;
  text-align: center;
  font-size: 12px;
  color: var(--cb-text-muted);
}

.fyra-cb-scope-group + .fyra-cb-scope-group {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--cb-border);
}

.fyra-cb-scope-group-head {
  padding: 3px 8px 4px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--cb-text-muted);
}

.fyra-cb-scope-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 8px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--cb-text);
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-scope-option:hover {
  background: var(--cb-surface-subtle);
}

.fyra-cb-scope-option.is-active {
  background: var(--cb-primary-soft);
}

.fyra-cb-scope-option-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1 1 auto;
}

.fyra-cb-scope-option-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.fyra-cb-scope-option-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--cb-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-scope-option.is-active .fyra-cb-scope-option-label {
  color: var(--cb-primary);
}

.fyra-cb-scope-option-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  background: rgba(148, 163, 184, 0.16);
  color: var(--cb-text-secondary);
  flex-shrink: 0;
}

.fyra-cb-scope-option.is-active .fyra-cb-scope-option-badge {
  background: rgba(56, 127, 252, 0.15);
  color: var(--cb-primary);
}

/* Sidebar Active / Archived Tabs */
.fyra-cb-sidebar-tabs {
  display: flex;
  gap: 4px;
  padding: 0 10px 8px;
}

.fyra-cb-sidebar-tab {
  flex: 1 1 0;
  height: 26px;
  border-radius: 7px;
  border: 1px solid var(--cb-border);
  background: transparent;
  color: var(--cb-text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  font-family: inherit;
  transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.fyra-cb-sidebar-tab:hover {
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
}

.fyra-cb-sidebar-tab.is-active {
  background: var(--cb-primary-soft);
  border-color: rgba(56, 127, 252, 0.35);
  color: var(--cb-primary);
  font-weight: 600;
}

.fyra-cb-session-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 6px 5px 0 0;
  flex-shrink: 0;
}

.fyra-cb-session-row-actions .fyra-cb-session-del {
  position: static;
}

.fyra-cb-session-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 20px;
  min-width: 20px;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.fyra-cb-session-row:hover .fyra-cb-session-action-btn,
.fyra-cb-session-row:focus-within .fyra-cb-session-action-btn,
.fyra-cb-session-action-btn.is-copied {
  opacity: 1;
}

.fyra-cb-session-row.is-active .fyra-cb-session-action-btn {
  opacity: 0.65;
}

.fyra-cb-session-row.is-active:hover .fyra-cb-session-action-btn,
.fyra-cb-session-action-btn:focus-visible {
  opacity: 1;
}

.fyra-cb-session-action-btn:hover:not(:disabled) {
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  border-color: var(--cb-user-border);
}

.fyra-cb-session-action-btn.is-copied {
  color: #059669;
  background: rgba(16, 185, 129, 0.12);
}

.fyra-cb-session-pin {
  font-size: 10px;
  flex-shrink: 0;
}

.fyra-cb-session-fork-badge {
  padding: 0 5px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 600;
  background: rgba(124, 58, 237, 0.12);
  color: #7c3aed;
  flex-shrink: 0;
}

.fyra-chatbox.is-dark .fyra-cb-session-fork-badge {
  background: rgba(167, 139, 250, 0.18);
  color: #c4b5fd;
}

.fyra-cb-header-action-btn {
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  color: var(--cb-text-secondary);
  font-size: 11px;
  font-weight: 500;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-header-action-btn:hover:not(:disabled) {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-header-action-btn.is-copied {
  border-color: rgba(16, 185, 129, 0.45);
  color: #059669;
  background: rgba(16, 185, 129, 0.1);
}

/* Cross-Session Reference Chips & Popover */
.fyra-cb-ref-tray {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 14px;
  border-top: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  font-size: 11.5px;
}

.fyra-cb-ref-tray-label {
  color: var(--cb-text-muted);
  font-weight: 600;
  flex-shrink: 0;
}

.fyra-cb-ref-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 240px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid var(--cb-user-border);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
  font-weight: 600;
}

.fyra-cb-ref-chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-ref-chip-remove {
  border: none;
  background: transparent;
  color: inherit;
  font-size: 13px;
  line-height: 1;
  padding: 0 2px;
  cursor: pointer;
  opacity: 0.78;
}

.fyra-cb-ref-chip-remove:hover {
  opacity: 1;
}

.fyra-cb-ref-picker-wrap {
  position: relative;
  display: inline-flex;
}

.fyra-cb-ref-popover {
  position: absolute;
  left: 0;
  bottom: calc(100% + 6px);
  z-index: 32;
  width: 292px;
  max-width: min(320px, calc(100vw - 32px));
  max-height: 280px;
  display: flex;
  flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

.fyra-chatbox.is-dark .fyra-cb-ref-popover {
  background: #0f172a;
  border-color: #334155;
}

.fyra-cb-ref-manual-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px;
  border-bottom: 1px solid var(--cb-border);
}

.fyra-cb-ref-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
  font-size: 12px;
  font-family: inherit;
  outline: none;
}

.fyra-cb-ref-input:focus {
  border-color: var(--cb-primary);
}

.fyra-cb-ref-add-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: none;
  background: var(--cb-primary);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.fyra-cb-ref-add-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fyra-cb-ref-error {
  padding: 4px 10px;
  font-size: 11px;
  color: var(--cb-error-text);
  background: var(--cb-error-bg);
}

.fyra-cb-ref-list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 5px;
}

.fyra-cb-ref-empty {
  padding: 14px 10px;
  text-align: center;
  font-size: 11.5px;
  color: var(--cb-text-muted);
}

.fyra-cb-ref-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--cb-text);
  text-align: left;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-ref-option:hover:not(:disabled) {
  background: var(--cb-surface-subtle);
}

.fyra-cb-ref-option.is-selected {
  background: var(--cb-primary-soft);
}

.fyra-cb-ref-option:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fyra-cb-ref-option-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.fyra-cb-ref-option-title {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-ref-option-id {
  font-size: 10.5px;
  color: var(--cb-text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.fyra-cb-ref-option-check {
  color: var(--cb-primary);
  font-weight: 700;
  flex-shrink: 0;
}

/* Dual-Track Runtime Controls */
.fyra-cb-runtime-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.fyra-cb-mode-segment {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-subtle);
}

.fyra-cb-mode-btn {
  height: 22px;
  padding: 0 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--cb-text-secondary);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-mode-btn.is-active {
  background: var(--cb-primary);
  color: #ffffff;
}

.fyra-cb-team-toggle {
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-subtle);
  color: var(--cb-text-secondary);
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.12s ease, background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-team-toggle.is-active {
  border-color: var(--cb-primary);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

/* Subagent & Team Activity Strip */
.fyra-cb-subagent-strip {
  margin: 0 12px 8px;
  border-radius: 9px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  overflow: hidden;
  flex-shrink: 0;
}

.fyra-cb-subagent-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border: none;
  background: transparent;
  color: var(--cb-text);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-subagent-body {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 10px 8px;
}

.fyra-cb-activity-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11.5px;
}

.fyra-cb-activity-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(148, 163, 184, 0.2);
  color: var(--cb-text-secondary);
}

.fyra-cb-activity-badge.is-running,
.fyra-cb-activity-badge.is-in_progress {
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

.fyra-cb-activity-badge.is-completed {
  background: rgba(16, 185, 129, 0.14);
  color: #059669;
}

.fyra-cb-activity-badge.is-failed {
  background: var(--cb-error-bg);
  color: var(--cb-error-text);
}

.fyra-cb-activity-assignee,
.fyra-cb-activity-progress,
.fyra-cb-activity-detail {
  color: var(--cb-text-muted);
}

/* Human-in-the-Loop Approval & Question Cards */
.fyra-cb-hitl-card {
  margin: 0 12px 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex-shrink: 0;
}

.fyra-cb-hitl-card.is-approval {
  border-color: rgba(245, 158, 11, 0.45);
  background: var(--cb-notice-bg);
}

.fyra-cb-hitl-card.is-question {
  border-color: var(--cb-user-border);
  background: var(--cb-toast-bg);
}

.fyra-cb-hitl-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.fyra-cb-hitl-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
}

.fyra-cb-hitl-badge.is-warn {
  background: #d97706;
  color: #ffffff;
}

.fyra-cb-hitl-badge.is-info {
  background: var(--cb-primary);
  color: #ffffff;
}

.fyra-cb-hitl-title {
  font-size: 12.5px;
  font-weight: 700;
}

.fyra-cb-hitl-risk {
  font-size: 11px;
  color: var(--cb-text-muted);
}

.fyra-cb-hitl-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: var(--cb-text-secondary);
}

.fyra-cb-hitl-args {
  margin: 0;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.06);
  font-size: 11px;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.fyra-cb-question-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fyra-cb-question-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.fyra-cb-question-prompt {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}

.fyra-cb-question-header {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(56, 127, 252, 0.14);
  color: var(--cb-primary);
  font-size: 10.5px;
}

.fyra-cb-question-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.fyra-cb-question-opt {
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  color: var(--cb-text);
  font-size: 12px;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-question-opt.is-selected {
  border-color: var(--cb-primary);
  background: var(--cb-primary);
  color: #ffffff;
}

.fyra-cb-question-input {
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-bg);
  color: var(--cb-text);
  font-size: 12px;
  font-family: inherit;
}

.fyra-cb-hitl-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fyra-cb-hitl-btn {
  height: 28px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-hitl-btn.is-primary {
  background: var(--cb-primary);
  color: #ffffff;
}

.fyra-cb-hitl-btn.is-danger {
  background: #dc2626;
  color: #ffffff;
}

.fyra-cb-hitl-btn.is-ghost {
  border-color: var(--cb-border-strong);
  background: transparent;
  color: var(--cb-text-secondary);
}

.fyra-cb-session-restore {
  height: 22px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-elevated);
  color: var(--cb-primary);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-session-restore:hover {
  background: var(--cb-primary-soft);
  border-color: var(--cb-primary);
}

/* Archive / Permanent Delete Confirmation Dialog */
.fyra-cb-confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2100;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.fyra-cb-confirm-card {
  width: 100%;
  max-width: 420px;
  border-radius: 14px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  box-shadow: 0 20px 48px rgba(15, 23, 42, 0.24);
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fyra-chatbox.is-dark .fyra-cb-confirm-card {
  background: #161d2f;
  border-color: rgba(148, 163, 184, 0.24);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
}

.fyra-cb-confirm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.fyra-cb-confirm-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  color: var(--cb-text);
}

.fyra-cb-confirm-close {
  border: none;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 6px;
}

.fyra-cb-confirm-close:hover {
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
}

.fyra-cb-confirm-target {
  margin: 0;
  font-size: 13px;
  color: var(--cb-text-secondary);
  background: var(--cb-surface-subtle);
  border-radius: 8px;
  padding: 8px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-confirm-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--cb-text-secondary);
}

.fyra-cb-confirm-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.fyra-cb-confirm-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  font-family: inherit;
  border: 1px solid transparent;
  transition: background-color 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
}

.fyra-cb-confirm-btn.is-cancel {
  border-color: var(--cb-border);
  background: transparent;
  color: var(--cb-text-secondary);
}

.fyra-cb-confirm-btn.is-cancel:hover {
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
}

.fyra-cb-confirm-btn.is-archive {
  background: var(--cb-primary);
  color: #ffffff;
}

.fyra-cb-confirm-btn.is-archive:hover {
  background: var(--cb-primary-hover);
}

.fyra-cb-confirm-btn.is-danger {
  background: #dc2626;
  color: #ffffff;
}

.fyra-cb-confirm-btn.is-danger:hover {
  background: #b91c1c;
}

.fyra-cb-scope-option-desc {
  font-size: 11px;
  line-height: 1.35;
  color: var(--cb-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-scope-check {
  font-size: 13px;
  font-weight: 700;
  color: var(--cb-primary);
  flex-shrink: 0;
}
</style>
