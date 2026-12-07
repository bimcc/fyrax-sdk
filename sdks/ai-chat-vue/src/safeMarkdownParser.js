export const MAX_MARKDOWN_CHARS = 64 * 1024;

const CONTROL_OR_SPACE_RE = /[\u0000-\u001f\u007f\s\\]/;
const HTTP_SCHEME_RE = /^https?:\/\//i;
const ESCAPABLE_PUNCT = new Set(['\\', '`', '*', '_', '{', '}', '[', ']', '(', ')', '#', '+', '-', '.', '!', '|', '~', '>']);

const FENCE_OPEN_RE = /^[ ]{0,3}(`{3,}|~{3,})([^\n]*)$/;
const HEADING_RE = /^[ ]{0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/;
const HR_RE = /^[ ]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const BLOCKQUOTE_RE = /^[ ]{0,3}>[ \t]?(.*)$/;
const UL_ITEM_RE = /^[ ]{0,3}[-*+][ \t]+(.*)$/;
const OL_ITEM_RE = /^[ ]{0,3}(\d{1,9})[.)][ \t]+(.*)$/;
const SEP_CELL_RE = /^:?-{1,}:?$/;
const PARTIAL_SEP_LINE_RE = /^[ \t]*\|[ \t|:-]*-[ \t|:-]*$/;

/**
 * Strictly validates that a URL uses http:// or https:// with a valid hostname.
 * Rejects javascript:, data:, vbscript:, file:, protocol-relative, and relative URLs.
 */
export function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (CONTROL_OR_SPACE_RE.test(trimmed)) return false;
  if (!HTTP_SCHEME_RE.test(trimmed)) return false;
  if (typeof URL === 'function') {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (!parsed.hostname) return false;
      return true;
    } catch {
      return false;
    }
  }
  return /^https?:\/\/[^/\s]+/i.test(trimmed);
}

function sanitizeFenceLang(rawInfo) {
  const firstToken = String(rawInfo || '').trim().split(/\s+/)[0] || '';
  return firstToken.replace(/[^a-zA-Z0-9_+#.-]/g, '').slice(0, 32);
}

function findInlineCodeClose(text, start, limit, tickLen) {
  let pos = start;
  while (pos < limit) {
    if (text[pos] === '`') {
      let run = 0;
      while (pos + run < limit && text[pos + run] === '`') run += 1;
      if (run === tickLen) return pos;
      pos += run;
      continue;
    }
    pos += 1;
  }
  return -1;
}

function findClosingDelimiter(text, start, limit, delim) {
  const delimLen = delim.length;
  let pos = start;
  while (pos + delimLen <= limit) {
    const ch = text[pos];
    if (ch === '\\' && pos + 1 < limit) {
      pos += 2;
      continue;
    }
    // Skip inline code spans so delimiters inside backticks do not close outer emphasis
    if (ch === '`') {
      let ticks = 0;
      while (pos + ticks < limit && text[pos + ticks] === '`') ticks += 1;
      const codeClose = findInlineCodeClose(text, pos + ticks, limit, ticks);
      if (codeClose >= 0) {
        pos = codeClose + ticks;
        continue;
      }
      pos += ticks;
      continue;
    }
    if (text.startsWith(delim, pos)) {
      if (delimLen === 1) {
        // Ensure single '*' is not part of '**' and not preceded by whitespace
        const prevCh = pos > start ? text[pos - 1] : '';
        const nextCh = pos + 1 < limit ? text[pos + 1] : '';
        if (prevCh && !/\s/.test(prevCh) && nextCh !== '*') {
          return pos;
        }
        if (nextCh === '*') {
          while (pos < limit && text[pos] === '*') pos += 1;
          continue;
        }
      } else {
        if (pos > start) {
          return pos;
        }
      }
    }
    pos += 1;
  }
  return -1;
}

function hasNestedInlineSyntax(inner) {
  return inner.includes('`') || inner.includes('*') || inner.includes('[');
}

function extractLinkHref(rawDest) {
  const trimmed = String(rawDest || '').trim();
  if (!trimmed) return '';
  // Handle optional Markdown link title: https://example.com "title"
  const spaceIdx = trimmed.search(/\s/);
  if (spaceIdx > 0) {
    const tail = trimmed.slice(spaceIdx).trim();
    if (
      (tail.startsWith('"') && tail.endsWith('"')) ||
      (tail.startsWith("'") && tail.endsWith("'"))
    ) {
      return trimmed.slice(0, spaceIdx);
    }
  }
  return trimmed;
}

/**
 * Linear-time inline Markdown tokenizer.
 * Tokens: text, bold, italic, code, link (http/https only), line_break.
 * Raw HTML tags remain literal text tokens.
 */
export function parseInlineMarkdown(input, depth = 0) {
  if (typeof input !== 'string' || !input) return [];
  const text = input.length > MAX_MARKDOWN_CHARS ? input.slice(0, MAX_MARKDOWN_CHARS) : input;
  const len = text.length;
  const tokens = [];
  let textBuf = '';

  const flushText = () => {
    if (textBuf) {
      tokens.push({ type: 'text', text: textBuf });
      textBuf = '';
    }
  };

  let lineEnd = text.indexOf('\n');
  if (lineEnd < 0) lineEnd = len;

  let noCode1Line = -1;
  let noCode2Line = -1;
  let noTripleLine = -1;
  let noBoldLine = -1;
  let noItalicLine = -1;
  let noBracketLine = -1;
  let noParenLine = -1;

  let i = 0;
  while (i < len) {
    if (i > lineEnd) {
      const nextNl = text.indexOf('\n', i);
      lineEnd = nextNl < 0 ? len : nextNl;
    }

    const ch = text[i];

    // 1. Newline -> line_break token
    if (ch === '\n') {
      flushText();
      tokens.push({ type: 'line_break' });
      i += 1;
      const nextNl = text.indexOf('\n', i);
      lineEnd = nextNl < 0 ? len : nextNl;
      continue;
    }

    // 2. Backslash escape for Markdown punctuation
    if (ch === '\\' && i + 1 < lineEnd && ESCAPABLE_PUNCT.has(text[i + 1])) {
      textBuf += text[i + 1];
      i += 2;
      continue;
    }

    // 3. Inline code (`...` or ``...``)
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < lineEnd && text[i + tickLen] === '`') tickLen += 1;
      if (tickLen <= 2) {
        const alreadyFailed = tickLen === 1 ? noCode1Line === lineEnd : noCode2Line === lineEnd;
        if (!alreadyFailed) {
          const closeIdx = findInlineCodeClose(text, i + tickLen, lineEnd, tickLen);
          if (closeIdx > i + tickLen) {
            let codeContent = text.slice(i + tickLen, closeIdx);
            if (tickLen === 2 && codeContent.length >= 2 && codeContent.startsWith(' ') && codeContent.endsWith(' ')) {
              codeContent = codeContent.slice(1, -1);
            }
            flushText();
            tokens.push({ type: 'code', text: codeContent });
            i = closeIdx + tickLen;
            continue;
          }
          if (tickLen === 1) noCode1Line = lineEnd;
          else noCode2Line = lineEnd;
        }
      }
      textBuf += text.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }

    // 4. Emphasis: ***bold+italic***, **bold**, *italic*
    if (ch === '*') {
      // Triple emphasis ***...***
      if (
        depth < 2 &&
        i + 2 < lineEnd &&
        text[i + 1] === '*' &&
        text[i + 2] === '*' &&
        text[i + 3] !== '*' &&
        noTripleLine !== lineEnd
      ) {
        const closeIdx = findClosingDelimiter(text, i + 3, lineEnd, '***');
        if (closeIdx > i + 3) {
          const inner = text.slice(i + 3, closeIdx);
          if (inner.trim().length > 0) {
            flushText();
            const italicTok = { type: 'italic', text: inner };
            if (depth < 1 && hasNestedInlineSyntax(inner)) {
              const sub = parseInlineMarkdown(inner, depth + 2);
              if (sub.some((t) => t.type !== 'text')) italicTok.children = sub;
            }
            tokens.push({ type: 'bold', text: inner, children: [italicTok] });
            i = closeIdx + 3;
            continue;
          }
        } else {
          noTripleLine = lineEnd;
        }
      }

      // Bold **...**
      if (
        i + 1 < lineEnd &&
        text[i + 1] === '*' &&
        text[i + 2] !== '*' &&
        noBoldLine !== lineEnd
      ) {
        const closeIdx = findClosingDelimiter(text, i + 2, lineEnd, '**');
        if (closeIdx > i + 2) {
          const inner = text.slice(i + 2, closeIdx);
          if (inner.trim().length > 0) {
            flushText();
            const boldTok = { type: 'bold', text: inner };
            if (depth < 2 && hasNestedInlineSyntax(inner)) {
              const sub = parseInlineMarkdown(inner, depth + 1);
              if (sub.some((t) => t.type !== 'text')) {
                boldTok.children = sub;
              } else if (sub.length > 0) {
                boldTok.text = sub.map((t) => t.text).join('');
              }
            }
            tokens.push(boldTok);
            i = closeIdx + 2;
            continue;
          }
        } else {
          noBoldLine = lineEnd;
        }
      }

      // Italic *...* (must not start with whitespace to avoid math expressions like 2 * 3 * 4)
      if (
        i + 1 < lineEnd &&
        text[i + 1] !== '*' &&
        !/\s/.test(text[i + 1]) &&
        noItalicLine !== lineEnd
      ) {
        const closeIdx = findClosingDelimiter(text, i + 1, lineEnd, '*');
        if (closeIdx > i + 1) {
          const inner = text.slice(i + 1, closeIdx);
          if (inner.trim().length > 0) {
            flushText();
            const italicTok = { type: 'italic', text: inner };
            if (depth < 2 && hasNestedInlineSyntax(inner)) {
              const sub = parseInlineMarkdown(inner, depth + 1);
              if (sub.some((t) => t.type !== 'text')) {
                italicTok.children = sub;
              } else if (sub.length > 0) {
                italicTok.text = sub.map((t) => t.text).join('');
              }
            }
            tokens.push(italicTok);
            i = closeIdx + 1;
            continue;
          }
        } else {
          noItalicLine = lineEnd;
        }
      }

      textBuf += '*';
      i += 1;
      continue;
    }

    // 5. Links [label](href) — strictly http(s):// only; unsafe schemes downgrade to plain text
    if (ch === '[' && noBracketLine !== lineEnd) {
      // Do not turn image syntax ![alt](url) into remote image embeds
      const isImagePrefix = textBuf.endsWith('!');
      let closeBracket = -1;
      let bracketDepth = 1;
      for (let p = i + 1; p < lineEnd; p += 1) {
        if (text[p] === '\\' && p + 1 < lineEnd) {
          p += 1;
          continue;
        }
        if (text[p] === '[') bracketDepth += 1;
        else if (text[p] === ']') {
          bracketDepth -= 1;
          if (bracketDepth === 0) {
            closeBracket = p;
            break;
          }
        }
      }

      if (closeBracket < 0) {
        noBracketLine = lineEnd;
        textBuf += '[';
        i += 1;
        continue;
      }

      if (closeBracket + 1 < lineEnd && text[closeBracket + 1] === '(' && noParenLine !== lineEnd) {
        let closeParen = -1;
        let parenDepth = 1;
        for (let p = closeBracket + 2; p < lineEnd; p += 1) {
          if (text[p] === '\\' && p + 1 < lineEnd) {
            p += 1;
            continue;
          }
          if (text[p] === '(') parenDepth += 1;
          else if (text[p] === ')') {
            parenDepth -= 1;
            if (parenDepth === 0) {
              closeParen = p;
              break;
            }
          }
        }

        if (closeParen < 0) {
          noParenLine = lineEnd;
          textBuf += '[';
          i += 1;
          continue;
        }

        const label = text.slice(i + 1, closeBracket);
        const rawDest = text.slice(closeBracket + 2, closeParen);
        const href = extractLinkHref(rawDest);

        if (!isImagePrefix && isSafeHttpUrl(href)) {
          flushText();
          const safeLabel = label || href;
          tokens.push({ type: 'link', label: safeLabel, text: safeLabel, href });
          i = closeParen + 1;
          continue;
        }

        // Unsafe scheme (javascript:, data:, vbscript:, file:, relative, etc.) or image syntax -> harmless plain text
        if (isImagePrefix) {
          textBuf = textBuf.slice(0, -1);
          textBuf += label || text.slice(i, closeParen + 1);
        } else {
          textBuf += label || text.slice(i, closeParen + 1);
        }
        i = closeParen + 1;
        continue;
      }

      textBuf += '[';
      i += 1;
      continue;
    }

    textBuf += ch;
    i += 1;
  }

  flushText();
  return tokens;
}

/**
 * Splits a GFM pipe-table row linearly while respecting inline code spans and escaped pipes (\|).
 */
function splitTableRow(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || !trimmed.includes('|')) return null;

  let start = 0;
  let end = trimmed.length;
  if (trimmed[start] === '|') start += 1;
  if (end > start && trimmed[end - 1] === '|') {
    let slashCount = 0;
    for (let k = end - 2; k >= start && trimmed[k] === '\\'; k -= 1) slashCount += 1;
    if (slashCount % 2 === 0) end -= 1;
  }

  const cells = [];
  let current = '';
  let inCode = false;
  let codeTicks = 0;

  for (let i = start; i < end; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < end && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
      continue;
    }
    if (ch === '`') {
      let ticks = 0;
      while (i + ticks < end && trimmed[i + ticks] === '`') ticks += 1;
      if (!inCode) {
        inCode = true;
        codeTicks = ticks;
      } else if (ticks === codeTicks) {
        inCode = false;
        codeTicks = 0;
      }
      current += trimmed.slice(i, i + ticks);
      i += ticks - 1;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseSeparatorRow(line, expectedCols, isLastLine) {
  const trimmed = String(line || '').trim();
  if (!trimmed || !trimmed.includes('-')) return null;

  // Complete GFM separator row
  const sepCells = splitTableRow(trimmed);
  if (sepCells && sepCells.length > 0 && sepCells.every((c) => SEP_CELL_RE.test(c))) {
    if (sepCells.length === expectedCols || (expectedCols >= 2 && sepCells.length >= 2)) {
      const alignments = [];
      for (let c = 0; c < expectedCols; c += 1) {
        const raw = sepCells[c] || '---';
        const leftColon = raw.startsWith(':');
        const rightColon = raw.endsWith(':');
        if (leftColon && rightColon) alignments.push('center');
        else if (rightColon) alignments.push('right');
        else alignments.push('left');
      }
      return alignments;
    }
  }

  // Graceful partial separator row at very end of stream (e.g. `|---|--`)
  if (isLastLine && expectedCols >= 2 && PARTIAL_SEP_LINE_RE.test(trimmed)) {
    return Array.from({ length: expectedCols }, () => 'left');
  }

  return null;
}

function isTableStart(lines, idx) {
  if (idx + 1 >= lines.length) return null;
  const headerLine = lines[idx];
  if (!headerLine || !headerLine.includes('|')) return null;
  const headerCells = splitTableRow(headerLine);
  if (!headerCells || headerCells.length === 0) return null;
  // Require at least 2 columns OR explicit enclosing pipes for a 1-column table
  const trimmedHeader = headerLine.trim();
  if (headerCells.length < 2 && !(trimmedHeader.startsWith('|') && trimmedHeader.endsWith('|'))) {
    return null;
  }
  const alignments = parseSeparatorRow(lines[idx + 1], headerCells.length, idx + 1 === lines.length - 1);
  if (!alignments) return null;
  return { headerCells, alignments };
}

function isBlockStarter(lines, idx) {
  const line = lines[idx];
  if (!line || !line.trim()) return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (UL_ITEM_RE.test(line)) return true;
  if (OL_ITEM_RE.test(line)) return true;
  if (isTableStart(lines, idx)) return true;
  return false;
}

/**
 * Pure, linear-time safe Markdown block parser.
 * Produces structured AST blocks rendered via Vue templates without raw HTML injection.
 */
export function parseSafeMarkdown(input) {
  if (typeof input !== 'string' || !input) return [];

  let normalized = input.replace(/\r\n?/g, '\n');
  if (normalized.length > MAX_MARKDOWN_CHARS) {
    normalized = normalized.slice(0, MAX_MARKDOWN_CHARS);
  }

  const lines = normalized.split('\n');
  const lineCount = lines.length;
  const blocks = [];

  let i = 0;
  while (i < lineCount) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (handles unclosed fences cleanly during live SSE streaming)
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const fenceMark = fenceMatch[1];
      const fenceChar = fenceMark[0];
      const fenceLen = fenceMark.length;
      const lang = sanitizeFenceLang(fenceMatch[2]);
      const codeLines = [];
      let closed = false;
      i += 1;
      while (i < lineCount) {
        const candidate = lines[i];
        const trimmedClose = candidate.trim();
        if (
          trimmedClose.length >= fenceLen &&
          !candidate.startsWith('    ') &&
          !candidate.startsWith('\t') &&
          trimmedClose[0] === fenceChar &&
          trimmedClose === fenceChar.repeat(trimmedClose.length)
        ) {
          closed = true;
          i += 1;
          break;
        }
        codeLines.push(candidate);
        i += 1;
      }
      blocks.push({
        type: 'code_block',
        lang,
        code: codeLines.join('\n'),
        closed
      });
      continue;
    }

    // 2. GFM Pipe Table (checked before HR/paragraph so header + `|---|` becomes table)
    const tableInfo = isTableStart(lines, i);
    if (tableInfo) {
      const { headerCells, alignments } = tableInfo;
      const colCount = headerCells.length;
      const headers = headerCells.map((cell) => parseInlineMarkdown(cell));
      const rows = [];
      i += 2;

      while (i < lineCount) {
        const rowLine = lines[i];
        if (!rowLine.trim()) break;
        if (
          FENCE_OPEN_RE.test(rowLine) ||
          HEADING_RE.test(rowLine) ||
          BLOCKQUOTE_RE.test(rowLine) ||
          (!rowLine.includes('|') && HR_RE.test(rowLine))
        ) {
          break;
        }
        if (!rowLine.includes('|')) break;

        const rawCells = splitTableRow(rowLine);
        if (!rawCells) break;

        const isStreamingTail = i === lineCount - 1;
        // Avoid flashing a ghost empty row when stream just emitted a lone `|`
        if (isStreamingTail && rawCells.every((c) => c === '')) {
          i += 1;
          break;
        }

        const normalizedRow = [];
        for (let c = 0; c < colCount; c += 1) {
          const cellText = c < rawCells.length ? rawCells[c] : '';
          normalizedRow.push(cellText ? parseInlineMarkdown(cellText) : []);
        }
        rows.push(normalizedRow);
        i += 1;
      }

      blocks.push({
        type: 'table',
        headers,
        alignments,
        rows
      });
      continue;
    }

    // 3. Heading (# .. ####, clamped 1..4)
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      const level = Math.min(4, Math.max(1, headingMatch[1].length));
      blocks.push({
        type: 'heading',
        level,
        inlines: parseInlineMarkdown(headingMatch[2].trim())
      });
      i += 1;
      continue;
    }

    // 4. Horizontal Rule
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // 5. Blockquote
    const quoteMatch = BLOCKQUOTE_RE.exec(line);
    if (quoteMatch) {
      const quoteLines = [quoteMatch[1]];
      i += 1;
      while (i < lineCount) {
        const nextQuote = BLOCKQUOTE_RE.exec(lines[i]);
        if (!nextQuote) break;
        quoteLines.push(nextQuote[1]);
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        inlines: parseInlineMarkdown(quoteLines.join('\n').trim())
      });
      continue;
    }

    // 6. Unordered or Ordered List
    const ulMatch = UL_ITEM_RE.exec(line);
    const olMatch = !ulMatch ? OL_ITEM_RE.exec(line) : null;
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const itemPattern = ordered ? OL_ITEM_RE : UL_ITEM_RE;
      const rawItems = [ordered ? olMatch[2] : ulMatch[1]];
      i += 1;

      while (i < lineCount) {
        const curr = lines[i];
        if (!curr.trim()) {
          // Support loose lists (single blank line followed by same list kind)
          if (i + 1 < lineCount && itemPattern.test(lines[i + 1]) && !HR_RE.test(lines[i + 1])) {
            i += 1;
            continue;
          }
          break;
        }
        if (HR_RE.test(curr)) break;

        const nextItem = itemPattern.exec(curr);
        if (nextItem) {
          rawItems.push(ordered ? nextItem[2] : nextItem[1]);
          i += 1;
          continue;
        }

        // Stop if a different list type or another block starts
        if (
          FENCE_OPEN_RE.test(curr) ||
          HEADING_RE.test(curr) ||
          BLOCKQUOTE_RE.test(curr) ||
          UL_ITEM_RE.test(curr) ||
          OL_ITEM_RE.test(curr) ||
          isTableStart(lines, i)
        ) {
          break;
        }

        // Indented continuation line for the current list item
        if (/^[ \t]{2,}/.test(curr)) {
          rawItems[rawItems.length - 1] += `\n${curr.trim()}`;
          i += 1;
          continue;
        }

        break;
      }

      blocks.push({
        type: 'list',
        ordered,
        items: rawItems.map((itemText) => parseInlineMarkdown(itemText.trim()))
      });
      continue;
    }

    // 7. Paragraph
    const paraLines = [line];
    i += 1;
    while (i < lineCount && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      inlines: parseInlineMarkdown(paraLines.join('\n'))
    });
  }

  return blocks;
}
