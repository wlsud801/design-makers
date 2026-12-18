export const COLOR_GRID_MIN = 2;
export const COLOR_GRID_MAX = 80;

export const COLOR_TECHNIQUES = {
  knit: { name: '대바늘 배색', reading: 'round', note: '한 칸은 대바늘 한 코입니다.' },
  tapestry: { name: '태피스트리 코바늘', reading: 'flat', note: '한 칸은 코바늘 한 코입니다. 차트 순서대로 실 색을 바꿉니다.' },
  filet: { name: '모눈뜨기', reading: 'flat', note: '채색한 칸은 채운 모눈, 채색하지 않은 칸은 빈 모눈입니다.' },
};

const NO_BORDER = { left: 0, right: 0, top: 0, bottom: 0 };

export function colorTechnique(doc) {
  return Object.hasOwn(COLOR_TECHNIQUES, doc.colorTechnique) ? doc.colorTechnique : 'knit';
}

export function colorReading(doc) {
  if (doc.colorReading === 'flat' || doc.colorReading === 'round') return doc.colorReading;
  return COLOR_TECHNIQUES[colorTechnique(doc)].reading;
}

export function colorFrame(doc) {
  const border = doc.colorBorder ?? NO_BORDER;
  return {
    width: doc.width - border.left - border.right,
    height: doc.height - border.top - border.bottom,
    border,
  };
}

export function validColorFrame({ width, height, border }) {
  return Number.isInteger(width) && Number.isInteger(height) && width >= COLOR_GRID_MIN && height >= COLOR_GRID_MIN
    && Object.keys(NO_BORDER).every(key => Number.isInteger(border[key]) && border[key] >= 0)
    && width + border.left + border.right <= COLOR_GRID_MAX && height + border.top + border.bottom <= COLOR_GRID_MAX;
}

function reframeAxis(value, oldStart, oldSize, newStart, newSize, newEnd) {
  const relative = value - oldStart;
  // Keep the start of the motif fixed and preserve the far border relative to the new edge.
  if (relative >= oldSize) {
    const offset = relative - oldSize;
    return offset < newEnd ? newStart + newSize + offset : -1;
  }
  if (relative >= newSize) return -1;
  return newStart + relative;
}

export function reframeColorGrid(doc, next) {
  if (!validColorFrame(next)) return false;
  const before = colorFrame(doc);
  const { width, height, border } = next;
  if (before.width === width && before.height === height &&
    Object.keys(NO_BORDER).every(key => before.border[key] === border[key])) return false;
  const columns = width + border.left + border.right;
  const rows = height + border.top + border.bottom;
  const cells = {};
  for (const [index, value] of Object.entries(doc.cells)) {
    const x = Number(index) % doc.width;
    const y = doc.height - 1 - Math.floor(Number(index) / doc.width);
    const column = reframeAxis(x, before.border.left, before.width, border.left, width, border.right);
    const row = reframeAxis(y, before.border.bottom, before.height, border.bottom, height, border.top);
    if (column >= 0 && row >= 0) cells[(rows - 1 - row) * columns + column] = value;
  }
  Object.assign(doc, { width: columns, height: rows, cells });
  if (Object.keys(NO_BORDER).some(key => border[key] > 0)) doc.colorBorder = { ...border };
  else delete doc.colorBorder;
  return true;
}

export function colorCoverage(doc) {
  const counts = new Map(doc.palette.map(color => [color.id, 0]));
  const total = doc.width * doc.height;
  let colored = 0;
  for (const [key, color] of Object.entries(doc.cells)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= total || !counts.has(color)) continue;
    counts.set(color, counts.get(color) + 1);
    colored++;
  }
  return { counts, total, blank: total - colored };
}

export const colorGaugeField = doc => colorTechnique(doc) === 'filet' ? 'filetGauge' : 'gauge';
