import { defaultApparel } from './apparel.js';

const TYPES = {
  color: { name: '배색', document: '배색 도안', icon: 'grid' },
  knit: { name: '대바늘', document: '대바늘 도안', icon: 'knit' },
  crochet: { name: '코바늘', document: '코바늘 도안', icon: 'crochet' },
  apparel: { name: '뜨개옷 제도', document: '뜨개옷 제도', icon: 'knit' },
  paper: { name: '페이퍼', document: '페이퍼', icon: 'page' },
};

const INK = '#28433b';
const PALETTE = [
  { id: 'pine', name: '솔잎', hex: '#386858' },
  { id: 'sage', name: '세이지', hex: '#9db59d' },
  { id: 'clay', name: '벽돌', hex: '#bd765f' },
  { id: 'oat', name: '귀리', hex: '#edd6ad' },
];
const KNIT = {
  knit: '겉뜨기', purl: '안뜨기', yarn: '바늘비우기', k2tog: '오른코 모아뜨기', ssk: '왼코 모아뜨기',
  cable: '교차뜨기', cable2: '2코 교차뜨기', cable4: '4코 교차뜨기', noStitch: '코 없음',
};
const knitSpan = symbol => symbol === 'cable4' ? 4 : symbol === 'cable2' ? 2 : 1;
const CROCHET = { chain: '사슬뜨기', slip: '빼뜨기', sc: '짧은뜨기', hdc: '긴뜨기', dc: '한길긴뜨기', tr: '두길긴뜨기', inc: '늘림', dec: '줄임' };
const PAPER_TEXT_LIMIT = 10000;
const PAPER_BLOCK_LIMIT = 40;
const COLOR_LIMIT = 18;
const isPaper = doc => doc?.type === 'paper';
const makeId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n => n.toString(16).padStart(2, '0')).join('');

function makeDoc(type, title = '제목 없음') {
  const base = { id: makeId(), type, title };
  if (type === 'apparel') return { ...base, apparel: defaultApparel(), apparelVersions: [] };
  if (type === 'paper') return { ...base, blocks: [] };
  if (type === 'crochet') return { ...base, marks: [], rings: 0 };
  return { ...base, width: 21, height: 21, cells: {}, palette: structuredClone(PALETTE), mirror: false };
}

function makeSample() {
  const color = makeDoc('color', '겨울 정원의 꽃');
  const mapping = { p: 'pine', s: 'sage', c: 'clay', o: 'oat' };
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

function crochetGeometry(doc) {
  const width = doc.width ?? 18;
  const height = doc.height ?? 18;
  return { width, height, cx: width / 2, cy: doc.roundCenterY ?? height / 2 };
}

function addCrochetRound(doc, symbols, radius, round = doc.rings + 1) {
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

function addRing(doc, symbol, count, radius) {
  addCrochetRound(doc, Array(count).fill(symbol), radius);
}

function resizeGrid(doc, width, height) {
  function resized(source, span) {
    const cells = {};
    for (const [index, value] of Object.entries(source)) {
      const x = Number(index) % doc.width;
      const y = doc.height - 1 - Math.floor(Number(index) / doc.width);
      if (x + span(value) <= width && y < height) cells[(height - 1 - y) * width + x] = value;
    }
    return cells;
  }
  const cells = resized(doc.cells, doc.type === 'knit' ? knitSpan : () => 1);
  if (doc.knitColors) doc.knitColors = resized(doc.knitColors, () => 1);
  Object.assign(doc, { width, height, cells });
}

export { TYPES, INK, KNIT, CROCHET, PAPER_TEXT_LIMIT, PAPER_BLOCK_LIMIT, COLOR_LIMIT, isPaper, makeId, makeDoc, makeSample, crochetGeometry, addCrochetRound, addRing, knitSpan, resizeGrid };
