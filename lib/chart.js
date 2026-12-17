import { INK, KNIT, CROCHET } from './patterns';

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';

function symbolInk(ctx, symbol, x, y, size, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 0.075;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (...points) => {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const oval = (w, h, fill = false) => {
    ctx.beginPath();
    ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    if (fill) ctx.fill(); else ctx.stroke();
  };
  switch (symbol) {
    case 'knit': line(-0.21, -0.25, 0, 0.23, 0.21, -0.25); break;
    case 'purl': line(-0.18, 0.09, 0.18, 0.09); break;
    case 'yarn': oval(0.16, 0.16); break;
    case 'k2tog': line(-0.25, 0.22, 0.23, -0.22); break;
    case 'ssk': line(-0.23, -0.22, 0.25, 0.22); break;
    case 'cable': line(-0.24, 0.23, 0.24, -0.23); line(-0.24, -0.23, 0.24, 0.23); break;
    case 'chain': oval(0.28, 0.13); break;
    case 'slip': oval(0.11, 0.11, true); break;
    case 'sc': line(-0.21, -0.22, 0.21, 0.22); line(-0.21, 0.22, 0.21, -0.22); break;
    case 'hdc':
    case 'dc':
    case 'tr':
      line(0, -0.3, 0, 0.32);
      line(-0.2, -0.3, 0.2, -0.3);
      if (symbol !== 'hdc') line(-0.11, 0, 0.12, -0.12);
      if (symbol === 'tr') line(-0.11, 0.15, 0.12, 0.03);
      break;
    case 'inc': line(-0.27, -0.26, 0, 0.28, 0.27, -0.26); break;
    case 'dec': line(-0.27, 0.27, 0, -0.25, 0.27, 0.27); break;
  }
  ctx.restore();
}

function makeCanvas(width, height, density = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx };
}

function chartMetrics(doc, box, axes) {
  const free = doc.type === 'crochet';
  const width = free ? 18 : doc.width;
  const height = free ? 18 : doc.height;
  const margin = axes && !free ? Math.min(26, box.width / 9, box.height / 9) : 0;
  const step = Math.min((box.width - margin) / width, (box.height - margin) / height);
  return {
    x: box.x + (box.width - width * step - margin) / 2,
    y: box.y + (box.height - height * step - margin) / 2,
    width, height, step, margin,
  };
}

function drawChart(ctx, doc, box, { axes = true, hover = null, mini = false, guides = true } = {}) {
  const frame = chartMetrics(doc, box, axes);
  const { x, y, width, height, step, margin } = frame;
  const wide = width * step;
  const high = height * step;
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
    for (const { x: sx, y: sy, symbol, angle } of doc.marks) {
      symbolInk(ctx, symbol, x + sx * step, y + sy * step, step * 0.92, angle);
    }
    if (hover) {
      ctx.globalAlpha = 0.43;
      symbolInk(ctx, hover.symbol, x + hover.x * step, y + hover.y * step, step * 0.92);
    }
    ctx.restore();
    return frame;
  }
  const colors = new Map(doc.palette.map(color => [color.id, color.hex]));
  for (const [index, value] of Object.entries(doc.cells)) {
    const cx = Number(index) % width;
    const cy = Math.floor(Number(index) / width);
    if (cy >= height) continue;
    if (doc.type === 'color') {
      ctx.fillStyle = colors.get(value) || '#fffef9';
      ctx.fillRect(x + cx * step, y + cy * step, step + 0.05, step + 0.05);
    } else {
      symbolInk(ctx, value, x + (cx + 0.5) * step, y + (cy + 0.5) * step, step);
    }
  }
  if (!mini || doc.type !== 'color') {
    ctx.beginPath();
    ctx.strokeStyle = doc.type === 'color' ? '#4253472d' : '#71807144';
    ctx.lineWidth = mini ? 0.35 : Math.min(0.8, step * 0.055);
    for (let col = 0; col <= width; col++) {
      ctx.moveTo(x + col * step, y);
      ctx.lineTo(x + col * step, y + high);
    }
    for (let row = 0; row <= height; row++) {
      ctx.moveTo(x, y + row * step);
      ctx.lineTo(x + wide, y + row * step);
    }
    ctx.stroke();
  }
  if (axes && margin > 10) {
    ctx.fillStyle = '#636f63';
    ctx.font = '500 ' + Math.min(10.5, Math.max(7, step * 0.54)) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const interval = step < 9 ? 5 : step < 14 ? 2 : 1;
    for (let i = 1; i <= height; i++) {
      if (i === 1 || i === height || i % interval === 0) ctx.fillText(i, x + wide + margin / 2, y + (height - i + 0.5) * step);
    }
    for (let i = 1; i <= width; i++) {
      if (i === 1 || i === width || i % interval === 0) ctx.fillText(i, x + (width - i + 0.5) * step, y + high + margin / 2);
    }
  }
  if (hover) {
    ctx.strokeStyle = '#1e755b';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + hover.x * step + 1, y + hover.y * step + 1, step - 2, step - 2);
  }
  ctx.restore();
  return frame;
}

function activeLegend(doc) {
  if (doc.type === 'color') return doc.palette.filter(({ id }) => Object.values(doc.cells).includes(id))
    .map(({ hex, name }) => ({ hex, name }));
  const values = doc.type === 'crochet' ? doc.marks.map(mark => mark.symbol) : Object.values(doc.cells);
  const symbols = doc.type === 'crochet' ? CROCHET : KNIT;
  return Object.entries(symbols).filter(([id]) => values.includes(id)).map(([symbol, name]) => ({ symbol, name }));
}

export { FONT, makeCanvas, drawChart, symbolInk, activeLegend };
