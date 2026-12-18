import Icon from './icon';

export default function WrittenPattern({ doc, pattern, onReadingChange, onPaper }) {
  const color = doc.type === 'color';
  return (
    <section className="written-pattern" id="written-pattern" aria-labelledby="written-pattern-title">
      <div className="written-pattern-head">
        <div>
          <h2 id="written-pattern-title">{color ? '단별 배색 순서' : '단별 뜨는 법'}</h2>
          {pattern.readingMode && <label className="written-pattern-mode">
            <span>읽는 방식</span>
            <select value={pattern.readingMode} onChange={event => onReadingChange(event.target.value)}>
              <option value="flat">왕복뜨기</option>
              <option value="round">원형뜨기</option>
            </select>
          </label>}
        </div>
        <button type="button" className="soft-button" disabled={!pattern.rows.length} onClick={onPaper}>
          <Icon name="page" size={17} />{color ? '배색 순서를 페이퍼에 넣기' : '뜨는 법을 페이퍼에 넣기'}
        </button>
      </div>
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
