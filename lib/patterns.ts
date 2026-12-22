import { defaultApparel } from './apparel.ts';
import type { CrochetDoc, Doc, DocByType, DocType, GridDoc, PaletteColor, PaperDoc, Workspace, Cells } from './types.ts';

interface SymbolCategory { name: string; symbols: [string, string][] }

const TYPES: Record<DocType, { name: string; document: string; icon: string }> = {
  color: { name: '배색', document: '배색 도안', icon: 'grid' },
  knit: { name: '대바늘', document: '대바늘 도안', icon: 'knit' },
  crochet: { name: '코바늘', document: '코바늘 도안', icon: 'crochet' },
  apparel: { name: '뜨개옷 제도', document: '뜨개옷 제도', icon: 'knit' },
  paper: { name: '페이퍼', document: '페이퍼', icon: 'page' },
};

const INK = '#28433b';
const PALETTE: PaletteColor[] = [
  { id: 'pine', name: '솔잎', hex: '#386858' },
  { id: 'sage', name: '세이지', hex: '#9db59d' },
  { id: 'clay', name: '벽돌', hex: '#bd765f' },
  { id: 'oat', name: '귀리', hex: '#edd6ad' },
];
const KNIT_CATEGORIES: SymbolCategory[] = [
  { name: '기본', symbols: [['knit', '겉뜨기'], ['purl', '안뜨기'], ['yarn', '바늘비우기'], ['yo2', '두 번 감아 바늘비우기'], ['yo3', '세 번 감아 바늘비우기'], ['knitSlip', '걸러뜨기'], ['slipWyif', '실 앞 걸러뜨기'], ['slipWyib', '실 뒤 걸러뜨기'], ['castOn', '코 만들기'], ['bindOff', '코 막음'], ['noStitch', '코 없음']] },
  { name: '늘림', symbols: [['m1l', '왼코 늘림 M1L'], ['m1r', '오른코 늘림 M1R'], ['pm1l', '왼코 안뜨기 늘림'], ['pm1r', '오른코 안뜨기 늘림'], ['kfb', '앞뒤 겉뜨기 늘림'], ['pfb', '앞뒤 안뜨기 늘림'], ['kyok', '겉뜨기 3코 늘림'], ['pyop', '안뜨기 3코 늘림']] },
  { name: '줄임', symbols: [['k2tog', '오른코 모아뜨기'], ['ssk', '왼코 모아뜨기'], ['p2tog', '안뜨기 2코 모아뜨기'], ['ssp', '왼코 안뜨기 모아뜨기'], ['k3tog', '겉뜨기 3코 모아뜨기'], ['p3tog', '안뜨기 3코 모아뜨기'], ['centerDec', '가운데 모아뜨기'], ['rabbitEar', '토끼귀 줄임']] },
  { name: '교차뜨기', symbols: [['cable', '교차뜨기'], ['cable2', '2코 교차뜨기'], ['cable3', '3코 교차뜨기'], ['cable4', '4코 교차뜨기'], ['cable6', '6코 교차뜨기'], ['cable8', '8코 교차뜨기'], ['cablePurl', '안뜨기 바탕 교차']] },
  { name: '특수 기호', symbols: [['bobble', '방울뜨기'], ['buttonhole', '단춧구멍'], ['held', '보류 코'], ['twist', '꼬아뜨기']] },
];
const KNIT: Record<string, string> = Object.fromEntries(KNIT_CATEGORIES.flatMap(category => category.symbols));
const KNIT_SPANS: Record<string, number> = { cable2: 2, cable3: 3, cable4: 4, cable6: 6, cable8: 8 };
const knitSpan = (symbol?: string | null) => KNIT_SPANS[symbol as string] || 1;
const CROCHET_CATEGORIES: SymbolCategory[] = [
  { name: '기본', symbols: [['magic', '매직링'], ['slip', '빼뜨기'], ['chain', '사슬뜨기'], ['standingChain', '기둥 사슬뜨기'], ['foundationSc', '기초 짧은뜨기'], ['foundationHdc', '기초 긴뜨기'], ['sc', '짧은뜨기'], ['hdc', '긴뜨기'], ['dc', '한길긴뜨기'], ['tr', '두길긴뜨기'], ['dtr', '세길긴뜨기'], ['quadTr', '네길긴뜨기']] },
  { name: '늘림·줄임', symbols: [['inc', '늘림'], ['inc3', '3코 늘림'], ['inc4', '4코 늘림'], ['dec', '줄임'], ['dec3', '3코 모아뜨기'], ['dec4', '4코 모아뜨기'], ['sc2tog', '짧은뜨기 2코 모아뜨기'], ['hdc2tog', '긴뜨기 2코 모아뜨기'], ['dc2tog', '한길긴뜨기 2코 모아뜨기'], ['tr2tog', '두길긴뜨기 2코 모아뜨기']] },
  { name: '구슬·팝콘', symbols: [['puff', '구슬뜨기'], ['bobble', '방울뜨기'], ['popcorn', '팝콘뜨기'], ['bead', '비즈뜨기'], ['bullion', '부채실뜨기']] },
  { name: '걸어뜨기', symbols: [['fpsc', '앞걸어 짧은뜨기'], ['bpsc', '뒤걸어 짧은뜨기'], ['fphdc', '앞걸어 긴뜨기'], ['bphdc', '뒤걸어 긴뜨기'], ['fpdc', '앞걸어 한길긴뜨기'], ['bpdc', '뒤걸어 한길긴뜨기'], ['fptr', '앞걸어 두길긴뜨기'], ['bptr', '뒤걸어 두길긴뜨기']] },
  { name: '고리·이랑', symbols: [['flo', '앞고리만 뜨기'], ['blo', '뒤고리만 뜨기'], ['thirdLoop', '세 번째 고리 뜨기'], ['rib', '이랑뜨기'], ['twistedSc', '꼬아 짧은뜨기'], ['waistcoat', '와플 조끼뜨기']] },
  { name: '특수·무늬', symbols: [['picot', '피코뜨기'], ['crab', '거꾸로 짧은뜨기'], ['extendedSc', '긴 짧은뜨기'], ['spike', '장뜨기'], ['surfaceSlip', '겉면 빼뜨기'], ['shell', '쉘뜨기'], ['vStitch', 'V무늬'], ['crossedDc', '교차 한길긴뜨기']] },
];
const CROCHET: Record<string, string> = Object.fromEntries(CROCHET_CATEGORIES.flatMap(category => category.symbols));
const PAPER_TEXT_LIMIT = 10000;
const PAPER_BLOCK_LIMIT = 40;
const COLOR_LIMIT = 18;
const isPaper = (doc?: Doc | null): doc is PaperDoc => doc?.type === 'paper';
const makeId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n => n.toString(16).padStart(2, '0')).join('');

function makeDoc<T extends DocType>(type: T, title = '제목 없음'): DocByType[T] {
  const base = { id: makeId(), type, title };
  let doc: unknown;
  if (type === 'apparel') doc = { ...base, apparel: defaultApparel(), apparelVersions: [] };
  else if (type === 'paper') doc = { ...base, blocks: [] };
  else if (type === 'crochet') doc = { ...base, marks: [], rings: 0 };
  else doc = { ...base, width: 21, height: 21, cells: {}, palette: structuredClone(PALETTE), mirror: false };
  return doc as DocByType[T];
}

function makeSample(): Workspace {
  const color = makeDoc('color', '겨울 정원의 꽃');
  const mapping: Record<string, string> = { p: 'pine', s: 'sage', c: 'clay', o: 'oat' };
  // The center of each row is shared so the motif remains symmetrical.
  const left = ['..........', '.........p', '....s...ps', '...sps...p', '..spops...', '...sps...o', '....s...oc', '.......occ', '..p...occo', '.psp.occop', 'psospocopp'];
  const center = 'psospooccco';
  for (let y = 0; y < 21; y++) {
    const i = y <= 10 ? y : 20 - y;
    const row = left[i] + center[i] + [...left[i]].reverse().join('');
    [...row].forEach((letter, x) => {
      if (mapping[letter]) color.cells[y * color.width + x] = mapping[letter];
    });
  }
  const knit = makeDoc('knit', '씨앗무늬 견본');
  knit.width = 12;
  knit.height = 10;
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 12; x++) {
      if (y < 2 || y > 7) knit.cells[y * 12 + x] = x % 2 ? 'purl' : 'knit';
      else knit.cells[y * 12 + x] = (x + y) % 2 === 0 ? 'purl' : 'knit';
    }
  }
  const crochet = makeDoc('crochet', '작은 꽃 모티프');
  addRing(crochet, 'chain', 7, 1.25);
  addRing(crochet, 'sc', 14, 2.4);
  addRing(crochet, 'dc', 21, 4);
  const paper = makeDoc('paper', '겨울 정원의 꽃 · 도안 노트');
  paper.blocks.push(
    { id: makeId(), type: 'text', text: '21코 × 21단 배색 견본\n차트는 아래 오른쪽에서 시작합니다. 오른쪽에 표시된 단 번호를 따라 읽으세요.' },
    { id: makeId(), type: 'chart', source: color.id, snapshot: structuredClone(color) },
  );
  return { docs: [color, knit, crochet, paper], selected: color.id };
}

function crochetGeometry(doc: Pick<CrochetDoc, 'width' | 'height' | 'roundCenterY'>) {
  const width = doc.width ?? 18;
  const height = doc.height ?? 18;
  return { width, height, cx: width / 2, cy: doc.roundCenterY ?? height / 2 };
}

function addCrochetRound(doc: CrochetDoc, symbols: string[], radius: number, round = doc.rings + 1) {
  const { cx, cy } = crochetGeometry(doc);
  const count = symbols.length;
  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count - Math.PI / 2;
    doc.marks.push({
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      angle: angle + Math.PI / 2,
      symbol: symbols[(count - i) % count],
      round,
    });
  }
  doc.rings = Math.max(doc.rings, round);
}

function addRing(doc: CrochetDoc, symbol: string, count: number, radius: number) {
  addCrochetRound(doc, Array(count).fill(symbol), radius);
}

function resizeGrid(doc: GridDoc, width: number, height: number) {
  function resized(source: Cells, span: (value: string) => number) {
    const cells: Cells = {};
    for (const [index, value] of Object.entries(source)) {
      const x = Number(index) % doc.width;
      const y = doc.height - 1 - Math.floor(Number(index) / doc.width);
      if (x + span(value) <= width && y < height) cells[(height - 1 - y) * width + x] = value;
    }
    return cells;
  }
  const cells = resized(doc.cells, doc.type === 'knit' ? knitSpan : () => 1);
  if ('knitColors' in doc && doc.knitColors) doc.knitColors = resized(doc.knitColors, () => 1);
  Object.assign(doc, { width, height, cells });
}

export { TYPES, INK, KNIT, KNIT_CATEGORIES, CROCHET, CROCHET_CATEGORIES, PAPER_TEXT_LIMIT, PAPER_BLOCK_LIMIT, COLOR_LIMIT, isPaper, makeId, makeDoc, makeSample, crochetGeometry, addCrochetRound, addRing, knitSpan, resizeGrid };
