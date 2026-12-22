import { addCrochetRound, CROCHET, crochetGeometry, KNIT, knitSpan, makeId } from './patterns.ts';
import { crochetRows, isProtectedBand, preserveLegacyRounds } from './crochet-edit.ts';
import { includeWholeKnitSymbols, knitWrongSide } from './knit-edit.ts';
import { applyKnitRow, importWrittenPattern, parseSymbols } from './pattern-import.ts';
import type { PatternChartType } from './pattern-import.ts';
import type { CrochetDoc, CrochetMark, CustomSymbol, KnitDoc, LayerState, PaletteColor, ReadingMode } from './types.ts';

export type PatternChart = KnitDoc | CrochetDoc;
export type ChartResult = { chart: PatternChart; error?: undefined } | { error: string; chart?: undefined };
export interface ChartEditTarget { row: number; mode?: string; from?: number; to?: number }
type KnitEditTarget = Required<Pick<ChartEditTarget, 'row' | 'from' | 'to'>>;
interface ExchangeChart {
  type?: string;
  title?: unknown;
  width?: number;
  height?: number;
  cells?: Record<string, string>;
  palette?: PaletteColor[];
  knitColors?: Record<string, string>;
  marks?: CrochetMark[];
  rings?: number;
}
interface ExchangePayload { format?: unknown; version?: unknown; chart?: ExchangeChart }

export const chartTypes: string[] = ['crochet', 'knit'];
export const aiFileLimit = 5 * 1024 * 1024;

const error = (message: string): { error: string; chart?: undefined } => ({ error: message });

export function importChartText(text: string, type: PatternChartType, mode: 'auto' | ReadingMode = 'auto'): ChartResult {
  const result = importWrittenPattern(text, { type, mode });
  return result.doc ? { chart: result.doc } : error(result.errors.map(item =>
    (item.line ? item.line + '번째 줄 · ' : '') + item.message).join('\n'));
}

// The local editor recognizes direct replacement instructions and uses the existing stitch grammar.
export function localInstruction(prompt: string, row: number) {
  const input = prompt.normalize('NFKC').trim();
  const rowInText = input.match(/^(?:(?:원형|평면)\s*)?(\d+)\s*단\s*(?:을|를|의|은|:)?\s*/u);
  if (rowInText && Number(rowInText[1]) !== row) return null;
  const body = input.slice(rowInText?.[0].length ?? 0);
  return body.replace(/\s*(?:으로|로)?\s*(?:바꿔\s*줘|바꿔\s*주세요|변경해\s*줘|변경해\s*주세요|만들어\s*줘|떠\s*줘|뜨세요|해\s*줘)[.!]?$/u, '').trim();
}

function crochetRowPatch(doc: CrochetDoc, { row, mode }: ChartEditTarget, text: string): ChartResult {
  const draft = structuredClone(doc);
  preserveLegacyRounds(draft);
  const rows = crochetRows(draft);
  const round = mode === 'round';
  const current = rows.find(item => item.number === row && Boolean(item.circular) === round);
  const layer = current && draft.crochetLayers?.[current.id];
  if (layer?.hidden || layer?.locked) return error('숨겨졌거나 잠긴 단의 설정을 먼저 변경하세요.');
  const stitches = parseSymbols(text, 'crochet') as string[];
  const removed = new Set(current?.entries.map(({ index }) => index));
  const insertAt = removed.size ? Math.min(...removed) : draft.marks.length;
  draft.marks = draft.marks.filter((_, index) => !removed.has(index));
  const geometry = crochetGeometry(draft);
  if (round) {
    const radiusOf = (entry: { mark: CrochetMark }) => Math.hypot(entry.mark.x - geometry.cx, entry.mark.y - geometry.cy);
    const existing = current ? radiusOf(current.entries[0]) : 0;
    const outer = Math.max(0, ...rows.filter(item => item.circular).map(item => radiusOf(item.entries[0])));
    const radius = Math.max(stitches.length / (2 * Math.PI), existing || outer + 1.15);
    if (radius > Math.min(geometry.cx, geometry.cy, geometry.height - geometry.cy) - 0.25) {
      if (draft.roundCenterY !== undefined) return error('현재 차트에 이 크기의 원형 단을 배치할 공간이 부족합니다.');
      const expanded = Math.ceil(radius * 2 + 1);
      const width = Math.max(geometry.width, expanded);
      const height = Math.max(geometry.height, expanded);
      const dx = (width - geometry.width) / 2;
      const dy = (height - geometry.height) / 2;
      // Move the full chart, retaining each flat row's number and layer settings.
      for (const mark of draft.marks) { mark.x += dx; mark.y += dy; }
      if (draft.flatRowNumbers) draft.flatRowNumbers = Object.fromEntries(
        Object.entries(draft.flatRowNumbers).map(([band, number]) => [Number(band) + dy * 2, number]));
      if (draft.crochetLayers) draft.crochetLayers = Object.fromEntries(Object.entries(draft.crochetLayers).map(([id, state]): [string, LayerState] =>
        [id.startsWith('flat:') ? 'flat:' + (Number(id.slice(5)) + dy * 2) : id, state]));
      Object.assign(draft, { width, height });
    }
    const nextMark = draft.marks.length;
    addCrochetRound(draft, stitches, radius, row);
    if (current && insertAt < nextMark) draft.marks.splice(insertAt, 0, ...draft.marks.splice(nextMark));
  } else {
    const otherFlat = rows.filter(item => !item.circular);
    const y = current?.entries[0].mark.y ?? (otherFlat.length
      ? Math.min(...otherFlat.map(item => item.anchorY)) - 1 : geometry.height - 1.75);
    if (y < 0.25 || isProtectedBand(draft, y)) return error('평면 단을 그릴 수 있는 공간이 부족하거나 잠겨 있습니다.');
    const width = Math.max(geometry.width, stitches.length + 2);
    const dx = (width - geometry.width) / 2;
    if (dx) {
      for (const mark of draft.marks) mark.x += dx;
      draft.width = width;
    }
    const origin = (width - stitches.length) / 2 + 0.5;
    draft.flatRowNumbers = { ...draft.flatRowNumbers,
      ...Object.fromEntries(otherFlat.map(item => [item.id.slice(5), item.number])),
      [Math.floor(y * 2)]: row };
    stitches.forEach((symbol, index) => draft.marks.push({
      x: origin + (row % 2 ? stitches.length - 1 - index : index), y, angle: 0, symbol,
    }));
  }
  return { chart: draft };
}

function knitRowPatch(doc: KnitDoc, { row, from, to }: KnitEditTarget, text: string): ChartResult {
  const width = to - from + 1;
  const y = doc.height - row;
  const left = doc.width - to;
  const right = doc.width - from;
  const target = includeWholeKnitSymbols(doc, { left, right, top: y, bottom: y });
  if (target.left !== left || target.right !== right) return error('교차뜨기 기호 전체가 포함되도록 코 범위를 넓혀 주세요.');
  const reading = doc.knitReading;
  const result = applyKnitRow({ width, height: row, cells: {}, knitReading: reading }, row, text);
  if (result.error) return result;
  const cells = { ...doc.cells };
  for (let x = left; x <= right; x++) delete cells[y * doc.width + x];
  for (const [x, symbol] of Object.entries(result.cells!)) cells[y * doc.width + left + Number(x)] = symbol;
  return { chart: { ...doc, cells } };
}

export function proposeChartEdit(doc: PatternChart, target: ChartEditTarget, text: string): ChartResult {
  const { row, from, to, mode } = target as KnitEditTarget & ChartEditTarget;
  if (!chartTypes.includes(doc?.type) || !Number.isInteger(row) || row < 1 || row > (doc.type === 'knit' ? doc.height : 80)) {
    return error('편집할 단 번호를 확인하세요.');
  }
  if (doc.type === 'knit' && (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > doc.width || from > to)) {
    return error('편집할 코 범위를 확인하세요.');
  }
  if (doc.type === 'crochet' && !['flat', 'round'].includes(mode as string)) return error('평면 또는 원형 단을 선택하세요.');
  if (typeof text !== 'string' || !text.trim() || text.length > 5000) return error('변경할 뜨개 지시를 확인하세요.');
  try {
    return doc.type === 'crochet' ? crochetRowPatch(doc, target, text) : knitRowPatch(doc, target as KnitEditTarget, text);
  } catch (failure) {
    return error((failure as Error).message);
  }
}

export function chartEditContext(doc: PatternChart, target: ChartEditTarget) {
  if (doc.type === 'crochet') {
    const row = crochetRows(doc).find(item => item.number === target.row && Boolean(item.circular) === (target.mode === 'round'));
    return row?.entries.map(({ mark }) => CROCHET[mark.symbol] ?? mark.custom?.name ?? '사용자 기호').join(', ') || '';
  }
  const { from, to } = target as KnitEditTarget;
  const y = doc.height - target.row;
  const names: string[] = [];
  for (let x = doc.width - to; x <= doc.width - from; x++) {
    const symbol = doc.cells[y * doc.width + x];
    names.push(KNIT[symbol] || '빈칸');
    if (symbol) x += knitSpan(symbol) - 1;
  }
  return (knitWrongSide(doc.knitReading, target.row) ? names : names.reverse()).join(', ');
}

export function chartExchange(doc: PatternChart) {
  const clone: Partial<PatternChart> = structuredClone(doc);
  delete clone.id;
  return { format: 'looproom-chart', version: 1, chart: clone };
}

export function readChartExchange(text: unknown): ChartResult {
  try {
    const payload = (typeof text === 'string' ? JSON.parse(text) : text) as ExchangePayload | null;
    const chart = payload?.chart;
    if (!chart || payload?.format !== 'looproom-chart' || payload.version !== 1 || !chartTypes.includes(chart.type as string)) throw new Error();
    const dimensions = [chart.width ?? 18, chart.height ?? 18];
    if (!dimensions.every(value => Number.isInteger(value) && value >= 2 && value <= 160)) throw new Error();
    // Reconstruct imported fields before exposing exchange data to the editor.
    const output = { ...chart, id: makeId(), title: typeof chart.title === 'string' ? chart.title.slice(0, 100) : '가져온 도안' };
    if (chart.type === 'knit') {
      if (chart.width! > 80 || chart.height! > 80 || !chart.cells || !Array.isArray(chart.palette)) throw new Error();
      const inGrid = (key: string) => /^\d+$/u.test(key) && Number(key) < chart.width! * chart.height!;
      if (Object.entries(chart.cells).some(([key, value]) => !inGrid(key) || !Object.hasOwn(KNIT, value)
        || Number(key) % chart.width! + knitSpan(value) > chart.width!)) throw new Error();
      if (chart.palette.length > 18 || chart.palette.some(color => typeof color?.id !== 'string'
        || typeof color.name !== 'string' || !/^#[0-9a-f]{6}$/i.test(color.hex))) throw new Error();
      const ids = new Set(chart.palette.map(item => item.id));
      if (Object.entries(chart.knitColors || {}).some(([key, id]) => !inGrid(key) || !ids.has(id))) throw new Error();
    } else {
      if (!Array.isArray(chart.marks) || chart.marks.length > 10000 || !Number.isInteger(chart.rings) || chart.rings! < 0 || chart.rings! > 80) throw new Error();
      if (chart.marks.some(mark => !Number.isFinite(mark?.x) || mark.x < 0 || mark.x > dimensions[0]
        || !Number.isFinite(mark.y) || mark.y < 0 || mark.y > dimensions[1] || !Number.isFinite(mark.angle)
        || (!Object.hasOwn(CROCHET, mark.symbol) && !validCustom(mark.custom)))) throw new Error();
    }
    return { chart: output as PatternChart };
  } catch {
    return error('지원하는 작업실 도안 JSON 파일인지 확인하세요.');
  }
}

function validCustom(custom: CustomSymbol | undefined) {
  return typeof custom?.name === 'string' && custom.name.length <= 100 && Array.isArray(custom.paths) && custom.paths.length <= 80
    && custom.paths.every(path => ['pen', 'line', 'circle'].includes(path?.kind) && Array.isArray(path.points)
      && path.points.length > 0 && path.points.length <= 1200
      && path.points.every(point => [point?.x, point?.y].every(value => Number.isFinite(value) && Math.abs(value) <= 1)));
}
