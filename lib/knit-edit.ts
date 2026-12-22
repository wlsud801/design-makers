import { KNIT, knitSpan } from './patterns.ts';
import type { Cells, KnitDoc, Point, ReadingMode, Rect } from './types.ts';

type KnitGrid = Pick<KnitDoc, 'width' | 'height' | 'cells' | 'knitColors'>;
export type RepeatSide = 'left' | 'right' | 'top' | 'bottom';
export interface KnitRowCount { input: number; output: number }

export const KNIT_WRONG_SIDE: Record<string, string> = {
  knit: 'purl', purl: 'knit', k2tog: 'p2tog', p2tog: 'k2tog', ssk: 'ssp', ssp: 'ssk',
  k3tog: 'p3tog', p3tog: 'k3tog', m1l: 'pm1r', m1r: 'pm1l', pm1l: 'm1r', pm1r: 'm1l',
  kfb: 'pfb', pfb: 'kfb', kyok: 'pyop', pyop: 'kyok',
};
export const knitWrongSide = (mode: ReadingMode | undefined, number: number) => mode !== 'round' && number % 2 === 0;
export const knitRowWidth = (symbols: (string | null)[]) => symbols.reduce((sum: number, symbol) => sum + knitSpan(symbol), 0);

export function knitRowSymbols(doc: KnitGrid, y: number, reverse = false) {
  const symbols: (string | null)[] = [];
  for (let x = 0; x < doc.width;) {
    const symbol = doc.cells[y * doc.width + x];
    symbols.push(Object.hasOwn(KNIT, symbol) ? symbol : null);
    x += knitSpan(symbol);
  }
  return reverse ? symbols.reverse() : symbols;
}

export function putKnitSymbol(doc: KnitGrid, { x, y }: Point, symbol: string | null) {
  const width = knitSpan(symbol);
  if (x + width > doc.width) return false;
  const key = y * doc.width + x;
  if (symbol && doc.cells[key] === symbol) return false;
  let changed = false;
  for (let previous = Math.max(0, x - 8); previous < x + width; previous++) {
    const index = y * doc.width + previous;
    const current = doc.cells[index];
    if (current && previous + knitSpan(current) > x) {
      delete doc.cells[index];
      changed = true;
    }
  }
  if (symbol) doc.cells[key] = symbol;
  return changed || Boolean(symbol);
}

export function paintKnitArea(doc: KnitGrid, rect: Rect, color: string | null | undefined) {
  let changed = false;
  const colors = doc.knitColors || {};
  for (let y = rect.top; y <= rect.bottom; y++) {
    for (let x = rect.left; x <= rect.right; x++) {
      const key = y * doc.width + x;
      if (color ? colors[key] !== color : Object.hasOwn(colors, key)) {
        if (color) colors[key] = color;
        else delete colors[key];
        changed = true;
      }
    }
  }
  if (changed) doc.knitColors = colors;
  return changed;
}

export function knitRect(start: Point, end: Point): Rect {
  return {
    left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y),
  };
}

export function includeWholeKnitSymbols(doc: KnitGrid, rect: Rect): Rect {
  const result = { ...rect };
  let expanded;
  do {
    expanded = false;
    for (let y = result.top; y <= result.bottom; y++) {
      for (let x = Math.max(0, result.left - 8); x <= result.right; x++) {
        const end = x + knitSpan(doc.cells[y * doc.width + x]) - 1;
        if (end < result.left) continue;
        if (x < result.left || end > result.right) {
          result.left = Math.min(result.left, x);
          result.right = Math.max(result.right, end);
          expanded = true;
        }
      }
    }
  } while (expanded);
  return result;
}

export function knitRepeatTarget(source: Rect, side: RepeatSide, point: Point): Rect | null {
  const { left, right, top, bottom } = source;
  if (side === 'left' && point.x < left) return { left: point.x, right: left - 1, top, bottom };
  if (side === 'right' && point.x > right) return { left: right + 1, right: point.x, top, bottom };
  if (side === 'top' && point.y < top) return { left, right, top: point.y, bottom: top - 1 };
  if (side === 'bottom' && point.y > bottom) return { left, right, top: bottom + 1, bottom: point.y };
  return null;
}

export function repeatKnitArea(doc: KnitGrid, source: Rect, target: Rect | null): { changed: boolean; error?: string } {
  if (!target) return { changed: false };
  const expanded = includeWholeKnitSymbols(doc, target);
  if (expanded.left !== target.left || expanded.right !== target.right) {
    return { changed: false, error: '여러 칸을 차지하는 기호 중간에서 반복을 끝낼 수 없습니다. 경계를 더 옮겨 주세요.' };
  }
  const width = source.right - source.left + 1;
  const height = source.bottom - source.top + 1;
  const wrap = (value: number, size: number) => ((value % size) + size) % size;
  const repeated: { key: number; symbol: string | undefined; color: string | undefined }[] = [];
  for (let y = target.top; y <= target.bottom; y++) {
    for (let x = target.left; x <= target.right; x++) {
      const fromX = source.left + wrap(x - source.left, width);
      const fromY = source.top + wrap(y - source.top, height);
      const from = fromY * doc.width + fromX;
      const symbol = doc.cells[from];
      if (symbol && x + knitSpan(symbol) - 1 > target.right) {
        return { changed: false, error: '반복되는 기호가 온전히 들어가도록 영역을 더 넓혀 주세요.' };
      }
      if (x === target.left && fromX > source.left &&
        includeWholeKnitSymbols(doc, { left: fromX, right: fromX, top: fromY, bottom: fromY }).left < fromX) {
        return { changed: false, error: '반복되는 기호가 온전히 들어가도록 영역을 더 넓혀 주세요.' };
      }
      repeated.push({ key: y * doc.width + x, symbol, color: doc.knitColors?.[from] });
    }
  }
  const cells = doc.cells;
  const colors: Cells = doc.knitColors || {};
  let changed = false;
  for (const { key, symbol, color } of repeated) {
    if (cells[key] !== symbol) {
      if (symbol) cells[key] = symbol;
      else delete cells[key];
      changed = true;
    }
    if (colors[key] !== color) {
      if (color) colors[key] = color;
      else delete colors[key];
      doc.knitColors = colors;
      changed = true;
    }
  }
  return { changed };
}

export function countKnitRows(doc: KnitGrid) {
  const counts: Record<number, KnitRowCount> = {};
  const mismatches: { number: number; available: number; required: number }[] = [];
  let comparisons = 0;
  for (let y = doc.height - 1; y >= 0; y--) {
    const number = doc.height - y;
    const symbols = knitRowSymbols(doc, y);
    // Empty cells and old single-cell cable marks leave the required stitch count unknown.
    if (symbols.some(symbol => !symbol || symbol === 'cable')) continue;
    const stitches = symbols as string[];
    let input = 0;
    let output = 0;
    for (const symbol of stitches) {
      if (symbol === 'noStitch') continue;
      input += symbol === 'yarn' || symbol === 'yo2' || symbol === 'yo3' ? 0
        : ['k2tog', 'ssk', 'p2tog', 'ssp', 'rabbitEar'].includes(symbol) ? 2
        : ['k3tog', 'p3tog', 'centerDec'].includes(symbol) ? 3 : knitSpan(symbol);
      output += symbol === 'yo2' ? 2 : symbol === 'yo3' ? 3
        : ['m1l', 'm1r', 'pm1l', 'pm1r', 'kfb', 'pfb'].includes(symbol) ? 2
        : ['kyok', 'pyop'].includes(symbol) ? 3
        : ['k2tog', 'ssk', 'p2tog', 'ssp', 'k3tog', 'p3tog', 'centerDec', 'rabbitEar'].includes(symbol) ? 1
        : knitSpan(symbol);
    }
    counts[number] = { input, output };
    const previous = counts[number - 1];
    if (previous) {
      comparisons++;
      if (previous.output !== input) mismatches.push({ number, available: previous.output, required: input });
    }
  }
  return { counts, mismatches, comparisons };
}
