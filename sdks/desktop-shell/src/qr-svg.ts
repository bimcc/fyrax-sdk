/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix + crisp SVG encoder.
 *
 * Pure TypeScript with zero Node.js or Electron runtime imports so both
 * Electron main processes and browser/white-label renderers can import it directly.
 *
 * Supports Byte Mode, Error Correction Level M, Versions 1..20 (up to 666 UTF-8 bytes),
 * and full ISO/IEC 18004 mask selection (0..7) with horizontally merged path subpaths
 * to eliminate hairline seams on high-DPI displays.
 */

export interface QrMatrixResult {
  version: number;
  size: number;
  eccLevel: "M";
  mask: number;
  modules: boolean[][];
}

export interface QrSvgRenderOptions {
  quietZone?: number;
  darkColor?: string;
  lightColor?: string;
  ariaLabel?: string;
}

export interface QrSvgParts {
  version: number;
  size: number;
  quietZone: number;
  totalSize: number;
  viewBox: string;
  darkColor: string;
  lightColor: string;
  ariaLabel: string;
  pathD: string;
}

// ISO/IEC 18004 Table 9 — Error correction codewords per block for EC Level M (index = version)
const ECC_CODEWORDS_PER_BLOCK_M: readonly number[] = [
  0, // unused index 0
  10, 16, 26, 18, 24, 16, 18, 22, 22, 26,
  30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
];

// ISO/IEC 18004 Table 9 — Total number of EC blocks for EC Level M (index = version)
const NUM_EC_BLOCKS_M: readonly number[] = [
  0, // unused index 0
  1, 1, 1, 2, 2, 4, 4, 4, 5, 5,
  5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
];

const QR_MIN_VERSION = 1;
const QR_MAX_VERSION = 20;
const QR_ECC_FORMAT_BITS_M = 0; // Level M format indicator bits = 00

function getNumRawDataModules(ver: number): number {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) {
      result -= 36;
    }
  }
  return result;
}

function getNumDataCodewordsM(ver: number): number {
  const eccPerBlock = ECC_CODEWORDS_PER_BLOCK_M[ver] ?? 0;
  const numBlocks = NUM_EC_BLOCKS_M[ver] ?? 0;
  return Math.floor(getNumRawDataModules(ver) / 8) - eccPerBlock * numBlocks;
}

function getAlignmentPatternPositions(ver: number): number[] {
  if (ver === 1) return [];
  const size = ver * 4 + 17;
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result: number[] = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) {
    result.splice(1, 0, pos);
  }
  return result;
}

function rsMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsComputeDivisor(degree: number): Uint8Array {
  const result = new Uint8Array(degree);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      const current = result[j] ?? 0;
      let next = rsMultiply(current, root);
      if (j + 1 < degree) {
        next ^= result[j + 1] ?? 0;
      }
      result[j] = next;
    }
    root = rsMultiply(root, 0x02);
  }
  return result;
}

function rsComputeRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length);
  for (let k = 0; k < data.length; k += 1) {
    const factor = (data[k] ?? 0) ^ (result[0] ?? 0);
    result.copyWithin(0, 1);
    result[result.length - 1] = 0;
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] = (result[i] ?? 0) ^ rsMultiply(divisor[i] ?? 0, factor);
    }
  }
  return result;
}

function appendBits(val: number, len: number, out: number[]): void {
  for (let i = len - 1; i >= 0; i -= 1) {
    out.push((val >>> i) & 1);
  }
}

function buildDataCodewordsM(bytes: Uint8Array, ver: number): Uint8Array {
  const dataCapacityBytes = getNumDataCodewordsM(ver);
  const dataCapacityBits = dataCapacityBytes * 8;
  const bits: number[] = [];

  // Byte mode indicator (0100) + character count indicator (8 bits for v1..9, 16 bits for v10..20)
  appendBits(0b0100, 4, bits);
  appendBits(bytes.length, ver <= 9 ? 8 : 16, bits);
  for (let i = 0; i < bytes.length; i += 1) {
    appendBits(bytes[i] ?? 0, 8, bits);
  }

  // Terminator (up to 4 zero bits)
  appendBits(0, Math.min(4, dataCapacityBits - bits.length), bits);
  // Pad to byte boundary
  appendBits(0, (8 - (bits.length % 8)) % 8, bits);

  // Pack bits into bytes
  const codewords = new Uint8Array(dataCapacityBytes);
  const packedLen = bits.length / 8;
  for (let i = 0; i < packedLen; i += 1) {
    let b = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      b = (b << 1) | (bits[i * 8 + bit] ?? 0);
    }
    codewords[i] = b;
  }

  // Alternating pad bytes 0xEC, 0x11
  for (let i = packedLen, padByte = 0xec; i < dataCapacityBytes; i += 1, padByte ^= 0xec ^ 0x11) {
    codewords[i] = padByte;
  }

  return codewords;
}

function addEccAndInterleaveM(data: Uint8Array, ver: number): Uint8Array {
  const numBlocks = NUM_EC_BLOCKS_M[ver] ?? 1;
  const blockEccLen = ECC_CODEWORDS_PER_BLOCK_M[ver] ?? 10;
  const rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);
  const shortDataLen = shortBlockLen - blockEccLen;

  const divisor = rsComputeDivisor(blockEccLen);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];

  let offset = 0;
  for (let i = 0; i < numBlocks; i += 1) {
    const dataLen = shortDataLen + (i < numShortBlocks ? 0 : 1);
    const blockData = data.subarray(offset, offset + dataLen);
    offset += dataLen;
    dataBlocks.push(blockData);
    eccBlocks.push(rsComputeRemainder(blockData, divisor));
  }

  const result = new Uint8Array(rawCodewords);
  let outIdx = 0;

  // Interleave data codewords
  const maxDataLen = shortDataLen + (numShortBlocks < numBlocks ? 1 : 0);
  for (let col = 0; col < maxDataLen; col += 1) {
    for (let b = 0; b < numBlocks; b += 1) {
      const block = dataBlocks[b];
      if (block && col < block.length) {
        result[outIdx] = block[col] ?? 0;
        outIdx += 1;
      }
    }
  }

  // Interleave ECC codewords
  for (let col = 0; col < blockEccLen; col += 1) {
    for (let b = 0; b < numBlocks; b += 1) {
      const block = eccBlocks[b];
      if (block) {
        result[outIdx] = block[col] ?? 0;
        outIdx += 1;
      }
    }
  }

  return result;
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  row: number,
  col: number,
  isDark: boolean
): void {
  const modRow = modules[row];
  const fnRow = isFunction[row];
  if (modRow && fnRow) {
    modRow[col] = isDark;
    fnRow[col] = true;
  }
}

function getModule(modules: boolean[][], row: number, col: number): boolean {
  return modules[row]?.[col] ?? false;
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  centerRow: number,
  centerCol: number
): void {
  for (let dy = -4; dy <= 4; dy += 1) {
    for (let dx = -4; dx <= 4; dx += 1) {
      const r = centerRow + dy;
      const c = centerCol + dx;
      if (r >= 0 && r < size && c >= 0 && c < size) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunctionModule(modules, isFunction, r, c, dist !== 2 && dist !== 4);
      }
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  centerRow: number,
  centerCol: number
): void {
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      setFunctionModule(
        modules,
        isFunction,
        centerRow + dy,
        centerCol + dx,
        Math.max(Math.abs(dx), Math.abs(dy)) !== 1
      );
    }
  }
}

function drawFormatBits(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  mask: number
): void {
  const data = (QR_ECC_FORMAT_BITS_M << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  // Copy 1 (top-left)
  for (let i = 0; i <= 5; i += 1) {
    setFunctionModule(modules, isFunction, i, 8, ((bits >>> i) & 1) !== 0);
  }
  setFunctionModule(modules, isFunction, 7, 8, ((bits >>> 6) & 1) !== 0);
  setFunctionModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) !== 0);
  setFunctionModule(modules, isFunction, 8, 7, ((bits >>> 8) & 1) !== 0);
  for (let i = 9; i < 15; i += 1) {
    setFunctionModule(modules, isFunction, 8, 14 - i, ((bits >>> i) & 1) !== 0);
  }

  // Copy 2 (top-right + bottom-left)
  for (let i = 0; i < 8; i += 1) {
    setFunctionModule(modules, isFunction, 8, size - 1 - i, ((bits >>> i) & 1) !== 0);
  }
  for (let i = 8; i < 15; i += 1) {
    setFunctionModule(modules, isFunction, size - 15 + i, 8, ((bits >>> i) & 1) !== 0);
  }
  // Fixed dark module
  setFunctionModule(modules, isFunction, size - 8, 8, true);
}

function drawVersionBits(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  ver: number
): void {
  if (ver < 7) return;
  let rem = ver;
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  }
  const bits = (ver << 12) | rem;
  for (let i = 0; i < 18; i += 1) {
    const bit = ((bits >>> i) & 1) !== 0;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunctionModule(modules, isFunction, b, a, bit);
    setFunctionModule(modules, isFunction, a, b, bit);
  }
}

function drawCodewords(
  modules: boolean[][],
  isFunction: boolean[][],
  size: number,
  allCodewords: Uint8Array
): void {
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const row = upward ? size - 1 - vert : vert;
      const modRow = modules[row];
      const fnRow = isFunction[row];
      if (!modRow || !fnRow) continue;
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        if (!fnRow[col]) {
          let dark = false;
          if (bitIdx < totalBits) {
            const byte = allCodewords[bitIdx >>> 3] ?? 0;
            dark = ((byte >>> (7 - (bitIdx & 7))) & 1) !== 0;
          }
          modRow[col] = dark;
          bitIdx += 1;
        }
      }
    }
    upward = !upward;
  }
}

function shouldInvertMask(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0:
      return (row + col) % 2 === 0;
    case 1:
      return row % 2 === 0;
    case 2:
      return col % 3 === 0;
    case 3:
      return (row + col) % 3 === 0;
    case 4:
      return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5:
      return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6:
      return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7:
      return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function applyMask(modules: boolean[][], isFunction: boolean[][], mask: number): void {
  const size = modules.length;
  for (let r = 0; r < size; r += 1) {
    const modRow = modules[r];
    const fnRow = isFunction[r];
    if (!modRow || !fnRow) continue;
    for (let c = 0; c < size; c += 1) {
      if (!fnRow[c] && shouldInvertMask(mask, r, c)) {
        modRow[c] = !modRow[c];
      }
    }
  }
}

function computePenaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;

  // Rule 1 & Rule 3 along rows
  for (let r = 0; r < size; r += 1) {
    let runColor = getModule(modules, r, 0);
    let runLen = 1;
    for (let c = 1; c < size; c += 1) {
      const current = getModule(modules, r, c);
      if (current === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = current;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);

    for (let c = 0; c <= size - 11; c += 1) {
      const p1 =
        getModule(modules, r, c) &&
        !getModule(modules, r, c + 1) &&
        getModule(modules, r, c + 2) &&
        getModule(modules, r, c + 3) &&
        getModule(modules, r, c + 4) &&
        !getModule(modules, r, c + 5) &&
        getModule(modules, r, c + 6) &&
        !getModule(modules, r, c + 7) &&
        !getModule(modules, r, c + 8) &&
        !getModule(modules, r, c + 9) &&
        !getModule(modules, r, c + 10);
      const p2 =
        !getModule(modules, r, c) &&
        !getModule(modules, r, c + 1) &&
        !getModule(modules, r, c + 2) &&
        !getModule(modules, r, c + 3) &&
        getModule(modules, r, c + 4) &&
        !getModule(modules, r, c + 5) &&
        getModule(modules, r, c + 6) &&
        getModule(modules, r, c + 7) &&
        getModule(modules, r, c + 8) &&
        !getModule(modules, r, c + 9) &&
        getModule(modules, r, c + 10);
      if (p1 || p2) penalty += 40;
    }
  }

  // Rule 1 & Rule 3 along columns
  for (let c = 0; c < size; c += 1) {
    let runColor = getModule(modules, 0, c);
    let runLen = 1;
    for (let r = 1; r < size; r += 1) {
      const current = getModule(modules, r, c);
      if (current === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = current;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);

    for (let r = 0; r <= size - 11; r += 1) {
      const p1 =
        getModule(modules, r, c) &&
        !getModule(modules, r + 1, c) &&
        getModule(modules, r + 2, c) &&
        getModule(modules, r + 3, c) &&
        getModule(modules, r + 4, c) &&
        !getModule(modules, r + 5, c) &&
        getModule(modules, r + 6, c) &&
        !getModule(modules, r + 7, c) &&
        !getModule(modules, r + 8, c) &&
        !getModule(modules, r + 9, c) &&
        !getModule(modules, r + 10, c);
      const p2 =
        !getModule(modules, r, c) &&
        !getModule(modules, r + 1, c) &&
        !getModule(modules, r + 2, c) &&
        !getModule(modules, r + 3, c) &&
        getModule(modules, r + 4, c) &&
        !getModule(modules, r + 5, c) &&
        getModule(modules, r + 6, c) &&
        getModule(modules, r + 7, c) &&
        getModule(modules, r + 8, c) &&
        !getModule(modules, r + 9, c) &&
        getModule(modules, r + 10, c);
      if (p1 || p2) penalty += 40;
    }
  }

  // Rule 2: 2x2 same-colored blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const color = getModule(modules, r, c);
      if (
        color === getModule(modules, r, c + 1) &&
        color === getModule(modules, r + 1, c) &&
        color === getModule(modules, r + 1, c + 1)
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 4: Balance of dark and light modules
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (getModule(modules, r, c)) dark += 1;
    }
  }
  const total = size * size;
  penalty += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;

  return penalty;
}

/**
 * Encode any UTF-8 string (up to 666 bytes) into a standard ISO/IEC 18004 QR matrix (EC Level M).
 */
export function encodeQrMatrix(text: string): QrMatrixResult {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0) {
    throw new Error("QR payload must be non-empty.");
  }

  let version = 0;
  for (let v = QR_MIN_VERSION; v <= QR_MAX_VERSION; v += 1) {
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + bytes.length * 8;
    const capacityBits = getNumDataCodewordsM(v) * 8;
    if (neededBits <= capacityBits) {
      version = v;
      break;
    }
  }
  if (version === 0) {
    throw new Error(
      `QR payload (${bytes.length} bytes) exceeds supported Version ${QR_MAX_VERSION} capacity.`
    );
  }

  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  // 1. Timing patterns
  for (let i = 0; i < size; i += 1) {
    setFunctionModule(modules, isFunction, 6, i, i % 2 === 0);
    setFunctionModule(modules, isFunction, i, 6, i % 2 === 0);
  }

  // 2. Three 7x7 finder patterns with 1-module separators
  drawFinderPattern(modules, isFunction, size, 3, 3);
  drawFinderPattern(modules, isFunction, size, 3, size - 4);
  drawFinderPattern(modules, isFunction, size, size - 4, 3);

  // 3. Alignment patterns
  const alignPos = getAlignmentPatternPositions(version);
  const numAlign = alignPos.length;
  for (let i = 0; i < numAlign; i += 1) {
    for (let j = 0; j < numAlign; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === numAlign - 1) ||
        (i === numAlign - 1 && j === 0)
      ) {
        continue;
      }
      const rowPos = alignPos[i];
      const colPos = alignPos[j];
      if (rowPos !== undefined && colPos !== undefined) {
        drawAlignmentPattern(modules, isFunction, rowPos, colPos);
      }
    }
  }

  // 4. Reserve format & version information bits
  drawFormatBits(modules, isFunction, size, 0);
  drawVersionBits(modules, isFunction, size, version);

  // 5. Encode data + Reed-Solomon ECC & interleave
  const dataCodewords = buildDataCodewordsM(bytes, version);
  const allCodewords = addEccAndInterleaveM(dataCodewords, version);
  drawCodewords(modules, isFunction, size, allCodewords);

  // 6. Select optimal mask (0..7) by ISO/IEC 18004 penalty score
  let bestMask = 0;
  let minPenalty = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(modules, isFunction, mask);
    drawFormatBits(modules, isFunction, size, mask);
    const penalty = computePenaltyScore(modules);
    if (penalty < minPenalty) {
      minPenalty = penalty;
      bestMask = mask;
    }
    applyMask(modules, isFunction, mask);
  }

  // Apply winning mask and final format bits
  applyMask(modules, isFunction, bestMask);
  drawFormatBits(modules, isFunction, size, bestMask);

  return {
    version,
    size,
    eccLevel: "M",
    mask: bestMask,
    modules,
  };
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Build declarative SVG geometry (viewBox + horizontally merged `<path d="...">`)
 * so callers can render crisp vector QR codes without `innerHTML` or external dependencies.
 */
export function buildQrSvgParts(text: string, options?: QrSvgRenderOptions): QrSvgParts {
  const qr = encodeQrMatrix(text);
  const quietZone = Math.max(2, Math.min(8, Math.floor(options?.quietZone ?? 4)));
  const darkColor = options?.darkColor || "#0f172a";
  const lightColor = options?.lightColor || "#ffffff";
  const ariaLabel = options?.ariaLabel || "QR Code";
  const totalSize = qr.size + quietZone * 2;

  const segments: string[] = [];
  for (let r = 0; r < qr.size; r += 1) {
    let c = 0;
    while (c < qr.size) {
      if (!getModule(qr.modules, r, c)) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < qr.size && getModule(qr.modules, r, c)) {
        c += 1;
      }
      const runLen = c - start;
      segments.push(`M${start + quietZone} ${r + quietZone}h${runLen}v1h-${runLen}z`);
    }
  }

  return {
    version: qr.version,
    size: qr.size,
    quietZone,
    totalSize,
    viewBox: `0 0 ${totalSize} ${totalSize}`,
    darkColor,
    lightColor,
    ariaLabel,
    pathD: segments.join(""),
  };
}

/**
 * Render a crisp, scannable ISO/IEC 18004 QR Code as a compact standalone SVG string.
 */
export function renderQrCodeSvg(text: string, options?: QrSvgRenderOptions): string {
  const parts = buildQrSvgParts(text, options);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${parts.viewBox}" shape-rendering="crispEdges" role="img" aria-label="${escapeXmlAttr(parts.ariaLabel)}">`,
    `<rect width="100%" height="100%" fill="${escapeXmlAttr(parts.lightColor)}"/>`,
    `<path fill="${escapeXmlAttr(parts.darkColor)}" d="${parts.pathD}"/>`,
    `</svg>`,
  ].join("");
}

/**
 * Render a crisp ISO/IEC 18004 QR Code as a CSP-safe `data:image/svg+xml;charset=utf-8,...` URL
 * suitable for `<img src="...">` under `img-src data:;` without `innerHTML`.
 */
export function renderQrCodeSvgDataUrl(text: string, options?: QrSvgRenderOptions): string {
  const svg = renderQrCodeSvg(text, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
