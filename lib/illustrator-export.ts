import { drawChart } from './chart.ts';
import type { ChartDoc } from './types.ts';

type Matrix = [number, number, number, number, number, number];
interface DrawState {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  clip: boolean;
}

const PAGE_W = 595;
const PAGE_H = 842;
const n = (value: number) => Number(value.toFixed(4)).toString();
const segments = [
  [[0, 0], [0.55, 0]], [[0.55, 0], [0.55, 0.46]], [[0.55, 0.54], [0.55, 1]],
  [[0.55, 1], [0, 1]], [[0, 1], [0, 0.54]], [[0, 0.46], [0, 0]], [[0, 0.5], [0.55, 0.5]],
];
const digitSegments = ['012345', '12', '01643', '01236', '5612', '05623', '056234', '012', '0123456', '012356'];

function colorCommand(hex: string, fill: boolean) {
  const match = /^#([\da-f]{6})([\da-f]{2})?$/iu.exec(hex);
  const value = Number.parseInt(match?.[1] ?? '000000', 16);
  const alpha = match?.[2] ? Number.parseInt(match[2], 16) / 255 : 1;
  const rgb = [value >> 16, (value >> 8) & 255, value & 255].map(channel => 1 - alpha + alpha * channel / 255);
  const black = 1 - Math.max(...rgb);
  const cmy = black === 1 ? [0, 0, 0] : rgb.map(channel => (1 - channel - black) / (1 - black));
  return [...cmy, black].map(n).join(' ') + (fill ? ' k' : ' K');
}

class IllustratorContext {
  declare commands: string[];
  declare stack: [Matrix, DrawState][];
  declare transform: Matrix;
  declare state: DrawState;
  declare path: string[];
  declare font?: string;
  declare textAlign?: string;

  constructor() {
    this.commands = [];
    this.stack = [];
    this.transform = [1, 0, 0, 1, 0, 0];
    this.state = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', clip: false };
    this.beginPath();
  }
  set fillStyle(value: string) { this.state.fillStyle = value; }
  set strokeStyle(value: string) { this.state.strokeStyle = value; }
  set lineWidth(value: number) { this.state.lineWidth = value; }
  set lineCap(value: CanvasLineCap) { this.state.lineCap = value; }
  set lineJoin(value: CanvasLineJoin) { this.state.lineJoin = value; }
  save() {
    this.stack.push([this.transform, this.state]);
    this.state = { ...this.state, clip: false };
  }
  restore() {
    if (this.state.clip) this.commands.push('Q');
    [this.transform, this.state] = this.stack.pop()!;
  }
  translate(x: number, y: number) {
    const [a, b, c, d, tx, ty] = this.transform;
    this.transform = [a, b, c, d, tx + x * a + y * c, ty + x * b + y * d];
  }
  scale(x: number, y: number) {
    const [a, b, c, d, tx, ty] = this.transform;
    this.transform = [x * a, x * b, y * c, y * d, tx, ty];
  }
  rotate(angle: number) {
    const [a, b, c, d, tx, ty] = this.transform;
    const u = Math.cos(angle), v = Math.sin(angle);
    this.transform = [a * u + c * v, b * u + d * v, c * u - a * v, d * u - b * v, tx, ty];
  }
  point(x: number, y: number) {
    const [a, b, c, d, dx, dy] = this.transform;
    return n(a * x + c * y + dx) + ' ' + n(PAGE_H - (b * x + d * y + dy));
  }
  beginPath() { this.path = []; }
  closePath() { this.path.push('h'); }
  moveTo(x: number, y: number) { this.path.push(this.point(x, y) + ' m'); }
  lineTo(x: number, y: number) { this.path.push(this.point(x, y) + (this.path.length ? ' L' : ' m')); }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
  }
  ellipse(x: number, y: number, rx: number, ry: number) {
    const c = 0.5522847498;
    this.moveTo(x + rx, y);
    const parts = [
      [x + rx, y + c * ry, x + c * rx, y + ry, x, y + ry],
      [x - c * rx, y + ry, x - rx, y + c * ry, x - rx, y],
      [x - rx, y - c * ry, x - c * rx, y - ry, x, y - ry],
      [x + c * rx, y - ry, x + rx, y - c * ry, x + rx, y],
    ];
    for (const [a,b,c,d,ex,ey] of parts) this.path.push([this.point(a,b), this.point(c,d), this.point(ex,ey), 'C'].join(' '));
    this.closePath();
  }
  arc(x: number, y: number, radius: number) { this.ellipse(x, y, radius, radius); }
  clip() {
    this.commands.push('q', ...this.path, 'W', 'n');
    this.state.clip = true;
  }
  fill() { if (this.path.length) this.commands.push(colorCommand(this.state.fillStyle, true), ...this.path, 'F'); }
  stroke() {
    if (!this.path.length) return;
    const scale = Math.hypot(this.transform[0], this.transform[1]);
    this.commands.push(colorCommand(this.state.strokeStyle, false), n(scale * this.state.lineWidth) + ' w',
      ({ butt: 0, round: 1, square: 2 }[this.state.lineCap] ?? 0) + ' J',
      ({ miter: 0, round: 1, bevel: 2 }[this.state.lineJoin] ?? 0) + ' j',
      ...this.path, 'S');
  }
  fillRect(x: number, y: number, w: number, h: number) { this.beginPath(); this.rect(x, y, w, h); this.fill(); }
  fillText(text: string | number, x: number, y: number) {
    const chars = String(text);
    if (!/^\d+$/u.test(chars)) return;
    const size = Number(/([\d.]+)px/u.exec(this.font as string)?.[1] ?? 8) * 0.7;
    const start = x - (this.textAlign === 'center' ? size * 0.385 * chars.length : 0);
    this.save();
    this.strokeStyle = this.state.fillStyle;
    this.lineWidth = Math.max(0.4, size / 11);
    this.lineCap = 'round';
    this.beginPath();
    for (const [index, digit] of [...chars].entries()) {
      for (const key of digitSegments[Number(digit)]) {
        const [[ax, ay], [bx, by]] = segments[Number(key)];
        const left = start + index * size * 0.77;
        this.moveTo(left + ax * size, y - size / 2 + ay * size);
        this.lineTo(left + bx * size, y - size / 2 + by * size);
      }
    }
    this.stroke();
    this.restore();
  }
}

export function illustratorChart(doc: ChartDoc) {
  const ctx = new IllustratorContext();
  drawChart(ctx as unknown as CanvasRenderingContext2D, doc, { x: 36, y: 36, width: PAGE_W - 72, height: PAGE_H - 72 }, { guides: false });
  return [
    '%!PS-Adobe-3.0 EPSF-3.0',
    '%%Creator: Looproom',
    '%%BoundingBox: 0 0 ' + PAGE_W + ' ' + PAGE_H,
    '%%DocumentProcessColors: Cyan Magenta Yellow Black',
    '%%DocumentNeededResources: procset Adobe_Illustrator_AI3 1.0 0',
    '%AI3_ColorUsage: Color',
    '%AI3_DocumentPreview: None',
    '%%EndComments',
    '%%BeginProlog',
    '/m {moveto} bind def /L {lineto} bind def /C {curveto} bind def /h {closepath} bind def',
    '/W {clip} bind def /n {newpath} bind def /q {gsave} bind def /Q {grestore} bind def',
    '/K {setcmykcolor} bind def /k {setcmykcolor} bind def /S {stroke} bind def /F {fill} bind def',
    '/w {setlinewidth} bind def /j {setlinejoin} bind def /J {setlinecap} bind def',
    '%%EndProlog',
    '%%BeginSetup',
    '%%EndSetup',
    '%%Page: 1 1',
    'newpath',
    ...ctx.commands,
    'showpage',
    '%%Trailer',
    '%%EOF',
    '',
  ].join('\n');
}
