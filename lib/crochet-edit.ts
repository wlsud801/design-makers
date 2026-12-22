import { addRing, crochetGeometry, makeDoc, makeId } from './patterns.ts';
import type { CrochetDoc, CrochetMark, CrochetMotif, MotifMark, Point } from './types.ts';

interface MarkEntry { mark: CrochetMark; index: number; radius?: number | null }
export interface CrochetRow {
  id: string;
  label: string;
  number: number;
  circular?: boolean;
  entries: MarkEntry[];
  anchorY: number;
}

const TAU = 2 * Math.PI;
const LEGACY_EPSILON = 1e-6;

// Older saved charts already encode rotations for automatically placed rings.
// Match that placement rather than assuming every freehand symbol is part of a ring.
function legacyRadius(mark: CrochetMark) {
  if (mark.round !== undefined || !Number.isFinite(mark.angle)) return null;
  const dx = mark.x - 9;
  const dy = mark.y - 9;
  const radius = Math.hypot(dx, dy);
  if (
    radius === 0 ||
    Math.abs(dx - radius * Math.sin(mark.angle)) > LEGACY_EPSILON ||
    Math.abs(dy + radius * Math.cos(mark.angle)) > LEGACY_EPSILON
  ) return null;
  return Math.round(radius / LEGACY_EPSILON);
}

function splitCrochetMarks(marks: CrochetMark[]) {
  const entries = marks
    .map((mark, index) => ({ mark, index, radius: legacyRadius(mark) }));
  const legacyRings = new Set(entries.filter(({ mark, radius }) => radius !== null && mark.angle > LEGACY_EPSILON).map(({ radius }) => radius));
  const rounds: MarkEntry[][] = [];
  const explicit = new Map<number, MarkEntry[]>();
  const legacy = new Map<number | null, { marks: MarkEntry[]; angle: number }>();
  const loose: MarkEntry[] = [];
  for (const entry of entries) {
    const { mark, radius } = entry;
    if (mark.round !== undefined && Number.isInteger(mark.round)) {
      if (!explicit.has(mark.round)) {
        const group: MarkEntry[] = [];
        explicit.set(mark.round, group);
        rounds.push(group);
      }
      explicit.get(mark.round)!.push(entry);
    } else if (legacyRings.has(radius)) {
      let group = legacy.get(radius);
      if (!group || mark.angle <= group.angle + LEGACY_EPSILON) {
        group = { marks: [], angle: -1 };
        legacy.set(radius, group);
        rounds.push(group.marks);
      }
      group.marks.push(entry);
      group.angle = mark.angle;
    } else {
      loose.push(entry);
    }
  }
  return { rounds, loose };
}

export const crochetBand = (y: number) => 'flat:' + Math.floor(y * 2);

export function crochetRows(doc: Pick<CrochetDoc, 'marks' | 'width' | 'height' | 'roundCenterY' | 'flatRowNumbers'>): CrochetRow[] {
  const { rounds, loose } = splitCrochetMarks(doc.marks);
  const { cx, cy } = crochetGeometry(doc);
  const angle = (mark: CrochetMark) => (Math.atan2(cx - mark.x, cy - mark.y) + TAU) % TAU;
  const bands = new Map<number, MarkEntry[]>();
  for (const entry of loose) {
    const band = Math.floor(entry.mark.y * 2);
    if (!bands.has(band)) bands.set(band, []);
    bands.get(band)!.push(entry);
  }
  const usedNumbers = new Set(Object.values(doc.flatRowNumbers || {}));
  let nextRow = 1;
  const flatRows = [...bands.keys()].sort((a, b) => b - a).map(band => {
    let number = doc.flatRowNumbers?.[band];
    if (!number) {
      while (usedNumbers.has(nextRow)) nextRow++;
      number = nextRow++;
    }
    return {
      id: 'flat:' + band, label: '평면 ' + number + '단', number,
      entries: bands.get(band)!.sort((a, b) => number % 2 === 0 ? a.mark.x - b.mark.x : b.mark.x - a.mark.x),
      anchorY: (band + 0.5) / 2,
    };
  });
  return [...flatRows, ...rounds.map((entries, index) => {
    const round = entries[0].mark.round;
    const number = round ?? (index + 1);
    return {
      id: round === undefined ? 'legacy:' + index : 'round:' + round,
      label: '원형 ' + number + '단', number, circular: true,
      entries: entries.sort((a, b) => angle(a.mark) - angle(b.mark)),
      anchorY: Math.min(...entries.map(({ mark }) => mark.y)),
    };
  })];
}

// Materialize old ring numbers before introducing edits that can remove their placement clues.
export function preserveLegacyRounds(doc: CrochetDoc) {
  const rows = crochetRows(doc).filter(row => row.circular);
  const used = new Set(rows.filter(row => row.id.startsWith('round:')).map(row => row.number));
  for (const row of rows.filter(row => row.id.startsWith('legacy:'))) {
    let number = row.number;
    while (used.has(number)) number++;
    used.add(number);
    for (const { mark } of row.entries) mark.round = number;
    const state = doc.crochetLayers?.[row.id];
    if (state) {
      doc.crochetLayers!['round:' + number] = state;
      delete doc.crochetLayers![row.id];
    }
  }
  if (used.size) doc.rings = Math.max(doc.rings ?? 0, ...used);
}

export function protectedMarks(doc: CrochetDoc) {
  const protectedIndices = new Set<number>();
  if (doc.crochetLayers) {
    for (const { id, entries } of crochetRows(doc)) {
      const state = doc.crochetLayers[id];
      if (state?.hidden || state?.locked) entries.forEach(({ index }) => protectedIndices.add(index));
    }
  }
  return protectedIndices;
}

export function isProtectedBand(doc: CrochetDoc, y: number) {
  const state = doc.crochetLayers?.[crochetBand(y)];
  return state?.hidden || state?.locked;
}

export function canJoinCrochetMarks(doc: CrochetDoc, selected: number[]) {
  if (selected.length < 2) return false;
  const picks = new Set(selected);
  return crochetRows(doc).some(({ id, entries, circular }) => {
    const state = doc.crochetLayers?.[id];
    if (state?.hidden || state?.locked) return false;
    const positions = entries.flatMap(({ index }, offset) => picks.has(index) ? [offset] : []);
    if (positions.length !== selected.length) return false;
    const breaks = positions.filter((offset, index) => index > 0 && offset !== positions[index - 1] + 1).length;
    return breaks === 0 || Boolean(circular && breaks === 1 && positions[0] === 0 && positions.at(-1) === entries.length - 1);
  });
}

export function crochetJoins<T extends { joinId?: string }>(marks: T[]) {
  const groups = new Map<string, T[]>();
  for (const mark of marks) {
    if (!mark.joinId) continue;
    if (!groups.has(mark.joinId)) groups.set(mark.joinId, []);
    groups.get(mark.joinId)!.push(mark);
  }
  return new Map([...groups].filter(([, members]) => members.length > 1));
}

export function clearCrochetJoins(marks: CrochetMark[], joinIds: Set<string>) {
  for (const mark of marks) {
    if (!joinIds.has(mark.joinId as string)) continue;
    delete mark.joinId;
    delete mark.joinType;
  }
}

export function makeCrochetMotif(doc: CrochetDoc, selected: number[], name: string): CrochetMotif | null {
  const picked = selected.map(index => doc.marks[index]).filter(Boolean);
  if (picked.length < 2) return null;
  const x = (Math.min(...picked.map(mark => mark.x)) + Math.max(...picked.map(mark => mark.x))) / 2;
  const y = (Math.min(...picked.map(mark => mark.y)) + Math.max(...picked.map(mark => mark.y))) / 2;
  const joins = crochetJoins(picked);
  const fullJoins = crochetJoins(doc.marks);
  return {
    id: makeId(), name,
    marks: picked.map(({ round, ...mark }) => {
      const relative: MotifMark = { ...mark, x: mark.x - x, y: mark.y - y };
      if (mark.joinId && joins.get(mark.joinId)?.length !== fullJoins.get(mark.joinId)?.length) {
        delete relative.joinId;
        delete relative.joinType;
      }
      return relative;
    }),
  };
}

export function placeCrochetMotif(doc: CrochetDoc, motif: CrochetMotif, point: Point) {
  const { width, height } = crochetGeometry(doc);
  const protectedIndices = protectedMarks(doc);
  const blocked = [...protectedIndices].map(index => doc.marks[index]);
  const marks = motif.marks.map(mark => ({ ...mark, x: mark.x + point.x, y: mark.y + point.y }));
  if (marks.some(({ x, y }) => x < 0.3 || x > width - 0.3 || y < 0.3 || y > height - 0.3)) {
    return '모티프 전체가 캔버스 안에 들어오도록 배치하세요.';
  }
  if (marks.some(mark => isProtectedBand(doc, mark.y) || blocked.some(other => Math.hypot(other.x - mark.x, other.y - mark.y) < 0.48))) {
    return '숨겨졌거나 잠긴 단에는 모티프를 놓을 수 없습니다.';
  }
  const keys = new Map<string, string>();
  for (const mark of marks) {
    if (mark.joinId) {
      if (!keys.has(mark.joinId)) keys.set(mark.joinId, makeId());
      mark.joinId = keys.get(mark.joinId);
    }
  }
  const draft = structuredClone(doc);
  preserveLegacyRounds(draft);
  draft.marks.push(...marks);
  return draft;
}

export const CROCHET_TEMPLATES = {
  flower: '작은 꽃 모티프',
  round: '원형 시작',
  flat: '평면 짧은뜨기',
};

export type CrochetTemplate = keyof typeof CROCHET_TEMPLATES;

export function makeCrochetTemplate(template: CrochetTemplate) {
  const doc = makeDoc('crochet', CROCHET_TEMPLATES[template]);
  if (template === 'flat') {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 10; col++) {
        doc.marks.push({ symbol: row ? 'sc' : 'chain', x: col + 4.5, y: 10.75 - row, angle: 0 });
      }
    }
  } else {
    addRing(doc, 'chain', template === 'flower' ? 7 : 6, 1.25);
    addRing(doc, 'sc', template === 'flower' ? 14 : 12, 2.5);
    if (template === 'flower') addRing(doc, 'dc', 21, 4);
  }
  return doc;
}
