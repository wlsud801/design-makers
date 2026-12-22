import { useState } from 'react';
import type { FormEvent } from 'react';
import { importWrittenPattern } from '../lib/pattern-import';
import type { ImportError, PatternChartType } from '../lib/pattern-import';
import type { CrochetDoc, KnitDoc, ReadingMode } from '../lib/types';
import Icon from './icon';

interface PatternImportFormProps {
  initialType?: string;
  onImport: (doc: KnitDoc | CrochetDoc) => void;
  onCancel: () => void;
}

const EXAMPLES = {
  knit: '1단: 겉뜨기 2코, 안뜨기 2코\n2단: [안뜨기, 겉뜨기] 2회',
  crochet: '원형 1단: 사슬뜨기 6코\n원형 2단: [짧은뜨기, 늘림] 3회',
};

export default function PatternImportForm({ initialType, onImport, onCancel }: PatternImportFormProps) {
  const [type, setType] = useState<PatternChartType>(initialType === 'crochet' ? 'crochet' : 'knit');
  const [mode, setMode] = useState<'auto' | ReadingMode>('auto');
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<ImportError[]>([]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = importWrittenPattern(text, { type, mode });
    if (result.doc) onImport(result.doc);
    else setErrors(result.errors);
  }

  return (
    <form className="pattern-import-form" onSubmit={submit}>
      <div className="pattern-import-options">
        <label>도안 종류<select value={type} onChange={event => { setType(event.target.value as PatternChartType); setMode('auto'); setErrors([]); }}>
          <option value="knit">대바늘</option>
          <option value="crochet">코바늘</option>
        </select></label>
        <label>뜨기 방식<select value={mode} onChange={event => { setMode(event.target.value as 'auto' | ReadingMode); setErrors([]); }}>
          <option value="auto">자동</option>
          <option value="flat">{type === 'knit' ? '왕복뜨기' : '평면뜨기'}</option>
          <option value="round">원형뜨기</option>
        </select></label>
      </div>
      <label className="pattern-import-input">서술 도안
        <textarea rows={8} value={text} placeholder={EXAMPLES[type]}
          aria-describedby="pattern-import-help" aria-invalid={Boolean(errors.length)}
          onChange={event => { setText(event.target.value); if (errors.length) setErrors([]); }} />
      </label>
      <p id="pattern-import-help">한 줄에 한 단씩 붙여넣으세요. {type === 'knit'
        ? '겉뜨기·안뜨기나 k2·p2 같은 표기를 쓸 수 있습니다.'
        : '원형 도안은 ‘원형 1단’처럼 쓰거나 위에서 원형뜨기를 선택하세요.'}</p>
      {errors.length > 0 && <div className="pattern-import-errors" role="alert">
        <ul>{errors.slice(0, 6).map(({ line, message }, index) => (
          <li key={index}>{line && <strong>{line}번째 줄 · </strong>}{message}</li>
        ))}</ul>
        {errors.length > 6 && <p>그 외 {errors.length - 6}곳도 확인해 주세요.</p>}
      </div>}
      <div className="dialog-buttons">
        <button type="button" className="soft-button" onClick={onCancel}>취소</button>
        <button type="submit" className="primary-button"><Icon name="grid" size={16} />차트로 변환</button>
      </div>
    </form>
  );
}
