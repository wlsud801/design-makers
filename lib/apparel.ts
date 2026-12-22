export const garmentShapes = { raglan: '래글런', drop: '드롭숄더', setIn: '셋인 소매', vest: '조끼' };
export const necklines = { crew: '라운드넥', v: '브이넥', boat: '보트넥' };
export const fits = { slim: '슬림', regular: '레귤러', oversized: '오버사이즈' };
export type GarmentShape = keyof typeof garmentShapes;
export type Neckline = keyof typeof necklines;
export type Fit = keyof typeof fits;
const easeByFit: Record<Fit, number> = { slim: 2, regular: 8, oversized: 18 };

export interface Measurements {
  chest: number;
  length: number;
  shoulder: number;
  armhole: number;
  upperArm: number;
  sleeveLength: number;
}
export interface ApparelLayer { id: string; name: string; color: string; hidden?: boolean; flip?: boolean }
export interface ApparelSettings {
  shape: GarmentShape;
  neckline: Neckline;
  size: string;
  fit: Fit;
  measurements: Measurements;
  ease: { chest: number; armhole: number; arm: number };
  stitches: number;
  rows: number;
  hem: number;
  cuff: number;
  layers: ApparelLayer[];
}
type Outline = [number, number][];
export interface GarmentStep { row: number; count: number; delta: number; arms: number }
export interface GarmentPiece {
  id: string;
  points: Outline;
  width: number;
  height: number;
  rib: number;
  ribsRows: number;
  rows: number;
  stitches: number;
  bands: [number, number][][];
  steps: GarmentStep[];
}

export const sizePresets: Record<string, Measurements> = {
  S: { chest: 86, length: 55, shoulder: 36, armhole: 18, upperArm: 28, sleeveLength: 52 },
  M: { chest: 94, length: 59, shoulder: 39, armhole: 20, upperArm: 31, sleeveLength: 54 },
  L: { chest: 102, length: 63, shoulder: 42, armhole: 22, upperArm: 34, sleeveLength: 56 },
  XL: { chest: 110, length: 66, shoulder: 45, armhole: 24, upperArm: 37, sleeveLength: 58 },
};
export const measurementFields: Record<keyof Measurements, [string, number, number]> = {
  chest: ['가슴 둘레', 40, 220], length: ['몸판 길이', 20, 130], shoulder: ['어깨 너비', 15, 80],
  armhole: ['진동 깊이', 7, 52], upperArm: ['위팔 둘레', 12, 90], sleeveLength: ['소매 길이', 10, 100],
};
export function defaultApparel(): ApparelSettings {
  return {
    shape: 'raglan', neckline: 'crew', size: 'M', fit: 'regular',
    measurements: { ...sizePresets.M }, ease: { chest: 0, armhole: 0, arm: 0 },
    stitches: 20, rows: 28, hem: 4, cuff: 4,
    layers: [
      { id: 'front', name: '앞판', color: '#5c927c' }, { id: 'back', name: '뒤판', color: '#7a93aa' },
      { id: 'sleeve', name: '소매', color: '#bc816c' },
    ],
  };
}

function panel(id: string, points: Outline, rib: number, gauge: { stitches: number; rows: number }): GarmentPiece {
  const width = Math.max(...points.map(([x]) => x));
  const height = Math.max(...points.map(([, y]) => y));
  const rows = Math.round(height * gauge.rows / 10);
  const widthAt = (row: number) => {
    const y = height * (1 - (row - 0.5) / rows);
    const intersections: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points.at((i + 1) % points.length)!;
      if ((ay <= y && by > y) || (by <= y && ay > y)) intersections.push(ax + (bx - ax) * (y - ay) / (by - ay));
    }
    intersections.sort((a, b) => a - b);
    const spans: [number, number][] = [];
    for (let index = 0; index + 1 < intersections.length; index += 2) {
      const left = Math.round(intersections[index] * gauge.stitches / 10);
      const right = Math.round(intersections[index + 1] * gauge.stitches / 10);
      if (right > left) spans.push([left, right]);
    }
    return spans;
  };
  const bands = Array.from({ length: rows }, (_, index) => widthAt(index + 1));
  const steps: GarmentStep[] = [];
  let before: { count: number; arms: number } | undefined;
  for (const [index, spans] of bands.entries()) {
    const count = spans.reduce((sum, [left, right]) => sum + right - left, 0);
    const arms = spans.length;
    if (count !== before?.count || arms !== before?.arms) {
      steps.push({ row: index + 1, count, delta: before ? count - before.count : 0, arms });
      before = { count, arms };
    }
  }
  return { id, points, width, height, rib: Math.min(rib, height / 2), ribsRows: Math.round(Math.min(rib, height / 2) * gauge.rows / 10),
    rows, stitches: Math.round(width * gauge.stitches / 10), bands, steps };
}

export function draftGarment(settings: ApparelSettings): GarmentPiece[] {
  const m = settings.measurements;
  const width = Math.max(15, (m.chest + easeByFit[settings.fit] + settings.ease.chest) / 2);
  const body = m.length;
  const armhole = Math.min(body - 5, Math.max(5, m.armhole + settings.ease.armhole));
  const shoulder = Math.min(width - 1, Math.max(12, settings.shape === 'drop' ? width - 2 : m.shoulder));
  const inset = (width - shoulder) / 2;
  const neck = Math.min(shoulder * 0.68, Math.max(8, shoulder * (settings.neckline === 'boat' ? 0.6 : 0.4)));
  const neckX = (width - neck) / 2;
  const raglan = settings.shape === 'raglan';
  const edge = settings.shape === 'setIn' || settings.shape === 'vest' ? Math.min(inset + 1, width / 4) : inset;
  function torso(front: boolean): Outline {
    const depth = Math.min(armhole - 2, front ? settings.neckline === 'v' ? 15 : settings.neckline === 'boat' ? 4 : 8 : 2.5);
    const neckPoints: Outline = settings.neckline === 'v' && front ? [[width / 2, depth]] :
      [[neckX + neck * 0.25, depth * 0.8], [width / 2, depth], [width - neckX - neck * 0.25, depth * 0.8]];
    const left: Outline = raglan ? [[neckX, 0]] : [[edge, armhole * 0.5], [inset, 1.5], [neckX, 0]];
    const right: Outline = left.slice(0, -1).reverse().map(([x, y]) => [width - x, y]);
    return [[0, body], [0, armhole], ...left, ...neckPoints, [width - neckX, 0], ...right, [width, armhole], [width, body]];
  }
  const pieces = [panel('front', torso(true), settings.hem, settings), panel('back', torso(false), settings.hem, settings)];
  if (settings.shape !== 'vest') {
    const upper = Math.max(10, m.upperArm + settings.ease.arm);
    const wrist = Math.min(upper - 1, Math.max(8, upper * 0.54));
    const length = m.sleeveLength;
    const cap = Math.min(length * 0.55, settings.shape === 'drop' ? 1 : raglan ? armhole : armhole * 0.65);
    const crown = upper * (raglan ? 0.32 : settings.shape === 'drop' ? 0.92 : 0.40);
    pieces.push(panel('sleeve', [[(upper - wrist) / 2, length], [0, cap], [(upper - crown) / 2, 0],
      [(upper + crown) / 2, 0], [upper, cap], [(upper + wrist) / 2, length]], settings.cuff, settings));
  }
  return pieces;
}
