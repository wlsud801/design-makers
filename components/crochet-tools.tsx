import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { symbolInk } from '../lib/chart';
import { crochetRows } from '../lib/crochet-edit';
import { IconButton } from './controls';
import Icon from './icon';
import type { CrochetDoc, CrochetMotif, CrochetNumbers, LayerState, LibrarySymbol, Point, SymbolPath } from '../lib/types';

export type JoinType = 'inc' | 'dec' | null;
export interface CrochetEditing {
  selection: number[];
  customSymbols: LibrarySymbol[];
  motifs: CrochetMotif[];
  activeMotif?: CrochetMotif;
  canJoin: boolean;
  canUnlink: boolean;
  startSelection: () => void;
  selectLayer: (indices: number[]) => void;
  clearSelection: () => void;
  join: (type: JoinType) => void;
  pickMotif: (id: string) => void;
  newMotif: () => void;
  newSymbol: () => void;
  openTemplates: () => void;
  setLayer: (id: string, flag: keyof LayerState, value: boolean) => void;
  setNumbers: (patch: CrochetNumbers) => void;
}
interface CustomSymbolFormProps {
  onSave: (name: string, paths: SymbolPath[]) => void;
  onCancel: () => void;
}

export function CrochetTools({ doc, editing }: { doc: CrochetDoc; editing: CrochetEditing }) {
  const rows = crochetRows(doc);
  const numbers = doc.crochetNumbers;
  return <>
    <details className="inspector-section crochet-section" open>
      <summary><h3>선택한 코</h3><span>{editing.selection.length}개</span></summary>
      <div className="crochet-panel">
        {!editing.selection.length && <button type="button" className="soft-button full" onClick={editing.startSelection}>
          <Icon name="select" size={15} /> 코 선택하기
        </button>}
        {editing.selection.length > 0 && <>
          {!editing.canJoin && editing.selection.length > 1 && <p className="crochet-help">같은 단에서 이웃한 기호를 고르면 연결할 수 있습니다.</p>}
          <div className="crochet-actions">
            <button type="button" className="soft-button" disabled={!editing.canJoin} onClick={() => editing.join('inc')}>늘림으로 연결</button>
            <button type="button" className="soft-button" disabled={!editing.canJoin} onClick={() => editing.join('dec')}>줄임으로 연결</button>
            {editing.canUnlink && <button type="button" className="soft-button" onClick={() => editing.join(null)}>연결 해제</button>}
            <button type="button" className="soft-button" onClick={editing.clearSelection}>선택 해제</button>
          </div>
          <button type="button" className="soft-button full" disabled={editing.selection.length < 2} onClick={editing.newMotif}>모티프로 저장</button>
        </>}
      </div>
    </details>
    <details className="inspector-section crochet-section">
      <summary><h3>단 레이어</h3><span>{rows.length}개</span></summary>
      {rows.length ? <ul className="crochet-layers">
        {rows.map(({ id, label, entries }) => {
          const state = doc.crochetLayers?.[id];
          return <li key={id}>
            <button type="button" className="crochet-layer-name" aria-label={label + ' 전체 선택'}
              disabled={state?.locked || state?.hidden} onClick={() => editing.selectLayer(entries.map(({ index }) => index))}>{label}</button>
            <label><input type="checkbox" checked={!state?.hidden} aria-label={label + ' 표시'}
              onChange={event => editing.setLayer(id, 'hidden', !event.target.checked)} />표시</label>
            <label><input type="checkbox" checked={Boolean(state?.locked)} aria-label={label + ' 잠금'}
              onChange={event => editing.setLayer(id, 'locked', event.target.checked)} />잠금</label>
          </li>;
        })}
      </ul> : <p className="crochet-help">기호를 놓으면 단 레이어가 생깁니다.</p>}
    </details>
    <details className="inspector-section crochet-section">
      <summary><h3>단 번호</h3></summary>
      <div className="crochet-panel">
        <label className="crochet-check">
          <input type="checkbox" checked={Boolean(numbers?.visible)}
            onChange={event => editing.setNumbers({ visible: event.target.checked })} />차트 옆에 단 번호 표시
        </label>
        {numbers?.visible && <div className="size-fields">
          <label>표시 주기 (단)
            <select value={numbers.interval ?? 1} onChange={event => editing.setNumbers({ interval: Number(event.target.value) })}>
              {[1, 2, 3, 5, 10].map(value => <option key={value} value={value}>{value}단마다</option>)}
            </select>
          </label>
          <label>차트와 거리
            <select value={numbers.offset ?? 4} onChange={event => editing.setNumbers({ offset: Number(event.target.value) })}>
              <option value={4}>좁게</option><option value={12}>보통</option><option value={24}>넓게</option>
            </select>
          </label>
        </div>}
      </div>
    </details>
    <details className="inspector-section crochet-section" open={editing.activeMotif ? true : undefined}>
      <summary><h3>내 모티프</h3><span>{editing.motifs.length}개</span></summary>
      {editing.motifs.length ? <div className="crochet-panel">
        {editing.motifs.map(motif => <button type="button" className="soft-button full crochet-motif" key={motif.id}
          aria-pressed={editing.activeMotif?.id === motif.id} onClick={() => editing.pickMotif(motif.id)}>
          <Icon name="copy" size={15} /><span>{motif.name}</span><small>{motif.marks.length}개</small>
        </button>)}
      </div> : <p className="crochet-help">기호를 2개 이상 선택하고 모티프로 저장하세요.</p>}
    </details>
  </>;
}

const drawingTools = { pen: '펜', line: '선', circle: '원' };
const distance = (start: Point, end: Point) => Math.hypot(end.x - start.x, end.y - start.y);

export function CustomSymbolForm({ onSave, onCancel }: CustomSymbolFormProps) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SymbolPath['kind']>('pen');
  const [paths, setPaths] = useState<SymbolPath[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const draft = useRef<{ pointer: number; path: SymbolPath } | null>(null);

  function draw() {
    const board = canvas.current;
    if (!board) return;
    const ctx = board.getContext('2d')!;
    ctx.clearRect(0, 0, board.width, board.height);
    const mid = board.width / 2;
    ctx.strokeStyle = '#dde6dd';
    ctx.beginPath();
    ctx.moveTo(mid, 0);
    ctx.lineTo(mid, board.height);
    ctx.moveTo(0, mid);
    ctx.lineTo(board.width, mid);
    ctx.stroke();
    const visible = draft.current ? [...paths, draft.current.path] : paths;
    symbolInk(ctx, '', mid, mid, board.width, 0, { paths: visible });
  }

  useEffect(draw);

  function point(event: PointerEvent) {
    const box = canvas.current!.getBoundingClientRect();
    const limit = (value: number) => Math.min(0.44, Math.max(-0.44, value));
    return { x: limit((event.clientX - box.left) / box.width - 0.5), y: limit((event.clientY - box.top) / box.height - 0.5) };
  }

  function move(event: PointerEvent) {
    const current = draft.current;
    if (!current || current.pointer !== event.pointerId) return;
    const next = point(event);
    const { kind: mode, points } = current.path;
    if (mode === 'pen') {
      if (distance(points.at(-1)!, next) > 0.006 && points.length < 600) points.push(next);
    } else if (mode === 'line') points[1] = next;
    else {
      const start = points[0];
      const maxRadius = 0.44 - Math.max(Math.abs(start.x), Math.abs(start.y));
      const scale = Math.min(1, maxRadius / Math.max(distance(start, next), 0.0001));
      points[1] = { x: start.x + (next.x - start.x) * scale, y: start.y + (next.y - start.y) * scale };
    }
    draw();
  }

  return <form className="crochet-form" onSubmit={event => {
    event.preventDefault();
    if (name.trim() && paths.length) onSave(name.trim(), paths);
  }}>
    <label>기호 이름<input required maxLength={24} value={name} onChange={event => setName(event.target.value)} /></label>
    <div className="crochet-actions" aria-label="그리기 도구">
      {Object.entries(drawingTools).map(([value, label]) => <button type="button" key={value} className="soft-button"
        aria-pressed={kind === value} onClick={() => setKind(value as SymbolPath['kind'])}>{label}</button>)}
      <IconButton label="마지막 획 취소" icon="undo" disabled={!paths.length} onClick={() => setPaths(items => items.slice(0, -1))} />
    </div>
    <canvas className="custom-symbol-board" ref={canvas} width={240} height={240} aria-label="사용자 기호 그리기 영역"
      onPointerDown={event => {
        if (event.button !== 0 || draft.current || paths.length >= 40) return;
        canvas.current!.setPointerCapture(event.pointerId);
        draft.current = { pointer: event.pointerId, path: { kind, points: [point(event)] } };
        draw();
      }}
      onPointerMove={move}
      onPointerUp={event => {
        if (draft.current?.pointer !== event.pointerId) return;
        move(event);
        const { path } = draft.current;
        draft.current = null;
        if (path.kind === 'pen' || (path.points.length > 1 && distance(path.points[0], path.points[1]) > 0.01)) {
          setPaths(items => [...items, path]);
        } else draw();
      }}
      onLostPointerCapture={() => {
        if (!draft.current) return;
        draft.current = null;
        draw();
      }} />
    <p className="crochet-help">원은 중심에서 바깥쪽으로 드래그해 그립니다. 기호 하나에 최대 40획을 저장할 수 있습니다.</p>
    <div className="dialog-buttons">
      <button type="button" className="soft-button" onClick={onCancel}>취소</button>
      <button type="submit" className="primary-button" disabled={!name.trim() || !paths.length}>기호 저장</button>
    </div>
  </form>;
}

export function MotifNameForm({ onSave, onCancel }: { onSave: (name: string) => void; onCancel: () => void }) {
  return <form className="crochet-form" onSubmit={event => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (name) onSave(name);
  }}>
    <label>모티프 이름<input name="name" required maxLength={32} /></label>
    <div className="dialog-buttons">
      <button type="button" className="soft-button" onClick={onCancel}>취소</button>
      <button type="submit" className="primary-button">모티프 저장</button>
    </div>
  </form>;
}
