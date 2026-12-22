import { TYPES, INK } from './patterns.ts';
import { FONT, makeCanvas, drawChart, symbolInk, activeLegend } from './chart.ts';
import { cellAspectRatio } from './color-gauge.ts';
import { COLOR_TECHNIQUES, colorTechnique } from './color-edit.ts';
import type { ChartSource } from './chart.ts';
import type { ChartBlock, ChartDoc, Doc, PaperDoc } from './types.ts';

interface TextJob { type: 'text'; lines: string[] }
interface ChartJob { type: 'chart'; chart: ChartDoc; chartSize: number; height: number }
interface ImageJob { type: 'image'; image: HTMLImageElement; width: number; height: number }
type PageJob = TextJob | ChartJob | ImageJob;
export type PaperPlan = (PageJob & { y: number })[][];
type PdfPart = string | Uint8Array<ArrayBuffer>;

const PAGE_W = 794;
const PAGE_H = 1123;
const PAGE_MARGIN = 58;
const PAGE_CONTENT = PAGE_W - PAGE_MARGIN * 2;
const photoCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadPhoto(src: string) {
  if (!photoCache.has(src)) {
    photoCache.set(src, new Promise<HTMLImageElement | null>(resolve => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = src;
    }));
    if (photoCache.size > 15) photoCache.delete(photoCache.keys().next().value!);
  }
  return photoCache.get(src)!;
}

function wrappedLines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  return text.split('\n').flatMap(paragraph => {
    if (!paragraph) return [''];
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(/(\s+)/)) {
      if (ctx.measureText(line + word).width <= width) { line += word; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      line = '';
      if (!word.trim()) continue;
      for (const letter of word) {
        if (ctx.measureText(line + letter).width > width) { lines.push(line); line = ''; }
        line += letter;
      }
    }
    lines.push(line.trimEnd());
    return lines;
  });
}

function clippedText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  const letters = [...text];
  while (letters.length && ctx.measureText(letters.join('') + '…').width > width) letters.pop();
  return letters.join('') + '…';
}

function legendHeight(doc: ChartSource) {
  return Math.ceil(activeLegend(doc).length / 3) * 28;
}

function drawLegend(ctx: CanvasRenderingContext2D, doc: ChartSource, y: number) {
  const items = activeLegend(doc);
  ctx.font = '500 14px ' + FONT;
  for (const [index, item] of items.entries()) {
    const x = PAGE_MARGIN + (index % 3) * (PAGE_CONTENT / 3);
    const yy = y + Math.floor(index / 3) * 28;
    if (item.hex) {
      ctx.fillStyle = item.hex;
      ctx.fillRect(x, yy, 15, 15);
    } else {
      symbolInk(ctx, item.symbol, x + 8, yy + 7, 19, 0, item.custom);
    }
    ctx.fillStyle = INK;
    ctx.fillText(clippedText(ctx, item.name, PAGE_CONTENT / 3 - 28), x + 24, yy + 13);
  }
}

function pageHeader(ctx: CanvasRenderingContext2D, doc: ChartDoc | PaperDoc, index: number) {
  const caption = TYPES[doc.type].document + (doc.type === 'color' ? ' · ' + COLOR_TECHNIQUES[colorTechnique(doc)].name : '');
  ctx.fillStyle = '#466c5b';
  ctx.font = '650 14px ' + FONT;
  ctx.fillText(caption, PAGE_MARGIN, 68);
  ctx.font = (index ? '650 27px ' : '700 36px ') + FONT;
  ctx.fillStyle = INK;
  ctx.fillText(clippedText(ctx, doc.title || '제목 없음', PAGE_CONTENT), PAGE_MARGIN, 114);
  ctx.fillStyle = '#dce3d9';
  ctx.fillRect(PAGE_MARGIN, 144, PAGE_CONTENT, 1.5);
}

function pageFooter(ctx: CanvasRenderingContext2D, index: number, total: number) {
  ctx.fillStyle = '#dce3d9';
  ctx.fillRect(PAGE_MARGIN, 1054, PAGE_CONTENT, 1);
  ctx.font = '500 13px ' + FONT;
  ctx.fillStyle = '#5d7065';
  ctx.textAlign = 'right';
  ctx.fillText((index + 1) + ' / ' + total, PAGE_W - PAGE_MARGIN, 1078);
  ctx.textAlign = 'left';
}

function renderChartPage(doc: ChartDoc, density?: number) {
  const { canvas, ctx } = makeCanvas(PAGE_W, PAGE_H, density);
  pageHeader(ctx, doc, 0);
  const legendY = 1025 - legendHeight(doc);
  drawChart(ctx, doc, { x: PAGE_MARGIN, y: 174, width: PAGE_CONTENT, height: Math.min(780, legendY - 200) }, { guides: false });
  drawLegend(ctx, doc, legendY);
  pageFooter(ctx, 0, 1);
  return canvas;
}

function resolveBlockChart(block: ChartBlock, docs: Doc[]) {
  return (docs.find(doc => doc.id === block.source) || block.snapshot) as ChartDoc;
}

async function planPaperPages(doc: PaperDoc, docs: Doc[]) {
  const jobs: PageJob[] = [];
  const measure = makeCanvas(1, 1).ctx;
  measure.font = '400 18px ' + FONT;
  for (const block of doc.blocks) {
    if (block.type === 'text') {
      const lines = wrappedLines(measure, block.text.trimEnd(), PAGE_CONTENT);
      if (block.text.trim()) jobs.push({ type: 'text', lines });
    } else if (block.type === 'chart') {
      const chart = resolveBlockChart(block, docs);
      if (!chart) continue;
      const chartSize = chart.type === 'crochet' ? 410
        : Math.min(530, Math.max(120, 450 * chart.height / (chart.width * cellAspectRatio(chart))));
      jobs.push({ type: 'chart', chart, chartSize, height: chartSize + 50 + legendHeight(chart) });
    } else if (block.type === 'image') {
      const image = await loadPhoto(block.src);
      if (!image) continue;
      const ratio = Math.min(PAGE_CONTENT / image.width, 525 / image.height, 1);
      jobs.push({ type: 'image', image, width: image.width * ratio, height: image.height * ratio });
    }
  }
  const plans: PaperPlan = [[]];
  let y = 180;
  const nextPage = () => { plans.push([]); y = 180; };
  const add = (item: PageJob) => plans[plans.length - 1].push({ ...item, y });
  for (const job of jobs) {
    if (job.type === 'text') {
      let index = 0;
      while (index < job.lines.length) {
        const room = Math.floor((1035 - y) / 28);
        if (!room) { nextPage(); continue; }
        const lines = job.lines.slice(index, index + room);
        add({ type: 'text', lines });
        index += lines.length;
        y += lines.length * 28;
      }
      y += 20;
    } else {
      if (y + job.height > 1035) nextPage();
      add(job);
      y += job.height + 24;
    }
  }
  return plans;
}

function renderPaperPage(doc: PaperDoc, plans: PaperPlan, index: number, density = 1) {
  const { canvas, ctx } = makeCanvas(PAGE_W, PAGE_H, density);
  pageHeader(ctx, doc, index);
  for (const item of plans[index]) {
    if (item.type === 'text') {
      ctx.fillStyle = INK;
      ctx.font = '400 18px ' + FONT;
      item.lines.forEach((line, i) => ctx.fillText(line, PAGE_MARGIN, item.y + 18 + i * 28));
    } else if (item.type === 'image') {
      ctx.drawImage(item.image, (PAGE_W - item.width) / 2, item.y, item.width, item.height);
    } else {
      ctx.fillStyle = INK;
      ctx.font = '650 17px ' + FONT;
      const technique = item.chart.type === 'color' ? ' · ' + COLOR_TECHNIQUES[colorTechnique(item.chart)].name : '';
      ctx.fillText(clippedText(ctx, item.chart.title + technique, PAGE_CONTENT), PAGE_MARGIN, item.y + 16);
      drawChart(ctx, item.chart, { x: PAGE_MARGIN, y: item.y + 29, width: PAGE_CONTENT, height: item.chartSize }, { guides: false });
      drawLegend(ctx, item.chart, item.y + item.chartSize + 38);
    }
  }
  pageFooter(ctx, index, plans.length);
  return canvas;
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지를 만들 수 없습니다.')), type, quality);
  });
}

// Each page is a high-resolution image. The PDF uses ordinary image XObjects
// so the exported pages preserve the same Korean typography and charts.
async function makePdf(pageCount: number, renderPage: (index: number) => HTMLCanvasElement) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const offsets = [0];
  const encoder = new TextEncoder();
  let offset = 0;
  const push = (payload: PdfPart) => {
    const bytes = typeof payload === 'string' ? encoder.encode(payload) : payload;
    parts.push(bytes);
    offset += bytes.byteLength;
  };
  const object = (number: number, ...content: PdfPart[]) => {
    offsets[number] = offset;
    push(number + ' 0 obj\n');
    content.forEach(push);
    push('\nendobj\n');
  };
  const pages = Array.from({ length: pageCount }, (_, index) => 3 + index * 3);
  push('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [' + pages.map(page => page + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>');
  for (const [index, page] of pages.entries()) {
    const canvas = renderPage(index);
    const { width, height } = canvas;
    const jpeg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.96)).arrayBuffer());
    canvas.width = 1;
    canvas.height = 1;
    const content = 'q\n595.28 0 0 841.89 0 0 cm\n/Artwork Do\nQ\n';
    object(page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Artwork ' + (page + 1) + ' 0 R >> >> /Contents ' + (page + 2) + ' 0 R >>');
    object(page + 1, '<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n', jpeg, '\nendstream');
    object(page + 2, '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream');
  }
  const start = offset;
  push('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const entry of offsets.slice(1)) push(String(entry).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF');
  return new Blob(parts, { type: 'application/pdf' });
}

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export { canvasBlob, downloadFile, makePdf, planPaperPages, renderChartPage, renderPaperPage, resolveBlockChart };
