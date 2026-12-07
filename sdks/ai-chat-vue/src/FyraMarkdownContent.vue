<template>
  <div
    class="fyra-md"
    :class="{ 'is-dark': theme === 'dark' }"
    data-fyra-markdown="true"
  >
    <template v-for="(block, bIdx) in blocks" :key="`md-b-${bIdx}`">
      <!-- Headings (level 1..4 mapped to h2/h3/h4 for semantic hierarchy inside chat bubbles) -->
      <component
        :is="headingTag(block.level)"
        v-if="block.type === 'heading'"
        class="fyra-md-heading"
        :class="`is-h${block.level}`"
      >
        <template v-for="(tok, tIdx) in block.inlines" :key="tIdx">
          <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </strong>
          <em v-else-if="tok.type === 'italic'" class="fyra-md-em">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <code v-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </em>
          <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
          <a
            v-else-if="tok.type === 'link'"
            class="fyra-md-link"
            :href="tok.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ tok.label }}</a>
          <br v-else-if="tok.type === 'line_break'" />
          <template v-else>{{ tok.text }}</template>
        </template>
        <span
          v-if="caretPlacement === 'last-inline-block' && bIdx === blocks.length - 1"
          class="fyra-stream-caret"
          aria-hidden="true"
        ></span>
      </component>

      <!-- Fenced code block with language strip & 1-click Copy button -->
      <div
        v-else-if="block.type === 'code_block'"
        class="fyra-md-code-block"
        :class="{ 'is-unclosed': !block.closed }"
        data-md-code-block="true"
        :data-md-code-lang="block.lang || 'text'"
        :data-md-code-closed="block.closed ? 'true' : 'false'"
      >
        <div class="fyra-md-code-head">
          <span class="fyra-md-code-lang">{{ block.lang || 'code' }}</span>
          <button
            type="button"
            class="fyra-md-code-copy"
            :class="{ 'is-copied': copiedCodeIndex === bIdx }"
            data-md-copy-code="true"
            :title="copiedCodeIndex === bIdx ? '已复制' : '复制代码'"
            @click="copyCodeBlock(block.code, bIdx)"
          >
            {{ copiedCodeIndex === bIdx ? '已复制' : '复制' }}
          </button>
        </div>
        <pre class="fyra-md-pre"><code>{{ block.code }}<span v-if="caretPlacement === 'last-code-block' && bIdx === blocks.length - 1" class="fyra-stream-caret is-code-caret" aria-hidden="true"></span></code></pre>
      </div>

      <!-- GFM Pipe Table wrapped in horizontally scrollable drawer-safe container -->
      <div
        v-else-if="block.type === 'table'"
        class="fyra-md-table-wrap"
        data-md-table-wrap="true"
      >
        <table class="fyra-md-table">
          <thead>
            <tr>
              <th
                v-for="(headerCell, hIdx) in block.headers"
                :key="`th-${hIdx}`"
                :style="cellAlignStyle(block.alignments[hIdx])"
              >
                <template v-for="(tok, tIdx) in headerCell" :key="tIdx">
                  <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
                    <template v-if="tok.children && tok.children.length">
                      <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                        <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                        <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                        <a
                          v-else-if="sub.type === 'link'"
                          class="fyra-md-link"
                          :href="sub.href"
                          target="_blank"
                          rel="noopener noreferrer"
                        >{{ sub.label }}</a>
                        <template v-else>{{ sub.text }}</template>
                      </template>
                    </template>
                    <template v-else>{{ tok.text }}</template>
                  </strong>
                  <em v-else-if="tok.type === 'italic'" class="fyra-md-em">{{ tok.text }}</em>
                  <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
                  <a
                    v-else-if="tok.type === 'link'"
                    class="fyra-md-link"
                    :href="tok.href"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ tok.label }}</a>
                  <br v-else-if="tok.type === 'line_break'" />
                  <template v-else>{{ tok.text }}</template>
                </template>
              </th>
            </tr>
          </thead>
          <tbody v-if="block.rows.length > 0">
            <tr v-for="(row, rIdx) in block.rows" :key="`tr-${rIdx}`">
              <td
                v-for="(cell, cIdx) in row"
                :key="`td-${rIdx}-${cIdx}`"
                :style="cellAlignStyle(block.alignments[cIdx])"
              >
                <template v-for="(tok, tIdx) in cell" :key="tIdx">
                  <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
                    <template v-if="tok.children && tok.children.length">
                      <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                        <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                        <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                        <a
                          v-else-if="sub.type === 'link'"
                          class="fyra-md-link"
                          :href="sub.href"
                          target="_blank"
                          rel="noopener noreferrer"
                        >{{ sub.label }}</a>
                        <template v-else>{{ sub.text }}</template>
                      </template>
                    </template>
                    <template v-else>{{ tok.text }}</template>
                  </strong>
                  <em v-else-if="tok.type === 'italic'" class="fyra-md-em">
                    <template v-if="tok.children && tok.children.length">
                      <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                        <code v-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                        <a
                          v-else-if="sub.type === 'link'"
                          class="fyra-md-link"
                          :href="sub.href"
                          target="_blank"
                          rel="noopener noreferrer"
                        >{{ sub.label }}</a>
                        <template v-else>{{ sub.text }}</template>
                      </template>
                    </template>
                    <template v-else>{{ tok.text }}</template>
                  </em>
                  <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
                  <a
                    v-else-if="tok.type === 'link'"
                    class="fyra-md-link"
                    :href="tok.href"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ tok.label }}</a>
                  <br v-else-if="tok.type === 'line_break'" />
                  <template v-else>{{ tok.text }}</template>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Ordered & Unordered Lists -->
      <component
        :is="block.ordered ? 'ol' : 'ul'"
        v-else-if="block.type === 'list'"
        class="fyra-md-list"
        :class="block.ordered ? 'is-ordered' : 'is-unordered'"
      >
        <li v-for="(itemInlines, iIdx) in block.items" :key="`li-${iIdx}`" class="fyra-md-li">
          <template v-for="(tok, tIdx) in itemInlines" :key="tIdx">
            <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
              <template v-if="tok.children && tok.children.length">
                <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                  <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                  <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                  <a
                    v-else-if="sub.type === 'link'"
                    class="fyra-md-link"
                    :href="sub.href"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ sub.label }}</a>
                  <template v-else>{{ sub.text }}</template>
                </template>
              </template>
              <template v-else>{{ tok.text }}</template>
            </strong>
            <em v-else-if="tok.type === 'italic'" class="fyra-md-em">
              <template v-if="tok.children && tok.children.length">
                <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                  <code v-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                  <a
                    v-else-if="sub.type === 'link'"
                    class="fyra-md-link"
                    :href="sub.href"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ sub.label }}</a>
                  <template v-else>{{ sub.text }}</template>
                </template>
              </template>
              <template v-else>{{ tok.text }}</template>
            </em>
            <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
            <a
              v-else-if="tok.type === 'link'"
              class="fyra-md-link"
              :href="tok.href"
              target="_blank"
              rel="noopener noreferrer"
            >{{ tok.label }}</a>
            <br v-else-if="tok.type === 'line_break'" />
            <template v-else>{{ tok.text }}</template>
          </template>
          <span
            v-if="caretPlacement === 'last-list-item' && bIdx === blocks.length - 1 && iIdx === block.items.length - 1"
            class="fyra-stream-caret"
            aria-hidden="true"
          ></span>
        </li>
      </component>

      <!-- Blockquote -->
      <blockquote v-else-if="block.type === 'blockquote'" class="fyra-md-blockquote">
        <template v-for="(tok, tIdx) in block.inlines" :key="tIdx">
          <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </strong>
          <em v-else-if="tok.type === 'italic'" class="fyra-md-em">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <code v-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </em>
          <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
          <a
            v-else-if="tok.type === 'link'"
            class="fyra-md-link"
            :href="tok.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ tok.label }}</a>
          <br v-else-if="tok.type === 'line_break'" />
          <template v-else>{{ tok.text }}</template>
        </template>
        <span
          v-if="caretPlacement === 'last-inline-block' && bIdx === blocks.length - 1"
          class="fyra-stream-caret"
          aria-hidden="true"
        ></span>
      </blockquote>

      <!-- Horizontal Rule -->
      <hr v-else-if="block.type === 'hr'" class="fyra-md-hr" />

      <!-- Paragraph -->
      <p v-else class="fyra-md-p">
        <template v-for="(tok, tIdx) in block.inlines" :key="tIdx">
          <strong v-if="tok.type === 'bold'" class="fyra-md-strong">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <em v-if="sub.type === 'italic'" class="fyra-md-em">{{ sub.text }}</em>
                <code v-else-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </strong>
          <em v-else-if="tok.type === 'italic'" class="fyra-md-em">
            <template v-if="tok.children && tok.children.length">
              <template v-for="(sub, sIdx) in tok.children" :key="sIdx">
                <code v-if="sub.type === 'code'" class="fyra-md-inline-code">{{ sub.text }}</code>
                <a
                  v-else-if="sub.type === 'link'"
                  class="fyra-md-link"
                  :href="sub.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ sub.label }}</a>
                <template v-else>{{ sub.text }}</template>
              </template>
            </template>
            <template v-else>{{ tok.text }}</template>
          </em>
          <code v-else-if="tok.type === 'code'" class="fyra-md-inline-code">{{ tok.text }}</code>
          <a
            v-else-if="tok.type === 'link'"
            class="fyra-md-link"
            :href="tok.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ tok.label }}</a>
          <br v-else-if="tok.type === 'line_break'" />
          <template v-else>{{ tok.text }}</template>
        </template>
        <span
          v-if="caretPlacement === 'last-inline-block' && bIdx === blocks.length - 1"
          class="fyra-stream-caret"
          aria-hidden="true"
        ></span>
      </p>
    </template>

    <!-- Trailing live streaming caret when content is empty or ends with table/hr/closed code block -->
    <span
      v-if="caretPlacement === 'trailing'"
      class="fyra-stream-caret"
      aria-hidden="true"
    ></span>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { parseSafeMarkdown } from './safeMarkdownParser.js';

const props = defineProps({
  content: { type: String, default: '' },
  streaming: { type: Boolean, default: false },
  theme: { type: String, default: 'light' }
});

const copiedCodeIndex = ref(-1);
let copyTimerId = null;

const blocks = computed(() => parseSafeMarkdown(props.content));

const caretPlacement = computed(() => {
  if (!props.streaming) return 'none';
  const list = blocks.value;
  if (list.length === 0) return 'trailing';
  const last = list[list.length - 1];
  if (last.type === 'paragraph' || last.type === 'heading' || last.type === 'blockquote') {
    return 'last-inline-block';
  }
  if (last.type === 'list' && Array.isArray(last.items) && last.items.length > 0) {
    return 'last-list-item';
  }
  if (last.type === 'code_block' && !last.closed) {
    return 'last-code-block';
  }
  return 'trailing';
});

function headingTag(level) {
  if (level <= 2) return 'h2';
  if (level === 3) return 'h3';
  return 'h4';
}

function cellAlignStyle(align) {
  if (align === 'center' || align === 'right') {
    return { textAlign: align };
  }
  return undefined;
}

async function copyCodeBlock(code, blockIdx) {
  const text = String(code ?? '');
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    // Graceful no-op in headless or restricted clipboard environments
  }
  copiedCodeIndex.value = blockIdx;
  if (copyTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copyTimerId);
    copyTimerId = null;
  }
  if (typeof setTimeout === 'function') {
    copyTimerId = setTimeout(() => {
      copiedCodeIndex.value = -1;
      copyTimerId = null;
    }, 1600);
    if (copyTimerId && typeof copyTimerId.unref === 'function') {
      copyTimerId.unref();
    }
  }
}

onBeforeUnmount(() => {
  if (copyTimerId && typeof clearTimeout === 'function') {
    clearTimeout(copyTimerId);
    copyTimerId = null;
  }
});

defineExpose({
  blocks,
  copiedCodeIndex,
  copyCodeBlock
});
</script>

<style scoped>
.fyra-md {
  --md-text: var(--cb-text, #0f172a);
  --md-text-secondary: var(--cb-text-secondary, #475569);
  --md-text-muted: var(--cb-text-muted, #64748b);
  --md-primary: var(--cb-primary, #387ffc);
  --md-primary-hover: var(--cb-primary-hover, #2563eb);
  --md-border: var(--cb-border, #e2e8f0);
  --md-border-strong: var(--cb-border-strong, #cbd5e1);
  --md-strong: #0f172a;
  --md-inline-code-bg: rgba(56, 127, 252, 0.08);
  --md-inline-code-border: rgba(56, 127, 252, 0.18);
  --md-inline-code-text: #1d4ed8;
  --md-quote-bg: rgba(56, 127, 252, 0.05);
  --md-table-bg: #ffffff;
  --md-table-head-bg: #f1f5f9;
  --md-table-stripe-bg: rgba(248, 250, 252, 0.72);
  --md-table-hover-bg: rgba(56, 127, 252, 0.05);
  --md-code-bg: #0f172a;
  --md-code-head-bg: #1e293b;
  --md-code-border: #334155;
  --md-code-text: #e2e8f0;

  min-width: 0;
  max-width: 100%;
  font-size: inherit;
  line-height: 1.65;
  color: var(--md-text);
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.fyra-md.is-dark {
  --md-text: var(--cb-text, #f1f5f9);
  --md-text-secondary: var(--cb-text-secondary, #cbd5e1);
  --md-text-muted: var(--cb-text-muted, #94a3b8);
  --md-primary: var(--cb-primary, #387ffc);
  --md-primary-hover: var(--cb-primary-hover, #60a5fa);
  --md-border: var(--cb-border, #273449);
  --md-border-strong: var(--cb-border-strong, #3b4b63);
  --md-strong: #f8fafc;
  --md-inline-code-bg: rgba(96, 165, 250, 0.14);
  --md-inline-code-border: rgba(96, 165, 250, 0.28);
  --md-inline-code-text: #93c5fd;
  --md-quote-bg: rgba(56, 127, 252, 0.11);
  --md-table-bg: #0f172a;
  --md-table-head-bg: #1e293b;
  --md-table-stripe-bg: rgba(30, 41, 59, 0.45);
  --md-table-hover-bg: rgba(56, 127, 252, 0.12);
  --md-code-bg: #0b1120;
  --md-code-head-bg: #162033;
  --md-code-border: #273449;
  --md-code-text: #e2e8f0;
}

.fyra-md > :first-child {
  margin-top: 0;
}

.fyra-md > :last-child {
  margin-bottom: 0;
}

/* Headings */
.fyra-md-heading {
  margin: 12px 0 6px;
  line-height: 1.4;
  color: var(--md-strong);
  letter-spacing: -0.01em;
}

.fyra-md-heading.is-h1 {
  font-size: 1.15em;
  font-weight: 700;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--md-border);
}

.fyra-md-heading.is-h2 {
  font-size: 1.08em;
  font-weight: 700;
}

.fyra-md-heading.is-h3 {
  font-size: 1.01em;
  font-weight: 700;
}

.fyra-md-heading.is-h4 {
  font-size: 0.96em;
  font-weight: 600;
  color: var(--md-text-secondary);
}

/* Paragraphs */
.fyra-md-p {
  margin: 0 0 8px;
}

.fyra-md-strong {
  font-weight: 700;
  color: var(--md-strong);
}

.fyra-md-em {
  font-style: italic;
}

/* Inline code pill */
.fyra-md-inline-code {
  padding: 0.08em 0.4em;
  margin: 0 1px;
  border-radius: 5px;
  border: 1px solid var(--md-inline-code-border);
  background: var(--md-inline-code-bg);
  color: var(--md-inline-code-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  line-height: 1.35;
}

/* Links */
.fyra-md-link {
  color: var(--md-primary);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
  transition: color 0.14s ease;
}

.fyra-md-link:hover {
  color: var(--md-primary-hover);
}

/* Lists */
.fyra-md-list {
  margin: 0 0 8px;
  padding-left: 1.45em;
}

.fyra-md-li {
  margin: 3px 0;
}

/* Blockquote */
.fyra-md-blockquote {
  margin: 0 0 8px;
  padding: 6px 11px;
  border-left: 3px solid var(--md-primary);
  border-radius: 0 6px 6px 0;
  background: var(--md-quote-bg);
  color: var(--md-text-secondary);
}

/* Horizontal rule */
.fyra-md-hr {
  border: none;
  border-top: 1px solid var(--md-border);
  margin: 10px 0;
}

/* GFM Tables (drawer-safe horizontal scroll) */
.fyra-md-table-wrap {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  margin: 8px 0;
  border-radius: 8px;
  border: 1px solid var(--md-border);
  background: var(--md-table-bg);
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
}

.fyra-md-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
  line-height: 1.45;
  text-align: left;
}

.fyra-md-table th {
  padding: 7px 10px;
  font-weight: 600;
  color: var(--md-strong);
  background: var(--md-table-head-bg);
  border-bottom: 1px solid var(--md-border-strong);
  white-space: nowrap;
}

.fyra-md-table td {
  padding: 6px 10px;
  color: var(--md-text);
  border-bottom: 1px solid var(--md-border);
  vertical-align: top;
}

.fyra-md-table tbody tr:last-child td {
  border-bottom: none;
}

.fyra-md-table tbody tr:nth-child(even) {
  background: var(--md-table-stripe-bg);
}

.fyra-md-table tbody tr:hover {
  background: var(--md-table-hover-bg);
}

/* Fenced Code Block */
.fyra-md-code-block {
  margin: 8px 0;
  max-width: 100%;
  border-radius: 8px;
  border: 1px solid var(--md-code-border);
  background: var(--md-code-bg);
  overflow: hidden;
}

.fyra-md-code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  background: var(--md-code-head-bg);
  border-bottom: 1px solid var(--md-code-border);
}

.fyra-md-code-lang {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  text-transform: lowercase;
}

.fyra-md-code-copy {
  padding: 2px 8px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.45);
  color: #e2e8f0;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
}

.fyra-md-code-copy:hover {
  border-color: #60a5fa;
  background: rgba(56, 127, 252, 0.25);
  color: #ffffff;
}

.fyra-md-code-copy.is-copied {
  border-color: rgba(52, 211, 153, 0.52);
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
}

.fyra-md-pre {
  margin: 0;
  padding: 10px 12px;
  max-width: 100%;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.55;
  color: var(--md-code-text);
  white-space: pre;
  tab-size: 2;
  scrollbar-width: thin;
}

.fyra-md-pre code {
  font-family: inherit;
  background: transparent;
  padding: 0;
  border: none;
  color: inherit;
}

/* Live streaming caret */
.fyra-stream-caret {
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 2px;
  vertical-align: -0.15em;
  border-radius: 1px;
  background: var(--md-primary);
  animation: fyra-md-stream-blink 0.9s steps(2, start) infinite;
}

.fyra-stream-caret.is-code-caret {
  background: #60a5fa;
}

@keyframes fyra-md-stream-blink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}
</style>
