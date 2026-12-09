<template>
  <div
    ref="chatboxRootRef"
    class="fyra-chatbox"
    :class="{
      'is-full': mode !== 'compact',
      'is-compact': mode === 'compact',
      'is-dark': theme === 'dark',
      'is-dragging': isDragActive,
      'is-disabled': disabled,
      'has-sidebar': isSidebarEnabled,
      'is-narrow': isNarrowLayout,
      'is-sidebar-collapsed': isSidebarEnabled && isSidebarCollapsed
    }"
    data-fyra-chatbox="true"
    :data-chatbox-mode="mode"
    :data-chatbox-theme="theme"
    :data-chatbox-narrow="isNarrowLayout ? 'true' : undefined"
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

    <!-- Responsive slide-over sidebar backdrop (narrow containers only) -->
    <div
      v-if="isSidebarEnabled && isNarrowLayout && !isSidebarCollapsed"
      class="fyra-cb-sidebar-backdrop"
      data-chatbox-sidebar-backdrop="true"
      aria-hidden="true"
      @click="closeSidebarDrawer"
    />

    <!-- Collapsible Left Session Sidebar (opt-in, full mode only) -->
    <aside
      v-if="isSidebarEnabled && !isSidebarCollapsed"
      class="fyra-cb-sidebar"
      :class="{ 'is-overlay': isNarrowLayout }"
      data-chatbox-sidebar="true"
      :data-chatbox-sidebar-overlay="isNarrowLayout ? 'true' : undefined"
      aria-label="会话列表"
    >
      <div ref="sidebarHeadRef" class="fyra-cb-sidebar-head">
        <button
          type="button"
          class="fyra-cb-new-session-btn"
          data-chatbox-new-session="true"
          :disabled="disabled"
          @click="handleTopNewSessionClick"
        >
          <span class="fyra-cb-new-session-plus" aria-hidden="true">+</span>
          <span>新建对话</span>
        </button>
        <button
          ref="viewOptionsTriggerRef"
          type="button"
          class="fyra-cb-sidebar-icon-btn"
          :class="{ 'is-active': isViewOptionsOpen || hasActiveViewFilters }"
          data-chatbox-view-options-trigger="true"
          aria-haspopup="dialog"
          :aria-expanded="isViewOptionsOpen ? 'true' : 'false'"
          title="视图与分组选项"
          aria-label="视图与分组选项"
          @click.stop="toggleViewOptions"
        >
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2.5 4.25H13.5M2.5 8H13.5M2.5 11.75H13.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
            <circle cx="5.5" cy="4.25" r="1.45" fill="var(--cb-bg)" stroke="currentColor" stroke-width="1.3" />
            <circle cx="10.5" cy="8" r="1.45" fill="var(--cb-bg)" stroke="currentColor" stroke-width="1.3" />
            <circle cx="6.5" cy="11.75" r="1.45" fill="var(--cb-bg)" stroke="currentColor" stroke-width="1.3" />
          </svg>
          <span v-if="hasActiveViewFilters" class="fyra-cb-filter-dot" aria-hidden="true"></span>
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

        <!-- Antigravity-style View Options Popover -->
        <div
          v-if="isViewOptionsOpen"
          ref="viewOptionsPopoverRef"
          class="fyra-cb-view-popover"
          data-chatbox-view-options-popover="true"
          role="dialog"
          aria-label="对话列表视图选项"
          @click.stop
        >
          <div class="fyra-cb-vo-section">
            <div class="fyra-cb-vo-label">分组方式</div>
            <div class="fyra-cb-vo-grid" role="group" aria-label="分组方式">
              <button
                v-for="opt in GROUP_BY_OPTIONS"
                :key="opt.value"
                type="button"
                class="fyra-cb-vo-pill"
                :class="{ 'is-active': effectiveGroupBy === opt.value }"
                :data-chatbox-group-by="opt.value"
                :aria-pressed="effectiveGroupBy === opt.value ? 'true' : 'false'"
                @click="selectGroupBy(opt.value)"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="fyra-cb-vo-section">
            <div class="fyra-cb-vo-label">排序方式</div>
            <div class="fyra-cb-vo-segment" role="group" aria-label="排序方式">
              <button
                v-for="opt in SORT_BY_OPTIONS"
                :key="opt.value"
                type="button"
                class="fyra-cb-vo-pill"
                :class="{ 'is-active': sidebarSortBy === opt.value }"
                :data-chatbox-sort-by="opt.value"
                :aria-pressed="sidebarSortBy === opt.value ? 'true' : 'false'"
                @click="selectSortBy(opt.value)"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div v-if="allowArchive" class="fyra-cb-vo-switch-row">
            <span class="fyra-cb-vo-switch-label">
              <span>仅看已归档</span>
              <span v-if="normalizedArchivedSessions.length > 0" class="fyra-cb-vo-count">
                {{ normalizedArchivedSessions.length }}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              class="fyra-cb-switch"
              :class="{ 'is-checked': showArchivedOnly }"
              :aria-checked="showArchivedOnly ? 'true' : 'false'"
              aria-label="仅看已归档"
              data-chatbox-archived-toggle="true"
              @click="toggleShowArchivedOnly"
            >
              <span class="fyra-cb-switch-thumb" aria-hidden="true"></span>
            </button>
          </div>

          <div class="fyra-cb-vo-divider" aria-hidden="true"></div>

          <div class="fyra-cb-vo-advanced">
            <button
              type="button"
              class="fyra-cb-vo-adv-trigger"
              data-chatbox-advanced-toggle="true"
              :aria-expanded="isViewAdvancedOpen ? 'true' : 'false'"
              @click="isViewAdvancedOpen = !isViewAdvancedOpen"
            >
              <span>高级</span>
              <svg
                class="fyra-cb-vo-adv-chevron"
                :class="{ 'is-open': isViewAdvancedOpen }"
                width="11"
                height="11"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
              >
                <path d="M4.25 2.75L7.75 6L4.25 9.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>

            <div v-if="isViewAdvancedOpen" class="fyra-cb-vo-adv-body">
              <div class="fyra-cb-vo-switch-row is-compact-row">
                <span class="fyra-cb-vo-switch-label">显示摘要与标签</span>
                <button
                  type="button"
                  role="switch"
                  class="fyra-cb-switch"
                  :class="{ 'is-checked': showSessionDetails }"
                  :aria-checked="showSessionDetails ? 'true' : 'false'"
                  aria-label="显示摘要与标签"
                  data-chatbox-compact-toggle="true"
                  @click="toggleShowSessionDetails"
                >
                  <span class="fyra-cb-switch-thumb" aria-hidden="true"></span>
                </button>
              </div>
              <div v-if="effectiveGroupBy !== 'none' && sessionGroups.length > 0" class="fyra-cb-vo-group-actions">
                <button
                  type="button"
                  class="fyra-cb-vo-link-btn"
                  data-chatbox-expand-all="true"
                  @click="expandAllGroups"
                >
                  全部展开
                </button>
                <button
                  type="button"
                  class="fyra-cb-vo-link-btn"
                  data-chatbox-collapse-all="true"
                  @click="collapseAllGroups"
                >
                  全部折叠
                </button>
              </div>
            </div>
          </div>
        </div>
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
          placeholder="搜索对话…"
          data-chatbox-session-search="true"
          aria-label="搜索对话"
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

      <!-- Slim Archived Mode Banner -->
      <div v-if="showArchivedOnly" class="fyra-cb-archived-bar" data-chatbox-archived-banner="true">
        <span class="fyra-cb-archived-bar-label">已归档对话 ({{ normalizedArchivedSessions.length }})</span>
        <button
          type="button"
          class="fyra-cb-archived-bar-exit"
          data-chatbox-exit-archived="true"
          @click="showArchivedOnly = false"
        >
          返回活跃
        </button>
      </div>

      <div
        class="fyra-cb-session-list"
        data-chatbox-session-list="true"
        :data-chatbox-group-mode="effectiveGroupBy"
        :data-chatbox-density="showSessionDetails ? 'comfortable' : 'compact'"
        role="list"
        @scroll="handleSessionListScroll"
      >
        <div v-if="sessionsLoading && displayedSessions.length === 0" class="fyra-cb-session-empty">
          <span class="fyra-cb-sidebar-spinner" aria-hidden="true"></span>
          <span>正在加载会话…</span>
        </div>
        <div v-else-if="isSessionListEmpty" class="fyra-cb-session-empty" data-chatbox-session-empty="true">
          <span class="fyra-cb-session-empty-title">
            {{
              sessionSearchQuery.trim()
                ? '未找到匹配的会话'
                : showArchivedOnly
                  ? '暂无已归档会话'
                  : '暂无历史对话'
            }}
          </span>
          <span class="fyra-cb-session-empty-sub">
            {{
              sessionSearchQuery.trim()
                ? '尝试更换关键词'
                : showArchivedOnly
                  ? '归档的会话会保留在此处，随时可恢复'
                  : '点击上方「+ 新建对话」开始提问'
            }}
          </span>
        </div>
        <template v-else>
          <div
            v-for="group in sessionGroups"
            :key="group.key"
            class="fyra-cb-session-group"
            :class="{
              'is-collapsed': !group.hideHeader && isGroupCollapsed(group.key),
              'is-flat': group.hideHeader,
              'is-general': group.isGeneral
            }"
            :data-chatbox-session-group="group.hideHeader ? undefined : group.key"
          >
            <div v-if="!group.hideHeader" class="fyra-cb-session-group-head">
              <button
                type="button"
                class="fyra-cb-session-group-toggle"
                :data-chatbox-group-toggle="group.key"
                :aria-expanded="!isGroupCollapsed(group.key) ? 'true' : 'false'"
                @click="toggleGroupCollapsed(group.key)"
              >
                <svg class="fyra-cb-group-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M4.25 2.75L7.75 6L4.25 9.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <!-- Official Brand Icon (when appIconUrls matches) or Unified 14px Linear SVG Icon -->
                <img
                  v-if="group.brandIconUrl"
                  :src="group.brandIconUrl"
                  alt=""
                  class="fyra-cb-group-brand-img"
                  data-chatbox-group-brand-icon="true"
                  draggable="false"
                  aria-hidden="true"
                />
                <svg
                  v-else-if="group.iconKind === 'project'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="project"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2 4.25C2 3.56 2.56 3 3.25 3H6.15C6.53 3 6.89 3.17 7.13 3.47L7.87 4.4C8.11 4.7 8.47 4.87 8.85 4.87H12.75C13.44 4.87 14 5.43 14 6.12V11.75C14 12.44 13.44 13 12.75 13H3.25C2.56 13 2 12.44 2 11.75V4.25Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'time'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="time"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                  <path d="M8 4.75V8.25L10.35 9.65" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'pinned'"
                  class="fyra-cb-group-icon is-pin-group"
                  data-chatbox-group-icon="pinned"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M9.75 2.5L13.5 6.25L12 7.75L11.1 7.25L8.65 9.7L9.2 11.6L8.15 12.65L5.7 10.2L2.75 13.15M9.75 2.5L8.25 4L8.75 4.9L6.3 7.35L4.4 6.8L3.35 7.85L5.8 10.3"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'ai'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="ai"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M8 2L9.45 6.55L14 8L9.45 9.45L8 14L6.55 9.45L2 8L6.55 6.55L8 2Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'chat'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="chat"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M13.5 7.75C13.5 10.78 11.04 13.25 8 13.25C7.02 13.25 6.1 12.99 5.3 12.54L2.5 13.35L3.32 10.65C2.8 9.8 2.5 8.81 2.5 7.75C2.5 4.72 4.96 2.25 8 2.25C11.04 2.25 13.5 4.72 13.5 7.75Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'files'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="files"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4.6 12.75H11.85C13.18 12.75 14.25 11.68 14.25 10.35C14.25 9.1 13.3 8.07 12.08 7.96C11.66 5.65 9.64 3.9 7.22 3.9C4.5 3.9 2.3 6.1 2.3 8.82C2.3 8.92 2.3 9.02 2.31 9.12C1.96 9.52 1.75 10.05 1.75 10.62C1.75 11.8 2.7 12.75 3.88 12.75H4.6Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else-if="group.iconKind === '3d'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="3d"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M8 2.1L13.25 5.1V10.9L8 13.9L2.75 10.9V5.1L8 2.1Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                  <path d="M2.95 5.25L8 8.15L13.05 5.25M8 8.15V13.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'mobile'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="mobile"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="4.5" y="2" width="7" height="12" rx="1.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                  <path d="M7.25 11.75H8.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'code'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="code"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M5.25 4.75L2 8L5.25 11.25M10.75 4.75L14 8L10.75 11.25M9 3.5L7 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'convert'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="convert"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M13 6.25A5.25 5.25 0 0 0 3.7 4.75M3 2.5V5.25H5.75M3 9.75A5.25 5.25 0 0 0 12.3 11.25M13 13.5V10.75H10.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'chron'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="chron"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="2.25" y="3.5" width="11.5" height="10.25" rx="1.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                  <path d="M5.25 2V4.5M10.75 2V4.5M2.25 6.75H13.75M5.5 9.75H10.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'sheet'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="sheet"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                  <path d="M2.25 6.5H13.75M2.25 10H13.75M6.5 6.5V13.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                </svg>
                <svg
                  v-else-if="group.iconKind === 'general'"
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="general"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 4.25C3 3.56 3.56 3 4.25 3H11.75C12.44 3 13 3.56 13 4.25V9.25C13 9.94 12.44 10.5 11.75 10.5H6.6L4.1 12.75C3.65 13.15 3 12.83 3 12.23V4.25Z"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <svg
                  v-else
                  class="fyra-cb-group-icon"
                  data-chatbox-group-icon="app"
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.5" />
                  <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.5" />
                  <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.5" />
                  <rect x="9" y="9" width="4.5" height="4.5" rx="1" stroke="currentColor" stroke-width="1.5" />
                </svg>
                <span class="fyra-cb-session-group-label" :title="group.label">{{ group.label }}</span>
                <span v-if="group.items.length > 0" class="fyra-cb-session-group-count">{{ group.items.length }}</span>
              </button>
              <button
                v-if="effectiveGroupBy === 'project' && !showArchivedOnly"
                type="button"
                class="fyra-cb-group-new-btn"
                :data-chatbox-group-new-session="group.projectId"
                :disabled="disabled"
                :title="group.projectId ? `在「${group.label}」下新建对话` : '新建通用对话'"
                :aria-label="group.projectId ? `在「${group.label}」下新建对话` : '新建通用对话'"
                @click.stop="emitNewSessionForGroup(group)"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M6 2.5V9.5M2.5 6H9.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" />
                </svg>
              </button>
            </div>

            <div
              v-if="(group.hideHeader || !isGroupCollapsed(group.key)) && group.items.length > 0"
              class="fyra-cb-session-group-items"
            >
              <div
                v-for="sess in group.items"
                :key="sess.id"
                role="listitem"
                class="fyra-cb-session-row"
                :class="{
                  'is-active': !showArchivedOnly && sess.id === activeSessionId,
                  'is-comfortable': showSessionDetails,
                  'is-menu-open': openSessionMenuId === sess.id,
                  'is-renaming': renamingSessionId === sess.id
                }"
                :data-chatbox-session-item="sess.id"
                :data-chatbox-session-active="!showArchivedOnly && sess.id === activeSessionId ? 'true' : undefined"
              >
                <div v-if="renamingSessionId === sess.id" class="fyra-cb-session-rename-wrap" @click.stop>
                  <input
                    ref="renameInputRef"
                    :value="renameDraft"
                    type="text"
                    class="fyra-cb-session-rename-input"
                    :data-chatbox-rename-input="sess.id"
                    aria-label="重命名对话"
                    @input="handleRenameInput"
                    @keydown.enter.prevent="commitRenameSession"
                    @keydown.esc.prevent.stop="cancelRenameSession"
                    @blur="commitRenameSession"
                  />
                </div>
                <button
                  v-else
                  type="button"
                  class="fyra-cb-session-main"
                  :title="sess.title"
                  @click="handleSessionRowClick(sess)"
                >
                  <div class="fyra-cb-session-title-line">
                    <!-- Fixed 16x16 Agent Status Indicator Slot (0px horizontal shift) -->
                    <span
                      class="fyra-cb-session-status"
                      :class="[`is-${resolveSessionStatus(sess)}`, { 'is-unread': sess.unread }]"
                      :data-chatbox-session-status="resolveSessionStatus(sess)"
                      :title="formatSessionStatusLabel(resolveSessionStatus(sess))"
                      aria-hidden="true"
                    >
                      <svg
                        v-if="resolveSessionStatus(sess) === 'running'"
                        class="fyra-cb-status-spinner"
                        width="13"
                        height="13"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.75" opacity="0.22" />
                        <path d="M13.75 8A5.75 5.75 0 0 0 8 2.25" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
                      </svg>
                      <span v-else-if="resolveSessionStatus(sess) === 'awaiting'" class="fyra-cb-status-amber-dot"></span>
                      <svg
                        v-else-if="resolveSessionStatus(sess) === 'completed'"
                        class="fyra-cb-status-glyph"
                        width="13"
                        height="13"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                        <path d="M5.5 8.15L7.25 9.9L10.75 6.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                      <svg
                        v-else-if="resolveSessionStatus(sess) === 'error'"
                        class="fyra-cb-status-glyph"
                        width="13"
                        height="13"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                        <path d="M8 5.1V8.35M8 10.65H8.01" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                      </svg>
                      <svg
                        v-else-if="resolveSessionStatus(sess) === 'draft'"
                        class="fyra-cb-status-glyph"
                        width="13"
                        height="13"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <circle cx="8" cy="8" r="5.5" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2.4" />
                      </svg>
                      <svg
                        v-else
                        class="fyra-cb-status-glyph"
                        width="13"
                        height="13"
                        viewBox="0 0 16 16"
                        fill="none"
                      >
                        <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.45" />
                        <path d="M5.65 8.15L7.25 9.75L10.6 6.4" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    </span>
                    <svg
                      v-if="sess.pinned"
                      class="fyra-cb-session-pin"
                      width="11"
                      height="11"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-label="已置顶"
                    >
                      <title>已置顶对话</title>
                      <path
                        d="M9.75 2.5L13.5 6.25L12 7.75L11.1 7.25L8.65 9.7L9.2 11.6L8.15 12.65L5.7 10.2L2.75 13.15M9.75 2.5L8.25 4L8.75 4.9L6.3 7.35L4.4 6.8L3.35 7.85L5.8 10.3"
                        stroke="currentColor"
                        stroke-width="1.35"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                    <svg
                      v-if="sess.forkedFrom"
                      class="fyra-cb-session-fork-icon"
                      data-chatbox-session-forked="true"
                      width="11"
                      height="11"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-label="分支对话"
                    >
                      <title>{{ `分支自 ${sess.forkedFrom}` }}</title>
                      <circle cx="4.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
                      <circle cx="11.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
                      <circle cx="4.5" cy="12.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
                      <path d="M4.5 5.1V10.9M11.5 5.1C11.5 7.7 8.8 8.3 4.5 8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
                    </svg>
                    <span class="fyra-cb-session-title">{{ sess.title }}</span>
                    <span
                      v-if="resolveSessionStatus(sess) === 'running'"
                      class="fyra-cb-session-live-tag is-running"
                      data-chatbox-session-live-tag="running"
                    >
                      运行中
                    </span>
                    <span
                      v-else-if="resolveSessionStatus(sess) === 'awaiting'"
                      class="fyra-cb-session-live-tag is-awaiting"
                      data-chatbox-session-live-tag="awaiting"
                    >
                      待确认
                    </span>
                    <span
                      v-else-if="sess.updatedAt || sess.createdAt"
                      class="fyra-cb-session-time"
                      :title="formatSessionFullTime(sess.updatedAt || sess.createdAt)"
                    >
                      {{ formatSessionTime(sess.updatedAt || sess.createdAt) }}
                    </span>
                  </div>
                  <div
                    v-if="showSessionDetails && (sess.scopeLabel || sess.preview || sess.messageCount !== null)"
                    class="fyra-cb-session-subline"
                  >
                    <span v-if="sess.scopeLabel" class="fyra-cb-session-scope" :title="sess.scopeLabel">
                      {{ sess.scopeLabel }}
                    </span>
                    <span v-if="sess.preview" class="fyra-cb-session-preview" :title="sess.preview">
                      {{ sess.preview }}
                    </span>
                    <span v-else-if="sess.messageCount !== null" class="fyra-cb-session-preview">
                      {{ sess.messageCount }} 条消息
                    </span>
                  </div>
                </button>

                <!-- Zero-shift absolute overlay actions -->
                <div v-if="renamingSessionId !== sess.id" class="fyra-cb-session-row-actions">
                  <template v-if="showArchivedOnly">
                    <button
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
                      class="fyra-cb-row-icon-btn is-danger"
                      :data-chatbox-delete-session="sess.id"
                      :disabled="disabled"
                      title="彻底删除会话"
                      aria-label="彻底删除会话"
                      @click.stop="requestDeleteSession(sess, true)"
                    >
                      ×
                    </button>
                  </template>
                  <template v-else>
                    <button
                      v-if="allowPinSession"
                      type="button"
                      class="fyra-cb-row-icon-btn"
                      :class="{ 'is-pinned': sess.pinned }"
                      :data-chatbox-pin-session="sess.id"
                      :disabled="disabled"
                      :title="sess.pinned ? '取消置顶' : '置顶对话'"
                      :aria-label="sess.pinned ? '取消置顶' : '置顶对话'"
                      @click.stop="emitPinSession(sess)"
                    >
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path
                          d="M9.75 2.5L13.5 6.25L12 7.75L11.1 7.25L8.65 9.7L9.2 11.6L8.15 12.65L5.7 10.2L2.75 13.15M9.75 2.5L8.25 4L8.75 4.9L6.3 7.35L4.4 6.8L3.35 7.85L5.8 10.3"
                          stroke="currentColor"
                          stroke-width="1.35"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="fyra-cb-row-icon-btn"
                      :class="{ 'is-open': openSessionMenuId === sess.id }"
                      :data-chatbox-session-menu-trigger="sess.id"
                      :disabled="disabled"
                      aria-haspopup="menu"
                      :aria-expanded="openSessionMenuId === sess.id ? 'true' : 'false'"
                      title="更多操作"
                      aria-label="更多会话操作"
                      @click.stop="toggleSessionMenu(sess, $event)"
                    >
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        <circle cx="3.25" cy="8" r="1.25" />
                        <circle cx="8" cy="8" r="1.25" />
                        <circle cx="12.75" cy="8" r="1.25" />
                      </svg>
                    </button>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </template>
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
            <span
              class="fyra-cb-header-status-icon"
              :class="[`is-${activeHeaderStatus}`, { 'has-brand': activeHeaderStatus === 'draft' && Boolean(resolvedBrandIconUrl) }]"
              :data-chatbox-header-status="activeHeaderStatus"
              :title="formatSessionStatusLabel(activeHeaderStatus)"
              aria-hidden="true"
            >
              <svg
                v-if="activeHeaderStatus === 'running'"
                class="fyra-cb-status-spinner"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
              >
                <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.75" opacity="0.22" />
                <path d="M13.75 8A5.75 5.75 0 0 0 8 2.25" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" />
              </svg>
              <span v-else-if="activeHeaderStatus === 'awaiting'" class="fyra-cb-status-amber-dot"></span>
              <svg
                v-else-if="activeHeaderStatus === 'error'"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
              >
                <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                <path d="M8 5.1V8.35M8 10.65H8.01" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
              <svg
                v-else-if="activeHeaderStatus === 'completed'"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
              >
                <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                <path d="M5.5 8.15L7.25 9.9L10.75 6.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <img
                v-else-if="resolvedBrandIconUrl"
                :src="resolvedBrandIconUrl"
                alt=""
                class="fyra-cb-header-brand-img"
                data-chatbox-header-brand-icon="true"
                draggable="false"
              />
              <svg
                v-else
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
              >
                <path
                  d="M8 2L9.45 6.55L14 8L9.45 9.45L8 14L6.55 9.45L2 8L6.55 6.55L8 2Z"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
            <span class="fyra-cb-title">{{ title }}</span>
            <span
              v-if="activeHeaderStatus === 'running'"
              class="fyra-cb-header-status-pill is-running"
              data-chatbox-header-status-pill="running"
            >
              {{ streamingStatusText || '执行中…' }}
            </span>
            <span
              v-else-if="activeHeaderStatus === 'awaiting'"
              class="fyra-cb-header-status-pill is-awaiting"
              data-chatbox-header-status-pill="awaiting"
            >
              待确认
            </span>
            <span
              v-else-if="activeHeaderStatus === 'error'"
              class="fyra-cb-header-status-pill is-error"
              data-chatbox-header-status-pill="error"
            >
              执行异常
            </span>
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
          v-if="showHeaderSessionId && allowCopySessionId && activeSessionId"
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
          v-if="allowForkSession && showHeaderFork && activeSessionId && messages.length > 0"
          type="button"
          class="fyra-cb-header-action-btn is-fork-btn"
          :data-chatbox-fork-session="activeSessionId"
          data-chatbox-header-fork-session="true"
          :disabled="disabled || loading || streaming"
          title="从当前会话创建分支"
          aria-label="从当前会话创建分支"
          @click="emit('fork-session', activeSessionId)"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="4.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.35" />
            <circle cx="11.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.35" />
            <circle cx="4.5" cy="12.5" r="1.6" stroke="currentColor" stroke-width="1.35" />
            <path d="M4.5 5.1V10.9M11.5 5.1C11.5 7.7 8.8 8.3 4.5 8.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
          </svg>
          <span>分支</span>
        </button>
        <FyraActiveModelPill
          v-if="showModelPill"
          :api-base-url="modelApiBaseUrl"
          :theme="theme"
          :compact="mode === 'compact'"
        />
        <span
          v-if="showMemoryPill && memoryTurnCount > 0"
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
          <div v-if="resolvedBrandIconUrl" class="fyra-cb-empty-badge is-brand" aria-hidden="true">
            <img
              :src="resolvedBrandIconUrl"
              alt=""
              class="fyra-cb-empty-brand-img"
              data-chatbox-empty-brand-icon="true"
              draggable="false"
            />
          </div>
          <div v-else class="fyra-cb-empty-badge" aria-hidden="true">✨</div>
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
                <img
                  v-if="msg.role !== 'user' && resolvedBrandIconUrl"
                  :src="resolvedBrandIconUrl"
                  alt=""
                  class="fyra-cb-msg-brand-img"
                  data-chatbox-msg-brand-icon="true"
                  draggable="false"
                  aria-hidden="true"
                />
                <span>{{ msg.role === 'user' ? '我' : (assistantName || title || 'FyraHarness AI 助手') }}</span>
              </span>
              <span
                v-if="msg.role !== 'user' && msg.streaming"
                class="fyra-cb-msg-status is-running"
                data-chatbox-msg-status="running"
              >
                <svg class="fyra-cb-status-spinner" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.8" opacity="0.24" />
                  <path d="M13.75 8A5.75 5.75 0 0 0 8 2.25" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                </svg>
                <span>{{ msg.statusText || '正在执行…' }}</span>
              </span>
              <span
                v-else-if="msg.role !== 'user' && !msg.streaming && msg.content"
                class="fyra-cb-msg-status-icon"
                :class="msg.kind === 'error' ? 'is-error' : 'is-completed'"
                :data-chatbox-msg-status="msg.kind === 'error' ? 'error' : 'completed'"
                :title="msg.kind === 'error' ? '执行异常' : '已完成'"
                aria-hidden="true"
              >
                <svg v-if="msg.kind === 'error'" width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                  <path d="M8 5.1V8.35M8 10.65H8.01" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
                <svg v-else width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="5.75" stroke="currentColor" stroke-width="1.5" />
                  <path d="M5.5 8.15L7.25 9.9L10.75 6.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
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

          <!-- Collapsible Reasoning / Thinking Accordion -->
          <div
            v-if="msg.role !== 'user' && getMessageReasoning(msg)"
            class="fyra-cb-reasoning"
            :class="{
              'is-open': isReasoningExpanded(msg, msgIdx),
              'is-thinking': Boolean(msg.streaming && !msg.content)
            }"
            data-chatbox-reasoning-box="true"
            :data-chatbox-reasoning-open="isReasoningExpanded(msg, msgIdx) ? 'true' : 'false'"
          >
            <button
              type="button"
              class="fyra-cb-reasoning-toggle"
              data-chatbox-reasoning-toggle="true"
              :aria-expanded="isReasoningExpanded(msg, msgIdx) ? 'true' : 'false'"
              @click="toggleReasoning(msg, msgIdx)"
            >
              <svg class="fyra-cb-reasoning-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 2L9.45 6.55L14 8L9.45 9.45L8 14L6.55 9.45L2 8L6.55 6.55L8 2Z"
                  stroke="currentColor"
                  stroke-width="1.45"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span class="fyra-cb-reasoning-label">
                {{ msg.streaming && !msg.content ? '深度思考中…' : '深度思考过程' }}
              </span>
              <span class="fyra-cb-reasoning-hint">{{ formatReasoningHint(getMessageReasoning(msg)) }}</span>
              <svg class="fyra-cb-reasoning-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M4.25 2.75L7.75 6L4.25 9.25" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <div
              v-if="isReasoningExpanded(msg, msgIdx)"
              class="fyra-cb-reasoning-body"
              data-chatbox-reasoning-body="true"
            >
              <pre class="fyra-cb-reasoning-text">{{ getMessageReasoning(msg) }}</pre>
            </div>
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

    <!-- Multimodal composer (centered to 880px stream in full mode) -->
    <div class="fyra-cb-composer-shell" data-chatbox-composer-shell="true">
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
            <svg class="fyra-cb-tool-svg" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.25 5.5C2.25 4.67 2.92 4 3.75 4H5.1L6 2.75H10L10.9 4H12.25C13.08 4 13.75 4.67 13.75 5.5V11.75C13.75 12.58 13.08 13.25 12.25 13.25H3.75C2.92 13.25 2.25 12.58 2.25 11.75V5.5Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              <circle cx="8" cy="8.6" r="2.15" stroke="currentColor" stroke-width="1.5" />
            </svg>
            <span>{{ capturingScreenshot ? '截图中…' : '截图' }}</span>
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
            <svg class="fyra-cb-tool-svg" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M12.65 7.4L7.45 12.6C6.15 13.9 4.05 13.9 2.75 12.6C1.45 11.3 1.45 9.2 2.75 7.9L8.35 2.3C9.22 1.43 10.63 1.43 11.5 2.3C12.37 3.17 12.37 4.58 11.5 5.45L6.15 10.8C5.72 11.23 5.02 11.23 4.58 10.8C4.15 10.37 4.15 9.67 4.58 9.23L9.45 4.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>附件<template v-if="pendingAttachments.length > 0"> ({{ pendingAttachments.length }}/{{ normalizedMaxAttachments }})</template></span>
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
              <img
                v-if="activeScopeItem && activeScopeItem.resolvedIconUrl"
                :src="activeScopeItem.resolvedIconUrl"
                alt=""
                class="fyra-cb-scope-brand-img is-trigger"
                data-chatbox-scope-trigger-icon="true"
                draggable="false"
                aria-hidden="true"
              />
              <svg v-else class="fyra-cb-scope-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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
                        <img
                          v-if="scope.resolvedIconUrl"
                          :src="scope.resolvedIconUrl"
                          alt=""
                          class="fyra-cb-scope-brand-img"
                          data-chatbox-scope-option-icon="true"
                          draggable="false"
                          aria-hidden="true"
                        />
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

          <!-- Cross-Session @ Reference Picker (Icon-only) -->
          <div
            v-if="allowSessionReferences && (normalizedSessions.length > 0 || effectiveReferencedSessionIds.length > 0)"
            ref="refPickerRef"
            class="fyra-cb-ref-picker-wrap"
            :class="{ 'is-open': isRefPickerOpen }"
          >
            <button
              ref="refTriggerRef"
              type="button"
              class="fyra-cb-tool-btn is-icon-only fyra-cb-ref-icon-btn"
              :class="{ 'is-active': effectiveReferencedSessionIds.length > 0 || isRefPickerOpen }"
              data-chatbox-ref-trigger="true"
              aria-haspopup="dialog"
              :aria-expanded="isRefPickerOpen ? 'true' : 'false'"
              :disabled="disabled"
              :title="`引用历史会话（最多 ${normalizedMaxReferencedSessions} 个）`"
              aria-label="引用历史会话"
              @click.stop="toggleRefPicker"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="2.6" stroke="currentColor" stroke-width="1.45" />
                <path
                  d="M10.6 8V8.8C10.6 9.85 11.4 10.6 12.35 10.6C13.45 10.6 14.15 9.65 14.15 8C14.15 4.55 11.4 1.85 8 1.85C4.55 1.85 1.85 4.6 1.85 8C1.85 11.45 4.6 14.15 8.15 14.15C9.55 14.15 10.75 13.75 11.7 13.05"
                  stroke="currentColor"
                  stroke-width="1.45"
                  stroke-linecap="round"
                />
              </svg>
              <span
                v-if="effectiveReferencedSessionIds.length > 0"
                class="fyra-cb-ref-count-badge"
                data-chatbox-ref-count="true"
              >
                {{ effectiveReferencedSessionIds.length }}
              </span>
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

          <slot name="composer-left" />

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

          <span v-if="showComposerHint" class="fyra-cb-hint">Enter 发送 · Shift+Enter 换行 · Ctrl+V 粘贴截图</span>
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
    </div>

    <!-- Floating Row Overflow Menu (zero-clip, Shadow-DOM safe) -->
    <div
      v-if="activeSessionMenuTarget"
      ref="sessionMenuRef"
      class="fyra-cb-session-menu"
      :data-chatbox-session-menu="activeSessionMenuTarget.id"
      role="menu"
      aria-label="会话操作菜单"
      :style="sessionMenuStyle"
      @click.stop
    >
      <button
        v-if="allowRenameSession"
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item"
        :data-chatbox-rename-session="activeSessionMenuTarget.id"
        @click="startRenameSession(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M11.3 2.5L13.5 4.7L5.6 12.6L2.8 13.2L3.4 10.4L11.3 2.5Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
        </svg>
        <span>重命名</span>
      </button>

      <button
        v-if="allowPinSession"
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item"
        :data-chatbox-menu-pin-session="activeSessionMenuTarget.id"
        @click="handleMenuPinSession(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M9.75 2.5L13.5 6.25L12 7.75L11.1 7.25L8.65 9.7L9.2 11.6L8.15 12.65L5.7 10.2L2.75 13.15M9.75 2.5L8.25 4L8.75 4.9L6.3 7.35L4.4 6.8L3.35 7.85L5.8 10.3"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span>{{ activeSessionMenuTarget.pinned ? '取消置顶' : '置顶对话' }}</span>
      </button>

      <template v-if="allowMoveSessionProject && normalizedProjects.length > 0">
        <button
          type="button"
          role="menuitem"
          class="fyra-cb-menu-item has-sub"
          :class="{ 'is-expanded': isMoveProjectExpanded }"
          :data-chatbox-move-project-trigger="activeSessionMenuTarget.id"
          :aria-expanded="isMoveProjectExpanded ? 'true' : 'false'"
          @click="isMoveProjectExpanded = !isMoveProjectExpanded"
        >
          <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2 4.25C2 3.56 2.56 3 3.25 3H6.15C6.53 3 6.89 3.17 7.13 3.47L7.87 4.4C8.11 4.7 8.47 4.87 8.85 4.87H12.75C13.44 4.87 14 5.43 14 6.12V11.75C14 12.44 13.44 13 12.75 13H3.25C2.56 13 2 12.44 2 11.75V4.25Z"
              stroke="currentColor"
              stroke-width="1.3"
              stroke-linejoin="round"
            />
          </svg>
          <span>移动至项目</span>
          <svg
            class="fyra-cb-menu-sub-chevron"
            :class="{ 'is-open': isMoveProjectExpanded }"
            width="11"
            height="11"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path d="M4.25 2.75L7.75 6L4.25 9.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <div
          v-if="isMoveProjectExpanded"
          class="fyra-cb-menu-sublist"
          :data-chatbox-move-project-list="activeSessionMenuTarget.id"
          role="group"
          aria-label="选择目标项目"
        >
          <button
            v-for="proj in normalizedProjects"
            :key="proj.id"
            type="button"
            role="menuitem"
            class="fyra-cb-menu-subitem"
            :class="{ 'is-selected': activeSessionMenuTarget.projectId === proj.id }"
            :data-chatbox-move-project-option="proj.id"
            @click="handleMoveSessionToProject(activeSessionMenuTarget, proj.id, proj.name)"
          >
            <span class="fyra-cb-menu-subitem-label" :title="proj.name">{{ proj.name }}</span>
            <span v-if="activeSessionMenuTarget.projectId === proj.id" class="fyra-cb-menu-check" aria-hidden="true">✓</span>
          </button>
          <button
            type="button"
            role="menuitem"
            class="fyra-cb-menu-subitem"
            :class="{ 'is-selected': !activeSessionMenuTarget.projectId }"
            data-chatbox-move-project-option=""
            @click="handleMoveSessionToProject(activeSessionMenuTarget, '', '')"
          >
            <span class="fyra-cb-menu-subitem-label">通用对话（无项目）</span>
            <span v-if="!activeSessionMenuTarget.projectId" class="fyra-cb-menu-check" aria-hidden="true">✓</span>
          </button>
        </div>
      </template>

      <button
        v-if="allowForkSession && !showArchivedOnly"
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item"
        :data-chatbox-fork-session="activeSessionMenuTarget.id"
        @click="handleMenuForkSession(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="4.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
          <circle cx="11.5" cy="3.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
          <circle cx="4.5" cy="12.5" r="1.6" stroke="currentColor" stroke-width="1.3" />
          <path d="M4.5 5.1V10.9M11.5 5.1C11.5 7.7 8.8 8.3 4.5 8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        </svg>
        <span>创建分支</span>
      </button>

      <button
        v-if="allowCopySessionId"
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item"
        :class="{ 'is-copied': copiedSessionId === activeSessionMenuTarget.id }"
        :data-chatbox-copy-session-id="activeSessionMenuTarget.id"
        @click="handleMenuCopySessionId(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3" />
          <path d="M10.5 5.5V4C10.5 3.17 9.83 2.5 9 2.5H4C3.17 2.5 2.5 3.17 2.5 4V9C2.5 9.83 3.17 10.5 4 10.5H5.5" stroke="currentColor" stroke-width="1.3" />
        </svg>
        <span>{{ copiedSessionId === activeSessionMenuTarget.id ? '✓ 已复制' : '复制会话 ID' }}</span>
      </button>

      <div class="fyra-cb-menu-divider" aria-hidden="true"></div>

      <button
        v-if="allowArchive && !showArchivedOnly"
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item"
        :data-chatbox-archive-session="activeSessionMenuTarget.id"
        @click="handleMenuArchiveSession(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="2" y="2.75" width="12" height="2.75" rx="1" stroke="currentColor" stroke-width="1.3" />
          <path d="M3.25 5.5V12C3.25 12.69 3.81 13.25 4.5 13.25H11.5C12.19 13.25 12.75 12.69 12.75 12V5.5" stroke="currentColor" stroke-width="1.3" />
          <path d="M6.5 8.25H9.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
        </svg>
        <span>归档会话</span>
      </button>

      <button
        type="button"
        role="menuitem"
        class="fyra-cb-menu-item is-danger"
        :data-chatbox-delete-session="activeSessionMenuTarget.id"
        @click="handleMenuDeleteSession(activeSessionMenuTarget)"
      >
        <svg class="fyra-cb-menu-icon" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M2.75 4.25H13.25M5.75 4.25V3C5.75 2.59 6.09 2.25 6.5 2.25H9.5C9.91 2.25 10.25 2.59 10.25 3V4.25M4.25 4.25L4.9 12.55C4.95 13.09 5.4 13.5 5.95 13.5H10.05C10.6 13.5 11.05 13.09 11.1 12.55L11.75 4.25" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>删除…</span>
      </button>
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
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import FyraActiveModelPill from './FyraActiveModelPill.vue';
import FyraMarkdownContent from './FyraMarkdownContent.vue';

const MAX_IMAGE_EDGE_PX = 1024;
const PNG_COMPRESS_THRESHOLD_BYTES = 450 * 1024;
const MAX_TOTAL_ATTACHMENTS_BYTES = 8 * 1024 * 1024;
const NARROW_VIEWPORT_PX = 900;
const NARROW_CONTAINER_PX = 760;
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_BINARY_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TEXT_EXCERPT_CHARS = 3000;
const CAPTURE_FALLBACK_HINT = '可按 Ctrl+V 直接粘贴系统截图，或点击上传图片附件';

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
  assistantName: { type: String, default: '' },
  brandIconUrl: { type: String, default: '' },
  appIconUrls: { type: Object, default: () => ({}) },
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
  projects: { type: Array, default: () => [] },
  defaultGroupBy: { type: String, default: '' },
  sidebarPrefsKey: { type: String, default: 'fyra_cb_sidebar_prefs_v1' },
  allowArchive: { type: Boolean, default: true },
  allowRenameSession: { type: Boolean, default: true },
  allowPinSession: { type: Boolean, default: true },
  allowMoveSessionProject: { type: Boolean, default: true },
  activeSessionId: { type: String, default: '' },
  sessionsLoading: { type: Boolean, default: false },
  showCloudSync: { type: Boolean, default: false },
  cloudSyncLoading: { type: Boolean, default: false },
  contextScopes: { type: Array, default: () => [] },
  selectedScopeId: { type: String, default: '' },
  scopePickerPlaceholder: { type: String, default: '选择应用/项目上下文' },
  allowCopySessionId: { type: Boolean, default: true },
  allowForkSession: { type: Boolean, default: false },
  showHeaderSessionId: { type: Boolean, default: false },
  showHeaderFork: { type: Boolean, default: true },
  showMemoryPill: { type: Boolean, default: false },
  showComposerHint: { type: Boolean, default: false },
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
  'rename-session',
  'pin-session',
  'move-session-project',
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

const GROUP_BY_OPTIONS = Object.freeze([
  { value: 'project', label: '按项目' },
  { value: 'time', label: '按时间' },
  { value: 'app', label: '按应用' },
  { value: 'none', label: '不分组' }
]);
const SORT_BY_OPTIONS = Object.freeze([
  { value: 'updated', label: '最近活跃' },
  { value: 'created', label: '创建时间' },
  { value: 'title', label: '标题排序' }
]);
const VALID_GROUP_BY = new Set(['project', 'time', 'app', 'none']);
const VALID_SORT_BY = new Set(['updated', 'created', 'title']);

function readSidebarPrefs(storageKey) {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      groupBy: VALID_GROUP_BY.has(parsed.groupBy) ? parsed.groupBy : null,
      sortBy: VALID_SORT_BY.has(parsed.sortBy) ? parsed.sortBy : 'updated',
      showDetails: Boolean(parsed.showDetails),
      collapsedGroups: Array.isArray(parsed.collapsedGroups)
        ? parsed.collapsedGroups.map((k) => String(k || '').trim()).filter(Boolean)
        : []
    };
  } catch {
    return null;
  }
}

function writeSidebarPrefs(storageKey, prefs) {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(storageKey, JSON.stringify(prefs));
  } catch {
    // ignore storage quota / privacy mode failures
  }
}

const initialSidebarPrefs = readSidebarPrefs(props.sidebarPrefsKey);

function detectInitialNarrowViewport() {
  if (typeof window === 'undefined') return false;
  const vw = Number(window.innerWidth);
  return Number.isFinite(vw) && vw > 0 && vw <= NARROW_VIEWPORT_PX;
}

const chatboxRootRef = ref(null);
const isNarrowLayout = ref(detectInitialNarrowViewport());
const isSidebarCollapsed = ref(isNarrowLayout.value);
const reasoningToggleOverrides = reactive({});
let sidebarResizeObserver = null;
let windowResizeListenerAttached = false;

const sessionSearchQuery = ref('');
const showArchivedOnly = ref(false);
const pendingDeleteSession = ref(null);

const isViewOptionsOpen = ref(false);
const isViewAdvancedOpen = ref(false);
const userSelectedGroupBy = ref(initialSidebarPrefs?.groupBy ?? null);
const sidebarSortBy = ref(initialSidebarPrefs?.sortBy ?? 'updated');
const showSessionDetails = ref(initialSidebarPrefs?.showDetails ?? false);
const collapsedGroupKeys = ref(new Set(initialSidebarPrefs?.collapsedGroups ?? []));

const sidebarHeadRef = ref(null);
const viewOptionsTriggerRef = ref(null);
const viewOptionsPopoverRef = ref(null);
let viewOptionsListenersAttached = false;

const openSessionMenuId = ref(null);
const sessionMenuStyle = ref({});
const isMoveProjectExpanded = ref(false);
const sessionMenuRef = ref(null);
let sessionMenuTriggerEl = null;
let sessionMenuListenersAttached = false;
let menuCopyCloseTimerId = null;

const renamingSessionId = ref(null);
const renameOriginalTitle = ref('');
const renameDraft = ref('');
const renameInputRef = ref(null);
let renameCancelled = false;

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

function eventHitsElement(event, el) {
  if (!el) return false;
  if (typeof event?.composedPath === 'function') {
    const path = event.composedPath();
    if (Array.isArray(path) && path.includes(el)) return true;
  }
  return Boolean(typeof el.contains === 'function' && event?.target && el.contains(event.target));
}

const SAFE_BRAND_ROOT_PATH_RE = /^\/(?!\/)[^\s"'<>\\]*$/;
const SAFE_BRAND_HTTP_URL_RE = /^https?:\/\/[^\s"'<>\\]+$/i;
const SAFE_BRAND_DATA_PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_BRAND_DATA_SVG_RE = /^data:image\/svg\+xml(?:;charset=[^;,]+)?(?:;base64,[A-Za-z0-9+/=\s]+|,[^"'<>]*)$/i;

function safeBrandIconUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (UNSAFE_SCHEME_RE.test(trimmed)) {
    UNSAFE_SCHEME_RE.lastIndex = 0;
    return '';
  }
  UNSAFE_SCHEME_RE.lastIndex = 0;
  if (SAFE_BRAND_ROOT_PATH_RE.test(trimmed)) return trimmed;
  if (SAFE_BRAND_HTTP_URL_RE.test(trimmed)) return trimmed;
  if (SAFE_BRAND_DATA_PNG_RE.test(trimmed)) return trimmed;
  if (SAFE_BRAND_DATA_SVG_RE.test(trimmed)) {
    const lower = trimmed.toLowerCase();
    if (lower.includes('<script') || lower.includes('javascript:')) return '';
    return trimmed;
  }
  return '';
}

const resolvedBrandIconUrl = computed(() => safeBrandIconUrl(props.brandIconUrl));

const normalizedAppIconUrls = computed(() => {
  const out = new Map();
  const src = props.appIconUrls;
  if (!src || typeof src !== 'object') return out;
  for (const [key, val] of Object.entries(src)) {
    const k = String(key || '').trim().toLowerCase();
    const safeUrl = safeBrandIconUrl(val);
    if (k && safeUrl) {
      out.set(k, safeUrl);
    }
  }
  return out;
});

function lookupAppIconUrl(candidates) {
  const map = normalizedAppIconUrls.value;
  if (map.size === 0) return '';
  for (const rawKey of candidates) {
    const k = String(rawKey || '').trim().toLowerCase();
    if (!k) continue;
    const hit = map.get(k);
    if (hit) return hit;
  }
  return '';
}

const VALID_SESSION_STATUSES = new Set(['running', 'awaiting', 'completed', 'error', 'idle', 'draft']);

function resolveAppGroupMeta(appId, scopeLabel) {
  const rawScope = String(scopeLabel || '').trim();
  const rawApp = String(appId || '').trim();
  const primary = rawScope || (rawApp.toLowerCase() === 'generic' ? '' : rawApp);
  if (!primary || primary === '通用对话') {
    return { label: '通用对话', iconKind: 'general', canonicalAppKey: 'general', isGeneral: true };
  }
  const candidates = [rawScope.toLowerCase(), rawApp.toLowerCase()].filter(Boolean);
  const hasAny = (tokens) =>
    candidates.some((c) => tokens.some((t) => c === t || c.includes(t)));

  if (hasAny(['fyrachat', '消息'])) {
    return { label: 'FyraChat 消息', iconKind: 'chat', canonicalAppKey: 'fyrachat', isGeneral: false };
  }
  if (hasAny(['fyrafilebox', '网盘'])) {
    return { label: 'FyraFileBox 网盘', iconKind: 'files', canonicalAppKey: 'fyrafilebox', isGeneral: false };
  }
  if (hasAny(['fyraspan'])) {
    return { label: 'FyraSpan 3D', iconKind: '3d', canonicalAppKey: 'fyraspan', isGeneral: false };
  }
  if (hasAny(['fyrax-mobile', 'fyramobile'])) {
    return { label: 'FyraX Mobile', iconKind: 'mobile', canonicalAppKey: 'fyrax-mobile', isGeneral: false };
  }
  if (hasAny(['fyraxcode', 'fyrax-code'])) {
    return { label: 'FyraXCode Studio', iconKind: 'code', canonicalAppKey: 'fyraxcode', isGeneral: false };
  }
  if (hasAny(['fyraconvert'])) {
    return { label: 'FyraConvert', iconKind: 'convert', canonicalAppKey: 'fyraconvert', isGeneral: false };
  }
  if (hasAny(['fyrachron'])) {
    return { label: 'FyraChron', iconKind: 'chron', canonicalAppKey: 'fyrachron', isGeneral: false };
  }
  if (hasAny(['fyrasheetx'])) {
    return { label: 'FyraSheetX', iconKind: 'sheet', canonicalAppKey: 'fyrasheetx', isGeneral: false };
  }
  if (hasAny(['fyrax-web', 'home', 'ai 对话', 'ai对话', 'ai 工作台'])) {
    return { label: 'AI 对话', iconKind: 'ai', canonicalAppKey: 'fyrax-web', isGeneral: false };
  }
  return { label: primary, iconKind: 'app', canonicalAppKey: rawApp.toLowerCase() || primary.toLowerCase(), isGeneral: false };
}

function resolveGroupBrandIconUrl(group) {
  if (!group) return '';
  if (group.kind === 'general') {
    return lookupAppIconUrl(['general']);
  }
  if (group.kind !== 'app') return '';
  const keys = [
    ...(Array.isArray(group.rawAppIds) ? group.rawAppIds : []),
    group.canonicalAppKey,
    group.iconKind,
    ...(group.iconKind === 'ai' ? ['fyrax', 'fyrax-web'] : []),
    ...(group.iconKind === 'mobile' ? ['fyrax'] : []),
    group.label
  ];
  return lookupAppIconUrl(keys);
}

function resolveSessionStatus(sess) {
  const isActive = Boolean(sess?.id && sess.id === props.activeSessionId);
  if (isActive) {
    if (normalizedPendingApproval.value || normalizedPendingQuestion.value) return 'awaiting';
    if (props.streaming || props.loading) return 'running';
  }
  if (sess?.status && VALID_SESSION_STATUSES.has(sess.status)) {
    return sess.status;
  }
  if (sess?.messageCount === 0) return 'draft';
  return 'idle';
}

function formatSessionStatusLabel(status) {
  switch (status) {
    case 'running':
      return '智能体正在执行';
    case 'awaiting':
      return '等待人工确认';
    case 'completed':
      return '已完成';
    case 'error':
      return '执行异常';
    case 'draft':
      return '空白草稿';
    default:
      return '历史对话';
  }
}

const activeHeaderStatus = computed(() => {
  if (normalizedPendingApproval.value || normalizedPendingQuestion.value) return 'awaiting';
  if (props.streaming || props.loading) return 'running';
  if (Boolean(props.errorMessage)) return 'error';
  if (Array.isArray(props.messages) && props.messages.length > 0) return 'completed';
  return 'draft';
});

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
    const scopeKey = String(item.scopeKey || item.scope_key || item.appScopeKey || item.app_scope_key || '').trim();
    const appId = String(item.appId || item.app_id || '').trim();
    const projectId = String(
      item.projectId || item.workspaceId || item.workspace_id || item.project_id || ''
    ).trim();
    const projectName = String(
      item.projectName || item.workspaceName || item.workspace_name || item.project_name || ''
    ).trim();
    const rawCount = item.messageCount ?? item.message_count ?? item.turnCount ?? item.turn_count;
    const messageCount =
      typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount >= 0
        ? Math.floor(rawCount)
        : null;
    const rawStatus = String(item.status || '').trim().toLowerCase();
    const status = VALID_SESSION_STATUSES.has(rawStatus) ? rawStatus : '';
    const unread = Boolean(item.unread ?? item.hasUnread ?? item.has_unread);
    const updatedAt = item.updatedAt ?? item.updated_at ?? null;
    const createdAt = item.createdAt ?? item.created_at ?? null;
    const synced = Boolean(item.synced);
    const pinned = Boolean(item.pinned);
    const forkedFrom = String(item.forkedFrom || item.forked_from || '').trim();
    out.push({
      id,
      title,
      preview,
      scopeLabel,
      scopeKey,
      appId,
      projectId,
      projectName,
      status,
      unread,
      messageCount,
      updatedAt,
      createdAt,
      synced,
      pinned,
      forkedFrom
    });
  }
  return out;
}

const normalizedSessions = computed(() => normalizeSessionList(props.sessions));
const normalizedArchivedSessions = computed(() => normalizeSessionList(props.archivedSessions));

const normalizedProjects = computed(() => {
  if (!Array.isArray(props.projects)) return [];
  const out = [];
  const seen = new Set();
  for (const item of props.projects) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || item.projectId || item.project_id || '').trim();
    const name = String(item.name || item.title || item.label || id).trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const code = String(item.code || '').trim();
    out.push({ id, name, ...(code ? { code } : {}) });
  }
  return out;
});

const defaultResolvedGroupBy = computed(() => {
  const explicit = String(props.defaultGroupBy || '').trim();
  if (VALID_GROUP_BY.has(explicit)) return explicit;
  if (
    normalizedProjects.value.length > 0 ||
    normalizedSessions.value.some((s) => Boolean(s.projectId)) ||
    normalizedArchivedSessions.value.some((s) => Boolean(s.projectId))
  ) {
    return 'project';
  }
  return 'time';
});

const effectiveGroupBy = computed(() => userSelectedGroupBy.value || defaultResolvedGroupBy.value);

const hasActiveViewFilters = computed(
  () =>
    showArchivedOnly.value ||
    effectiveGroupBy.value !== defaultResolvedGroupBy.value ||
    sidebarSortBy.value !== 'updated' ||
    showSessionDetails.value
);

function persistSidebarPrefs() {
  writeSidebarPrefs(props.sidebarPrefsKey, {
    groupBy: userSelectedGroupBy.value,
    sortBy: sidebarSortBy.value,
    showDetails: showSessionDetails.value,
    collapsedGroups: Array.from(collapsedGroupKeys.value)
  });
}

function selectGroupBy(next) {
  if (!VALID_GROUP_BY.has(next)) return;
  userSelectedGroupBy.value = next;
  persistSidebarPrefs();
}

function selectSortBy(next) {
  if (!VALID_SORT_BY.has(next)) return;
  sidebarSortBy.value = next;
  persistSidebarPrefs();
}

function toggleShowArchivedOnly() {
  showArchivedOnly.value = !showArchivedOnly.value;
  closeSessionMenu();
}

function toggleShowSessionDetails() {
  showSessionDetails.value = !showSessionDetails.value;
  persistSidebarPrefs();
}

function isGroupCollapsed(groupKey) {
  return collapsedGroupKeys.value.has(groupKey);
}

function toggleGroupCollapsed(groupKey) {
  const next = new Set(collapsedGroupKeys.value);
  if (next.has(groupKey)) next.delete(groupKey);
  else next.add(groupKey);
  collapsedGroupKeys.value = next;
  persistSidebarPrefs();
}

function expandAllGroups() {
  collapsedGroupKeys.value = new Set();
  persistSidebarPrefs();
}

function collapseAllGroups() {
  const next = new Set();
  for (const g of sessionGroups.value) {
    if (!g.hideHeader && g.key) next.add(g.key);
  }
  collapsedGroupKeys.value = next;
  persistSidebarPrefs();
}

watch(
  () => normalizedArchivedSessions.value.length,
  (len, prevLen) => {
    if (prevLen > 0 && len === 0 && showArchivedOnly.value) {
      showArchivedOnly.value = false;
    }
  }
);

const displayedSessions = computed(() => {
  const source = showArchivedOnly.value ? normalizedArchivedSessions.value : normalizedSessions.value;
  const q = sessionSearchQuery.value.trim().toLowerCase();
  if (!q) return source;
  const projectMap = new Map(normalizedProjects.value.map((p) => [p.id, p.name]));
  return source.filter((sess) => {
    const resolvedProject = sess.projectName || (sess.projectId ? projectMap.get(sess.projectId) || '' : '');
    const hay = `${sess.title} ${sess.preview} ${sess.scopeLabel} ${sess.appId} ${resolvedProject} ${sess.projectId} ${sess.id}`.toLowerCase();
    return hay.includes(q);
  });
});

function toEpochMs(ts) {
  if (!ts) return 0;
  try {
    const d = ts instanceof Date ? ts : new Date(ts);
    const ms = d.getTime();
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

function sortSessionItems(items, sortBy, includePinnedPriority = true) {
  return [...items].sort((a, b) => {
    if (includePinnedPriority) {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
    }
    if (sortBy === 'title') {
      return a.title.localeCompare(b.title, 'zh-CN');
    }
    if (sortBy === 'created') {
      return toEpochMs(b.createdAt || b.updatedAt) - toEpochMs(a.createdAt || a.updatedAt);
    }
    return toEpochMs(b.updatedAt || b.createdAt) - toEpochMs(a.updatedAt || a.createdAt);
  });
}

function resolveTimeBucket(ts, now) {
  const ms = toEpochMs(ts);
  if (!ms) return { key: 'time:older', label: '更早', order: 4 };
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY_MS = 86_400_000;
  if (ms >= startOfToday) return { key: 'time:today', label: '今天', order: 0 };
  if (ms >= startOfToday - DAY_MS) return { key: 'time:yesterday', label: '昨天', order: 1 };
  if (ms >= startOfToday - 6 * DAY_MS) return { key: 'time:7d', label: '近 7 天', order: 2 };
  if (ms >= startOfToday - 29 * DAY_MS) return { key: 'time:30d', label: '近 30 天', order: 3 };
  return { key: 'time:older', label: '更早', order: 4 };
}

const sessionGroups = computed(() => {
  const list = displayedSessions.value;
  const sortBy = sidebarSortBy.value;
  const mode = effectiveGroupBy.value;
  const isSearching = sessionSearchQuery.value.trim().length > 0;

  if (mode === 'none') {
    if (list.length === 0) return [];
    return [
      {
        key: '__flat__',
        label: '',
        kind: 'flat',
        iconKind: 'flat',
        hideHeader: true,
        projectId: '',
        isGeneral: false,
        items: sortSessionItems(list, sortBy, true)
      }
    ];
  }

  if (mode === 'project') {
    const projectMap = new Map();
    normalizedProjects.value.forEach((proj, idx) => {
      projectMap.set(proj.id, {
        key: `project:${proj.id}`,
        projectId: proj.id,
        label: proj.name,
        kind: 'project',
        iconKind: 'project',
        hideHeader: false,
        isGeneral: false,
        naturalOrder: idx,
        latestTs: 0,
        items: []
      });
    });

    const generalItems = [];
    for (const sess of list) {
      if (sess.projectId) {
        let bucket = projectMap.get(sess.projectId);
        if (!bucket) {
          bucket = {
            key: `project:${sess.projectId}`,
            projectId: sess.projectId,
            label: sess.projectName || sess.projectId,
            kind: 'project',
            iconKind: 'project',
            hideHeader: false,
            isGeneral: false,
            naturalOrder: projectMap.size,
            latestTs: 0,
            items: []
          };
          projectMap.set(sess.projectId, bucket);
        }
        bucket.items.push(sess);
        const ts = toEpochMs(sess.updatedAt || sess.createdAt);
        if (ts > bucket.latestTs) bucket.latestTs = ts;
      } else {
        generalItems.push(sess);
      }
    }

    const projectBuckets = Array.from(projectMap.values())
      .filter((bucket) => {
        if (bucket.items.length > 0) return true;
        return !isSearching && !showArchivedOnly.value;
      })
      .map((bucket) => ({
        ...bucket,
        items: sortSessionItems(bucket.items, sortBy, true)
      }))
      .sort((a, b) => {
        const aHas = a.items.length > 0 ? 1 : 0;
        const bHas = b.items.length > 0 ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        if (aHas && bHas && b.latestTs !== a.latestTs) return b.latestTs - a.latestTs;
        return a.naturalOrder - b.naturalOrder;
      });

    if (generalItems.length > 0) {
      projectBuckets.push({
        key: '__general__',
        projectId: '',
        label: '通用对话',
        kind: 'general',
        iconKind: 'general',
        hideHeader: false,
        isGeneral: true,
        naturalOrder: 999999,
        latestTs: 0,
        items: sortSessionItems(generalItems, sortBy, true)
      });
    }

    return projectBuckets;
  }

  if (list.length === 0) return [];

  const pinnedItems = list.filter((s) => s.pinned);
  const regularItems = list.filter((s) => !s.pinned);
  const groups = [];

  if (pinnedItems.length > 0) {
    groups.push({
      key: `${mode}:__pinned__`,
      label: '已置顶',
      kind: 'pinned',
      iconKind: 'pinned',
      hideHeader: false,
      projectId: '',
      isGeneral: false,
      items: sortSessionItems(pinnedItems, sortBy, false)
    });
  }

  if (mode === 'time') {
    const now = new Date();
    const bucketMap = new Map();
    for (const sess of regularItems) {
      const refTs = sortBy === 'created' ? (sess.createdAt || sess.updatedAt) : (sess.updatedAt || sess.createdAt);
      const info = resolveTimeBucket(refTs, now);
      let bucket = bucketMap.get(info.key);
      if (!bucket) {
        bucket = {
          key: info.key,
          label: info.label,
          order: info.order,
          kind: 'time',
          iconKind: 'time',
          hideHeader: false,
          projectId: '',
          isGeneral: false,
          items: []
        };
        bucketMap.set(info.key, bucket);
      }
      bucket.items.push(sess);
    }
    const timeBuckets = Array.from(bucketMap.values())
      .sort((a, b) => a.order - b.order)
      .map((bucket) => ({
        ...bucket,
        items: sortSessionItems(bucket.items, sortBy, false)
      }));
    return [...groups, ...timeBuckets];
  }

  // mode === 'app'
  const appMap = new Map();
  for (const sess of regularItems) {
    const meta = resolveAppGroupMeta(sess.appId, sess.scopeLabel);
    const key = `app:${meta.label}`;
    let bucket = appMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        label: meta.label,
        kind: meta.isGeneral ? 'general' : 'app',
        iconKind: meta.iconKind,
        canonicalAppKey: meta.canonicalAppKey,
        rawAppIds: [],
        hideHeader: false,
        projectId: '',
        isGeneral: meta.isGeneral,
        latestTs: 0,
        items: []
      };
      appMap.set(key, bucket);
    }
    if (sess.appId && !bucket.rawAppIds.includes(sess.appId)) {
      bucket.rawAppIds.push(sess.appId);
    }
    bucket.items.push(sess);
    const ts = toEpochMs(sess.updatedAt || sess.createdAt);
    if (ts > bucket.latestTs) bucket.latestTs = ts;
  }

  const appBuckets = Array.from(appMap.values())
    .sort((a, b) => {
      if (a.isGeneral !== b.isGeneral) return a.isGeneral ? 1 : -1;
      if (b.latestTs !== a.latestTs) return b.latestTs - a.latestTs;
      return a.label.localeCompare(b.label, 'zh-CN');
    })
    .map((bucket) => ({
      ...bucket,
      brandIconUrl: resolveGroupBrandIconUrl(bucket),
      items: sortSessionItems(bucket.items, sortBy, false)
    }));

  return [...groups, ...appBuckets];
});

const isSessionListEmpty = computed(() => sessionGroups.value.length === 0);

const activeSessionMenuTarget = computed(() => {
  const id = openSessionMenuId.value;
  if (!id) return null;
  return displayedSessions.value.find((s) => s.id === id) || null;
});

function handleViewOptionsOutsideEvent(event) {
  if (!isViewOptionsOpen.value) return;
  if (
    eventHitsElement(event, viewOptionsPopoverRef.value) ||
    eventHitsElement(event, viewOptionsTriggerRef.value)
  ) {
    return;
  }
  closeViewOptions(false);
}

function handleViewOptionsKeydown(event) {
  if (!isViewOptionsOpen.value) return;
  if (event?.key === 'Escape') {
    closeViewOptions(true);
  }
}

function attachViewOptionsListeners() {
  if (viewOptionsListenersAttached) return;
  viewOptionsListenersAttached = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', handleViewOptionsOutsideEvent);
    document.addEventListener('click', handleViewOptionsOutsideEvent);
    document.addEventListener('keydown', handleViewOptionsKeydown);
  }
}

function detachViewOptionsListeners() {
  if (!viewOptionsListenersAttached) return;
  viewOptionsListenersAttached = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('mousedown', handleViewOptionsOutsideEvent);
    document.removeEventListener('click', handleViewOptionsOutsideEvent);
    document.removeEventListener('keydown', handleViewOptionsKeydown);
  }
}

function openViewOptions() {
  closeSessionMenu();
  isViewOptionsOpen.value = true;
  attachViewOptionsListeners();
}

function closeViewOptions(restoreFocus = false) {
  if (!isViewOptionsOpen.value) return;
  isViewOptionsOpen.value = false;
  detachViewOptionsListeners();
  if (restoreFocus && viewOptionsTriggerRef.value && typeof viewOptionsTriggerRef.value.focus === 'function') {
    try {
      viewOptionsTriggerRef.value.focus();
    } catch {
      // ignore headless focus errors
    }
  }
}

function toggleViewOptions() {
  if (isViewOptionsOpen.value) closeViewOptions(false);
  else openViewOptions();
}

function handleSessionMenuOutsideEvent(event) {
  if (!openSessionMenuId.value) return;
  if (
    eventHitsElement(event, sessionMenuRef.value) ||
    eventHitsElement(event, sessionMenuTriggerEl)
  ) {
    return;
  }
  closeSessionMenu();
}

function handleSessionMenuKeydown(event) {
  if (!openSessionMenuId.value) return;
  if (event?.key === 'Escape') {
    closeSessionMenu(true);
  }
}

function attachSessionMenuListeners() {
  if (sessionMenuListenersAttached) return;
  sessionMenuListenersAttached = true;
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('mousedown', handleSessionMenuOutsideEvent);
    document.addEventListener('click', handleSessionMenuOutsideEvent);
    document.addEventListener('keydown', handleSessionMenuKeydown);
  }
}

function detachSessionMenuListeners() {
  if (!sessionMenuListenersAttached) return;
  sessionMenuListenersAttached = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('mousedown', handleSessionMenuOutsideEvent);
    document.removeEventListener('click', handleSessionMenuOutsideEvent);
    document.removeEventListener('keydown', handleSessionMenuKeydown);
  }
}

function closeSessionMenu(restoreFocus = false) {
  if (menuCopyCloseTimerId && typeof clearTimeout === 'function') {
    clearTimeout(menuCopyCloseTimerId);
    menuCopyCloseTimerId = null;
  }
  const trigger = sessionMenuTriggerEl;
  openSessionMenuId.value = null;
  isMoveProjectExpanded.value = false;
  sessionMenuTriggerEl = null;
  detachSessionMenuListeners();
  if (restoreFocus && trigger && typeof trigger.focus === 'function') {
    try {
      trigger.focus();
    } catch {
      // ignore headless focus errors
    }
  }
}

function toggleSessionMenu(sess, event) {
  if (!sess?.id || props.disabled) return;
  if (openSessionMenuId.value === sess.id) {
    closeSessionMenu();
    return;
  }
  closeViewOptions(false);
  openSessionMenuId.value = sess.id;
  isMoveProjectExpanded.value = false;
  const triggerEl = event?.currentTarget || null;
  sessionMenuTriggerEl = triggerEl;

  const rect = triggerEl && typeof triggerEl.getBoundingClientRect === 'function'
    ? triggerEl.getBoundingClientRect()
    : null;
  if (rect && (rect.width > 0 || rect.height > 0) && typeof window !== 'undefined') {
    const menuWidth = 192;
    const estimatedHeight = 256;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const openUp = vh - rect.bottom < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.max(8, Math.min(rect.right - menuWidth, vw - menuWidth - 8));
    sessionMenuStyle.value = openUp
      ? { left: `${left}px`, bottom: `${Math.max(8, vh - rect.top + 4)}px`, top: 'auto' }
      : { left: `${left}px`, top: `${Math.min(rect.bottom + 4, vh - 40)}px`, bottom: 'auto' };
  } else {
    sessionMenuStyle.value = { left: '16px', top: '64px' };
  }
  attachSessionMenuListeners();
}

function handleSessionListScroll() {
  if (openSessionMenuId.value) {
    closeSessionMenu();
  }
}

function emitNewSessionForGroup(group) {
  if (props.disabled) return;
  emit('new-session', {
    projectId: group?.projectId || '',
    projectName: group?.projectId ? (group.label || '') : ''
  });
  if (isNarrowLayout.value) {
    closeSidebarDrawer();
  }
}

function handleTopNewSessionClick() {
  if (props.disabled) return;
  emit('new-session');
  if (isNarrowLayout.value) {
    closeSidebarDrawer();
  }
}

function handleSessionRowClick(sess) {
  if (!sess?.id) return;
  if (showArchivedOnly.value) {
    emit('restore-session', sess.id);
  } else {
    emit('select-session', sess.id);
  }
  if (isNarrowLayout.value) {
    closeSidebarDrawer();
  }
}

function closeSidebarDrawer() {
  closeViewOptions(false);
  closeSessionMenu();
  isSidebarCollapsed.value = true;
}

function updateNarrowLayout(containerWidth = 0) {
  let nextNarrow = false;
  if (Number.isFinite(containerWidth) && containerWidth > 0) {
    nextNarrow = containerWidth <= NARROW_CONTAINER_PX;
  } else if (typeof window !== 'undefined') {
    const vw = Number(window.innerWidth);
    nextNarrow = Number.isFinite(vw) && vw > 0 && vw <= NARROW_VIEWPORT_PX;
  }
  const prevNarrow = isNarrowLayout.value;
  isNarrowLayout.value = nextNarrow;
  if (nextNarrow && !prevNarrow) {
    closeSidebarDrawer();
  }
}

function handleWindowResize() {
  const rootEl = chatboxRootRef.value;
  const rectW = rootEl && typeof rootEl.getBoundingClientRect === 'function'
    ? Number(rootEl.getBoundingClientRect().width)
    : 0;
  updateNarrowLayout(rectW);
}

function getMessageKey(msg, msgIdx) {
  return String(msg?.id || `msg-${msgIdx}`);
}

function getMessageReasoning(msg) {
  return String(msg?.reasoningContent ?? msg?.reasoning ?? '').trim();
}

function isReasoningExpanded(msg, msgIdx) {
  const key = getMessageKey(msg, msgIdx);
  const override = reasoningToggleOverrides[key];
  if (typeof override === 'boolean') {
    return override;
  }
  return Boolean(msg?.streaming && !String(msg?.content || '').trim());
}

function toggleReasoning(msg, msgIdx) {
  const key = getMessageKey(msg, msgIdx);
  reasoningToggleOverrides[key] = !isReasoningExpanded(msg, msgIdx);
}

function formatReasoningHint(text) {
  const str = String(text || '').trim();
  if (!str) return '';
  const lines = str.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
  if (lines > 1) return `${lines} 行 · ${str.length} 字`;
  return `${str.length} 字`;
}

function emitPinSession(sess) {
  if (!sess?.id || props.disabled) return;
  emit('pin-session', { id: sess.id, pinned: !sess.pinned });
}

function handleMenuPinSession(sess) {
  emitPinSession(sess);
  closeSessionMenu();
}

function handleMoveSessionToProject(sess, projectId, projectName) {
  if (!sess?.id || props.disabled) return;
  emit('move-session-project', {
    id: sess.id,
    projectId: String(projectId || ''),
    projectName: String(projectName || '')
  });
  closeSessionMenu();
}

function handleMenuForkSession(sess) {
  if (!sess?.id || props.disabled) return;
  emit('fork-session', sess.id);
  closeSessionMenu();
}

async function handleMenuCopySessionId(sess) {
  if (!sess?.id || props.disabled) return;
  await handleCopySessionId(sess.id);
  if (menuCopyCloseTimerId && typeof clearTimeout === 'function') {
    clearTimeout(menuCopyCloseTimerId);
    menuCopyCloseTimerId = null;
  }
  if (typeof setTimeout === 'function') {
    menuCopyCloseTimerId = setTimeout(() => {
      menuCopyCloseTimerId = null;
      if (openSessionMenuId.value === sess.id) {
        closeSessionMenu();
      }
    }, 700);
  }
}

function handleMenuArchiveSession(sess) {
  if (!sess?.id || props.disabled) return;
  emit('archive-session', sess.id);
  closeSessionMenu();
}

function handleMenuDeleteSession(sess) {
  if (!sess?.id || props.disabled) return;
  closeSessionMenu();
  requestDeleteSession(sess, showArchivedOnly.value);
}

function startRenameSession(sess) {
  if (!sess?.id || props.disabled) return;
  closeSessionMenu();
  renameCancelled = false;
  renamingSessionId.value = sess.id;
  renameOriginalTitle.value = sess.title || '';
  renameDraft.value = sess.title || '';
  nextTick(() => {
    const raw = renameInputRef.value;
    const inputEl = Array.isArray(raw) ? raw[0] : raw;
    if (inputEl && typeof inputEl.focus === 'function') {
      try {
        inputEl.focus();
        if (typeof inputEl.select === 'function') inputEl.select();
      } catch {
        // ignore headless focus errors
      }
    }
  });
}

function handleRenameInput(event) {
  renameDraft.value = event?.target?.value ?? '';
}

function cancelRenameSession() {
  renameCancelled = true;
  renamingSessionId.value = null;
  renameOriginalTitle.value = '';
  renameDraft.value = '';
}

function commitRenameSession() {
  if (renameCancelled || !renamingSessionId.value) return;
  const id = renamingSessionId.value;
  const nextTitle = renameDraft.value.trim();
  const origTitle = renameOriginalTitle.value.trim();
  renamingSessionId.value = null;
  renameOriginalTitle.value = '';
  renameDraft.value = '';
  if (nextTitle && nextTitle !== origTitle) {
    emit('rename-session', { id, title: nextTitle });
  }
}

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
  closeViewOptions(false);
  closeSessionMenu();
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
    if (diffMs > -60_000 && diffMs < 60_000) return '刚刚';
    if (diffMs >= 60_000 && diffMs < 3_600_000) {
      return `${Math.floor(diffMs / 60_000)}m`;
    }
    if (diffMs >= 3_600_000 && diffMs < 86_400_000) {
      return `${Math.floor(diffMs / 3_600_000)}h`;
    }
    if (diffMs >= 86_400_000 && diffMs < 30 * 86_400_000) {
      return `${Math.floor(diffMs / 86_400_000)}d`;
    }
    const pad = (v) => String(v).padStart(2, '0');
    if (d.getFullYear() === now.getFullYear()) {
      return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
    }
    return `${String(d.getFullYear()).slice(-2)}/${pad(d.getMonth() + 1)}`;
  } catch {
    return '';
  }
}

function formatSessionFullTime(ts) {
  if (!ts) return '';
  try {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (v) => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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
    const group = String(item.group || '').trim();
    const appId = String(item.appId || item.app_id || '').trim();
    const explicitIcon = safeBrandIconUrl(item.iconUrl || item.icon_url || '');
    let resolvedIconUrl = explicitIcon || lookupAppIconUrl([appId, id]);
    if (!resolvedIconUrl && appId) {
      const meta = resolveAppGroupMeta(appId, label);
      resolvedIconUrl = lookupAppIconUrl([
        meta.canonicalAppKey,
        meta.iconKind,
        ...(meta.iconKind === 'ai' ? ['fyrax', 'fyrax-web'] : [])
      ]);
    }
    out.push({
      id,
      label,
      group,
      appId,
      projectKey: String(item.projectKey || item.project_key || '').trim(),
      description: String(item.description || '').trim(),
      badge: String(item.badge || '').trim(),
      iconUrl: explicitIcon,
      resolvedIconUrl,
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

function estimateAttachmentPayloadBytes(att) {
  if (!att || typeof att !== 'object') return 0;
  if (att.kind === 'image' && typeof att.data_url === 'string') {
    return att.data_url.length;
  }
  if (att.kind === 'text' && typeof att.text_excerpt === 'string') {
    return att.text_excerpt.length;
  }
  const n = Number(att.size_bytes);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function getTotalPendingPayloadBytes() {
  let total = 0;
  for (const att of pendingAttachments.value) {
    total += estimateAttachmentPayloadBytes(att);
  }
  return total;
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
          const needsResize = Boolean(w && h && (w > MAX_IMAGE_EDGE_PX || h > MAX_IMAGE_EDGE_PX));
          const needsPngCompress =
            mimeType === 'image/png' &&
            (valid.length > PNG_COMPRESS_THRESHOLD_BYTES || estimateBase64Bytes(valid) > PNG_COMPRESS_THRESHOLD_BYTES);
          if (!w || !h || (!needsResize && !needsPngCompress)) {
            resolve({ dataUrl: valid, mimeType });
            return;
          }
          const scale = needsResize ? Math.min(MAX_IMAGE_EDGE_PX / w, MAX_IMAGE_EDGE_PX / h) : 1;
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

          if (mimeType === 'image/png' && (needsPngCompress || needsResize)) {
            let bestUrl = valid;
            let bestMime = mimeType;
            if (needsResize) {
              const resizedPng = safeImageDataUrl(canvas.toDataURL('image/png'));
              if (resizedPng) {
                bestUrl = resizedPng;
                bestMime = 'image/png';
              }
            }
            const candidates = [
              { mime: 'image/webp', prefix: 'data:image/webp;' },
              { mime: 'image/jpeg', prefix: 'data:image/jpeg;' }
            ];
            for (const cand of candidates) {
              try {
                const encoded = safeImageDataUrl(canvas.toDataURL(cand.mime, 0.84));
                if (encoded && encoded.toLowerCase().startsWith(cand.prefix) && encoded.length < bestUrl.length) {
                  bestUrl = encoded;
                  bestMime = cand.mime;
                }
              } catch {
                // ignore unsupported format
              }
            }
            resolve({ dataUrl: bestUrl, mimeType: bestMime });
            return;
          }

          const outMime = mimeType === 'image/jpeg' || mimeType === 'image/webp' ? mimeType : 'image/png';
          const outUrl = canvas.toDataURL(outMime, outMime === 'image/png' ? undefined : 0.84);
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
    const encodedBytes = estimateBase64Bytes(dataUrl);
    return {
      attachment: {
        id: makeId('img'),
        name: rawName,
        mime_type: mimeType,
        size_bytes: encodedBytes > 0 && (sizeBytes === 0 || encodedBytes < sizeBytes) ? encodedBytes : sizeBytes,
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
        const nextTotalBytes =
          getTotalPendingPayloadBytes() + estimateAttachmentPayloadBytes(result.attachment);
        if (nextTotalBytes > MAX_TOTAL_ATTACHMENTS_BYTES) {
          errors.push('当前附件总大小超出 8 MB 上限，请减少附件数量或压缩后重试');
          continue;
        }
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
    if (dataUrl.length > PNG_COMPRESS_THRESHOLD_BYTES) {
      for (const cand of [
        { mime: 'image/webp', prefix: 'data:image/webp;' },
        { mime: 'image/jpeg', prefix: 'data:image/jpeg;' }
      ]) {
        try {
          const compressed = safeImageDataUrl(canvas.toDataURL(cand.mime, 0.84));
          if (compressed && compressed.toLowerCase().startsWith(cand.prefix) && compressed.length < dataUrl.length) {
            dataUrl = compressed;
            mimeType = cand.mime;
          }
        } catch {
          // ignore unsupported canvas encoder
        }
      }
    }

    const validUrl = safeImageDataUrl(dataUrl);
    if (!validUrl) {
      throw new Error('截图数据无效');
    }

    const ext = mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const shot = {
      id: makeId('shot'),
      name: `页面截图-${makeTimestampStamp()}.${ext}`,
      mime_type: mimeType,
      size_bytes: estimateBase64Bytes(validUrl),
      kind: 'image',
      data_url: validUrl
    };
    if (getTotalPendingPayloadBytes() + estimateAttachmentPayloadBytes(shot) > MAX_TOTAL_ATTACHMENTS_BYTES) {
      attachmentError.value = '当前附件总大小超出 8 MB 上限，请减少附件数量或压缩后重试';
      return null;
    }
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
  return `${last?.id || ''}:${String(last?.content || '').length}:${String(last?.reasoningContent || last?.reasoning || '').length}:${last?.statusText || ''}:${last?.streaming ? 1 : 0}`;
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

onMounted(() => {
  const rootEl = chatboxRootRef.value;
  if (rootEl && typeof rootEl.getBoundingClientRect === 'function') {
    const initialW = Number(rootEl.getBoundingClientRect().width);
    if (Number.isFinite(initialW) && initialW > 0) {
      updateNarrowLayout(initialW);
      if (isNarrowLayout.value) {
        isSidebarCollapsed.value = true;
      }
    }
  }
  if (typeof ResizeObserver === 'function' && rootEl) {
    try {
      sidebarResizeObserver = new ResizeObserver((entries) => {
        const entry = entries && entries[0];
        const width = Number(entry?.contentRect?.width);
        if (Number.isFinite(width) && width > 0) {
          updateNarrowLayout(width);
        }
      });
      sidebarResizeObserver.observe(rootEl);
    } catch {
      sidebarResizeObserver = null;
    }
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', handleWindowResize);
    windowResizeListenerAttached = true;
  }
});

onBeforeUnmount(() => {
  if (sidebarResizeObserver) {
    try {
      sidebarResizeObserver.disconnect();
    } catch {
      // ignore disconnect errors
    }
    sidebarResizeObserver = null;
  }
  if (windowResizeListenerAttached && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('resize', handleWindowResize);
    windowResizeListenerAttached = false;
  }
  detachScopeListeners();
  detachRefPickerListeners();
  detachViewOptionsListeners();
  detachSessionMenuListeners();
  if (menuCopyCloseTimerId && typeof clearTimeout === 'function') {
    clearTimeout(menuCopyCloseTimerId);
    menuCopyCloseTimerId = null;
  }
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
  isNarrowLayout,
  isSidebarCollapsed,
  isViewOptionsOpen,
  effectiveGroupBy,
  sidebarSortBy,
  showSessionDetails,
  showArchivedOnly,
  isScopeMenuOpen,
  isRefPickerOpen,
  copiedSessionId,
  toggleSidebar,
  closeSidebarDrawer,
  closeViewOptions,
  closeSessionMenu,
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
  --cb-surface-elevated: var(--wb-surface, #ffffff);
  --cb-border: var(--wb-border, #e2e8f0);
  --cb-border-strong: var(--wb-border-strong, #cbd5e1);
  --cb-text: var(--wb-text, #0f172a);
  --cb-text-secondary: var(--wb-text-secondary, #475569);
  --cb-text-muted: var(--wb-text-muted, #64748b);
  --cb-primary: var(--wb-primary, #387ffc);
  --cb-primary-hover: var(--wb-primary-hover, #2563eb);
  --cb-primary-soft: var(--wb-primary-soft, #eff6ff);
  --cb-primary-ring: rgba(56, 127, 252, 0.14);
  --cb-header-bg: linear-gradient(90deg, rgba(56, 127, 252, 0.06), rgba(124, 58, 237, 0.04));
  --cb-user-bg: var(--cb-primary-soft);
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
  --cb-sidebar-bg: var(--wb-surface-muted, #f8fafc);
  --cb-row-hover-bg: #edf2f7;
  --cb-row-active-bg: rgba(56, 127, 252, 0.09);
  --cb-row-active-solid-bg: #edf4ff;
  --cb-row-active-border: rgba(56, 127, 252, 0.16);
  --cb-row-active-text: var(--cb-primary);
  --cb-row-overlay-bg: var(--cb-row-hover-bg);
  --cb-new-btn-bg: linear-gradient(180deg, #4b83fb 0%, #336ef2 100%);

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

@supports (color: color-mix(in srgb, red, blue)) {
  .fyra-chatbox {
    --cb-primary-hover: var(--wb-primary-hover, color-mix(in srgb, var(--cb-primary) 86%, #000000));
    --cb-primary-soft: var(--wb-primary-soft, color-mix(in srgb, var(--cb-primary) 10%, transparent));
    --cb-primary-ring: color-mix(in srgb, var(--cb-primary) 15%, transparent);
    --cb-header-bg: linear-gradient(90deg, color-mix(in srgb, var(--cb-primary) 6%, transparent), transparent 68%);
    --cb-user-bg: var(--wb-primary-soft, color-mix(in srgb, var(--cb-primary) 9%, var(--cb-bg)));
    --cb-user-border: color-mix(in srgb, var(--cb-primary) 26%, transparent);
    --cb-row-active-bg: color-mix(in srgb, var(--cb-primary) 10%, transparent);
    --cb-row-active-solid-bg: color-mix(in srgb, var(--cb-primary) 10%, var(--cb-sidebar-bg));
    --cb-row-active-border: color-mix(in srgb, var(--cb-primary) 18%, transparent);
    --cb-new-btn-bg: linear-gradient(180deg, color-mix(in srgb, var(--cb-primary) 88%, #ffffff) 0%, var(--cb-primary) 100%);
  }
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
  --cb-bg: var(--wb-surface, #0f172a);
  --cb-surface-subtle: var(--wb-surface-muted, #182234);
  --cb-surface-elevated: #0b1120;
  --cb-border: var(--wb-border, #1e293b);
  --cb-border-strong: var(--wb-border-strong, #334155);
  --cb-text: var(--wb-text, #f1f5f9);
  --cb-text-secondary: var(--wb-text-secondary, #cbd5e1);
  --cb-text-muted: var(--wb-text-muted, #94a3b8);
  --cb-primary: var(--wb-primary, #3b82f6);
  --cb-primary-hover: var(--wb-primary-hover, #60a5fa);
  --cb-primary-soft: var(--wb-primary-soft, rgba(59, 130, 246, 0.15));
  --cb-primary-ring: rgba(96, 165, 250, 0.22);
  --cb-header-bg: linear-gradient(90deg, rgba(59, 130, 246, 0.1), rgba(124, 58, 237, 0.06));
  --cb-user-bg: rgba(59, 130, 246, 0.15);
  --cb-user-border: rgba(96, 165, 250, 0.32);
  --cb-assistant-bg: #151f32;
  --cb-error-bg: rgba(220, 38, 38, 0.14);
  --cb-error-border: rgba(248, 113, 113, 0.35);
  --cb-error-text: #fca5a5;
  --cb-toast-bg: rgba(56, 127, 252, 0.15);
  --cb-toast-border: rgba(96, 165, 250, 0.35);
  --cb-toast-text: #93c5fd;
  --cb-notice-bg: rgba(217, 119, 6, 0.16);
  --cb-notice-border: rgba(251, 191, 36, 0.35);
  --cb-notice-text: #fcd34d;
  --cb-sidebar-bg: #0b1120;
  --cb-row-hover-bg: #152036;
  --cb-row-active-bg: rgba(59, 130, 246, 0.16);
  --cb-row-active-solid-bg: #132443;
  --cb-row-active-border: rgba(96, 165, 250, 0.28);
  --cb-row-active-text: #93c5fd;
  --cb-row-overlay-bg: var(--cb-row-hover-bg);
}

@supports (color: color-mix(in srgb, red, blue)) {
  .fyra-chatbox.is-dark {
    --cb-primary-hover: var(--wb-primary-hover, color-mix(in srgb, var(--cb-primary) 78%, #ffffff));
    --cb-primary-soft: var(--wb-primary-soft, color-mix(in srgb, var(--cb-primary) 16%, transparent));
    --cb-primary-ring: color-mix(in srgb, var(--cb-primary) 24%, transparent);
    --cb-header-bg: linear-gradient(90deg, color-mix(in srgb, var(--cb-primary) 12%, transparent), transparent 68%);
    --cb-user-bg: var(--wb-primary-soft, color-mix(in srgb, var(--cb-primary) 16%, transparent));
    --cb-user-border: color-mix(in srgb, var(--cb-primary) 34%, transparent);
    --cb-row-active-bg: color-mix(in srgb, var(--cb-primary) 16%, transparent);
    --cb-row-active-solid-bg: color-mix(in srgb, var(--cb-primary) 18%, var(--cb-sidebar-bg));
    --cb-row-active-border: color-mix(in srgb, var(--cb-primary) 30%, transparent);
    --cb-row-active-text: color-mix(in srgb, var(--cb-primary) 55%, #ffffff);
  }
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

.fyra-cb-header-status-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--cb-primary);
}

.fyra-cb-header-status-icon.is-running {
  color: #3b82f6;
}

.fyra-cb-header-status-icon.is-awaiting {
  color: #f59e0b;
}

.fyra-cb-header-status-icon.is-completed {
  color: #10b981;
}

.fyra-cb-header-status-icon.is-error {
  color: #ef4444;
}

.fyra-cb-header-status-icon.is-draft {
  color: var(--cb-primary);
}

.fyra-cb-header-status-icon.has-brand {
  width: 18px;
  height: 18px;
}

.fyra-cb-header-brand-img {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  object-fit: cover;
  display: block;
  flex-shrink: 0;
}

.fyra-cb-header-status-pill {
  display: inline-flex;
  align-items: center;
  height: 20px;
  max-width: 200px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 0;
}

.fyra-cb-header-status-pill.is-running {
  background: rgba(59, 130, 246, 0.11);
  color: #2563eb;
  border: 1px solid rgba(59, 130, 246, 0.22);
}

.fyra-chatbox.is-dark .fyra-cb-header-status-pill.is-running {
  background: rgba(59, 130, 246, 0.18);
  color: #93c5fd;
  border-color: rgba(96, 165, 250, 0.3);
}

.fyra-cb-header-status-pill.is-awaiting {
  background: rgba(245, 158, 11, 0.12);
  color: #b45309;
  border: 1px solid rgba(245, 158, 11, 0.28);
}

.fyra-chatbox.is-dark .fyra-cb-header-status-pill.is-awaiting {
  background: rgba(245, 158, 11, 0.18);
  color: #fcd34d;
  border-color: rgba(251, 191, 36, 0.32);
}

.fyra-cb-header-status-pill.is-error {
  background: var(--cb-error-bg);
  color: var(--cb-error-text);
  border: 1px solid var(--cb-error-border);
}

.fyra-cb-msg-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 18px;
  max-width: 240px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  color: #2563eb;
  background: rgba(59, 130, 246, 0.1);
  border: 1px solid rgba(59, 130, 246, 0.2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fyra-chatbox.is-dark .fyra-cb-msg-status {
  color: #93c5fd;
  background: rgba(59, 130, 246, 0.16);
  border-color: rgba(96, 165, 250, 0.28);
}

.fyra-cb-msg-status-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fyra-cb-msg-status-icon.is-completed {
  color: #10b981;
  opacity: 0.85;
}

.fyra-cb-msg-status-icon.is-error {
  color: #ef4444;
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

.fyra-cb-empty-badge.is-brand {
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 12px;
  background: transparent;
  box-shadow: none;
}

.fyra-cb-empty-brand-img {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  object-fit: cover;
  display: block;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.12);
}

.fyra-chatbox.is-dark .fyra-cb-empty-brand-img {
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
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
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--cb-text-secondary);
}

.fyra-cb-msg-brand-img {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  object-fit: cover;
  display: block;
  flex-shrink: 0;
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

/* Collapsible Reasoning / Thinking Accordion */
.fyra-cb-reasoning {
  margin: 0 0 10px;
  border-radius: 9px;
  border: 1px solid var(--cb-border);
  border-left: 2.5px solid var(--cb-primary);
  background: rgba(148, 163, 184, 0.07);
  overflow: hidden;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.fyra-chatbox.is-dark .fyra-cb-reasoning {
  background: rgba(15, 23, 42, 0.55);
  border-color: rgba(148, 163, 184, 0.16);
  border-left-color: var(--cb-primary);
}

.fyra-cb-reasoning-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 5px 10px;
  border: none;
  background: transparent;
  color: var(--cb-text-secondary);
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-reasoning-toggle:hover {
  background: rgba(148, 163, 184, 0.08);
  color: var(--cb-text);
}

.fyra-cb-reasoning-icon {
  flex-shrink: 0;
  color: var(--cb-primary);
  opacity: 0.9;
}

.fyra-cb-reasoning.is-thinking .fyra-cb-reasoning-icon {
  animation: fyra-cb-live-pulse 1.5s ease-in-out infinite;
}

.fyra-cb-reasoning-label {
  font-weight: 600;
  color: var(--cb-text-secondary);
}

.fyra-cb-reasoning-hint {
  font-size: 11px;
  color: var(--cb-text-muted);
  font-variant-numeric: tabular-nums;
}

.fyra-cb-reasoning-chevron {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--cb-text-muted);
  transition: transform 0.14s ease;
}

.fyra-cb-reasoning.is-open .fyra-cb-reasoning-chevron {
  transform: rotate(90deg);
}

.fyra-cb-reasoning-body {
  padding: 6px 12px 10px;
  border-top: 1px solid var(--cb-border);
  max-height: 260px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.fyra-cb-reasoning-text {
  margin: 0;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.58;
  color: var(--cb-text-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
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
.fyra-cb-composer-shell {
  position: relative;
  z-index: 10;
  width: 100%;
  flex-shrink: 0;
  overflow: visible;
}

.fyra-chatbox.is-full .fyra-cb-composer-shell {
  padding: 4px 14px 12px;
}

.fyra-cb-composer {
  position: relative;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--cb-border);
  background: var(--cb-bg);
  overflow: visible;
  flex-shrink: 0;
}

.fyra-chatbox.is-full .fyra-cb-composer {
  max-width: 880px;
  width: 100%;
  margin: 0 auto;
  padding: 10px 12px 9px;
  border-radius: 12px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.05);
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.fyra-chatbox.is-dark.is-full .fyra-cb-composer {
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
}

.fyra-chatbox.is-full .fyra-cb-composer:focus-within {
  border-color: var(--cb-primary);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.07), 0 0 0 3px var(--cb-primary-ring);
}

.fyra-chatbox.is-full .fyra-cb-textarea {
  border: none;
  border-radius: 6px;
  background: transparent;
  padding: 2px 2px 4px;
  box-shadow: none;
}

.fyra-chatbox.is-full .fyra-cb-textarea:focus {
  border-color: transparent;
  box-shadow: none;
}

.fyra-chatbox.is-full .fyra-cb-attachments,
.fyra-chatbox.is-full .fyra-cb-ref-tray {
  max-width: 880px;
  width: calc(100% - 28px);
  margin: 0 auto 6px;
  border: 1px solid var(--cb-border);
  border-radius: 10px;
}

.fyra-chatbox.is-compact .fyra-cb-composer-shell {
  padding: 0;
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
  box-shadow: 0 0 0 3px var(--cb-primary-ring);
}

.fyra-cb-tool-svg {
  flex-shrink: 0;
  opacity: 0.85;
}

.fyra-cb-textarea:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.fyra-cb-toolbar {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
  overflow: visible;
}

.fyra-cb-toolbar-left,
.fyra-cb-toolbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
  overflow: visible;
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

.fyra-cb-tool-btn.is-icon-only {
  position: relative;
  width: 28px;
  min-width: 28px;
  height: 28px;
  padding: 0;
}

.fyra-chatbox.is-compact .fyra-cb-tool-btn.is-icon-only {
  width: 26px;
  min-width: 26px;
  height: 26px;
  padding: 0;
}

.fyra-cb-tool-btn.is-active {
  border-color: var(--cb-user-border);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

.fyra-cb-ref-count-badge {
  position: absolute;
  top: -5px;
  right: -5px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 999px;
  background: var(--cb-primary);
  color: #ffffff;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 15px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  box-shadow: 0 0 0 1.5px var(--cb-bg);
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

.fyra-cb-sidebar-backdrop {
  position: absolute;
  inset: 0;
  z-index: 47;
  background: rgba(15, 23, 42, 0.36);
  backdrop-filter: blur(1.5px);
}

.fyra-cb-sidebar {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 260px;
  flex-shrink: 0;
  min-height: 0;
  overflow: visible;
  background: var(--cb-sidebar-bg);
  border-right: 1px solid var(--cb-border);
}

.fyra-cb-sidebar.is-overlay {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 48;
  width: min(272px, 84%);
  max-width: 100%;
  box-shadow: 0 12px 36px rgba(15, 23, 42, 0.22);
}

.fyra-chatbox.is-dark .fyra-cb-sidebar.is-overlay {
  box-shadow: 0 16px 44px rgba(0, 0, 0, 0.56);
}

@media (max-width: 900px) {
  .fyra-cb-sidebar {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 48;
    width: min(272px, 84%);
    box-shadow: 0 12px 36px rgba(15, 23, 42, 0.22);
  }
}

.fyra-chatbox.is-dark .fyra-cb-sidebar {
  background: var(--cb-sidebar-bg);
  border-right-color: var(--cb-border);
}

.fyra-cb-sidebar-head {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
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
  border: 1px solid var(--cb-user-border);
  background: var(--cb-new-btn-bg);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: filter 0.14s ease, transform 0.12s ease, box-shadow 0.14s ease;
}

.fyra-cb-new-session-btn:hover:not(:disabled) {
  filter: brightness(1.04);
  transform: translateY(-0.5px);
  box-shadow: 0 3px 10px rgba(37, 99, 235, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.18);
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
  position: relative;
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
  box-shadow: 0 1px 1px rgba(15, 23, 42, 0.03);
  transition: border-color 0.14s ease, color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;
}

.fyra-cb-sidebar-icon-btn.is-active {
  border-color: var(--cb-user-border);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-filter-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cb-primary);
  box-shadow: 0 0 0 1.5px var(--cb-bg);
  pointer-events: none;
}

/* View Options Popover */
.fyra-cb-view-popover {
  position: absolute;
  top: calc(100% + 2px);
  right: 10px;
  z-index: 45;
  width: 240px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  box-shadow: 0 14px 32px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.fyra-chatbox.is-dark .fyra-cb-view-popover {
  background: #131c2e;
  border-color: #2e3d56;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.56), 0 4px 12px rgba(0, 0, 0, 0.34);
}

.fyra-cb-vo-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.fyra-cb-vo-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--cb-text-muted);
}

.fyra-cb-vo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}

.fyra-cb-vo-segment {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
}

.fyra-cb-vo-pill {
  height: 26px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: var(--cb-surface-subtle);
  color: var(--cb-text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-vo-pill:hover {
  border-color: var(--cb-border-strong);
  color: var(--cb-text);
}

.fyra-cb-vo-pill.is-active {
  border-color: var(--cb-user-border);
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

.fyra-cb-vo-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 0;
}

.fyra-cb-vo-switch-row.is-compact-row {
  padding: 4px 0 2px;
}

.fyra-cb-vo-switch-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--cb-text);
}

.fyra-cb-vo-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.2);
  color: var(--cb-text-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.fyra-cb-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 30px;
  height: 17px;
  padding: 2px;
  border: none;
  border-radius: 999px;
  background: var(--cb-border-strong);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.15s ease;
}

.fyra-cb-switch.is-checked {
  background: var(--cb-primary);
}

.fyra-cb-switch-thumb {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.25);
  transform: translateX(0);
  transition: transform 0.15s ease;
}

.fyra-cb-switch.is-checked .fyra-cb-switch-thumb {
  transform: translateX(13px);
}

.fyra-cb-vo-divider {
  height: 1px;
  background: var(--cb-border);
}

.fyra-cb-vo-advanced {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.fyra-cb-vo-adv-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 11.5px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}

.fyra-cb-vo-adv-trigger:hover {
  color: var(--cb-text);
}

.fyra-cb-vo-adv-chevron {
  transition: transform 0.14s ease;
}

.fyra-cb-vo-adv-chevron.is-open {
  transform: rotate(90deg);
}

.fyra-cb-vo-adv-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fyra-cb-vo-group-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 2px;
}

.fyra-cb-vo-link-btn {
  flex: 1 1 0;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--cb-border);
  background: transparent;
  color: var(--cb-text-secondary);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
}

.fyra-cb-vo-link-btn:hover {
  border-color: var(--cb-primary);
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

/* Slim Archived Mode Bar */
.fyra-cb-archived-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 28px;
  margin: 0 10px 6px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--cb-user-border);
  background: var(--cb-primary-soft);
  flex-shrink: 0;
}

.fyra-cb-archived-bar-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--cb-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fyra-cb-archived-bar-exit {
  border: none;
  background: transparent;
  color: var(--cb-primary);
  font-size: 11px;
  font-weight: 600;
  font-family: inherit;
  padding: 2px 4px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.fyra-cb-archived-bar-exit:hover {
  text-decoration: underline;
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
  border-color: var(--cb-border-strong);
  color: var(--cb-primary);
  background: var(--cb-bg);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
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
  border-radius: 8px;
  border: 1px solid transparent;
  background: rgba(148, 163, 184, 0.09);
  color: var(--cb-text);
  font-size: 12px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-sidebar-search::placeholder {
  color: var(--cb-text-muted);
  opacity: 0.78;
}

.fyra-cb-sidebar-search:focus {
  background: var(--cb-bg);
  border-color: var(--cb-primary);
  box-shadow: 0 0 0 3px rgba(56, 127, 252, 0.09);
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
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 2px 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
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

/* Multi-dimensional Session Groups */
.fyra-cb-session-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.fyra-cb-session-group:not(.is-flat) + .fyra-cb-session-group:not(.is-flat) {
  margin-top: 10px;
}

.fyra-cb-session-group.is-general:not(:first-child) {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--cb-border);
}

.fyra-cb-session-group-head {
  position: relative;
  display: flex;
  align-items: center;
  height: 28px;
  padding: 0 4px 0 2px;
  border-radius: 7px;
  flex-shrink: 0;
  transition: background-color 0.12s ease;
}

.fyra-cb-session-group-head:hover {
  background: rgba(148, 163, 184, 0.1);
}

.fyra-cb-session-group-toggle {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 6px;
  padding: 0 4px;
  border: none;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.fyra-cb-session-group-toggle:hover {
  color: var(--cb-text-secondary);
}

.fyra-cb-group-chevron {
  flex-shrink: 0;
  transform: rotate(90deg);
  transition: transform 0.14s ease;
  opacity: 0.68;
}

.fyra-cb-session-group.is-collapsed .fyra-cb-group-chevron {
  transform: rotate(0deg);
}

.fyra-cb-group-icon {
  flex-shrink: 0;
  opacity: 0.85;
}

.fyra-cb-group-brand-img {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  object-fit: cover;
  display: block;
  flex-shrink: 0;
}

.fyra-cb-scope-brand-img {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  object-fit: cover;
  display: block;
  flex-shrink: 0;
}

.fyra-cb-scope-brand-img.is-trigger {
  width: 15px;
  height: 15px;
}

.fyra-cb-group-icon.is-pin-group {
  color: var(--cb-primary);
}

.fyra-cb-session-group-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-session-group-count {
  flex-shrink: 0;
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--cb-text-muted);
  opacity: 0.78;
}

.fyra-cb-group-new-btn {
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
  cursor: pointer;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-session-group-head:hover .fyra-cb-group-new-btn,
.fyra-cb-session-group-head:focus-within .fyra-cb-group-new-btn {
  opacity: 1;
}

.fyra-cb-group-new-btn:hover:not(:disabled) {
  background: var(--cb-primary-soft);
  color: var(--cb-primary);
}

.fyra-cb-group-new-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.fyra-cb-session-group-items {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fyra-cb-session-group:not(.is-flat) .fyra-cb-session-group-items {
  padding-left: 6px;
}

/* Zero-Jitter Session Rows (Antigravity-inspired) */
.fyra-cb-session-row {
  position: relative;
  display: flex;
  align-items: stretch;
  height: 34px;
  box-sizing: border-box;
  border-radius: 8px;
  border: 1px solid transparent;
  flex-shrink: 0;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}

.fyra-cb-session-row.is-comfortable {
  height: 52px;
}

.fyra-cb-session-row::before {
  content: '';
  position: absolute;
  left: 0;
  top: 7px;
  bottom: 7px;
  width: 2.5px;
  border-radius: 0 3px 3px 0;
  background: transparent;
  pointer-events: none;
  transition: background-color 0.12s ease;
}

.fyra-cb-session-row:hover {
  background: var(--cb-row-hover-bg);
  --cb-row-overlay-bg: var(--cb-row-hover-bg);
}

.fyra-cb-session-row.is-active {
  background: var(--cb-row-active-bg);
  border-color: var(--cb-row-active-border);
  --cb-row-overlay-bg: var(--cb-row-active-solid-bg);
}

.fyra-cb-session-row.is-active::before {
  background: var(--cb-primary);
}

.fyra-cb-session-main {
  width: 100%;
  height: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 10px 0 8px;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
}

.fyra-cb-session-row.is-comfortable .fyra-cb-session-main {
  padding: 6px 10px 6px 8px;
  gap: 3px;
}

.fyra-cb-session-title-line {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 6px;
  width: 100%;
  min-width: 0;
}

/* Fixed 16x16 Agent Status Slot */
.fyra-cb-session-status {
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.fyra-cb-session-status.is-running {
  color: #3b82f6;
}

.fyra-cb-session-status.is-awaiting {
  color: #f59e0b;
}

.fyra-cb-session-status.is-completed {
  color: #10b981;
}

.fyra-cb-session-status.is-completed.is-unread::after {
  content: '';
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45);
  animation: fyra-cb-emerald-halo 2s ease-out infinite;
  pointer-events: none;
}

.fyra-cb-session-status.is-error {
  color: #ef4444;
}

.fyra-cb-session-status.is-idle {
  color: var(--cb-text-muted);
  opacity: 0.34;
  transition: opacity 0.14s ease, color 0.14s ease;
}

.fyra-cb-session-row:hover .fyra-cb-session-status.is-idle,
.fyra-cb-session-row.is-active .fyra-cb-session-status.is-idle {
  opacity: 0.62;
}

.fyra-cb-session-status.is-draft {
  color: var(--cb-text-muted);
  opacity: 0.35;
}

.fyra-cb-status-spinner {
  display: block;
  flex-shrink: 0;
  animation: fyra-cb-spin 0.85s linear infinite;
}

.fyra-cb-status-glyph {
  display: block;
  flex-shrink: 0;
}

.fyra-cb-status-amber-dot {
  display: block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
  box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.5);
  animation: fyra-cb-amber-halo 1.8s ease-out infinite;
}

@keyframes fyra-cb-amber-halo {
  0% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.5); }
  70% { box-shadow: 0 0 0 5px rgba(245, 158, 11, 0); }
  100% { box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
}

@keyframes fyra-cb-emerald-halo {
  0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45); }
  70% { box-shadow: 0 0 0 5px rgba(16, 185, 129, 0); }
  100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
}

.fyra-cb-session-live-tag {
  flex-shrink: 0;
  white-space: nowrap;
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1;
}

.fyra-cb-session-live-tag.is-running {
  color: #3b82f6;
  animation: fyra-cb-live-pulse 1.6s ease-in-out infinite;
}

.fyra-chatbox.is-dark .fyra-cb-session-live-tag.is-running {
  color: #60a5fa;
}

.fyra-cb-session-live-tag.is-awaiting {
  color: #d97706;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.13);
}

.fyra-chatbox.is-dark .fyra-cb-session-live-tag.is-awaiting {
  color: #fbbf24;
  background: rgba(245, 158, 11, 0.18);
}

@keyframes fyra-cb-live-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}

.fyra-cb-session-pin {
  flex-shrink: 0;
  color: var(--cb-primary);
  opacity: 0.85;
}

.fyra-cb-session-fork-icon {
  flex-shrink: 0;
  color: #7c3aed;
  opacity: 0.85;
}

.fyra-chatbox.is-dark .fyra-cb-session-fork-icon {
  color: #c4b5fd;
}

.fyra-cb-session-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--cb-text);
}

.fyra-cb-session-row.is-active .fyra-cb-session-title {
  color: var(--cb-row-active-text);
  font-weight: 500;
}

.fyra-cb-session-time {
  flex-shrink: 0;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  line-height: 1;
  color: var(--cb-text-muted);
}

.fyra-cb-session-subline {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 6px;
  width: 100%;
  min-width: 0;
  overflow: hidden;
}

.fyra-cb-session-scope {
  display: inline-flex;
  align-items: center;
  max-width: 88px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 0;
  background: rgba(56, 127, 252, 0.1);
  color: var(--cb-primary);
  font-weight: 500;
  font-size: 10px;
}

.fyra-chatbox.is-dark .fyra-cb-session-scope {
  background: rgba(96, 165, 250, 0.16);
  color: #93c5fd;
}

.fyra-cb-session-preview {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1.3;
  color: var(--cb-text-muted);
}

/* Inline Rename Input */
.fyra-cb-session-rename-wrap {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  padding: 0 6px;
}

.fyra-cb-session-rename-input {
  width: 100%;
  height: 24px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid var(--cb-primary);
  background: var(--cb-bg);
  color: var(--cb-text);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  outline: none;
  box-shadow: 0 0 0 2px rgba(56, 127, 252, 0.16);
}

/* Zero-Shift Absolute Overlay Actions */
.fyra-cb-session-row-actions {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 26px;
  padding-left: 20px;
  padding-right: 2px;
  border-radius: 6px;
  background: linear-gradient(90deg, transparent 0%, var(--cb-row-overlay-bg) 32%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
}

.fyra-cb-session-row:hover .fyra-cb-session-row-actions,
.fyra-cb-session-row:focus-within .fyra-cb-session-row-actions,
.fyra-cb-session-row.is-menu-open .fyra-cb-session-row-actions {
  opacity: 1;
  pointer-events: auto;
}

.fyra-cb-row-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-row-icon-btn:hover:not(:disabled),
.fyra-cb-row-icon-btn.is-open {
  background: rgba(148, 163, 184, 0.22);
  color: var(--cb-text);
}

.fyra-cb-row-icon-btn.is-pinned {
  color: var(--cb-primary);
}

.fyra-cb-row-icon-btn.is-danger:hover:not(:disabled) {
  background: var(--cb-error-bg);
  color: var(--cb-error-text);
}

.fyra-cb-row-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* Floating Row Overflow Popover Menu */
.fyra-cb-session-menu {
  position: fixed;
  z-index: 2050;
  width: 192px;
  padding: 5px;
  border-radius: 10px;
  border: 1px solid var(--cb-border-strong);
  background: var(--cb-surface-elevated);
  color: var(--cb-text);
  box-shadow: 0 14px 34px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.fyra-chatbox.is-dark .fyra-cb-session-menu {
  background: #131c2e;
  border-color: #2e3d56;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.58), 0 4px 12px rgba(0, 0, 0, 0.36);
}

.fyra-cb-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 29px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--cb-text);
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.fyra-cb-menu-item:hover {
  background: var(--cb-surface-subtle);
}

.fyra-cb-menu-item.is-copied {
  color: #059669;
  background: rgba(16, 185, 129, 0.12);
}

.fyra-cb-menu-item.is-danger {
  color: var(--cb-error-text);
}

.fyra-cb-menu-item.is-danger:hover {
  background: var(--cb-error-bg);
}

.fyra-cb-menu-icon {
  flex-shrink: 0;
  opacity: 0.8;
}

.fyra-cb-menu-sub-chevron {
  margin-left: auto;
  opacity: 0.65;
  transition: transform 0.14s ease;
}

.fyra-cb-menu-sub-chevron.is-open {
  transform: rotate(90deg);
}

.fyra-cb-menu-sublist {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 152px;
  overflow-y: auto;
  margin: 2px 0 3px 10px;
  padding: 3px 0 3px 6px;
  border-left: 1px solid var(--cb-border);
}

.fyra-cb-menu-subitem {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  height: 26px;
  padding: 0 7px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--cb-text-secondary);
  font-size: 11.5px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.fyra-cb-menu-subitem:hover {
  background: var(--cb-surface-subtle);
  color: var(--cb-text);
}

.fyra-cb-menu-subitem.is-selected {
  color: var(--cb-primary);
  background: var(--cb-primary-soft);
}

.fyra-cb-menu-subitem-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fyra-cb-menu-check {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--cb-primary);
}

.fyra-cb-menu-divider {
  height: 1px;
  margin: 4px 4px;
  background: var(--cb-border);
}

.fyra-cb-sidebar-foot {
  padding: 6px 10px 8px;
  border-top: 1px solid var(--cb-border);
  flex-shrink: 0;
}

.fyra-cb-sync-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--cb-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.14s ease, background-color 0.14s ease;
}

.fyra-cb-sync-btn:hover:not(:disabled) {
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

.fyra-cb-header-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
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

.fyra-cb-header-action-btn.is-fork-btn {
  font-family: inherit;
  padding: 3px 9px;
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
