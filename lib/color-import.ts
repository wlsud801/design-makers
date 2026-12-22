import { FONT } from './chart.ts';
import { COLOR_GRID_MIN, COLOR_GRID_MAX } from './color-edit.ts';

import type { Cells, ColorGrid } from './types.ts';

export { COLOR_GRID_MIN, COLOR_GRID_MAX };
const TEXT_LIMIT = 80;
type Rgb = number[];
interface ColorSample { rgb: Rgb; frequency: number }

function transparentCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}

function fittedSize(sourceWidth: number, sourceHeight: number, width: number, height: number) {
  const ratio = Math.min(width / sourceWidth, height / sourceHeight);
  return {
    width: Math.max(1, Math.round(sourceWidth * ratio)),
    height: Math.max(1, Math.round(sourceHeight * ratio)),
  };
}

export function suggestedImageGrid(image: HTMLImageElement) {
  const { width, height } = fittedSize(image.naturalWidth, image.naturalHeight, 32, 32);
  return { width: Math.max(COLOR_GRID_MIN, width), height: Math.max(COLOR_GRID_MIN, height) };
}

function colorBucket(samples: ColorSample[]) {
  const low = [255, 255, 255];
  const high = [0, 0, 0];
  let count = 0;
  for (const { rgb, frequency } of samples) {
    count += frequency;
    for (let channel = 0; channel < 3; channel++) {
      low[channel] = Math.min(low[channel], rgb[channel]);
      high[channel] = Math.max(high[channel], rgb[channel]);
    }
  }
  const spans = high.map((value, channel) => value - low[channel]);
  const span = Math.max(...spans);
  return { samples, count, channel: spans.indexOf(span), score: span * Math.sqrt(count) };
}

function reducedPalette(samples: ColorSample[], limit: number): Rgb[] {
  if (samples.length <= limit) return samples.map(sample => sample.rgb);
  const buckets = [colorBucket(samples)];
  while (buckets.length < limit) {
    // Split the most varied, populated bucket at its weighted median.
    const largest = buckets.reduce((best, bucket, index) => bucket.score > buckets[best].score ? index : best, 0);
    const { samples, count, channel, score } = buckets[largest];
    if (!score) break;
    samples.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
    let split = 0;
    let weight = 0;
    do { weight += samples[split++].frequency; } while (weight < count / 2 && split < samples.length - 1);
    buckets.splice(largest, 1, colorBucket(samples.slice(0, split)), colorBucket(samples.slice(split)));
  }
  return buckets.map(({ samples, count }) =>
    [0, 1, 2].map(channel => Math.round(samples.reduce((sum, sample) => sum + sample.rgb[channel] * sample.frequency, 0) / count)),
  );
}

function nearestColor(rgb: Rgb, palette: Rgb[]) {
  let best = 0;
  let leastDistance = Infinity;
  for (const [index, color] of palette.entries()) {
    const distance = (rgb[0] - color[0]) ** 2 + (rgb[1] - color[1]) ** 2 + (rgb[2] - color[2]) ** 2;
    if (distance < leastDistance) {
      best = index;
      leastDistance = distance;
    }
  }
  return best;
}

const toHex = (rgb: Rgb) => '#' + rgb.map(channel => channel.toString(16).padStart(2, '0')).join('');

export function imagePixelsToGrid({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>, limit: number): ColorGrid {
  const colors = new Map<number, ColorSample>();
  const sampled: number[] = new Array(width * height);
  const paper = [255, 254, 249];
  for (let position = 0; position < sampled.length; position++) {
    const index = position * 4;
    const opacity = data[index + 3];
    if (opacity < 96) continue;
    const rgb = paper.map((background, channel) =>
      Math.round((data[index + channel] * opacity + background * (255 - opacity)) / 255),
    );
    const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    sampled[position] = key;
    const color = colors.get(key);
    if (color) color.frequency++;
    else colors.set(key, { rgb, frequency: 1 });
  }
  if (!colors.size) throw new Error('격자에 옮길 이미지 색상이 없습니다.');

  const reduced = reducedPalette([...colors.values()], limit);
  const indices = new Map([...colors].map(([key, sample]) => [key, nearestColor(sample.rgb, reduced)]));
  const usage = new Array(reduced.length).fill(0);
  const cells: Cells = {};
  sampled.forEach((key, index) => {
    const color = indices.get(key)!;
    usage[color]++;
    cells[index] = 'import-' + color;
  });
  const palette = usage.map((count, index) => ({ count, index }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ index }, order) => ({ id: 'import-' + index, name: '실 색상 ' + (order + 1), hex: toHex(reduced[index]) }));
  return { type: 'color', width, height, cells, palette };
}

export function imageToColorGrid(image: HTMLImageElement, width: number, height: number, limit: number) {
  const { ctx } = transparentCanvas(width, height);
  const fitted = fittedSize(image.naturalWidth, image.naturalHeight, width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, Math.floor((width - fitted.width) / 2), Math.floor((height - fitted.height) / 2), fitted.width, fitted.height);
  return imagePixelsToGrid(ctx.getImageData(0, 0, width, height), limit);
}

export function textToColorGrid(text: string, width: number, height: number, hex: string): ColorGrid {
  const lines = text.trim().split(/\r?\n/);
  if ([...text.trim()].length > TEXT_LIMIT || lines.length > 6) {
    throw new Error('글자는 한 번에 80자, 6줄까지 변환할 수 있습니다.');
  }
  const resolution = 8;
  const { canvas, ctx } = transparentCanvas(width * resolution, height * resolution);
  ctx.font = '800 100px ' + FONT;
  const metrics = lines.map(line => {
    const measured = ctx.measureText(line);
    return {
      left: measured.actualBoundingBoxLeft ?? 0,
      right: measured.actualBoundingBoxRight ?? measured.width,
      ascent: measured.actualBoundingBoxAscent ?? 80,
      descent: measured.actualBoundingBoxDescent ?? 20,
    };
  });
  const widest = Math.max(1, ...metrics.map(({ left, right }) => left + right));
  const ascent = Math.max(...metrics.map(metric => metric.ascent));
  const descent = Math.max(...metrics.map(metric => metric.descent));
  const leading = Math.max(110, ascent + descent + 18);
  const blockHeight = Math.max(1, ascent + descent + (lines.length - 1) * leading);
  const scale = Math.min((canvas.width - (width >= 8 ? resolution * 2 : 0)) / widest,
    (canvas.height - (height >= 8 ? resolution * 2 : 0)) / blockHeight);
  ctx.fillStyle = '#000';
  ctx.translate(canvas.width / 2, (canvas.height - blockHeight * scale) / 2);
  ctx.scale(scale, scale);
  for (const [index, line] of lines.entries()) {
    const { left, right } = metrics[index];
    ctx.fillText(line, (left - right) / 2, ascent + index * leading);
  }

  const { ctx: sampled } = transparentCanvas(width, height);
  sampled.imageSmoothingQuality = 'high';
  sampled.drawImage(canvas, 0, 0, width, height);
  const data = sampled.getImageData(0, 0, width, height).data;
  const cells: Cells = {};
  for (let position = 0; position < width * height; position++) {
    if (data[position * 4 + 3] >= 83) cells[position] = 'letter';
  }
  if (!Object.keys(cells).length) throw new Error('글자가 격자에 표시되지 않습니다. 격자를 키우거나 글자를 줄여 보세요.');
  return { type: 'color', width, height, cells, palette: [{ id: 'letter', name: '글자색', hex }] };
}
