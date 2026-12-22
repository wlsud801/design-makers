import type { WrittenPatternResult } from '../lib/written-pattern';
import type { Doc, ReadingMode } from '../lib/types';
import Icon from './icon';

interface WrittenPatternProps {
  doc: Doc;
  pattern: WrittenPatternResult;
  onReadingChange: (value: ReadingMode) => void;
  onPaper: () => void;
  onCopy?: () => void;
}

export default function WrittenPattern({ doc, pattern, onReadingChange, onPaper, onCopy }: WrittenPatternProps) {
  const color = doc.type === 'color';
  const knittingCounts = pattern.knittingCounts;
  const mismatchCount = knittingCounts?.mismatches.length;
  return (
    <section className="written-pattern" id="written-pattern" aria-labelledby="written-pattern-title">
      <div className="written-pattern-head">
        <div>
          <h2 id="written-pattern-title">{color ? '단별 배색 순서' : '단별 뜨는 법'}</h2>
          {pattern.readingMode && <label className="written-pattern-mode">
            <span>읽는 방식</span>
            <select value={pattern.readingMode} onChange={event => onReadingChange(event.target.value as ReadingMode)}>
              <option value="flat">왕복뜨기</option>
              <option value="round">원형뜨기</option>
            </select>
          </label>}
        </div>
        <div className="written-pattern-actions">
          {onCopy && <button type="button" className="soft-button" disabled={!pattern.rows.length} onClick={onCopy}>
            <Icon name="copy" size={17} />뜨는 법 복사
          </button>}
          <button type="button" className="soft-button" disabled={!pattern.rows.length} onClick={onPaper}>
            <Icon name="page" size={17} />{color ? '배색 순서를 페이퍼에 넣기' : '뜨는 법을 페이퍼에 넣기'}
          </button>
        </div>
      </div>
      {knittingCounts && pattern.rows.length > 0 && <details className="knit-counts" open={(mismatchCount ?? 0) > 0 ? true : undefined}>
        <summary>코 수 확인 <span>{mismatchCount ? '불일치 ' + mismatchCount + '단' : knittingCounts.comparisons ? '불일치 없음' : '비교할 단 없음'}</span></summary>
        <p>연속으로 채운 두 단을 비교합니다. 뜨지 않는 칸에는 ‘코 없음’ 기호를 넣으세요.</p>
        {Object.entries(knittingCounts.counts).length > 0 && <ul>
          {Object.entries(knittingCounts.counts).map(([number, { input, output }]) => {
            const mismatch = knittingCounts.mismatches.find(row => row.number === Number(number));
            return <li key={number} className={mismatch ? 'has-mismatch' : undefined}>
              <strong>{number}단</strong>
              <span>필요 {input}코 · 뜬 후 {output}코{mismatch && ' · 이전 단에서 ' + mismatch.available + '코'}</span>
            </li>;
          })}
        </ul>}
      </details>}
      {pattern.rows.length ? <>
        <p className="written-pattern-note">{pattern.note}</p>
        <ul className="written-pattern-rows">
          {pattern.rows.map(row => (
            <li key={row.label}>
              <strong>{row.label}</strong>
              <span>{row.steps.join(', ')}</span>
            </li>
          ))}
        </ul>
      </> : <p className="written-pattern-note">{color
        ? '격자에 색을 칠하면 단별 배색 순서가 표시됩니다.'
        : '차트에 뜨개 기호를 넣으면 단별 뜨는 법이 여기에 표시됩니다.'}</p>}
    </section>
  );
}
