import { useEffect, useRef, useState } from 'react';
import { drawChart } from '../lib/chart';
import { cellAspectRatio } from '../lib/color-gauge';
import { crochetGeometry } from '../lib/patterns';
import { isProtectedBand, preserveLegacyRounds, protectedMarks } from '../lib/crochet-edit';
import { IconButton } from './controls';

const MAX_ZOOM = 3;
const zoomLevels = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, MAX_ZOOM];
const vectors = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function nearestCrochetMark(doc, point, radius, skip = new Set()) {
  const { rawX = point.x, rawY = point.y } = point;
  let index = -1;
  let distance = radius;
  for (const [offset, mark] of doc.marks.entries()) {
    if (skip.has(offset)) continue;
    const gap = Math.hypot(mark.x - rawX, mark.y - rawY);
    if (gap < distance) { index = offset; distance = gap; }
  }
  return index;
}

function putMark(doc, point, tool, symbol, custom) {
  const { x, y, rawX = x, rawY = y } = point;
  if (doc.type === 'crochet') {
    const nearest = nearestCrochetMark(doc, { x, y, rawX, rawY }, tool === 'erase' ? 0.48 : 0.28);
    if (protectedMarks(doc).has(nearest)) return false;
    if (tool === 'erase') {
      if (nearest < 0) return false;
      doc.marks.splice(nearest, 1);
    } else if (nearest >= 0) {
      const mark = doc.marks[nearest];
      if (mark.symbol === symbol) return false;
      mark.symbol = symbol;
      if (custom) mark.custom = custom;
      else delete mark.custom;
    } else {
      if (isProtectedBand(doc, y)) return false;
      doc.marks.push({ x, y, symbol, angle: 0, ...(custom && { custom }) });
    }
    return true;
  }

  let changed = false;
  const columns = doc.type === 'color' && doc.mirror ? [x, doc.width - 1 - x] : [x];
  for (const column of columns) {
    const key = y * doc.width + column;
    if (tool === 'erase' && key in doc.cells) {
      delete doc.cells[key];
      changed = true;
    } else if (tool !== 'erase' && doc.cells[key] !== symbol) {
      doc.cells[key] = symbol;
      changed = true;
    }
  }
  return changed;
}

export default function ChartBoard({ doc, tool, symbol, custom, selection, motif, onPick, onPlaceMotif, setTool, onCommit, undo, redo, hasUndo, hasRedo, toggleMirror }) {
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const canvas = useRef(null);
  const viewport = useRef(null);
  const status = useRef(null);
  const dimension = useRef(null);
  const cursor = useRef(null);
  const stroke = useRef(null);
  const geometry = useRef(null);
  const model = useRef({ doc, tool, symbol, custom, selection, motif });
  const free = doc.type === 'crochet';
  const cellAspect = cellAspectRatio(doc);

  function redraw() {
    if (!canvas.current || !geometry.current) return;
    const { width, height } = geometry.current;
    const drawing = stroke.current?.draft || model.current.doc;
    const ctx = canvas.current.getContext('2d');
    ctx.setTransform(canvas.current.width / width, 0, 0, canvas.current.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const active = model.current;
    const hover = cursor.current && (!free || active.tool === 'brush' || active.tool === 'motif')
      ? { ...cursor.current, symbol: active.symbol, custom: active.custom, motif: active.tool === 'motif' ? active.motif : null }
      : null;
    geometry.current.frame = drawChart(ctx, drawing, { x: 0, y: 0, width, height }, { hover, selection: active.selection });
    dimension.current.textContent = free ? drawing.marks.length + '개 기호' : drawing.width + '코 × ' + drawing.height + '단';
    status.current.textContent = cursor.current && !free
      ? (drawing.width - cursor.current.x) + '코 · ' + (drawing.height - cursor.current.y) + '단'
      : free ? ({
        select: '기호를 하나씩 눌러 선택하거나 해제하세요.',
        motif: '캔버스를 눌러 모티프를 놓으세요.',
        erase: '캔버스에서 지울 기호를 누르세요.',
      })[active.tool] || '캔버스를 눌러 기호를 놓으세요.' : '클릭하거나 드래그해 칸을 편집하세요.';
  }

  useEffect(() => {
    if (model.current.doc.width !== doc.width || model.current.doc.height !== doc.height) cursor.current = null;
    model.current = { doc, tool, symbol, custom, selection, motif };
    redraw();
  });

  useEffect(() => {
    const fit = () => {
      const board = canvas.current;
      const area = viewport.current;
      if (!board || !area) return;
      const w = Math.min(610, Math.max(216, area.clientWidth - 34));
      const h = Math.min(600, Math.max(220, area.clientHeight - 30));
      const dimensions = free ? crochetGeometry(doc) : doc;
      const margin = free ? 0 : 1;
      const aspect = Math.max(0.28, Math.min(3, (dimensions.width * cellAspect + margin) / (dimensions.height + margin)));
      const width = Math.max(130, Math.min(w, h * aspect)) * zoom;
      const height = Math.max(130, Math.min(h, w / aspect)) * zoom;
      if (geometry.current?.width === width && geometry.current?.height === height) return;
      const density = Math.min(2, window.devicePixelRatio || 1);
      board.style.width = width + 'px';
      board.style.height = height + 'px';
      board.width = Math.round(width * density);
      board.height = Math.round(height * density);
      geometry.current = { width, height };
      redraw();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [doc.width, doc.height, free, cellAspect, zoom]);

  function pointAt(event) {
    const { frame, width, height } = geometry.current || {};
    if (!frame) return null;
    const bounds = canvas.current.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) * width / bounds.width - frame.x) / frame.stepX;
    const y = ((event.clientY - bounds.top) * height / bounds.height - frame.y) / frame.stepY;
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return null;
    if (!free) return { x: Math.floor(x), y: Math.floor(y) };
    return snap
      ? { x: Math.floor(x * 2) / 2 + 0.25, y: Math.floor(y * 2) / 2 + 0.25, rawX: x, rawY: y }
      : { x: Math.max(0.48, Math.min(frame.width - 0.48, x)), y: Math.max(0.48, Math.min(frame.height - 0.48, y)) };
  }

  function drawStroke(next) {
    const brush = stroke.current;
    if (!brush || !next) return;
    const previous = brush.point;
    if (free && previous && Math.hypot(next.x - previous.x, next.y - previous.y) < 0.59) return;
    const steps = previous && !free ? Math.max(Math.abs(next.x - previous.x), Math.abs(next.y - previous.y), 1) : 1;
    for (let i = 1; i <= steps; i++) {
      const point = steps === 1 ? next : {
        x: Math.round(previous.x + (next.x - previous.x) * i / steps),
        y: Math.round(previous.y + (next.y - previous.y) * i / steps),
      };
      if (putMark(brush.draft, point, brush.tool, brush.symbol, brush.custom)) brush.edited = true;
    }
    brush.point = next;
  }

  function pickOrPlace(point) {
    if (tool === 'select') {
      const index = nearestCrochetMark(doc, point, 0.48, protectedMarks(doc));
      if (index >= 0) onPick(index);
      return true;
    }
    if (tool === 'motif') {
      onPlaceMotif(point);
      return true;
    }
    return false;
  }

  function editDraft() {
    const draft = structuredClone(doc);
    if (free && draft.marks.some(mark => mark.round === undefined && mark.angle)) preserveLegacyRounds(draft);
    return draft;
  }

  function finish(event) {
    const active = stroke.current;
    if (!active || active.pointer !== event.pointerId) return;
    stroke.current = null;
    if (active.edited) {
      model.current.doc = active.draft;
      onCommit(active.draft);
    }
    redraw();
  }

  function onKeyDown(event) {
    const frame = geometry.current?.frame;
    if (!frame) return;
    const vector = vectors[event.key];
    const mark = ['Enter', ' ', 'Backspace', 'Delete'].includes(event.key);
    if (!vector && !mark) return;
    event.preventDefault();
    const point = cursor.current || { x: Math.floor(frame.width / 2), y: Math.floor(frame.height / 2) };
    if (vector) {
      const [dx, dy] = vector;
      cursor.current = {
        x: Math.min(frame.width - 1, Math.max(0, point.x + dx)),
        y: Math.min(frame.height - 1, Math.max(0, point.y + dy)),
      };
    } else {
      cursor.current = point;
      const erase = ['Backspace', 'Delete'].includes(event.key);
      if (!erase && free && pickOrPlace(point)) return;
      const draft = editDraft();
      if (putMark(draft, point, erase ? 'erase' : tool, symbol, custom)) {
        model.current.doc = draft;
        onCommit(draft);
      }
    }
    redraw();
  }

  const stepZoom = delta => setZoom(value => zoomLevels[Math.max(0, Math.min(zoomLevels.length - 1, zoomLevels.indexOf(value) + delta))]);

  return (
    <div className="canvas-shell">
      <div className="canvas-toolbar" aria-label="도안 편집 도구">
        <div className="toolbar-group">
          <IconButton label={doc.type === 'color' ? '색칠' : '기호 배치'} icon="brush" aria-pressed={tool === 'brush'} onClick={() => setTool('brush')} />
          <IconButton label="지우개" icon="eraser" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')} />
          {free && <IconButton label="코 선택" icon="select" aria-pressed={tool === 'select'} onClick={() => setTool('select')} />}
          {doc.type === 'color' && <IconButton label="좌우 대칭" icon="mirror" aria-pressed={doc.mirror} onClick={toggleMirror} />}
          {free && <IconButton label="격자에 맞추기" icon="crosshair" aria-pressed={snap} onClick={() => setSnap(!snap)} />}
          <span className="toolbar-divider" />
          <IconButton label="실행 취소" icon="undo" disabled={!hasUndo} onClick={undo} />
          <IconButton label="다시 실행" icon="redo" disabled={!hasRedo} onClick={redo} />
        </div>
        <div className="zoom-controls">
          <IconButton label="축소" icon="minus" disabled={zoom === zoomLevels[0]} onClick={() => stepZoom(-1)} />
          <button type="button" className="zoom-number" title="확대 비율 초기화" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <IconButton label="확대" icon="plus" disabled={zoom === MAX_ZOOM} onClick={() => stepZoom(1)} />
        </div>
      </div>
      <div id="canvas-viewport" className="canvas-viewport" ref={viewport}>
        <div className="board-holder">
          <canvas id="board" ref={canvas} tabIndex={0} aria-label="도안 편집 캔버스. 방향키로 이동하고 Enter로 입력합니다."
            onKeyDown={onKeyDown}
            onPointerDown={event => {
              if (event.button !== 0 || stroke.current) return;
              const point = pointAt(event);
              if (!point) return;
              event.preventDefault();
              canvas.current.focus({ preventScroll: true });
              if (free && pickOrPlace(point)) return;
              canvas.current.setPointerCapture(event.pointerId);
              stroke.current = { draft: editDraft(), point: null, edited: false, pointer: event.pointerId, tool, symbol, custom };
              cursor.current = point;
              drawStroke(point);
              redraw();
            }}
            onPointerMove={event => {
              if (stroke.current && stroke.current.pointer !== event.pointerId) return;
              cursor.current = pointAt(event);
              drawStroke(cursor.current);
              redraw();
            }}
            onPointerLeave={() => { if (!stroke.current) { cursor.current = null; redraw(); } }}
            onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
        </div>
      </div>
      <div className="canvas-status"><span ref={dimension} id="chart-dim" /><span ref={status} id="chart-hint" /></div>
    </div>
  );
}
