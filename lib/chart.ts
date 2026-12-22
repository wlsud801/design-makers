import { INK, KNIT, CROCHET, crochetGeometry, knitSpan } from './patterns.ts';
import { cellAspectRatio } from './color-gauge.ts';
import { colorFrame } from './color-edit.ts';
import { crochetJoins, crochetRows } from './crochet-edit.ts';
import type { CrochetRow } from './crochet-edit.ts';
import type { Box, ChartDoc, ColorGrid, CrochetDoc, CrochetMark, CrochetMotif, CustomSymbol } from './types.ts';

export type ChartSource = ChartDoc | ColorGrid;
export interface ChartHover {
  x: number;
  y: number;
  symbol?: string | null;
  custom?: CustomSymbol;
  motif?: CrochetMotif | null;
  span?: number;
  invalid?: boolean | null;
}
export interface ChartFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  stepX: number;
  stepY: number;
  margin: number;
  gutter: number;
}
export interface DrawOptions {
  axes?: boolean;
  hover?: ChartHover | null;
  mini?: boolean;
  guides?: boolean;
  selection?: number[];
  warningRows?: number[];
}
export interface LegendItem { name: string; hex?: string; symbol?: string; custom?: CustomSymbol }
type PreviewMark = Pick<CrochetMark, 'x' | 'y' | 'custom'> & { symbol?: string | null; angle?: number };

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

function symbolInk(ctx: CanvasRenderingContext2D, symbol: string | null | undefined, x: number, y: number, size: number, angle = 0, custom?: Pick<CustomSymbol, 'paths'>, { ink = INK, span = 1 }: { ink?: string; span?: number } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 0.075;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (...points: number[]) => {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const oval = (w: number, h: number, fill = false) => {
    ctx.beginPath();
    ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    if (fill) ctx.fill(); else ctx.stroke();
  };
  if (custom) {
    for (const { kind, points } of custom.paths) {
      const [start, end = start] = points;
      if (kind === 'circle') {
        ctx.beginPath();
        ctx.arc(start.x, start.y, Math.hypot(end.x - start.x, end.y - start.y), 0, Math.PI * 2);
        ctx.stroke();
      } else if (points.length === 1) {
        ctx.beginPath();
        ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else line(...points.flatMap(point => [point.x, point.y]));
    }
    ctx.restore();
    return;
  }
  switch (symbol) {
    case 'knit': line(-0.21, -0.25, 0, 0.23, 0.21, -0.25); break;
    case 'purl': line(-0.18, 0.09, 0.18, 0.09); break;
    case 'yarn': oval(0.16, 0.16); break;
    case 'yo2': oval(0.13, 0.13); oval(0.3, 0.3); break;
    case 'yo3': oval(0.12, 0.12); oval(0.25, 0.25); oval(0.38, 0.38); break;
    case 'knitSlip': case 'slipWyif': case 'slipWyib': line(-0.2, 0.18, 0.2, -0.18); break;
    case 'castOn': case 'bindOff': line(-0.27, 0.17, 0, -0.19, 0.27, 0.17); line(-0.24, 0.24, 0.24, 0.24); break;
    case 'buttonhole': oval(0.22, 0.3); line(-0.3, 0.3, -0.3, -0.3); line(0.3, 0.3, 0.3, -0.3); break;
    case 'held': line(-0.26, -0.27, -0.26, 0.27, 0.26, 0.27, 0.26, -0.27); line(-0.15, -0.05, 0.15, -0.05); break;
    case 'twist': line(-0.26, -0.24, 0.26, 0.24); line(-0.26, 0.24, 0.26, -0.24); oval(0.11, 0.11); break;
    case 'm1l': case 'm1r': case 'pm1l': case 'pm1r':
      line(-0.23, 0.24, 0.23, -0.24); line(-0.13, -0.17, 0.14, -0.17); break;
    case 'kfb': case 'pfb': line(-0.2, 0.23, 0, -0.23, 0.2, 0.23); line(-0.2, -0.23, 0, 0.23, 0.2, -0.23); break;
    case 'kyok': case 'pyop': line(-0.3, 0.23, 0, -0.24, 0.3, 0.23); line(-0.15, 0.23, 0, -0.12, 0.15, 0.23); break;
    case 'k2tog': case 'k3tog': case 'p2tog': case 'p3tog': case 'ssp': case 'centerDec': case 'rabbitEar':
      line(-0.27, 0.22, 0, -0.22, 0.27, 0.22); break;
    case 'ssk': line(-0.23, -0.22, 0.25, 0.22); break;
    case 'cable': line(-0.24, 0.23, 0.24, -0.23); line(-0.24, -0.23, 0.24, 0.23); break;
    case 'cable2': case 'cable3': case 'cable4': case 'cable6': case 'cable8': case 'cablePurl': {
      const edge = Math.min(0.46, span * 0.115);
      line(-edge, 0.23, -edge * 0.67, 0.23, edge * 0.67, -0.23, edge, -0.23);
      line(-edge, -0.23, -edge * 0.67, -0.23, edge * 0.67, 0.23, edge, 0.23);
      break;
    }
    case 'noStitch': ctx.fillRect(-0.23, -0.17, 0.46, 0.34); break;
    case 'chain': case 'standingChain': oval(0.28, 0.13); if (symbol === 'standingChain') line(-0.27, -0.25, 0.27, -0.25); break;
    case 'magic': oval(0.3, 0.3); oval(0.08, 0.08, true); break;
    case 'foundationSc': case 'foundationHdc':
      oval(0.22, 0.13); line(0, -0.26, 0, 0.27); if (symbol === 'foundationHdc') line(-0.2, -0.2, 0.2, -0.2); break;
    case 'slip': oval(0.11, 0.11, true); break;
    case 'sc': line(-0.21, -0.22, 0.21, 0.22); line(-0.21, 0.22, 0.21, -0.22); break;
    case 'hdc': case 'dc': case 'tr': case 'dtr': case 'quadTr':
      line(0, -0.3, 0, 0.32);
      line(-0.2, -0.3, 0.2, -0.3);
      if (['dc', 'tr', 'dtr', 'quadTr'].includes(symbol)) line(-0.11, 0, 0.12, -0.12);
      if (['tr', 'dtr', 'quadTr'].includes(symbol)) line(-0.11, 0.15, 0.12, 0.03);
      if (['dtr', 'quadTr'].includes(symbol)) line(-0.11, 0.28, 0.12, 0.16);
      if (symbol === 'quadTr') line(-0.11, -0.13, 0.12, -0.25);
      break;
    case 'inc': case 'inc3': case 'inc4': case 'dec': case 'dec3': case 'dec4':
    case 'sc2tog': case 'hdc2tog': case 'dc2tog': case 'tr2tog':
      if (symbol.startsWith('inc')) line(-0.3, -0.24, 0, 0.26, 0.3, -0.24);
      else line(-0.3, 0.24, 0, -0.24, 0.3, 0.24);
      if (['inc3', 'dec3', 'sc2tog', 'hdc2tog', 'dc2tog', 'tr2tog'].includes(symbol)) line(-0.2, 0.23, 0, -0.16, 0.2, 0.23);
      if (['inc4', 'dec4'].includes(symbol)) { line(-0.2, 0.23, 0, -0.16, 0.2, 0.23); line(-0.1, 0.12, 0, -0.05, 0.1, 0.12); }
      break;
    case 'puff': case 'bobble': case 'popcorn': case 'bead': case 'bullion':
      oval(symbol === 'bead' ? 0.18 : 0.27, symbol === 'bead' ? 0.18 : 0.3, symbol === 'bead');
      if (symbol === 'popcorn' || symbol === 'bobble') { line(-0.25, 0.28, 0, 0.05, 0.25, 0.28); line(-0.23, -0.25, 0, -0.05, 0.23, -0.25); }
      break;
    case 'fpsc': case 'bpsc': case 'fphdc': case 'bphdc': case 'fpdc': case 'bpdc': case 'fptr': case 'bptr':
      line(0, -0.3, 0, 0.3); line(-0.25, -0.2, 0.25, -0.2);
      if (symbol.startsWith('fp')) line(-0.28, 0.18, -0.12, 0.3, 0.12, 0.3, 0.28, 0.18);
      else line(-0.28, 0.3, -0.12, 0.18, 0.12, 0.18, 0.28, 0.3);
      if (symbol.endsWith('dc') || symbol.endsWith('tr')) line(-0.13, 0, 0.13, -0.12);
      break;
    case 'flo': case 'blo': case 'thirdLoop': case 'rib': case 'twistedSc': case 'waistcoat':
      line(0, -0.24, 0, 0.24); line(-0.23, -0.12, 0.23, -0.12);
      line(symbol === 'blo' ? -0.24 : -0.15, 0.18, symbol === 'blo' ? 0.24 : 0.15, 0.18);
      if (symbol === 'twistedSc') line(-0.2, 0.25, 0.2, -0.25);
      if (symbol === 'waistcoat') oval(0.12, 0.2);
      break;
    case 'picot': case 'crab': case 'extendedSc': case 'spike': case 'surfaceSlip': case 'shell': case 'vStitch': case 'crossedDc':
      if (symbol === 'picot') { line(-0.24, 0.22, 0, -0.06, 0.24, 0.22); oval(0.1, 0.1); }
      else if (symbol === 'shell') { line(-0.28, 0.25, -0.18, -0.15, -0.08, 0.25); line(-0.08, 0.25, 0, -0.22, 0.08, 0.25); line(0.08, 0.25, 0.18, -0.15, 0.28, 0.25); }
      else if (symbol === 'vStitch' || symbol === 'crossedDc') { line(-0.27, -0.24, 0, 0.25, 0.27, -0.24); if (symbol === 'crossedDc') line(-0.27, 0.24, 0.27, -0.24); }
      else { line(-0.22, -0.22, 0, 0.25, 0.22, -0.22); if (symbol === 'spike' || symbol === 'extendedSc') line(0, -0.34, 0, 0.3); if (symbol === 'surfaceSlip') oval(0.12, 0.12, true); }
      break;
  }
  ctx.restore();
}

function makeCanvas(width: number, height: number, density = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

function chartMetrics(doc: ChartSource, box: Box, axes: boolean): ChartFrame {
  const free = doc.type === 'crochet';
  const { width, height } = free ? crochetGeometry(doc) : doc;
  const margin = axes && !free ? Math.min(26, box.width / 9, box.height / 9) : 0;
  const gutter = axes && free && doc.crochetNumbers?.visible
    ? Math.min(box.width / 4, 29 + (doc.crochetNumbers.offset ?? 4)) : 0;
  const aspect = cellAspectRatio(doc);
  const stepY = Math.min((box.width - margin - gutter) / (width * aspect), (box.height - margin) / height);
  const stepX = stepY * aspect;
  return {
    x: box.x + (box.width - width * stepX - margin - gutter) / 2,
    y: box.y + (box.height - height * stepY - margin) / 2,
    width, height, stepX, stepY, margin, gutter,
  };
}

function drawChart(ctx: CanvasRenderingContext2D, doc: ChartSource, box: Box, { axes = true, hover = null, mini = false, guides = true, selection = [], warningRows = [] }: DrawOptions = {}): ChartFrame {
  const frame = chartMetrics(doc, box, axes && !mini);
  const { x, y, width, height, stepX, stepY, margin, gutter } = frame;
  const step = Math.min(stepX, stepY);
  const wide = width * stepX;
  const high = height * stepY;
  const free = doc.type === 'crochet';
  ctx.save();
  ctx.fillStyle = '#fffef9';
  ctx.fillRect(x, y, wide, high);
  if (free) {
    ctx.beginPath();
    ctx.rect(x, y, wide, high);
    ctx.clip();
    if (guides && !mini) {
      ctx.fillStyle = '#dfe5de';
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          ctx.beginPath();
          ctx.arc(x + (col + 0.5) * step, y + (row + 0.5) * step, Math.min(1.1, step * 0.044), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const layers = gutter || doc.crochetLayers ? crochetRows(doc) : [];
    const hidden = new Set(layers.filter(row => doc.crochetLayers?.[row.id]?.hidden)
      .flatMap(row => row.entries.map(({ index }) => index)));
    const selected = new Set(selection);
    const visible: CrochetMark[] = [];
    for (const [index, mark] of doc.marks.entries()) {
      if (hidden.has(index)) continue;
      visible.push(mark);
      const { x: sx, y: sy, symbol, angle, custom } = mark;
      if (selected.has(index)) {
        ctx.fillStyle = '#c7e4d7';
        ctx.beginPath();
        ctx.arc(x + sx * step, y + sy * step, step * 0.43, 0, Math.PI * 2);
        ctx.fill();
      }
      symbolInk(ctx, symbol, x + sx * step, y + sy * step, step * 0.92, angle, custom);
    }
    drawCrochetJoins(ctx, visible, doc, x, y, step);
    if (hover) {
      ctx.globalAlpha = 0.43;
      const preview: PreviewMark[] = hover.motif?.marks || [{ x: 0, y: 0, symbol: hover.symbol, custom: hover.custom }];
      for (const mark of preview) {
        symbolInk(ctx, mark.symbol, x + (hover.x + mark.x) * step, y + (hover.y + mark.y) * step, step * 0.92, mark.angle, mark.custom);
      }
    }
    ctx.restore();
    if (gutter) drawCrochetNumbers(ctx, doc, layers, frame);
    return frame;
  }
  const colors = new Map(doc.palette.map(color => [color.id, color.hex]));
  const paint = doc.type === 'color' ? doc.cells : doc.knitColors;
  for (const [index, value] of Object.entries(paint || {})) {
    const cx = Number(index) % width;
    const cy = Math.floor(Number(index) / width);
    if (cy >= height || !colors.has(value)) continue;
    ctx.fillStyle = colors.get(value)!;
    ctx.fillRect(x + cx * stepX, y + cy * stepY,
      stepX + Math.min(0.05, stepX / 20), stepY + Math.min(0.05, stepY / 20));
  }
  if (doc.type === 'knit') {
    const selectedCells = new Set(selection);
    for (const key of selectedCells) {
      const cx = key % width;
      const cy = Math.floor(key / width);
      if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
      ctx.fillStyle = '#c7e4d7a8';
      ctx.fillRect(x + cx * stepX, y + cy * stepY, stepX, stepY);
    }
    for (const [index, symbol] of Object.entries(doc.cells)) {
      const cx = Number(index) % width;
      const cy = Math.floor(Number(index) / width);
      const span = knitSpan(symbol);
      if (cy >= height || cx + span > width) continue;
      const shade = colors.get(paint?.[Number(index) + Math.floor(span / 2)] as string);
      const ink = shade && darkShade(shade) ? '#fffef9' : INK;
      ctx.save();
      if (paint && span > 1) {
        ctx.shadowColor = ink === INK ? '#fffef9' : INK;
        ctx.shadowBlur = 2;
      }
      symbolInk(ctx, symbol, x + (cx + span / 2) * stepX, y + (cy + 0.5) * stepY, step, 0, undefined, { ink, span });
      ctx.restore();
    }
  }
  if (!mini || doc.type !== 'color') {
    ctx.beginPath();
    ctx.strokeStyle = doc.type === 'color' ? '#4253472d' : '#71807144';
    ctx.lineWidth = mini ? 0.35 : Math.min(0.8, step * 0.055);
    for (let col = 0; col <= width; col++) {
      ctx.moveTo(x + col * stepX, y);
      ctx.lineTo(x + col * stepX, y + high);
    }
    for (let row = 0; row <= height; row++) {
      ctx.moveTo(x, y + row * stepY);
      ctx.lineTo(x + wide, y + row * stepY);
    }
    ctx.stroke();
  }
  if (doc.type === 'color' && doc.colorBorder && guides && !mini) {
    const motif = colorFrame(doc);
    const { left, right, top, bottom } = motif.border;
    const leftEdge = x + left * stepX;
    const topEdge = y + top * stepY;
    const rightEdge = leftEdge + motif.width * stepX;
    const bottomEdge = topEdge + motif.height * stepY;
    ctx.save();
    ctx.strokeStyle = '#315f4e';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    if (left) { ctx.moveTo(leftEdge, topEdge); ctx.lineTo(leftEdge, bottomEdge); }
    if (right) { ctx.moveTo(rightEdge, topEdge); ctx.lineTo(rightEdge, bottomEdge); }
    if (top) { ctx.moveTo(leftEdge, topEdge); ctx.lineTo(rightEdge, topEdge); }
    if (bottom) { ctx.moveTo(leftEdge, bottomEdge); ctx.lineTo(rightEdge, bottomEdge); }
    ctx.stroke();
    ctx.restore();
  }
  if (axes && margin > 10) {
    ctx.fillStyle = '#636f63';
    ctx.font = '500 ' + Math.min(10.5, Math.max(7, step * 0.54)) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelInterval = (spacing: number) => spacing < 9 ? 5 : spacing < 14 ? 2 : 1;
    const rowInterval = labelInterval(stepY);
    const columnInterval = labelInterval(stepX);
    const warnings = new Set(warningRows);
    for (let i = 1; i <= height; i++) {
      const warning = warnings.has(i);
      if (i === 1 || i === height || i % rowInterval === 0 || warning) {
        ctx.fillStyle = warning ? '#9b4928' : '#636f63';
        ctx.fillText(warning ? i + '!' : String(i), x + wide + margin / 2, y + (height - i + 0.5) * stepY);
      }
    }
    ctx.fillStyle = '#636f63';
    for (let i = 1; i <= width; i++) {
      if (i === 1 || i === width || i % columnInterval === 0) ctx.fillText(String(i), x + (width - i + 0.5) * stepX, y + high + margin / 2);
    }
  }
  if (hover) {
    const inset = Math.min(1, step / 4);
    ctx.strokeStyle = hover.invalid ? '#9b4928' : '#1e755b';
    ctx.lineWidth = inset * 2;
    ctx.strokeRect(x + hover.x * stepX + inset, y + hover.y * stepY + inset,
      (hover.span ?? 1) * stepX - inset * 2, stepY - inset * 2);
  }
  ctx.restore();
  return frame;
}

function darkShade(value: string) {
  const rgb = Number.parseInt(value.slice(1), 16);
  return (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114 < 138;
}

function drawCrochetJoins(ctx: CanvasRenderingContext2D, marks: CrochetMark[], doc: CrochetDoc, x: number, y: number, step: number) {
  const { cx, cy } = crochetGeometry(doc);
  ctx.strokeStyle = '#3f7663';
  ctx.lineWidth = Math.max(0.65, step * 0.07);
  for (const members of crochetJoins(marks).values()) {
    const averageX = members.reduce((sum, mark) => sum + mark.x, 0) / members.length;
    const averageY = members.reduce((sum, mark) => sum + mark.y, 0) / members.length;
    const radial = members[0].round !== undefined && members.every(mark => mark.round === members[0].round);
    const length = radial ? Math.hypot(averageX - cx, averageY - cy) : 0;
    const dx = length > 0.01 ? (averageX - cx) / length : 0;
    const dy = length > 0.01 ? (averageY - cy) / length : -1;
    const direction = members[0].joinType === 'dec' ? 1 : -1;
    const tipX = x + (averageX + dx * direction * 0.75) * step;
    const tipY = y + (averageY + dy * direction * 0.75) * step;
    ctx.beginPath();
    for (const mark of members) {
      ctx.moveTo(x + (mark.x + dx * direction * 0.31) * step, y + (mark.y + dy * direction * 0.31) * step);
      ctx.lineTo(tipX, tipY);
    }
    ctx.stroke();
  }
}

function drawCrochetNumbers(ctx: CanvasRenderingContext2D, doc: CrochetDoc, layers: CrochetRow[], { x, y, width, height, stepX, stepY, gutter }: ChartFrame) {
  const { interval = 1, offset = 4 } = doc.crochetNumbers!;
  const labelSize = Math.min(11, Math.max(7, stepY * 0.44));
  const edge = x + width * stepX;
  ctx.save();
  ctx.fillStyle = '#506659';
  ctx.font = '600 ' + labelSize + 'px ' + FONT;
  ctx.textBaseline = 'middle';
  const rows = layers.filter(row => !doc.crochetLayers?.[row.id]?.hidden && (row.number === 1 || row.number % interval === 0))
    .sort((a, b) => a.anchorY - b.anchorY);
  let last = y - labelSize;
  for (const row of rows) {
    const labelY = Math.max(y + labelSize / 2, y + row.anchorY * stepY, last + labelSize + 1);
    if (labelY > y + height * stepY) break;
    ctx.fillText(String(row.number), edge + Math.min(offset, gutter / 2) + 1, labelY, gutter - Math.min(offset, gutter / 2) - 2);
    last = labelY;
  }
  ctx.restore();
}

function activeLegend(doc: ChartSource): LegendItem[] {
  if (doc.type === 'color') return doc.palette.filter(({ id }) => Object.values(doc.cells).includes(id))
    .map(({ hex, name }) => ({ hex, name }));
  if (doc.type === 'crochet') {
    const marks = crochetRows(doc).filter(row => !doc.crochetLayers?.[row.id]?.hidden)
      .flatMap(row => row.entries.map(({ mark }) => mark));
    const values = new Set(marks.map(mark => mark.symbol));
    for (const members of crochetJoins(marks).values()) values.add(members[0].joinType as string);
    const custom = new Map<string, LegendItem>(marks.filter(mark => mark.custom).map(mark => [mark.symbol, { symbol: mark.symbol, name: mark.custom!.name, custom: mark.custom }]));
    return [...Object.entries(CROCHET).filter(([id]) => values.has(id)).map(([symbol, name]) => ({ symbol, name })), ...custom.values()];
  }
  const values = new Set(Object.values(doc.cells));
  const usedColors = new Set(Object.values(doc.knitColors || {}));
  return [
    ...Object.entries(KNIT).filter(([id]) => values.has(id)).map(([symbol, name]) => ({ symbol, name })),
    ...doc.palette.filter(({ id }) => usedColors.has(id)).map(({ hex, name }) => ({ hex, name })),
  ];
}

export { FONT, makeCanvas, drawChart, symbolInk, activeLegend };
