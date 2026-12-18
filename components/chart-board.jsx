import { useEffect, useRef, useState } from 'react';
import { drawChart } from '../lib/chart';
import { cellAspectRatio } from '../lib/color-gauge';
import { colorTechnique } from '../lib/color-edit';
import { crochetGeometry, knitSpan } from '../lib/patterns';
import { isProtectedBand, preserveLegacyRounds, protectedMarks } from '../lib/crochet-edit';
import { includeWholeKnitSymbols, knitRect, knitRepeatTarget, paintKnitArea, putKnitSymbol, repeatKnitArea } from '../lib/knit-edit';
import { IconButton } from './controls';

const MAX_ZOOM = 3;
const zoomLevels = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, MAX_ZOOM];
const vectors = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const repeatDirections = { left: '왼쪽', right: '오른쪽', top: '위쪽', bottom: '아래쪽' };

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
  if (doc.type === 'knit') {
    if (tool === 'knit-color') return paintKnitArea(doc, knitRect(point, point), symbol);
    return putKnitSymbol(doc, point, tool === 'erase' ? null : symbol);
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

export default function ChartBoard({ doc, tool, symbol, custom, selection, motif, knitPaint, warningRows, onNotice, onPick, onPlaceMotif, setTool, onCommit, undo, redo, hasUndo, hasRedo, toggleMirror }) {
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const canvas = useRef(null);
  const viewport = useRef(null);
  const status = useRef(null);
  const dimension = useRef(null);
  const cursor = useRef(null);
  const stroke = useRef(null);
  const geometry = useRef(null);
  const repeatBox = useRef(null);
  const repeatSource = useRef(null);
  const repeatAnchor = useRef(null);
  const model = useRef({ doc, tool, symbol, custom, selection, motif, warningRows });
  const free = doc.type === 'crochet';
  const knit = doc.type === 'knit';
  const cellAspect = cellAspectRatio(doc);

  function redraw() {
    if (!canvas.current || !geometry.current) return;
    const { width, height } = geometry.current;
    const drawing = stroke.current?.draft || model.current.doc;
    const ctx = canvas.current.getContext('2d');
    ctx.setTransform(canvas.current.width / width, 0, 0, canvas.current.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const active = model.current;
    const span = knit && active.tool === 'brush' ? knitSpan(active.symbol) : 1;
    const invalid = cursor.current && knit && cursor.current.x + span > drawing.width;
    const hover = cursor.current && (!free || active.tool === 'brush' || active.tool === 'motif')
      ? { ...cursor.current, symbol: active.symbol, custom: active.custom, motif: active.tool === 'motif' ? active.motif : null,
        span: invalid ? drawing.width - cursor.current.x : span, invalid }
      : null;
    const frame = drawChart(ctx, drawing, { x: 0, y: 0, width, height },
      { hover, selection: active.selection, warningRows: active.warningRows });
    geometry.current.frame = frame;
    if (knit) drawRepeatOverlay(ctx, frame, active.tool);
    const columnUnit = drawing.type === 'color' && colorTechnique(drawing) === 'filet' ? '칸' : '코';
    dimension.current.textContent = free ? drawing.marks.length + '개 기호' : drawing.width + columnUnit + ' × ' + drawing.height + '단';
    status.current.textContent = active.tool === 'repeat'
      ? repeatSource.current ? '가장자리 손잡이를 끌어 선택 무늬를 반복하세요.' : '드래그해 반복할 칸을 선택하세요.'
      : invalid ? '이 기호에는 가로 ' + span + '칸이 필요합니다.'
      : active.tool === 'knit-color' && !cursor.current ? '칸을 칠하거나 Shift를 누르고 사각형 영역을 칠하세요.'
      : cursor.current && !free
      ? (drawing.width - cursor.current.x) + columnUnit + ' · ' + (drawing.height - cursor.current.y) + '단'
      : free ? ({
        select: '기호를 하나씩 눌러 선택하거나 해제하세요.',
        motif: '캔버스를 눌러 모티프를 놓으세요.',
        erase: '캔버스에서 지울 기호를 누르세요.',
      })[active.tool] || '캔버스를 눌러 기호를 놓으세요.' : '클릭하거나 드래그해 칸을 편집하세요.';
  }

  useEffect(() => {
    if (model.current.doc.width !== doc.width || model.current.doc.height !== doc.height) {
      cursor.current = null;
      repeatSource.current = null;
      repeatAnchor.current = null;
    }
    if (tool !== 'repeat') {
      repeatSource.current = null;
      repeatAnchor.current = null;
    }
    model.current = { doc, tool, symbol, custom, selection, motif, warningRows };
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

  function pointAt(event, clamp = false) {
    const { frame, width, height } = geometry.current || {};
    if (!frame) return null;
    const bounds = canvas.current.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) * width / bounds.width - frame.x) / frame.stepX;
    const y = ((event.clientY - bounds.top) * height / bounds.height - frame.y) / frame.stepY;
    if (clamp) return {
      x: Math.max(0, Math.min(frame.width - 1, Math.floor(x))),
      y: Math.max(0, Math.min(frame.height - 1, Math.floor(y))),
    };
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
    if (brush.tool === 'repeat') {
      brush.point = next;
      return;
    }
    if (brush.area) {
      brush.draft.knitColors = { ...brush.originalColors };
      brush.edited = paintKnitArea(brush.draft, knitRect(brush.area, next), brush.symbol);
      return;
    }
    if (free && previous && Math.hypot(next.x - previous.x, next.y - previous.y) < 0.59) return;
    const steps = previous && !free ? Math.max(Math.abs(next.x - previous.x), Math.abs(next.y - previous.y), 1) : 1;
    for (let i = 1; i <= steps; i++) {
      const point = steps === 1 ? next : {
        x: Math.round(previous.x + (next.x - previous.x) * i / steps),
        y: Math.round(previous.y + (next.y - previous.y) * i / steps),
      };
      if (brush.spans) {
        const width = knitSpan(brush.symbol);
        const anchors = brush.spans.get(point.y) || [];
        if (point.x + width > brush.draft.width || anchors.some(x => Math.abs(x - point.x) < width)) continue;
        anchors.push(point.x);
        brush.spans.set(point.y, anchors);
      }
      if (putMark(brush.draft, point, brush.tool, brush.symbol, brush.custom)) brush.edited = true;
    }
    brush.point = next;
  }

  function drawRepeatOverlay(ctx, frame, activeTool) {
    const box = repeatBox.current;
    if (!box) return;
    const gesture = stroke.current?.tool === 'repeat' ? stroke.current : null;
    const source = repeatSource.current;
    box.hidden = activeTool !== 'repeat' || !source;
    if (!box.hidden) {
      box.style.left = frame.x + source.left * frame.stepX + 'px';
      box.style.top = frame.y + source.top * frame.stepY + 'px';
      box.style.width = (source.right - source.left + 1) * frame.stepX + 'px';
      box.style.height = (source.bottom - source.top + 1) * frame.stepY + 'px';
    }
    if (activeTool !== 'repeat') return;
    const target = gesture?.side ? knitRepeatTarget(source, gesture.side, gesture.point)
      : gesture ? knitRect(gesture.start, gesture.point)
      : repeatAnchor.current && cursor.current ? knitRect(repeatAnchor.current, cursor.current) : null;
    if (!target) return;
    const { left, right, top, bottom } = target;
    ctx.save();
    ctx.fillStyle = '#45836b34';
    ctx.strokeStyle = '#315f4e';
    ctx.setLineDash([4, 3]);
    const bounds = [frame.x + left * frame.stepX, frame.y + top * frame.stepY,
      (right - left + 1) * frame.stepX, (bottom - top + 1) * frame.stepY];
    ctx.fillRect(...bounds);
    ctx.strokeRect(...bounds);
    ctx.restore();
  }

  function applyRepeat(side, point) {
    const source = repeatSource.current;
    if (!source) return;
    const draft = editDraft();
    const target = knitRepeatTarget(source, side, point);
    const result = repeatKnitArea(draft, source, target);
    if (result.error) onNotice(result.error);
    if (result.changed) {
      model.current.doc = draft;
      onCommit(draft);
    }
  }

  function repeatOnce(side) {
    const source = repeatSource.current;
    if (!source) return;
    const columns = source.right - source.left + 1;
    const rows = source.bottom - source.top + 1;
    const point = {
      x: side === 'left' ? Math.max(0, source.left - columns) : Math.min(doc.width - 1, source.right + columns),
      y: side === 'top' ? Math.max(0, source.top - rows) : Math.min(doc.height - 1, source.bottom + rows),
    };
    applyRepeat(side, point);
    redraw();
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
    if (active.tool === 'repeat') {
      const point = pointAt(event, true) || active.point;
      if (active.side) applyRepeat(active.side, point);
      else repeatSource.current = includeWholeKnitSymbols(doc, knitRect(active.start, point));
    } else if (active.edited) {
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
    if (tool === 'repeat' && event.key === 'Escape') {
      repeatSource.current = null;
      repeatAnchor.current = null;
      redraw();
      return;
    }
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
      if (tool === 'repeat') {
        if (!erase && repeatAnchor.current) {
          repeatSource.current = includeWholeKnitSymbols(doc, knitRect(repeatAnchor.current, point));
          repeatAnchor.current = null;
        } else if (!erase) {
          repeatSource.current = null;
          repeatAnchor.current = point;
        }
        redraw();
        return;
      }
      const draft = editDraft();
      const brush = tool === 'knit-color' ? (erase ? null : knitPaint) : symbol;
      if (putMark(draft, point, erase && tool !== 'knit-color' ? 'erase' : tool, brush, custom)) {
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
          {knit && <IconButton label="대바늘 배색" icon="paint" aria-pressed={tool === 'knit-color'} onClick={() => setTool('knit-color')} />}
          {knit && <IconButton label="무늬 반복" icon="copy" aria-pressed={tool === 'repeat'} onClick={() => setTool('repeat')} />}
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
          <div className="chart-surface">
          <canvas id="board" ref={canvas} tabIndex={0} aria-label={tool === 'repeat'
            ? '무늬 선택 캔버스. Enter로 시작하고 방향키로 범위를 정한 뒤 Enter로 끝냅니다.'
            : '도안 편집 캔버스. 방향키로 이동하고 Enter로 입력합니다.'}
            onKeyDown={onKeyDown}
            onPointerDown={event => {
              if (event.button !== 0 || stroke.current) return;
              const point = pointAt(event);
              if (!point) return;
              event.preventDefault();
              canvas.current.focus({ preventScroll: true });
              if (free && pickOrPlace(point)) return;
              canvas.current.setPointerCapture(event.pointerId);
              cursor.current = point;
              if (tool === 'repeat') {
                repeatSource.current = null;
                repeatAnchor.current = null;
                stroke.current = { point, start: point, pointer: event.pointerId, tool };
                redraw();
                return;
              }
              const area = tool === 'knit-color' && event.shiftKey ? point : null;
              stroke.current = { draft: editDraft(), point: null, edited: false, pointer: event.pointerId, tool, custom,
                symbol: tool === 'knit-color' ? knitPaint : symbol, area, originalColors: area ? doc.knitColors : null,
                spans: knit && tool === 'brush' && knitSpan(symbol) > 1 ? new Map() : null };
              drawStroke(point);
              redraw();
            }}
            onPointerMove={event => {
              if (stroke.current && stroke.current.pointer !== event.pointerId) return;
              cursor.current = pointAt(event, stroke.current?.tool === 'repeat' || Boolean(stroke.current?.area));
              drawStroke(cursor.current);
              redraw();
            }}
            onPointerLeave={() => { if (!stroke.current) { cursor.current = null; redraw(); } }}
            onPointerUp={finish} onLostPointerCapture={finish}
            onPointerCancel={() => { stroke.current = null; redraw(); }} />
          {knit && <div className="knit-repeat-box" ref={repeatBox} hidden>
            {Object.entries(repeatDirections).map(([side, label]) => <button key={side} type="button" data-side={side}
              className="knit-repeat-handle" aria-label={label + '으로 반복'} title={label + '으로 끌어 반복'}
              onClick={event => { if (event.detail === 0) repeatOnce(side); }}
              onPointerDown={event => {
                if (event.button !== 0 || stroke.current || !repeatSource.current) return;
                event.preventDefault();
                canvas.current.setPointerCapture(event.pointerId);
                stroke.current = { tool: 'repeat', side, point: pointAt(event, true), pointer: event.pointerId };
              }} />)}
          </div>}
          </div>
        </div>
      </div>
      <div className="canvas-status"><span ref={dimension} id="chart-dim" /><span ref={status} id="chart-hint" /></div>
    </div>
  );
}
