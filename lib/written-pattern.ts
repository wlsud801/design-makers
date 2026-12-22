import { CROCHET, KNIT, PAPER_TEXT_LIMIT } from './patterns.ts';
import { crochetJoins, crochetRows } from './crochet-edit.ts';
import { countKnitRows, knitRowSymbols, knitWrongSide, KNIT_WRONG_SIDE } from './knit-edit.ts';
import { COLOR_TECHNIQUES, colorReading, colorTechnique } from './color-edit.ts';
import type { ColorDoc, CrochetDoc, Doc, KnitDoc, ReadingMode } from './types.ts';

export interface PatternRow { label: string; steps: string[]; number?: number }
export interface WrittenPatternResult {
  rows: PatternRow[];
  note: string;
  readingMode?: ReadingMode;
  knittingCounts?: ReturnType<typeof countKnitRows>;
}

const KNIT_NAMES: Record<string, string> = {
  ...KNIT,
  cable: '교차뜨기(기법 확인)',
  p2tog: '안뜨기로 2코 모아뜨기',
  ssp: '왼코 안뜨기 모아뜨기(SSP)',
};

function summarize<T extends string | symbol>(symbols: (T | null | undefined)[], names: Record<T, string>, unit: (symbol: T) => string) {
  const runs: { symbol: T | null | undefined; count: number }[] = [];
  for (const symbol of symbols) {
    const last = runs.at(-1);
    if (last && last.symbol === symbol) last.count++;
    else runs.push({ symbol, count: 1 });
  }
  return runs.map(({ symbol, count }) => {
    if (!symbol) return '미지정 ' + count + '칸';
    return names[symbol] + ' ' + count + unit(symbol);
  });
}

function readGridRow(doc: ColorDoc, y: number, leftToRight: boolean) {
  return Array.from({ length: doc.width }, (_, index) => {
    const x = leftToRight ? index : doc.width - 1 - index;
    return doc.cells[y * doc.width + x];
  });
}

function knitPattern(doc: KnitDoc): WrittenPatternResult {
  const flat = doc.knitReading !== 'round';
  const rows: PatternRow[] = [];
  for (let y = doc.height - 1; y >= 0; y--) {
    const number = doc.height - y;
    const wrongSide = knitWrongSide(doc.knitReading, number);
    const symbols = knitRowSymbols(doc, y, !wrongSide).map(symbol => wrongSide ? KNIT_WRONG_SIDE[symbol as string] || symbol : symbol);
    if (!symbols.some(Boolean)) continue;
    const side = flat ? (wrongSide ? ' (안면)' : ' (겉면)') : '';
    rows.push({
      label: number + '단' + side, number,
      steps: summarize(symbols, KNIT_NAMES, symbol => {
        if (symbol === 'noStitch') return '칸';
        return symbol === 'knit' || symbol === 'purl' ? '코' : '회';
      }),
    });
  }
  const direction = flat
    ? '왕복뜨기 · 겉면은 오른쪽부터, 안면은 왼쪽부터 읽습니다. 안면 기호는 뜨는 동작에 맞게 바꿉니다.'
    : '원형뜨기 · 모든 단을 오른쪽부터 읽습니다.';
  return {
    rows, knittingCounts: countKnitRows(doc), readingMode: flat ? 'flat' : 'round',
    note: direction + ' 기호가 있는 단만 표시하며, 빈 칸은 미지정으로 표시합니다.',
  };
}

function colorPattern(doc: ColorDoc): WrittenPatternResult {
  const technique = colorTechnique(doc);
  const info = COLOR_TECHNIQUES[technique];
  const readingMode = colorReading(doc);
  const flat = readingMode === 'flat';
  const filet = technique === 'filet';
  const nameCounts = new Map<string, number>();
  for (const { name } of doc.palette) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  const names: Record<string | symbol, string> = Object.fromEntries(doc.palette.map(({ id, name, hex }) => [
    id, nameCounts.get(name)! > 1 ? name + ' (' + hex + ')' : name,
  ]));
  if (filet) for (const id of Object.keys(names)) names[id] += ' 채운 모눈';
  const emptyMesh = Symbol();
  if (filet) names[emptyMesh] = '빈 모눈';
  const rows: PatternRow[] = [];
  let hasColor = false;
  for (let y = doc.height - 1; y >= 0; y--) {
    const number = doc.height - y;
    const colors = readGridRow(doc, y, flat && number % 2 === 0)
      .map(id => Object.hasOwn(names, id) ? id : null);
    hasColor = hasColor || colors.some(Boolean);
    rows.push({
      label: number + '단',
      steps: filet
        ? summarize(colors.map(id => id ?? emptyMesh), names, () => '칸')
        : summarize(colors, names, () => '코'),
    });
  }
  const direction = flat
    ? '아래 단부터 홀수 단은 오른쪽, 짝수 단은 왼쪽에서 읽습니다.'
    : '아래 단부터 모든 단을 오른쪽에서 왼쪽으로 읽습니다.';
  return {
    rows: hasColor || filet ? rows : [], readingMode,
    note: info.name + ' · ' + info.note + ' ' + direction + (filet ? '' : ' 빈 칸은 미지정으로 표시합니다.'),
  };
}

function crochetPattern(doc: CrochetDoc): WrittenPatternResult {
  const layers = crochetRows(doc).filter(row => !doc.crochetLayers?.[row.id]?.hidden);
  const rows: PatternRow[] = [];
  for (const { label, entries } of layers) {
    const marks = entries.map(({ mark }) => mark);
    const joins = crochetJoins(marks);
    const names = { ...CROCHET };
    const seen = new Set<string | undefined>();
    const symbols: (string | undefined)[] = [];
    for (const mark of marks) {
      if (joins.has(mark.joinId as string)) {
        if (!seen.has(mark.joinId)) symbols.push(mark.joinType);
        seen.add(mark.joinId);
      } else {
        if (mark.custom) names[mark.symbol] = mark.custom.name;
        if (Object.hasOwn(names, mark.symbol)) symbols.push(mark.symbol);
      }
    }
    if (symbols.length) rows.push({ label, steps: summarize(symbols, names, symbol => ['inc', 'dec', 'slip'].includes(symbol) ? '회' : '코') });
  }
  const note = [
    layers.some(row => !row.circular) ? '직접 놓은 기호는 높이를 반 칸 단위로 묶고, 아래 단부터 좌우 방향을 번갈아 읽습니다.' : '',
    layers.some(row => row.circular) ? '원형 단은 생성 순서대로, 각 단의 맨 위에서부터 반시계 방향으로 읽습니다.' : '',
    rows.length ? '기둥코와 기호를 연결할 위치는 차트에서 확인하세요.' : '',
  ].filter(Boolean).join(' ');
  return { rows, note };
}

export function writtenPattern(doc: Doc | null | undefined): WrittenPatternResult | null {
  if (doc?.type === 'knit') return knitPattern(doc);
  if (doc?.type === 'color') return colorPattern(doc);
  if (doc?.type === 'crochet') return crochetPattern(doc);
  return null;
}

export function writtenPatternTextBlocks(doc: Pick<Doc, 'type' | 'title'> | null | undefined, pattern: WrittenPatternResult | null | undefined) {
  if (!pattern?.rows.length || !doc) return [];
  const chunks: string[] = [];
  const heading = doc.type === 'color' ? '단별 배색 순서' : '단별 뜨는 법';
  let chunk = (doc.title || '제목 없음') + ' · ' + heading + '\n' + pattern.note;
  for (const row of pattern.rows) {
    let prefix = '\n' + row.label + ': ';
    for (const step of row.steps) {
      if (chunk.length + prefix.length + step.length > PAPER_TEXT_LIMIT) {
        chunks.push(chunk);
        chunk = '';
        prefix = row.label + (prefix === ', ' ? ' (계속): ' : ': ');
      }
      chunk += prefix + step;
      prefix = ', ';
    }
  }
  chunks.push(chunk);
  return chunks;
}
