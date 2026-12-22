import * as THREE from 'three';
import { crochetGeometry, knitSpan } from './patterns.ts';
import { crochetRows } from './crochet-edit.ts';
import { cellAspectRatio } from './color-gauge.ts';
import { draftGarment } from './apparel.ts';
import type { ApparelDoc, ChartDoc } from './types.ts';

export type YarnName = 'wool' | 'cotton' | 'linen';
export interface BodySize { chest: number; height: number; shoulder: number }

const yarnStyle: Record<YarnName, { width: number; roughness: number }> = {
  wool: { width: 1.8, roughness: 0.92 },
  cotton: { width: 1.25, roughness: 0.72 },
  linen: { width: 0.95, roughness: 0.86 },
};
export const yarnNames: Record<YarnName, string> = { wool: '울', cotton: '면', linen: '리넨' };

function stitchTexture(doc: ChartDoc | null, yarn: YarnName, hex: string) {
  const crochet = doc?.type === 'crochet';
  const grid = doc && doc.type !== 'crochet' ? doc : null;
  const { width, height } = crochet ? crochetGeometry(doc) : doc || { width: 32, height: 28 };
  const cols = Math.max(2, Math.min(100, width));
  const rows = Math.max(2, Math.min(100, height));
  const cellWidth = 14;
  const cellHeight = 14;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellWidth;
  canvas.height = rows * cellHeight;
  const ctx = canvas.getContext('2d')!;
  const colors = new Map(grid?.palette.map(item => [item.id, item.hex]));
  const marks = crochet ? crochetRows(doc).filter(row => !doc.crochetLayers?.[row.id]?.hidden)
    .flatMap(row => row.entries.map(entry => entry.mark)) : [];
  const stitchMap = new Map(marks.map(mark => [Math.floor(mark.y * rows / height) * cols + Math.floor(mark.x * cols / width), mark.symbol]));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const index = Math.floor(y * height / rows) * width + Math.floor(x * width / cols);
      const shade = colors.get((grid?.type === 'color' ? grid.cells[index] : grid?.knitColors?.[index]) as string) || hex;
      const symbol = crochet ? stitchMap.get(y * cols + x) : doc?.type === 'knit' ? doc.cells[index] : undefined;
      const x0 = x * cellWidth;
      const y0 = y * cellHeight;
      ctx.fillStyle = shade;
      ctx.fillRect(x0, y0, cellWidth, cellHeight);
      ctx.save();
      ctx.translate(x0, y0);
      ctx.lineWidth = yarnStyle[yarn].width;
      ctx.lineCap = 'round';
      if (symbol === 'noStitch') {
        ctx.fillStyle = '#dedfd9';
        ctx.fillRect(0, 0, cellWidth, cellHeight);
        ctx.restore();
        continue;
      }
      for (const [offset, color] of [[0, '#1c302959'], [1.5, '#ffffff60']] as const) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        if (grid?.type === 'color' && grid.colorTechnique === 'filet' && !grid.cells[index]) {
          ctx.moveTo(1, 1 + offset); ctx.lineTo(13, 1 + offset); ctx.lineTo(13, 13);
        } else if (symbol === 'purl') {
          ctx.moveTo(2, 7 + offset); ctx.bezierCurveTo(6, 3 + offset, 8, 3 + offset, 12, 7 + offset);
        } else if (symbol === 'yarn' || symbol === 'chain' || symbol === 'slip') {
          ctx.ellipse(7, 7 + offset / 2, 4, symbol === 'chain' ? 2 : 3.4, 0, 0, Math.PI * 2);
        } else if ((grid?.type === 'color' && grid.colorTechnique === 'tapestry') || crochet || knitSpan(symbol) > 1) {
          ctx.moveTo(3, 2 + offset); ctx.quadraticCurveTo(11, 5 + offset, 3, 12 + offset);
          ctx.moveTo(11, 2 + offset); ctx.quadraticCurveTo(3, 5 + offset, 11, 12 + offset);
        } else {
          ctx.moveTo(2, 2 + offset); ctx.quadraticCurveTo(3, 8 + offset, 7, 12);
          ctx.quadraticCurveTo(10, 8 + offset, 12, 2 + offset);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function makeFabric(doc: ChartDoc, { yarn, hex, round }: { yarn: YarnName; hex: string; round?: boolean }) {
  const { width, height } = doc.type === 'crochet' ? crochetGeometry(doc) : doc;
  const ratio = Math.max(0.38, Math.min(3, width * cellAspectRatio(doc) / height));
  const tall = ratio > 1.4 ? 2.3 / ratio : 2;
  const wide = tall * ratio;
  let geometry: THREE.BufferGeometry;
  if (round) geometry = new THREE.CylinderGeometry(wide / Math.PI, wide / Math.PI, tall, 64, 1, true);
  else {
    geometry = new THREE.PlaneGeometry(wide, tall, 40, 32);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i);
      position.setZ(i, 0.13 * Math.cos(x * 3.1) + 0.05 * Math.sin(y * 4.8 + x * 2.5));
    }
    geometry.computeVertexNormals();
  }
  const material = new THREE.MeshStandardMaterial({ map: stitchTexture(doc, yarn, hex), roughness: yarnStyle[yarn].roughness, side: THREE.DoubleSide });
  return new THREE.Mesh(geometry, material);
}

function mannequin(group: THREE.Group, body: BodySize) {
  const tone = new THREE.MeshStandardMaterial({ color: '#c5b7a4', roughness: 0.93 });
  const sphere = new THREE.SphereGeometry(1, 28, 18);
  const torsoRadius = body.chest / 100 * 0.29;
  const y = body.height / 170;
  const shoulder = body.shoulder / 100;
  const part = (x: number, py: number, z: number, sx: number, sy: number, sz: number, tilt = 0) => {
    const mesh = new THREE.Mesh(sphere, tone);
    mesh.position.set(x, py * y, z);
    mesh.scale.set(sx, sy * y, sz);
    mesh.rotation.z = tilt;
    group.add(mesh);
  };
  part(0, 0.16, 0, torsoRadius, 0.47, torsoRadius * 0.60);
  part(0, -0.27, 0, torsoRadius * 0.93, 0.23, torsoRadius * 0.69);
  part(0, 0.62, 0, 0.09, 0.14, 0.085);
  part(0, 0.82, 0, 0.13, 0.17, 0.115);
  for (const side of [-1, 1]) {
    part(side * shoulder * 0.68, 0.12, 0, 0.087, 0.26, 0.087, side * 0.39);
    part(side * shoulder * 0.95, -0.23, 0, 0.067, 0.22, 0.067, side * 0.39);
    part(side * torsoRadius * 0.46, -0.67, 0, torsoRadius * 0.43, 0.40, 0.11);
  }
}

export function makeGarment(doc: ApparelDoc, body: BodySize, yarn: YarnName) {
  const group = new THREE.Group();
  const settings = doc.apparel;
  const pieces = draftGarment(settings);
  const baseY = body.height / 170 * 0.50;
  mannequin(group, body);
  for (const piece of pieces) {
    const layer = settings.layers.find(item => item.id === piece.id);
    if (!layer || layer.hidden) continue;
    const material = new THREE.MeshStandardMaterial({ map: stitchTexture(null, yarn, layer.color),
      side: THREE.DoubleSide, roughness: yarnStyle[yarn].roughness });
    if (piece.id === 'sleeve') {
      const radius = piece.width / 100 / (2 * Math.PI);
      const length = piece.height / 100;
      const angle = 0.45;
      const geometry = new THREE.CylinderGeometry(radius, radius * 0.58, length, 32, 1, true);
      for (const side of [-1, 1]) {
        const sleeve = new THREE.Mesh(geometry, material);
        sleeve.position.set(side * (body.shoulder / 200 + Math.sin(angle) * length / 2), baseY - Math.cos(angle) * length / 2 - 0.045, 0);
        sleeve.rotation.z = side * angle;
        group.add(sleeve);
      }
      continue;
    }
    const face = piece.id === 'front' ? 1 : -1;
    // Build shallow horizontal bands between outline intersections to curve the fabric over the torso.
    const vertices: number[] = [], uv: number[] = [], indices: number[] = [];
    const depth = Math.max(0.15, body.chest / 640 + 0.02);
    const rowCount = piece.bands.length;
    for (let row = 0; row < rowCount; row++) {
      const y = baseY - piece.height / 100 * (1 - row / rowCount);
      const dy = piece.height / 100 / rowCount;
      for (const [left, right] of piece.bands[row]) {
        const cols = Math.max(2, Math.min(20, right - left));
        for (let col = 0; col < cols; col++) {
          const at = vertices.length / 3;
          const x1 = (left + (right - left) * col / cols) / settings.stitches * 0.1 - piece.width / 200;
          const x2 = (left + (right - left) * (col + 1) / cols) / settings.stitches * 0.1 - piece.width / 200;
          for (const [x, cy] of [[x1, y], [x2, y], [x2, y + dy], [x1, y + dy]]) {
            const f = Math.min(1, Math.abs(x) / (piece.width / 200));
            const bend = Math.sqrt(Math.max(0, 1 - f * f));
            vertices.push(x, cy, face * (0.012 + depth * bend));
            uv.push(x / (piece.width / 100) + 0.5, ((cy - baseY) * 100 / piece.height) + 1);
          }
          indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
        }
      }
    }
    if (vertices.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, material));
    } else {
      material.map!.dispose();
      material.dispose();
    }
  }
  return group;
}
