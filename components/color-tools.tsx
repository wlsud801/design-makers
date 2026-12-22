import { useState } from 'react';
import type { CSSProperties } from 'react';
import { COLOR_LIMIT } from '../lib/patterns';
import { COLOR_GRID_MAX, COLOR_GRID_MIN, COLOR_TECHNIQUES, colorCoverage, colorTechnique, validColorFrame } from '../lib/color-edit';
import { IconButton } from './controls';
import Icon from './icon';
import type { ColorFrame } from '../lib/color-edit';
import type { ColorBorder, ColorDoc } from '../lib/types';

interface ColorPaletteProps {
  doc: ColorDoc;
  symbol: string;
  onSymbol: (id: string) => void;
  onEditColor: (id: string | null) => void;
}
interface ColorBorderSettingsProps {
  frame: ColorFrame;
  filet: boolean;
  onApply: (frame: ColorFrame) => void;
}

const percentage = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 2 });

export function ColorPalette({ doc, symbol, onSymbol, onEditColor }: ColorPaletteProps) {
  const { counts, total, blank } = colorCoverage(doc);
  const emptyLabel = colorTechnique(doc) === 'filet' ? '빈 모눈' : '미지정';
  return <section className="inspector-section" aria-labelledby="color-palette-heading">
    <div className="section-head">
      <h3 id="color-palette-heading">실 색상</h3>
      <IconButton label="실 색상 추가" icon="plus" disabled={doc.palette.length >= COLOR_LIMIT} onClick={() => onEditColor(null)} />
    </div>
    <div className="palette">{doc.palette.map(color => {
      const count = counts.get(color.id)!;
      const shareId = 'palette-share-' + color.id;
      return <div key={color.id} className={'palette-row' + (symbol === color.id ? ' selected' : '')}>
        <button type="button" className="palette-pick" aria-pressed={symbol === color.id} aria-describedby={shareId} onClick={() => onSymbol(color.id)}>
          <span className="swatch" style={{ '--swatch': color.hex } as CSSProperties} />
          <span>{color.name}</span>
          <small className="palette-metrics">
            <span>{count}칸</span>
            <span id={shareId} className="palette-percentage" aria-hidden="true">전체의 {percentage.format(count / total)}</span>
          </small>
        </button>
        <button type="button" className="palette-edit" title={color.name + ' 편집'} aria-label={color.name + ' 편집'} onClick={() => onEditColor(color.id)}>
          <Icon name="more" size={15} />
        </button>
      </div>;
    })}</div>
    <p className="color-coverage">전체 {total}칸 · {emptyLabel} {blank}칸 ({percentage.format(blank / total)})</p>
  </section>;
}

export function ColorTechniqueSettings({ doc, onTechnique }: { doc: ColorDoc; onTechnique: (technique: string) => void }) {
  const technique = colorTechnique(doc);
  return <section className="inspector-section" aria-labelledby="color-technique-heading">
    <div className="section-head"><h3 id="color-technique-heading">뜨기 방식</h3></div>
    <select className="color-technique-picker" aria-labelledby="color-technique-heading" value={technique}
      onChange={event => onTechnique(event.target.value)}>
      {Object.entries(COLOR_TECHNIQUES).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
    </select>
    <p className="color-coverage">{COLOR_TECHNIQUES[technique].note}</p>
  </section>;
}

export function ColorBorderSettings({ frame, filet, onApply }: ColorBorderSettingsProps) {
  const [error, setError] = useState('');
  const { width, height, border } = frame;
  const extra = border.left + border.right + border.top + border.bottom;
  const columnUnit = filet ? '모눈 칸' : '코';
  return <section className="inspector-section" aria-labelledby="color-border-heading">
    <div className="section-head"><h3 id="color-border-heading">테두리 여유</h3></div>
    <form onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const next = {
        width, height,
        border: Object.fromEntries(Object.keys(border).map(key => [key, Number(values.get(key))])) as unknown as ColorBorder,
      };
      if (!validColorFrame(next)) {
        setError('여유를 포함해 가로·세로 각각 ' + COLOR_GRID_MAX + '칸까지 설정할 수 있습니다.');
        return;
      }
      setError('');
      onApply(next);
    }}>
      <div className="size-fields" onChange={() => setError('')}>
        {Object.entries({
          left: '왼쪽 ' + columnUnit + ' 수', right: '오른쪽 ' + columnUnit + ' 수',
          top: '위쪽 단 수', bottom: '아래쪽 단 수',
        }).map(([side, label]) => <label key={side}>{label}
          <input type="number" name={side} min={0} max={COLOR_GRID_MAX - COLOR_GRID_MIN} step={1} required defaultValue={border[side as keyof ColorBorder]} />
        </label>)}
      </div>
      {error && <p className="color-border-error" role="alert">{error}</p>}
      <div className="color-border-actions">
        <button type="submit" className="soft-button">여유 적용</button>
        {extra > 0 && <button type="button" className="soft-button"
          onClick={() => onApply({ width, height, border: { left: 0, right: 0, top: 0, bottom: 0 } })}>
          여유 제거
        </button>}
      </div>
    </form>
    <p className="color-coverage" aria-live="polite">여유 포함 {width + border.left + border.right}{filet ? '칸' : '코'} × {height + border.top + border.bottom}단</p>
  </section>;
}
