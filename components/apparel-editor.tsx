import { useEffect, useMemo, useRef, useState } from 'react';
import { draftGarment, fits, garmentShapes, measurementFields, necklines, sizePresets } from '../lib/apparel';
import { IconButton } from './controls';
import type { ApparelLayer, ApparelSettings, Fit, GarmentPiece, GarmentShape, Measurements, Neckline } from '../lib/apparel';
import type { ApparelDoc } from '../lib/types';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (number: number) => void;
  unit?: string;
}
interface ApparelEditorProps {
  doc: ApparelDoc;
  onChange: (settings: ApparelSettings) => void;
  onVersion: () => void;
  onRestore: (settings: ApparelSettings) => void;
  onPreview?: () => void;
  undo: () => void;
  redo: () => void;
  hasUndo: boolean;
  hasRedo: boolean;
}

const values = (number: number) => Number(number.toFixed(1));
const sizeLabels = { chest: '가슴 여유 조정', armhole: '진동 여유 조정', arm: '위팔 여유 조정' };

function GarmentCanvas({ pieces, layers, view }: { pieces: GarmentPiece[]; layers: ApparelLayer[]; view: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const visible = layers.filter(layer => !layer.hidden).flatMap(layer => {
      const piece = pieces.find(item => item.id === layer.id);
      return piece ? [{ layer, piece }] : [];
    });
    ctx.fillStyle = '#fffef9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!visible.length) return;
    const width = visible.reduce((sum, { piece }) => sum + piece.width + 6, 6);
    const height = Math.max(...visible.map(({ piece }) => piece.height));
    const scale = Math.min((canvas.width - 30) / width, (canvas.height - 82) / height);
    let offset = (canvas.width - width * scale) / 2 + 6 * scale;
    for (const { layer, piece } of visible) {
      ctx.save();
      ctx.translate(offset, 35);
      if (layer.flip) { ctx.translate(piece.width * scale, 0); ctx.scale(-1, 1); }
      ctx.strokeStyle = layer.color;
      ctx.fillStyle = layer.color + '60';
      const draw = (x: number, y: number): [number, number] => [x * scale, y * scale];
      if (view === 'chart') {
        const xScale = piece.width * scale / Math.max(1, piece.stitches);
        const yScale = piece.height * scale / piece.rows;
        for (const [index, bands] of piece.bands.entries()) {
          const y = (piece.rows - index - 1) * yScale;
          ctx.fillStyle = index % 2 ? layer.color + '60' : layer.color + '85';
          for (const [left, right] of bands) ctx.fillRect(left * xScale, y, (right - left) * xScale, Math.max(1, yScale));
          if (xScale >= 3 && yScale >= 3) for (const [left, right] of bands) {
            for (let i = left; i < right; i++) ctx.strokeRect(i * xScale, y, xScale, yScale);
          }
        }
      } else {
        ctx.lineWidth = 2;
        ctx.beginPath();
        piece.points.forEach(([x, y], index) => index ? ctx.lineTo(...draw(x, y)) : ctx.moveTo(...draw(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      if (piece.rib) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, (piece.height - piece.rib) * scale);
        ctx.lineTo(piece.width * scale, (piece.height - piece.rib) * scale);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.font = '600 17px system-ui';
      ctx.fillStyle = '#28433b';
      ctx.fillText(layer.name + (layer.id === 'sleeve' ? ' × 2' : ''), offset + piece.width * scale / 2, piece.height * scale + 63);
      offset += (piece.width + 6) * scale;
    }
  }, [pieces, layers, view]);
  return <canvas ref={ref} width={920} height={570} aria-label={view === 'chart' ? '부위별 뜨개 차트' : '앞판, 뒤판, 소매 제도'} />;
}

function NumberField({ label, value, min, max, onChange, unit = 'cm' }: NumberFieldProps) {
  return <label>{label} ({unit})<input type="number" min={min} max={max} step="any" defaultValue={value}
    key={value} onBlur={event => {
      if (event.currentTarget.value === '') { event.currentTarget.value = String(value); return; }
      const number = event.currentTarget.valueAsNumber;
      if (Number.isFinite(number) && number >= min && number <= max) onChange(number);
      else event.currentTarget.value = String(value);
    }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
}

export default function ApparelEditor({ doc, onChange, onVersion, onRestore, onPreview, undo, redo, hasUndo, hasRedo }: ApparelEditorProps) {
  const settings = doc.apparel;
  const pieces = useMemo(() => draftGarment(settings), [settings]);
  const [view, setView] = useState('outline');
  const update = (patch: Partial<ApparelSettings>) => onChange({ ...settings, ...patch });
  function layerUpdate(id: string, patch: Partial<ApparelLayer>) {
    update({ layers: settings.layers.map(layer => layer.id === id ? { ...layer, ...patch } : layer) });
  }
  function moveLayer(index: number) {
    const layers = [...settings.layers];
    if (index < 1) return;
    [layers[index - 1], layers[index]] = [layers[index], layers[index - 1]];
    update({ layers });
  }
  const dimension = (key: keyof Measurements, label: string, min: number, max: number) => <NumberField key={key} label={label} min={min} max={max} value={settings.measurements[key]}
    onChange={number => update({ measurements: { ...settings.measurements, [key]: number } })} />;
  const field = (key: 'stitches' | 'rows' | 'hem' | 'cuff', label: string, min: number, max: number, unit?: string) => <NumberField label={label} min={min} max={max} unit={unit} value={settings[key]}
    onChange={number => update({ [key]: number })} />;

  return <div className="apparel-editor">
    <div className="canvas-shell">
      <div className="canvas-toolbar">
        <div className="toolbar-group">
          <IconButton label="실행 취소" icon="undo" disabled={!hasUndo} onClick={undo} />
          <IconButton label="다시 실행" icon="redo" disabled={!hasRedo} onClick={redo} />
          <button type="button" className="soft-button" aria-pressed={view === 'outline'} onClick={() => setView('outline')}>제도</button>
          <button type="button" className="soft-button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>뜨개 차트</button>
          {onPreview && <button type="button" className="soft-button" onClick={onPreview}>3D 착용 미리보기</button>}
        </div>
      </div>
      <GarmentCanvas pieces={pieces} layers={settings.layers} view={view} />
    </div>
    <div className="apparel-controls">
      <section><h2>형태와 치수</h2>
        <div className="size-fields">
          <label>의류 형태<select value={settings.shape} onChange={e => update({ shape: e.target.value as GarmentShape })}>
            {Object.entries(garmentShapes).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
          <label>목선<select value={settings.neckline} onChange={e => update({ neckline: e.target.value as Neckline })}>
            {Object.entries(necklines).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
          <label>기본 사이즈<select value={settings.size} onChange={e => update({ size: e.target.value, measurements: { ...sizePresets[e.target.value] } })}>
            {Object.keys(sizePresets).map(size => <option key={size}>{size}</option>)}
          </select></label>
          <label>핏<select value={settings.fit} onChange={e => update({ fit: e.target.value as Fit })}>
            {Object.entries(fits).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select></label>
          {Object.entries(measurementFields).filter(([key]) => settings.shape !== 'vest' || !['upperArm', 'sleeveLength'].includes(key))
            .map(([key, [label, min, max]]) => dimension(key as keyof Measurements, label, min, max))}
        </div>
      </section>
      <section><h2>여유분과 게이지</h2><div className="size-fields">
        {Object.entries(sizeLabels).filter(([key]) => settings.shape !== 'vest' || key !== 'arm').map(([key, label]) =>
          <NumberField key={key} label={label} min={-8} max={35} value={settings.ease[key as keyof ApparelSettings['ease']]}
            onChange={number => update({ ease: { ...settings.ease, [key]: number } })} />)}
        {field('stitches', '10cm당 코', 2, 80, '코')}
        {field('rows', '10cm당 단', 2, 90, '단')}
        {field('hem', '밑단 고무단', 0, 18)}
        {settings.shape !== 'vest' && field('cuff', '소매 고무단', 0, 18)}
      </div></section>
      <section><h2>부위별 편집</h2>
        {settings.layers.map((layer, index) => {
          const piece = pieces.find(item => item.id === layer.id);
          if (!piece) return null;
          return <div className="apparel-layer" key={layer.id}>
            <strong>{layer.name}</strong>
            <span>{values(piece.width)} × {values(piece.height)} cm · 최대 {piece.stitches}코 × {piece.rows}단</span>
            <label><input type="checkbox" checked={!layer.hidden} onChange={e => layerUpdate(layer.id, { hidden: !e.target.checked })} /> 표시</label>
            <input type="color" aria-label={layer.name + ' 색상'} value={layer.color} onChange={e => layerUpdate(layer.id, { color: e.target.value })} />
            <button type="button" className="soft-button" aria-pressed={Boolean(layer.flip)} onClick={() => layerUpdate(layer.id, { flip: !layer.flip })}>좌우 뒤집기</button>
            <IconButton label={layer.name + ' 순서 올리기'} icon="up" disabled={index === 0} onClick={() => moveLayer(index)} />
            <details><summary>코 수 변화{piece.ribsRows ? ' · 고무단 ' + piece.ribsRows + '단' : ''}</summary>
              <ul>{piece.steps.map(step => <li key={step.row}>{step.row}단 · {step.count}코
                {step.delta !== 0 ? ' · ' + Math.abs(step.delta) + '코 ' + (step.delta > 0 ? '늘림' : '줄임') : ''}
                {step.arms > 1 ? ' · ' + step.arms + '구간' : ''}</li>)}</ul>
            </details>
          </div>;
        })}
      </section>
      <section><h2>제도 버전</h2>
        <button type="button" className="soft-button" onClick={onVersion}>현재 버전 저장</button>
        {doc.apparelVersions?.map(version => <div key={version.id} className="apparel-version">
          <time dateTime={version.time}>{new Date(version.time).toLocaleString('ko-KR')}</time>
          <button type="button" className="soft-button" onClick={() => onRestore(version.settings)}>이 버전 불러오기</button>
        </div>)}
      </section>
    </div>
  </div>;
}
