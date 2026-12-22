import { useState } from 'react';
import type { CSSProperties } from 'react';
import { applyKnitRow } from '../lib/pattern-import';
import { IconButton } from './controls';
import Icon from './icon';
import type { Cells, KnitDoc } from '../lib/types';

interface KnitColorsProps {
  doc: KnitDoc;
  tool: string;
  paint: string | null | undefined;
  onPaint: (id: string | null) => void;
  onEdit: (id: string | null) => void;
  canAdd: boolean;
}
interface KnitRowFormProps {
  doc: KnitDoc;
  onSave: (number: number, cells: Cells) => void;
  onCancel: () => void;
}

export function KnitColors({ doc, tool, paint, onPaint, onEdit, canAdd }: KnitColorsProps) {
  return <details className="inspector-section crochet-section knit-colors" open={tool === 'knit-color' ? true : undefined}>
    <summary><h3>차트 배색</h3></summary>
    <div className="crochet-panel">
      <div className="knit-palette">
        {doc.palette.map(color => (
          <div className="knit-swatch-slot" key={color.id}>
            <button type="button" className="knit-swatch" aria-label={color.name + ' 칠하기'} title={color.name}
              aria-pressed={tool === 'knit-color' && paint === color.id} onClick={() => onPaint(color.id)}>
              <span className="swatch" style={{ '--swatch': color.hex } as CSSProperties} />
            </button>
            <IconButton label={color.name + ' 색 편집'} icon="more" onClick={() => onEdit(color.id)} />
          </div>
        ))}
      </div>
      <div className="crochet-actions">
        <button type="button" className="soft-button" onClick={() => onEdit(null)} disabled={!canAdd}>
          <Icon name="plus" size={14} /> 색상 추가
        </button>
        <button type="button" className="soft-button" aria-pressed={tool === 'knit-color' && paint === null} onClick={() => onPaint(null)}>
          <Icon name="eraser" size={14} /> 배색 지우기
        </button>
      </div>
      <p className="crochet-help">Shift를 누른 채 드래그하면 사각형 영역을 칠합니다.</p>
    </div>
  </details>;
}

export function KnitRowForm({ doc, onSave, onCancel }: KnitRowFormProps) {
  const [error, setError] = useState('');
  return <form className="crochet-form" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const number = Number(fields.get('row'));
    const result = applyKnitRow(doc, number, String(fields.get('body')));
    if (result.error) { setError(result.error); return; }
    onSave(number, result.cells!);
  }}>
    <label>단 번호<input name="row" type="number" required min={1} max={doc.height} step={1} defaultValue={1}
      onChange={() => setError('')} /></label>
    <label>단의 뜨는 법
      <textarea name="body" rows={4} maxLength={5000} required placeholder="예: [겉뜨기 2코, 안뜨기 2코] 3회"
        onChange={() => setError('')} />
    </label>
    <p className="crochet-help">선택한 단의 기호를 바꿉니다. {doc.knitReading === 'round' ? '원형뜨기 방향' : '왕복뜨기의 겉면·안면 방향'}을 적용합니다.</p>
    {error && <p className="knit-row-error" role="alert">{error}</p>}
    <div className="dialog-buttons">
      <button type="button" className="soft-button" onClick={onCancel}>취소</button>
      <button type="submit" className="primary-button">단에 적용</button>
    </div>
  </form>;
}
