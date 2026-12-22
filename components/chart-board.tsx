import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { drawChart } from '../lib/chart';
import { cellAspectRatio } from '../lib/color-gauge';
import { colorTechnique } from '../lib/color-edit';
import { crochetGeometry, knitSpan } from '../lib/patterns';
import { clearCrochetJoins, isProtectedBand, preserveLegacyRounds, protectedMarks } from '../lib/crochet-edit';
import { includeWholeKnitSymbols, knitRect, knitRepeatTarget, paintKnitArea, putKnitSymbol, repeatKnitArea } from '../lib/knit-edit';
import { IconButton } from './controls';
import type { JoinType } from './crochet-tools';
import type { ChartFrame } from '../lib/chart';
import type { RepeatSide } from '../lib/knit-edit';
import type { Cells, ChartDoc, CrochetDoc, CrochetMark, CrochetMotif, GridDoc, KnitDoc, LibrarySymbol, Point, Rect } from '../lib/types';

interface BoardPoint extends Point { rawX?: number; rawY?: number }
interface BoardGeometry { width: number; height: number; frame?: ChartFrame }
interface Stroke {
  tool: string;
  pointer: number;
  point: BoardPoint | null;
  start?: BoardPoint;
  additive?: boolean;
  side?: RepeatSide;
  draft?: ChartDoc;
  edited?: boolean;
  custom?: LibrarySymbol;
  symbol?: string | null;
  area?: BoardPoint | null;
  originalColors?: Cells | null;
  spans?: Map<number, number[]> | null;
}
interface KnitClip {
  type: 'knit';
  width: number;
  height: number;
  items: { x: number; y: number; symbol: string }[];
  colors: { x: number; y: number; color: string }[];
}
interface CrochetClip { type: 'crochet'; items: CrochetMark[]; colors?: undefined }
type BoardClipboard = KnitClip | CrochetClip | { type?: undefined; items?: undefined; colors?: undefined };
interface JoinMenu { x: number; y: number; selection: number[] }
interface BoardModel {
  doc: ChartDoc;
  tool: string;
  symbol: string;
  custom?: LibrarySymbol;
  selection: number[];
  canJoin?: boolean;
  motif?: CrochetMotif;
  warningRows?: number[];
}
interface ChartBoardProps extends BoardModel {
  onJoin?: (type: JoinType) => void;
  knitPaint: string | null | undefined;
  onNotice: (text: string) => void;
  onPick: (index: number) => void;
  onSelect: (indices: number[], additive?: boolean) => void;
  onPlaceMotif: (point: Point) => void;
  setTool: (tool: string) => void;
  onCommit: (doc: ChartDoc) => void;
  undo: () => void;
  redo: () => void;
  hasUndo: boolean;
  hasRedo: boolean;
  toggleMirror: () => void;
}

const MAX_ZOOM = 3;
const zoomLevels = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, MAX_ZOOM];
const vectors: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const repeatDirections: Record<RepeatSide, string> = { left: '왼쪽', right: '오른쪽', top: '위쪽', bottom: '아래쪽' };

function nearestCrochetMark(doc: CrochetDoc, point: BoardPoint, radius: number, skip = new Set<number>()) {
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

function putMark(doc: ChartDoc, point: BoardPoint, tool: string, symbol: string | null | undefined, custom?: LibrarySymbol) {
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
      mark.symbol = symbol as string;
      if (custom) mark.custom = custom;
      else delete mark.custom;
    } else {
      if (isProtectedBand(doc, y)) return false;
      doc.marks.push({ x, y, symbol: symbol as string, angle: 0, ...(custom && { custom }) });
    }
    return true;
  }
  if (doc.type === 'knit') {
    if (tool === 'knit-color') return paintKnitArea(doc, knitRect(point, point), symbol);
    return putKnitSymbol(doc, point, tool === 'erase' ? null : symbol as string);
  }

  let changed = false;
  const columns = doc.type === 'color' && doc.mirror ? [x, doc.width - 1 - x] : [x];
  for (const column of columns) {
    const key = y * doc.width + column;
    if (tool === 'erase' && key in doc.cells) {
      delete doc.cells[key];
      changed = true;
    } else if (tool !== 'erase' && doc.cells[key] !== symbol) {
      doc.cells[key] = symbol as string;
      changed = true;
    }
  }
  return changed;
}

export default function ChartBoard({ doc, tool, symbol, custom, selection, canJoin, onJoin, motif, knitPaint, warningRows, onNotice, onPick, onSelect, onPlaceMotif, setTool, onCommit, undo, redo, hasUndo, hasRedo, toggleMirror }: ChartBoardProps) {
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(true);
  const [joinMenu, setJoinMenu] = useState<JoinMenu | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const joinMenuRef = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  const dimension = useRef<HTMLSpanElement>(null);
  const cursor = useRef<BoardPoint | null>(null);
  const stroke = useRef<Stroke | null>(null);
  const clipboard = useRef<BoardClipboard>({});
  const geometry = useRef<BoardGeometry | null>(null);
  const repeatBox = useRef<HTMLDivElement>(null);
  const repeatSource = useRef<Rect | null>(null);
  const repeatAnchor = useRef<Point | null>(null);
  const model = useRef<BoardModel>({ doc, tool, symbol, custom, selection, canJoin, motif, warningRows });
  const free = doc.type === 'crochet';
  const knit = doc.type === 'knit';
  const cellAspect = cellAspectRatio(doc);
  const activeJoinMenu = (free || knit) && tool === 'select' && selection.length && joinMenu?.selection === selection ? joinMenu : null;

  function redraw() {
    if (!canvas.current || !geometry.current) return;
    const { width, height } = geometry.current;
    const drawing = stroke.current?.draft || model.current.doc;
    const grid = drawing as GridDoc;
    const ctx = canvas.current.getContext('2d')!;
    ctx.setTransform(canvas.current.width / width, 0, 0, canvas.current.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const active = model.current;
    const span = knit && active.tool === 'brush' ? knitSpan(active.symbol) : 1;
    const invalid = cursor.current && knit && cursor.current.x + span > grid.width;
    const hover = cursor.current && (!free || active.tool === 'brush' || active.tool === 'motif')
      ? { ...cursor.current, symbol: active.symbol, custom: active.custom, motif: active.tool === 'motif' ? active.motif : null,
        span: invalid ? grid.width - cursor.current.x : span, invalid }
      : null;
    const frame = drawChart(ctx, drawing, { x: 0, y: 0, width, height },
      { hover, selection: active.selection, warningRows: active.warningRows });
    geometry.current.frame = frame;
    if (stroke.current?.tool === 'select' && stroke.current.point) {
      const start = stroke.current.start!;
      const end = stroke.current.point;
      const left = Math.min(start.x, end.x);
      const top = Math.min(start.y, end.y);
      ctx.save();
      ctx.fillStyle = '#45836b24';
      ctx.strokeStyle = '#315f4e';
      ctx.setLineDash([4, 3]);
      ctx.fillRect(frame.x + left * frame.stepX, frame.y + top * frame.stepY,
        (Math.abs(end.x - start.x) || 0.12) * frame.stepX, (Math.abs(end.y - start.y) || 0.12) * frame.stepY);
      ctx.strokeRect(frame.x + left * frame.stepX, frame.y + top * frame.stepY,
        (Math.abs(end.x - start.x) || 0.12) * frame.stepX, (Math.abs(end.y - start.y) || 0.12) * frame.stepY);
      ctx.restore();
    }
    if (knit) drawRepeatOverlay(ctx, frame, active.tool);
    const columnUnit = drawing.type === 'color' && colorTechnique(drawing) === 'filet' ? '칸' : '코';
    dimension.current!.textContent = drawing.type === 'crochet' ? drawing.marks.length + '개 기호' : drawing.width + columnUnit + ' × ' + drawing.height + '단';
    status.current!.textContent = active.tool === 'repeat'
      ? repeatSource.current ? '가장자리 손잡이를 끌어 선택 무늬를 반복하세요.' : '드래그해 반복할 칸을 선택하세요.'
      : invalid ? '이 기호에는 가로 ' + span + '칸이 필요합니다.'
      : active.tool === 'knit-color' && !cursor.current ? '칸을 칠하거나 Shift를 누르고 사각형 영역을 칠하세요.'
      : cursor.current && !free
      ? (grid.width - cursor.current.x) + columnUnit + ' · ' + (grid.height - cursor.current.y) + '단'
      : free ? ({
        select: '드래그로 여러 기호를 선택하고 우클릭해 편집하세요.',
        motif: '캔버스를 눌러 모티프를 놓으세요.',
        erase: '캔버스에서 지울 기호를 누르세요.',
      } as Record<string, string>)[active.tool] || '캔버스를 눌러 기호를 놓으세요.' : '클릭하거나 드래그해 칸을 편집하세요.';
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
    model.current = { doc, tool, symbol, custom, selection, canJoin, motif, warningRows };
    redraw();
  });

  useLayoutEffect(() => {
    if (!activeJoinMenu) return;
    const menu = joinMenuRef.current!;
    const margin = 8;
    const { clientWidth, clientHeight } = document.documentElement;
    menu.style.left = Math.max(margin, Math.min(activeJoinMenu.x, clientWidth - menu.offsetWidth - margin)) + 'px';
    menu.style.top = Math.max(margin, Math.min(activeJoinMenu.y, clientHeight - menu.offsetHeight - margin)) + 'px';
    menu.querySelector('button')!.focus({ preventScroll: true });

    const dismiss = () => setJoinMenu(null);
    const dismissOutside = (event: PointerEvent) => { if (!menu.contains(event.target as Node)) dismiss(); };
    window.addEventListener('pointerdown', dismissOutside, true);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('pointerdown', dismissOutside, true);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [activeJoinMenu]);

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
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, [doc.width, doc.height, free, cellAspect, zoom]);

  function pointAt(event: { clientX: number; clientY: number }, clamp = false): BoardPoint | null {
    const { frame, width, height } = geometry.current || ({} as Partial<BoardGeometry>);
    if (!frame || width === undefined || height === undefined) return null;
    const bounds = canvas.current!.getBoundingClientRect();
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

  function drawStroke(next: BoardPoint | null) {
    const brush = stroke.current;
    if (!brush || !next) return;
    const previous = brush.point;
    if (brush.tool === 'select') {
      brush.point = next;
      return;
    }
    if (brush.tool === 'repeat') {
      brush.point = next;
      return;
    }
    if (brush.area) {
      const painted = brush.draft as KnitDoc;
      painted.knitColors = { ...brush.originalColors };
      brush.edited = paintKnitArea(painted, knitRect(brush.area, next), brush.symbol);
      return;
    }
    if (free && previous && Math.hypot(next.x - previous.x, next.y - previous.y) < 0.59) return;
    const steps = previous && !free ? Math.max(Math.abs(next.x - previous.x), Math.abs(next.y - previous.y), 1) : 1;
    for (let i = 1; i <= steps; i++) {
      const point = steps === 1 ? next : {
        x: Math.round(previous!.x + (next.x - previous!.x) * i / steps),
        y: Math.round(previous!.y + (next.y - previous!.y) * i / steps),
      };
      if (brush.spans) {
        const width = knitSpan(brush.symbol);
        const anchors = brush.spans.get(point.y) || [];
        if (point.x + width > (brush.draft as GridDoc).width || anchors.some(x => Math.abs(x - point.x) < width)) continue;
        anchors.push(point.x);
        brush.spans.set(point.y, anchors);
      }
      if (putMark(brush.draft!, point, brush.tool, brush.symbol, brush.custom)) brush.edited = true;
    }
    brush.point = next;
  }

  function drawRepeatOverlay(ctx: CanvasRenderingContext2D, frame: ChartFrame, activeTool: string) {
    const box = repeatBox.current;
    if (!box) return;
    const gesture = stroke.current?.tool === 'repeat' ? stroke.current : null;
    const source = repeatSource.current;
    box.hidden = activeTool !== 'repeat' || !source;
    if (!box.hidden && source) {
      box.style.left = frame.x + source.left * frame.stepX + 'px';
      box.style.top = frame.y + source.top * frame.stepY + 'px';
      box.style.width = (source.right - source.left + 1) * frame.stepX + 'px';
      box.style.height = (source.bottom - source.top + 1) * frame.stepY + 'px';
    }
    if (activeTool !== 'repeat') return;
    const target = gesture?.side ? knitRepeatTarget(source!, gesture.side, gesture.point!)
      : gesture ? knitRect(gesture.start!, gesture.point!)
      : repeatAnchor.current && cursor.current ? knitRect(repeatAnchor.current, cursor.current) : null;
    if (!target) return;
    const { left, right, top, bottom } = target;
    ctx.save();
    ctx.fillStyle = '#45836b34';
    ctx.strokeStyle = '#315f4e';
    ctx.setLineDash([4, 3]);
    const bounds: [number, number, number, number] = [frame.x + left * frame.stepX, frame.y + top * frame.stepY,
      (right - left + 1) * frame.stepX, (bottom - top + 1) * frame.stepY];
    ctx.fillRect(...bounds);
    ctx.strokeRect(...bounds);
    ctx.restore();
  }

  function applyRepeat(side: RepeatSide, point: Point) {
    const source = repeatSource.current;
    if (!source) return;
    const draft = editDraft() as KnitDoc;
    const target = knitRepeatTarget(source, side, point);
    const result = repeatKnitArea(draft, source, target);
    if (result.error) onNotice(result.error);
    if (result.changed) {
      model.current.doc = draft;
      onCommit(draft);
    }
  }

  function repeatOnce(side: RepeatSide) {
    const source = repeatSource.current;
    if (!source) return;
    const columns = source.right - source.left + 1;
    const rows = source.bottom - source.top + 1;
    const point = {
      x: side === 'left' ? Math.max(0, source.left - columns) : Math.min((doc as KnitDoc).width - 1, source.right + columns),
      y: side === 'top' ? Math.max(0, source.top - rows) : Math.min((doc as KnitDoc).height - 1, source.bottom + rows),
    };
    applyRepeat(side, point);
    redraw();
  }

  function pickOrPlace(point: BoardPoint) {
    if (tool === 'select') {
      const index = nearestCrochetMark(doc as CrochetDoc, point, 0.48, protectedMarks(doc as CrochetDoc));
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
    if (draft.type === 'crochet' && draft.marks.some(mark => mark.round === undefined && mark.angle)) preserveLegacyRounds(draft);
    return draft;
  }

  function finish(event: ReactPointerEvent) {
    const active = stroke.current;
    if (!active || active.pointer !== event.pointerId) return;
    stroke.current = null;
    if (active.tool === 'repeat') {
      const point = (pointAt(event, true) || active.point)!;
      if (active.side) applyRepeat(active.side, point);
      else repeatSource.current = includeWholeKnitSymbols(doc as KnitDoc, knitRect(active.start!, point));
    } else if (active.tool === 'select' && (free || knit)) {
      const point = ((free ? pointAt(event) : pointAt(event, true)) || active.point)!;
      const start = active.start!;
      const moved = Math.hypot(point.x - start.x, point.y - start.y) > 0.18;
      if (moved) {
        const left = Math.min(start.x, point.x);
        const right = Math.max(start.x, point.x);
        const top = Math.min(start.y, point.y);
        const bottom = Math.max(start.y, point.y);
        const protectedIndices = free ? protectedMarks(doc) : null;
        const picked = free
          ? doc.marks.flatMap((mark, index) => !protectedIndices!.has(index) && mark.x >= left && mark.x <= right && mark.y >= top && mark.y <= bottom ? [index] : [])
          : Array.from({ length: (Math.floor(bottom) - Math.floor(top) + 1) * (Math.floor(right) - Math.floor(left) + 1) }, (_, index) => {
            const columns = Math.floor(right) - Math.floor(left) + 1;
            return (Math.floor(top) + Math.floor(index / columns)) * doc.width + Math.floor(left) + index % columns;
          });
        onSelect(picked, active.additive);
      } else {
        const index = free ? nearestCrochetMark(doc, point, 0.48, protectedMarks(doc)) : point.y * doc.width + point.x;
        if (!free || index >= 0) onPick(index);
        else if (!active.additive) onSelect([], false);
      }
    } else if (active.edited) {
      model.current.doc = active.draft!;
      onCommit(active.draft!);
    }
    redraw();
  }

  function copySelectedMarks() {
    if (!selection.length) return false;
    if (free) {
      const protectedIndices = protectedMarks(doc);
      const marks = selection.filter(index => !protectedIndices.has(index) && doc.marks[index]).map(index => doc.marks[index]);
      if (!marks.length) return false;
      const left = Math.min(...marks.map(mark => mark.x));
      const top = Math.min(...marks.map(mark => mark.y));
      clipboard.current = { type: 'crochet', items: marks.map(mark => {
        const copy = { ...structuredClone(mark), x: mark.x - left, y: mark.y - top };
        delete copy.joinId;
        delete copy.joinType;
        return copy;
      }) };
    } else if (knit) {
      const xs = selection.map(key => key % doc.width);
      const ys = selection.map(key => Math.floor(key / doc.width));
      const rect = includeWholeKnitSymbols(doc, { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) });
      const selectedCells = new Set(selection);
      const items: KnitClip['items'] = [];
      const colors: KnitClip['colors'] = [];
      for (let y = rect.top; y <= rect.bottom; y++) for (let x = rect.left; x <= rect.right; x++) {
        const key = y * doc.width + x;
        const symbol = doc.cells[key];
        const intersects = symbol && Array.from({ length: knitSpan(symbol) }, (_, offset) => selectedCells.has(y * doc.width + x + offset)).some(Boolean);
        if (intersects) items.push({ x: x - rect.left, y: y - rect.top, symbol });
        if (selectedCells.has(key) && doc.knitColors?.[key]) colors.push({ x: x - rect.left, y: y - rect.top, color: doc.knitColors[key] });
      }
      clipboard.current = { type: 'knit', width: rect.right - rect.left + 1, height: rect.bottom - rect.top + 1, items, colors };
    } else return false;
    return true;
  }

  function deleteSelectedMarks() {
    if (!selection.length || (!free && !knit)) return false;
    const draft = editDraft();
    if (free) {
      const protectedIndices = protectedMarks(doc);
      const indices = selection.filter(index => !protectedIndices.has(index) && doc.marks[index]);
      if (!indices.length) return false;
      const joins = new Set(indices.map(index => doc.marks[index]?.joinId).filter(Boolean) as string[]);
      const { marks } = draft as CrochetDoc;
      for (const index of indices.sort((a, b) => b - a)) marks.splice(index, 1);
      if (joins.size) clearCrochetJoins(marks, joins);
    } else {
      for (const key of selection) {
        const x = key % doc.width;
        const y = Math.floor(key / doc.width);
        putKnitSymbol(draft as KnitDoc, { x, y }, null);
        const { knitColors } = draft as KnitDoc;
        if (knitColors) delete knitColors[key];
      }
    }
    onSelect([], false);
    model.current.doc = draft;
    onCommit(draft);
    return true;
  }

  function pasteSelectedMarks(duplicate = false) {
    if (!free && !knit) return false;
    if (duplicate && !copySelectedMarks()) return false;
    const clip = clipboard.current;
    if (!clip?.items?.length && !clip?.colors?.length) return false;
    const width = doc.width as number;
    const height = doc.height as number;
    const selectedXs = selection.map(key => free ? doc.marks[key]?.x : key % doc.width).filter(Number.isFinite) as number[];
    const selectedYs = selection.map(key => free ? doc.marks[key]?.y : Math.floor(key / doc.width)).filter(Number.isFinite) as number[];
    const originX = selectedXs.length ? Math.min(...selectedXs) : Math.floor(width / 2);
    const originY = selectedYs.length ? Math.min(...selectedYs) : Math.floor(height / 2);
    const offset = duplicate ? (free ? 0.5 : 1) : (free ? 0.75 : 1);
    const draft = editDraft();
    if (free && clip.type === 'crochet') {
      const { marks } = draft as CrochetDoc;
      const start = marks.length;
      const pasted = clip.items.map(mark => ({ ...structuredClone(mark),
        x: Math.max(0.48, Math.min(width - 0.48, originX + mark.x + offset)),
        y: Math.max(0.48, Math.min(height - 0.48, originY + mark.y + offset)),
      }));
      marks.push(...pasted);
      onSelect(pasted.map((_, index) => start + index), false);
    } else if (knit && clip.type === 'knit') {
      for (const item of clip.items) {
        const x = Math.max(0, Math.min(width - 1, originX + item.x + offset));
        const y = Math.max(0, Math.min(height - 1, originY + item.y + offset));
        putKnitSymbol(draft as KnitDoc, { x, y }, item.symbol);
      }
      for (const item of clip.colors) {
        const x = Math.max(0, Math.min(width - 1, originX + item.x + offset));
        const y = Math.max(0, Math.min(height - 1, originY + item.y + offset));
        paintKnitArea(draft as KnitDoc, knitRect({ x, y }, { x, y }), item.color);
      }
    } else return false;
    model.current.doc = draft;
    onCommit(draft);
    return true;
  }

  function transformKnitSelection(action: string) {
    if (!knit || !selection.length) return false;
    const xs = selection.map(key => key % doc.width);
    const ys = selection.map(key => Math.floor(key / doc.width));
    const rect = includeWholeKnitSymbols(doc, { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) });
    const draft = editDraft() as KnitDoc;
    if (action === 'toggle') {
      let changed = false;
      for (const key of selection) {
        const current = draft.cells[key];
        const next = current === 'knit' ? 'purl' : current === 'purl' ? 'knit' : current;
        if (next && next !== current) { draft.cells[key] = next; changed = true; }
      }
      if (!changed) return false;
    } else {
      const symbols: { x: number; y: number; symbol: string; span: number }[] = [];
      const colors: KnitClip['colors'] = [];
      for (let y = rect.top; y <= rect.bottom; y++) for (let x = rect.left; x <= rect.right; x++) {
        const key = y * doc.width + x;
        if (draft.cells[key]) symbols.push({ x, y, symbol: draft.cells[key], span: knitSpan(draft.cells[key]) });
        if (draft.knitColors?.[key]) colors.push({ x, y, color: draft.knitColors[key] });
      }
      for (let y = rect.top; y <= rect.bottom; y++) for (let x = rect.left; x <= rect.right; x++) {
        putKnitSymbol(draft, { x, y }, null);
        if (draft.knitColors) delete draft.knitColors[y * doc.width + x];
      }
      for (const item of symbols) {
        const flipX = action === 'flipX' || action === 'rotate';
        const flipY = action === 'flipY' || action === 'rotate';
        const x = flipX ? rect.left + rect.right + 1 - item.x - item.span : item.x;
        const y = flipY ? rect.top + rect.bottom - item.y : item.y;
        putKnitSymbol(draft, { x, y }, item.symbol);
      }
      for (const item of colors) {
        const x = action === 'flipX' || action === 'rotate' ? rect.left + rect.right - item.x : item.x;
        const y = action === 'flipY' || action === 'rotate' ? rect.top + rect.bottom - item.y : item.y;
        paintKnitArea(draft, knitRect({ x, y }, { x, y }), item.color);
      }
    }
    model.current.doc = draft;
    onCommit(draft);
    return true;
  }

  function runContextAction(action: string) {
    setJoinMenu(null);
    if (action === 'copy') copySelectedMarks();
    else if (action === 'cut') { if (copySelectedMarks()) deleteSelectedMarks(); }
    else if (action === 'duplicate') pasteSelectedMarks(true);
    else if (action === 'paste') pasteSelectedMarks(false);
    else if (action === 'delete') deleteSelectedMarks();
    else if (action === 'inc' || action === 'dec') onJoin!(action);
    else if (action === 'unlink') onJoin!(null);
    else if (['flipX', 'flipY', 'rotate', 'toggle'].includes(action)) transformKnitSelection(action);
    canvas.current!.focus({ preventScroll: true });
  }

  function onContextMenu(event: ReactMouseEvent) {
    if ((!free && !knit) || tool !== 'select' || !selection.length) return;
    const point = pointAt(event);
    const index = !point ? -1 : free ? nearestCrochetMark(doc, point, 0.48, protectedMarks(doc)) : point.y * doc.width + point.x;
    if (!selection.includes(index)) return;
    event.preventDefault();
    setJoinMenu({ x: event.clientX, y: event.clientY, selection });
  }

  function closeJoinMenu() {
    setJoinMenu(null);
    canvas.current!.focus({ preventScroll: true });
  }

  function onJoinMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeJoinMenu();
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll('button')];
    const index = items.indexOf(event.target as HTMLButtonElement);
    const next: Record<string, number> = {
      Home: 0,
      End: items.length - 1,
      ArrowUp: (index - 1 + items.length) % items.length,
      ArrowDown: (index + 1) % items.length,
    };
    items[next[event.key]].focus({ preventScroll: true });
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLCanvasElement>) {
    const frame = geometry.current?.frame;
    if (!frame) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (showShortcuts) setShowShortcuts(false);
      else if (tool === 'repeat') { repeatSource.current = null; repeatAnchor.current = null; redraw(); }
      else if ((free || knit) && tool === 'select') onSelect([], false);
      else if (tool === 'motif') setTool('brush');
      return;
    }
    if (event.key === '?' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      setShowShortcuts(true);
      return;
    }
    if ((free || knit) && tool === 'select' && selection.length && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      const { width, height } = geometry.current!;
      const bounds = canvas.current!.getBoundingClientRect();
      const mark = free ? doc.marks[selection[0]] : { x: selection[0] % doc.width, y: Math.floor(selection[0] / doc.width) };
      setJoinMenu({
        x: bounds.left + (frame.x + mark.x * frame.stepX) * bounds.width / width,
        y: bounds.top + (frame.y + mark.y * frame.stepY) * bounds.height / height,
        selection,
      });
      return;
    }
    const command = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (command && ['a', 'c', 'x', 'v', 'd'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      if (key === 'a' && free) {
        const protectedIndices = protectedMarks(doc);
        onSelect(doc.marks.flatMap((mark, index) => protectedIndices.has(index) ? [] : [index]), false);
      }
      if (key === 'a' && knit) onSelect(Array.from({ length: doc.width * doc.height }, (_, index) => index), false);
      if (key === 'c') copySelectedMarks();
      if (key === 'x') { if (copySelectedMarks()) deleteSelectedMarks(); }
      if (key === 'v') pasteSelectedMarks(false);
      if (key === 'd') pasteSelectedMarks(true);
      redraw();
      return;
    }
    if (command && ['=', '+', '-', '0'].includes(event.key)) {
      event.preventDefault();
      if (event.key === '0') setZoom(1);
      else stepZoom(event.key === '-' ? -1 : 1);
      return;
    }
    if (!command && !event.altKey && ['e', 'v', 'b'].includes(key)) {
      if (key === 'e') { setTool('brush'); onSelect([], false); }
      if (key === 'v' && (free || knit)) setTool('select');
      if (key === 'b' && knit) setTool('knit-color');
      return;
    }
    const vector = vectors[event.key];
    const mark = ['Enter', ' ', 'Backspace', 'Delete'].includes(event.key);
    if (!vector && !mark) return;
    event.preventDefault();
    if ((free || knit) && selection.length && ['Backspace', 'Delete'].includes(event.key)) {
      deleteSelectedMarks();
      redraw();
      return;
    }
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
      if (!erase && tool === 'select') return;
      if (!erase && free && pickOrPlace(point)) return;
      if (tool === 'repeat') {
        if (!erase && repeatAnchor.current) {
          repeatSource.current = includeWholeKnitSymbols(doc as KnitDoc, knitRect(repeatAnchor.current, point));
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

  const stepZoom = (delta: number) => setZoom(value => zoomLevels[Math.max(0, Math.min(zoomLevels.length - 1, zoomLevels.indexOf(value) + delta))]);
  const linkedSelection = free && selection.some(index => doc.marks[index]?.joinId);
  const contextItems = [
    ['copy', '복사'], ['cut', '잘라내기'], ['duplicate', '복제'],
    ...((clipboard.current?.items?.length || clipboard.current?.colors?.length) ? [['paste', '붙여넣기']] : []), ['delete', '삭제'],
    ...(canJoin ? [['inc', '늘림으로 연결'], ['dec', '줄임으로 연결']] : []),
    ...(linkedSelection ? [['unlink', '연결 해제']] : []),
    ...(knit ? [['flipX', '좌우 반전'], ['flipY', '상하 반전'], ['rotate', '180° 회전'], ['toggle', '겉뜨기·안뜨기 전환']] : []),
  ];

  return (
    <div className="canvas-shell">
      <div className="canvas-toolbar" aria-label="도안 편집 도구">
        <div className="toolbar-group">
          <IconButton label={doc.type === 'color' ? '색칠' : '기호 배치'} icon="brush" aria-pressed={tool === 'brush'} onClick={() => setTool('brush')} />
          <IconButton label="지우개" icon="eraser" aria-pressed={tool === 'erase'} onClick={() => setTool('erase')} />
          {knit && <IconButton label="대바늘 배색" icon="paint" aria-pressed={tool === 'knit-color'} onClick={() => setTool('knit-color')} />}
          {knit && <IconButton label="무늬 반복" icon="copy" aria-pressed={tool === 'repeat'} onClick={() => setTool('repeat')} />}
          {(free || knit) && <IconButton label={free ? '기호 선택' : '칸 선택'} icon="select" aria-pressed={tool === 'select'} onClick={() => setTool('select')} />}
          {doc.type === 'color' && <IconButton label="좌우 대칭" icon="mirror" aria-pressed={doc.mirror} onClick={toggleMirror} />}
          {free && <IconButton label="격자에 맞추기" icon="crosshair" aria-pressed={snap} onClick={() => setSnap(!snap)} />}
          <span className="toolbar-divider" />
          <IconButton label="실행 취소" icon="undo" disabled={!hasUndo} onClick={undo} />
          <IconButton label="다시 실행" icon="redo" disabled={!hasRedo} onClick={redo} />
          <button type="button" className="shortcut-help-button" title="단축키 도움말 (?)" aria-label="단축키 도움말" onClick={() => setShowShortcuts(true)}>?</button>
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
            onContextMenu={onContextMenu}
            onPointerDown={event => {
              if (event.button !== 0 || stroke.current) return;
              const point = pointAt(event);
              if (!point) return;
              event.preventDefault();
              canvas.current!.focus({ preventScroll: true });
              if ((free || knit) && tool === 'select') {
                canvas.current!.setPointerCapture(event.pointerId);
                cursor.current = point;
                stroke.current = { tool: 'select', start: point, point, pointer: event.pointerId, additive: event.shiftKey };
                redraw();
                return;
              }
              if (free && pickOrPlace(point)) return;
              canvas.current!.setPointerCapture(event.pointerId);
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
                symbol: tool === 'knit-color' ? knitPaint : symbol, area, originalColors: area ? (doc as KnitDoc).knitColors : null,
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
              onClick={event => { if (event.detail === 0) repeatOnce(side as RepeatSide); }}
              onPointerDown={event => {
                if (event.button !== 0 || stroke.current || !repeatSource.current) return;
                event.preventDefault();
                canvas.current!.setPointerCapture(event.pointerId);
                stroke.current = { tool: 'repeat', side: side as RepeatSide, point: pointAt(event, true), pointer: event.pointerId };
              }} />)}
          </div>}
          </div>
        </div>
      </div>
      <div className="canvas-status"><span ref={dimension} id="chart-dim" /><span ref={status} id="chart-hint" /></div>
      {activeJoinMenu && createPortal(
        <div className="crochet-join-menu" ref={joinMenuRef} role="menu" aria-label="선택한 기호 편집"
          onKeyDown={onJoinMenuKeyDown} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setJoinMenu(null);
          }}>
          {contextItems.map(([action, label]) => (
            <button key={action} type="button" role="menuitem" tabIndex={-1} onClick={() => runContextAction(action)}>{label}</button>
          ))}
        </div>, document.body)}
      {showShortcuts && createPortal(
        <div className="shortcut-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowShortcuts(false); }}>
          <section className="shortcut-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcut-heading" onKeyDown={event => {
            if (event.key === 'Escape') { event.preventDefault(); setShowShortcuts(false); }
          }}>
            <div className="shortcut-dialog-head"><h2 id="shortcut-heading">편집 단축키</h2><button autoFocus type="button" aria-label="닫기" onClick={() => setShowShortcuts(false)}>×</button></div>
            <dl>
              <div><dt>기호 배치 도구</dt><dd><kbd>E</kbd></dd></div>
              {(free || knit) && <div><dt>{free ? '기호' : '칸'} 선택 도구</dt><dd><kbd>V</kbd></dd></div>}
              {(free || knit) && <div><dt>드래그 선택에 더하기</dt><dd><kbd>Shift</kbd> + 드래그</dd></div>}
              {knit && <div><dt>대바늘 배색 도구</dt><dd><kbd>B</kbd></dd></div>}
              <div><dt>캔버스 커서 이동</dt><dd><kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd></dd></div>
              <div><dt>현재 도구 입력</dt><dd><kbd>Enter</kbd></dd></div>
              <div><dt>기호·칸 삭제</dt><dd><kbd>Delete</kbd></dd></div>
              {(free || knit) && <div><dt>전체 선택 · 복사 · 잘라내기 · 붙여넣기 · 복제</dt><dd><kbd>⌘/Ctrl</kbd> + <kbd>A</kbd>/<kbd>C</kbd>/<kbd>X</kbd>/<kbd>V</kbd>/<kbd>D</kbd></dd></div>}
              <div><dt>실행 취소 · 다시 실행</dt><dd><kbd>⌘/Ctrl</kbd> + <kbd>Z</kbd> · <kbd>Shift</kbd> + <kbd>Z</kbd></dd></div>
              <div><dt>확대 · 축소 · 배율 초기화</dt><dd><kbd>⌘/Ctrl</kbd> + <kbd>+</kbd>/<kbd>−</kbd>/<kbd>0</kbd></dd></div>
              {(free || knit) && <div><dt>{free ? '기호 연결·편집 메뉴' : '선택 칸 편집 메뉴'}</dt><dd><kbd>우클릭</kbd> 또는 <kbd>Shift</kbd> + <kbd>F10</kbd></dd></div>}
              <div><dt>도움말 · 선택 해제</dt><dd><kbd>?</kbd> · <kbd>Esc</kbd></dd></div>
            </dl>
            <p>단축키는 차트 캔버스에 포커스가 있을 때 동작합니다.</p>
          </section>
        </div>, document.body)}
    </div>
  );
}
