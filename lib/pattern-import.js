import { CROCHET, KNIT, TYPES, addCrochetRound, knitSpan, makeDoc } from './patterns.js';
import { knitRowWidth, knitWrongSide } from './knit-edit.js';

const MAX_ROWS = 80;
const MAX_SYMBOLS = 80;
export const PATTERN_IMPORT_LIMIT = 30000;

function vocabulary(names, aliases) {
  return [...Object.entries(names).map(([symbol, name]) => [name, symbol]), ...Object.entries(aliases)]
    .sort(([a], [b]) => b.length - a.length);
}

const VOCABULARY = {
  knit: vocabulary(KNIT, {
    k: 'knit', knit: 'knit', p: 'purl', purl: 'purl', yo: 'yarn', k2tog: 'k2tog', ssk: 'ssk',
    '안뜨기로 2코 모아뜨기': 'p2tog', p2tog: 'p2tog',
    '왼코 안뜨기 모아뜨기(ssp)': 'ssp', '왼코 안뜨기 모아뜨기': 'ssp', ssp: 'ssp',
    '교차뜨기(기법 확인)': 'cable', 미지정: null, 빈칸: null,
  }),
  crochet: vocabulary(CROCHET, {
    사슬: 'chain',
    ch: 'chain', 'sl st': 'slip', slst: 'slip', sc: 'sc', hdc: 'hdc', dc: 'dc', tr: 'tr', inc: 'inc', dec: 'dec',
  }),
};

const KOREAN_ROW = /^(?:(평면|원형)\s*)?(\d+)(?:(?:\s*단)?\s*[-–~]\s*(\d+))?\s*단(?:\s*\((겉면|안면)\))?(?:\s*\((계속)\))?(?:\s*:\s*|\s+|$)(.*)$/u;
const ENGLISH_ROW = /^(row|rnd|round)\.?\s*(\d+)(?:\s*[-–~]\s*(\d+))?(?:\s*\((rs|ws)\))?(?:\s*:\s*|\s+|$)(.*)$/i;
const NOTE = /^(?:왕복뜨기 · 겉면은|원형뜨기 · 모든 단을|직접 놓은 기호는 높이|원형 단은 생성 순서대로|기둥코와 기호를 연결할 위치는)/u;
const SEPARATORS = /^[\s,;·]+/u;
const COUNT = /^(\d+)(?:\s*(?:코|칸|회|번))?/u;
const REPEAT = /^(?:[x×]\s*)?(\d+)(?:\s*(?:회|번))?(?:\s*반복)?/iu;

export function parseSymbols(text, type) {
  let at = 0;
  const input = text.toLowerCase().replace(/[.。]\s*$/u, '');
  const skip = () => { at += input.slice(at).match(SEPARATORS)?.[0].length || 0; };
  const skipSpace = () => { at += input.slice(at).match(/^\s+/u)?.[0].length || 0; };
  const readCount = pattern => {
    const found = input.slice(at).match(pattern);
    if (!found) return null;
    at += found[0].length;
    const amount = Number(found[1]);
    if (amount < 1 || amount > MAX_SYMBOLS) throw new Error('횟수나 코 수는 1~80 사이로 입력하세요.');
    return amount;
  };

  function sequence(closing, depth) {
    if (depth > 5) throw new Error('반복을 5단계 이하로 줄여 주세요.');
    const symbols = [];
    while (at < input.length) {
      skip();
      if (at === input.length || input[at] === closing) break;
      const opener = input[at];
      const paired = opener === '[' ? ']' : opener === '(' ? ')' : opener === '*' ? '*' : '';
      let unit;
      let amount;
      if (paired) {
        at++;
        unit = sequence(paired, depth + 1);
        if (input[at] !== paired) throw new Error('반복 묶음의 닫는 기호를 확인하세요.');
        if (!unit.length) throw new Error('반복 묶음에 뜨개 기호를 넣어 주세요.');
        at++;
        skipSpace();
        amount = readCount(REPEAT);
        if (amount === null) throw new Error('반복 묶음 뒤에 횟수를 적어 주세요. 예: [겉뜨기, 안뜨기] 4회');
      } else {
        const matchSymbol = () => VOCABULARY[type].find(([name]) => {
          const remainder = input.slice(at);
          return remainder.startsWith(name) && !/^\p{L}/u.test(remainder.slice(name.length));
        });
        const named = matchSymbol();
        const leading = named ? null : readCount(COUNT);
        skipSpace();
        const entry = named || matchSymbol();
        if (!entry) {
          const unknown = input.slice(at).split(/[\s,;·]+/u)[0].slice(0, 24);
          throw new Error(unknown ? '‘' + unknown + '’ 기호를 해석할 수 없습니다.' : '코 수 뒤에 뜨개 기호가 필요합니다.');
        }
        at += entry[0].length;
        skipSpace();
        unit = [entry[1]];
        amount = leading ?? readCount(COUNT) ?? 1;
      }
      if (symbols.length + unit.length * amount > MAX_SYMBOLS) throw new Error('한 단은 최대 80개 기호까지 변환할 수 있습니다.');
      for (let index = 0; index < amount; index++) symbols.push(...unit);
    }
    return symbols;
  }

  const symbols = sequence('', 0);
  if (!symbols.length) throw new Error('단 번호 뒤에 뜨개 지시를 적어 주세요.');
  return symbols;
}

function rowHeader(text) {
  const korean = text.match(KOREAN_ROW);
  if (korean) return {
    mode: korean[1] === '원형' ? 'round' : korean[1] === '평면' ? 'flat' : null,
    first: Number(korean[2]), last: Number(korean[3] ?? korean[2]),
    side: korean[4] || null, continued: Boolean(korean[5]), text: korean[6],
  };
  const english = text.match(ENGLISH_ROW);
  if (!english) return null;
  return {
    mode: english[1].toLowerCase() === 'row' ? 'flat' : 'round',
    first: Number(english[2]), last: Number(english[3] ?? english[2]),
    side: english[4] ? (english[4].toLowerCase() === 'rs' ? '겉면' : '안면') : null, text: english[5],
  };
}

function knitRowCells(symbols, width, number, mode) {
  const inverse = { knit: 'purl', purl: 'knit', p2tog: 'k2tog', ssp: 'ssk' };
  const wrongSide = knitWrongSide(mode, number);
  const required = knitRowWidth(symbols);
  if (required > width) throw new Error('이 단에는 ' + required + '칸이 필요합니다. 격자 너비 ' + width + '칸에 맞게 지시를 조정하세요.');
  let offset = 0;
  const cells = {};
  for (const stitch of symbols) {
    const symbol = wrongSide ? inverse[stitch] ?? stitch : stitch;
    const span = knitSpan(symbol);
    if (symbol) {
      if (!Object.hasOwn(KNIT, symbol) || (wrongSide && ['k2tog', 'ssk'].includes(stitch))) {
        throw new Error('이 단의 모아뜨기를 현재 차트 기호로 표현할 수 없습니다. 안면 기호와 읽는 방식을 확인하세요.');
      }
      const x = wrongSide ? offset : width - offset - span;
      cells[x] = symbol;
    }
    offset += span;
  }
  return cells;
}

export function applyKnitRow(doc, number, text) {
  if (!Number.isInteger(number) || number < 1 || number > doc.height) return { error: '편집할 단 번호를 확인하세요.' };
  try {
    const symbols = parseSymbols(text.normalize('NFKC').replace(/[ \t]+/g, ' ').trim(), 'knit');
    const row = knitRowCells(symbols, doc.width, number, doc.knitReading);
    const start = (doc.height - number) * doc.width;
    const cells = { ...doc.cells };
    for (let index = start; index < start + doc.width; index++) delete cells[index];
    for (const [x, stitch] of Object.entries(row)) cells[start + Number(x)] = stitch;
    return { cells };
  } catch (error) {
    return { error: error.message };
  }
}

function placeKnit(rows, doc, mode) {
  const width = Math.max(2, ...rows.map(row => knitRowWidth(row.symbols)));
  const height = Math.max(2, ...rows.map(row => row.number));
  const errors = [];
  const cells = {};
  for (const row of rows) {
    const wrongSide = knitWrongSide(mode, row.number);
    if (row.side && row.side !== (wrongSide ? '안면' : '겉면')) {
      errors.push({ line: row.line, message: row.number + '단의 겉면·안면 표시가 선택한 읽는 방식과 맞지 않습니다.' });
      continue;
    }
    try {
      const placed = knitRowCells(row.symbols, Math.min(width, MAX_SYMBOLS), row.number, mode);
      for (const [x, symbol] of Object.entries(placed)) cells[(height - row.number) * width + Number(x)] = symbol;
    } catch (error) {
      errors.push({ line: row.line, message: error.message });
    }
  }
  if (errors.length) return errors;
  Object.assign(doc, { width, height, cells, knitReading: mode });
  return [];
}

function placeCrochet(rows, doc) {
  const flat = rows.filter(row => row.mode === 'flat');
  const round = rows.filter(row => row.mode === 'round');
  let radius = 0;
  const radii = round.map(row => {
    radius = Math.max(radius + 1.15, row.symbols.length / (2 * Math.PI));
    return radius;
  });
  const roundSpace = round.length ? Math.ceil(radius * 2 + 3) : 0;
  const flatSpan = flat.length ? flat.at(-1).number - flat[0].number : 0;
  const flatSpace = flat.length ? flatSpan + 3 : 0;
  doc.width = Math.max(18, roundSpace, ...flat.map(row => row.symbols.length + 3));
  doc.height = Math.max(18, roundSpace + flatSpace);
  if (round.length && flat.length) doc.roundCenterY = (doc.height - flatSpace) / 2;
  for (const [index, row] of round.entries()) addCrochetRound(doc, row.symbols, radii[index], row.number);
  if (flat.length) {
    doc.flatRowNumbers = {};
    for (const row of flat) {
      const y = doc.height - 1.75 - (row.number - flat[0].number);
      const left = Math.floor((doc.width - row.symbols.length) / 2) + 0.25;
      doc.flatRowNumbers[Math.floor(y * 2)] = row.number;
      for (const [index, symbol] of row.symbols.entries()) {
        const x = left + (row.number % 2 === 0 ? index : row.symbols.length - 1 - index);
        doc.marks.push({ x, y, symbol, angle: 0 });
      }
    }
  }
}

export function importWrittenPattern(text, { type, mode = 'auto' }) {
  if (!Object.hasOwn(VOCABULARY, type)) throw new TypeError('Unsupported chart type');
  if (text.length > PATTERN_IMPORT_LIMIT) return { errors: [{ message: '한 번에 30,000자까지 가져올 수 있습니다.' }] };
  let title;
  let hint;
  const lines = [];
  for (const [index, input] of text.split(/\r?\n/).entries()) {
    const value = input.normalize('NFKC').replace(/[ \t]+/g, ' ').trim();
    if (!value || value.startsWith('#')) continue;
    if (value.endsWith(' · 단별 뜨는 법') && !lines.length) {
      title = value.slice(0, -' · 단별 뜨는 법'.length);
      continue;
    }
    if (NOTE.test(value)) {
      if (value.startsWith('원형뜨기')) hint = 'round';
      if (value.startsWith('왕복뜨기')) hint = 'flat';
      continue;
    }
    lines.push({ line: index + 1, text: value, header: rowHeader(value) });
  }
  if (!lines.length) return { errors: [{ message: '변환할 서술 도안을 입력하세요.' }] };

  const numbered = lines.some(line => line.header);
  const defaultMode = mode !== 'auto' ? mode
    : hint ?? (lines.some(line => line.header?.mode === 'round') && !lines.some(line => line.header?.mode === 'flat') ? 'round' : 'flat');
  const rows = new Map();
  const errors = [];
  for (const [index, { line, text: value, header }] of lines.entries()) {
    if (numbered && !header) {
      errors.push({ line, message: '‘1단: 겉뜨기 2코’처럼 줄 앞에 단 번호를 적어 주세요.' });
      continue;
    }
    const { first, last, side, continued, text: body, mode: statedMode } = header || { first: index + 1, last: index + 1, text: value };
    const rowMode = statedMode || defaultMode;
    if (first < 1 || first > last || last > MAX_ROWS) {
      errors.push({ line, message: '단 번호는 1~80 사이에서 작은 번호부터 적어 주세요.' });
      continue;
    }
    if (rowMode !== defaultMode && (type === 'knit' || mode !== 'auto')) {
      errors.push({ line, message: '줄에 적힌 뜨기 방식이 선택한 읽는 방식과 맞지 않습니다.' });
      continue;
    }
    try {
      const symbols = parseSymbols(body, type);
      for (let number = first; number <= last; number++) {
        const key = rowMode + ':' + number;
        const previous = rows.get(key);
        if (continued) {
          if (!previous || previous.symbols.length + symbols.length > MAX_SYMBOLS) throw new Error('계속되는 단의 앞부분과 단별 기호 수를 확인하세요.');
          previous.symbols.push(...symbols);
        } else {
          if (previous) throw new Error(number + '단이 이미 있습니다. 단 번호나 범위가 겹치는지 확인하세요.');
          rows.set(key, { number, symbols: [...symbols], side, line, mode: rowMode });
        }
      }
    } catch (error) {
      errors.push({ line, message: error.message });
    }
  }
  if (errors.length) return { errors };
  const ordered = [...rows.values()].sort((a, b) => a.number - b.number);
  if (!ordered.some(row => row.symbols.some(Boolean))) return { errors: [{ message: '차트에 넣을 뜨개 기호가 없습니다.' }] };
  const doc = makeDoc(type, (title || '가져온 ' + TYPES[type].document).slice(0, 100));
  if (type === 'crochet') placeCrochet(ordered, doc);
  else {
    const placementErrors = placeKnit(ordered, doc, defaultMode);
    if (placementErrors.length) return { errors: placementErrors };
  }
  return { doc, errors: [] };
}
