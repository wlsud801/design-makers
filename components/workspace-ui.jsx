import { useEffect, useRef, useState } from 'react';
import { CROCHET, KNIT, TYPES, isPaper } from '../lib/patterns';
import { drawChart, symbolInk } from '../lib/chart';
import { planPaperPages, renderPaperPage, resolveBlockChart } from '../lib/print';
import Icon from './icon';
import { IconButton } from './controls';

export function Header({ paper, mode, status, onManage, onExport, busy, hasDocument }) {
  return (
    <header className="topbar">
      <button type="button" className="brand" aria-label="뜨개 작업실, 도안 편집기" onClick={() => mode(false)}>
        <span className="brand-mark"><Icon name="logo" size={23} /></span><span>뜨개 작업실</span>
      </button>
      <nav className="topnav" aria-label="작업 모드">
        <button type="button" aria-current={!paper ? 'page' : undefined} onClick={() => mode(false)}><Icon name="grid" size={17} />도안 편집기</button>
        <button type="button" aria-current={paper ? 'page' : undefined} onClick={() => mode(true)}><Icon name="page" size={17} />페이퍼</button>
      </nav>
      <div className="top-actions">
        <span id="save-status" role="status" className={'save-status' + (status === '저장 실패' ? ' save-error' : '')}>
          <Icon name="save" size={15} /><span>{status}</span>
        </span>
        {hasDocument && <>
          <IconButton label="작업 관리" icon="more" onClick={onManage} />
          <button type="button" className="primary-button export-button" disabled={busy} onClick={onExport}>
            <Icon name="download" size={17} /><span>{busy ? '내보내는 중…' : '내보내기'}</span>
          </button>
        </>}
      </div>
    </header>
  );
}

function Thumbnail({ doc }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!canvas.current) return;
    const ctx = canvas.current.getContext('2d');
    ctx.fillStyle = '#fffef9';
    ctx.fillRect(0, 0, 72, 72);
    drawChart(ctx, doc, { x: 6, y: 6, width: 60, height: 60 }, { axes: false, mini: true });
  }, [doc]);
  return (
    <span className={'thumbnail thumbnail-' + doc.type}>
      {isPaper(doc) ? <Icon name="page" size={20} /> : <canvas ref={canvas} width={72} height={72} aria-hidden="true" />}
    </span>
  );
}

export function Sidebar({ docs, selected, onOpen, onNew }) {
  const renderItems = records => records.map(doc => (
    <button type="button" key={doc.id} className={'work-item' + (selected === doc.id ? ' active' : '')}
      aria-current={selected === doc.id ? 'page' : undefined} onClick={() => onOpen(doc.id)}>
      <Thumbnail doc={doc} />
      <span className="work-label"><strong>{doc.title || '제목 없음'}</strong><span>{TYPES[doc.type].document}</span></span>
    </button>
  ));
  const charts = docs.filter(doc => !isPaper(doc));
  const papers = docs.filter(isPaper);
  return (
    <aside className="sidebar" aria-label="내 작업">
      <div className="sidebar-top"><h2>내 작업</h2><IconButton label="새 작업" icon="plus" onClick={onNew} /></div>
      <div className="shelf">
        <div className="shelf-title">도안 <span>{charts.length}</span></div>
        {charts.length ? renderItems(charts) : <p className="muted shelf-empty">저장한 도안이 없습니다.</p>}
        <div className="shelf-title papers-title">페이퍼 <span>{papers.length}</span></div>
        {papers.length ? renderItems(papers) : <p className="muted shelf-empty">저장한 페이퍼가 없습니다.</p>}
      </div>
      <button className="new-work soft-button" type="button" onClick={onNew}><Icon name="plus" size={17} />새 작업</button>
    </aside>
  );
}

export function DocumentHeading({ doc, inputRef, onTitle }) {
  const type = TYPES[doc.type];
  return (
    <div className="document-heading">
      <div className="document-kicker"><Icon name={type.icon} size={16} />{type.document}</div>
      <div className="document-title">
        <input id="title-input" ref={inputRef} maxLength={100} aria-label="작업 제목" value={doc.title} placeholder="제목 없음" onChange={event => onTitle(event.target.value)} />
        <IconButton label="제목 편집" icon="pencil" onClick={() => { inputRef.current.focus(); inputRef.current.select(); }} />
      </div>
    </div>
  );
}

function SymbolSample({ symbol }) {
  const canvas = useRef(null);
  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, 44, 44);
    symbolInk(ctx, symbol, 22, 22, 39);
  }, [symbol]);
  return <canvas ref={canvas} width={44} height={44} aria-hidden="true" />;
}

export function ChartTools({ doc, symbol, onSymbol, onEditColor, onSize, onRing, onPaper }) {
  const counts = {};
  if (doc.type === 'color') {
    for (const value of Object.values(doc.cells)) counts[value] = (counts[value] || 0) + 1;
  }
  return (
    <aside className="inspector" aria-label="편집 설정">
      <div className="inspector-top"><h2>편집 설정</h2></div>
      <section className="inspector-section">
        {doc.type === 'color' ? <>
          <div className="section-head">
            <h3>실 색상</h3>
            <IconButton label="실 색상 추가" icon="plus" disabled={doc.palette.length >= 18} onClick={() => onEditColor(null)} />
          </div>
          <div className="palette">{doc.palette.map(color => (
            <div key={color.id} className={'palette-row' + (symbol === color.id ? ' selected' : '')}>
              <button type="button" className="palette-pick" aria-pressed={symbol === color.id} onClick={() => onSymbol(color.id)}>
                <span className="swatch" style={{ '--swatch': color.hex }} /><span>{color.name}</span><small>{counts[color.id] || 0}칸</small>
              </button>
              <button type="button" className="palette-edit" title={color.name + ' 편집'} aria-label={color.name + ' 편집'} onClick={() => onEditColor(color.id)}>
                <Icon name="more" size={15} />
              </button>
            </div>
          ))}</div>
        </> : <>
          <div className="section-head"><h3>뜨개 기호</h3></div>
          <div className="symbols">{Object.entries(doc.type === 'knit' ? KNIT : CROCHET).map(([id, name]) => (
            <button key={id} type="button" className="symbol-button" aria-pressed={symbol === id} onClick={() => onSymbol(id)}>
              <SymbolSample symbol={id} /><span>{name}</span>
            </button>
          ))}</div>
        </>}
      </section>
      <section className="inspector-section">
        {doc.type === 'crochet' ? <>
          <div className="section-head"><h3>원형 단</h3><Icon name="ring" size={17} /></div>
          <form key={doc.id + ':' + doc.rings} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            onRing(Number(fields.get('count')), Number(fields.get('radius')));
          }}>
            <div className="size-fields">
              <label>코 수<input aria-label="원형 단 코 수" required type="number" name="count" min={3} max={72} step={1} defaultValue={12} /></label>
              <label>반지름<input aria-label="원형 단 반지름" required type="number" name="radius" min={0.5} max={8} step={0.5} defaultValue={Math.min(8, 2 + doc.rings)} /></label>
            </div>
            <button type="submit" className="soft-button full"><Icon name="plus" size={15} />원형 단 추가</button>
          </form>
        </> : <>
          <div className="section-head"><h3>격자 크기</h3></div>
          <form key={doc.id + ':' + doc.width + ':' + doc.height} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            onSize(Number(fields.get('width')), Number(fields.get('height')));
          }}>
            <div className="size-fields">
              <label>코 수<input required type="number" name="width" min={2} max={80} step={1} defaultValue={doc.width} /></label>
              <label>단 수<input required type="number" name="height" min={2} max={80} step={1} defaultValue={doc.height} /></label>
            </div>
            <button type="submit" className="soft-button full">크기 적용</button>
          </form>
        </>}
      </section>
      <div className="inspector-end">
        <button className="soft-button full" type="button" onClick={onPaper}>
          <Icon name="page" size={17} />페이퍼에 넣기<span className="button-tail"><Icon name="right" size={15} /></span>
        </button>
      </div>
    </aside>
  );
}

export function PaperPreview({ doc, docs, page, setPage, hasUndo, hasRedo, undo, redo }) {
  const [pages, setPages] = useState([]);
  const viewport = useRef(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      planPaperPages(doc, docs).then(plan => { if (active) setPages(plan); });
    }, 60);
    return () => { active = false; clearTimeout(timer); };
  }, [doc, docs]);
  const index = Math.min(page, Math.max(0, pages.length - 1));

  useEffect(() => {
    if (!pages.length) return;
    const canvas = renderPaperPage(doc, pages, index);
    canvas.setAttribute('aria-label', '페이퍼 ' + (index + 1) + '페이지');
    viewport.current.replaceChildren(canvas);
  }, [doc, pages, index]);

  return (
    <div className="canvas-shell">
      <div className="canvas-toolbar">
        <div className="toolbar-group paper-preview-label">
          <IconButton label="실행 취소" icon="undo" disabled={!hasUndo} onClick={undo} />
          <IconButton label="다시 실행" icon="redo" disabled={!hasRedo} onClick={redo} />
          <span className="toolbar-divider" />미리보기
        </div>
        <div className="zoom-controls">
          <IconButton label="이전 페이지" icon="left" disabled={index <= 0} onClick={() => setPage(index - 1)} />
          <span className="zoom-number">{index + 1} / {Math.max(pages.length, 1)}</span>
          <IconButton label="다음 페이지" icon="right" disabled={index >= pages.length - 1} onClick={() => setPage(index + 1)} />
        </div>
      </div>
      <div className="paper-viewport" id="paper-viewport" ref={viewport} aria-label="페이퍼 미리보기 이미지" />
      <div className="canvas-status"><span>A4</span><span>텍스트, 도안, 사진을 추가할 수 있습니다.</span></div>
    </div>
  );
}

export function PaperTools({ doc, docs, onAddText, onAddChart, onPhoto, onWrite, onMove, onRemove }) {
  const file = useRef(null);
  const labels = { text: '텍스트', chart: '도안', image: '사진' };
  const full = doc.blocks.length >= 40;
  return (
    <aside className="inspector paper-inspector" aria-label="페이퍼 내용">
      <div className="inspector-top"><h2>페이퍼 내용</h2></div>
      <div className="paper-add">
        <button type="button" className="soft-button" disabled={full} onClick={onAddText}><Icon name="plus" size={16} />텍스트</button>
        <button type="button" className="soft-button" disabled={full} onClick={onAddChart}><Icon name="grid" size={15} />도안</button>
        <button type="button" className="soft-button" disabled={full} onClick={() => file.current.click()}><Icon name="image" size={15} />사진</button>
        <input type="file" id="photo-input" accept="image/*" ref={file} hidden onChange={event => {
          const image = event.target.files[0];
          event.target.value = '';
          onPhoto(image);
        }} />
      </div>
      <div className="paper-blocks">
        {doc.blocks.map((block, index) => {
          const chart = block.type === 'chart' ? resolveBlockChart(block, docs) : null;
          return (
            <div className="paper-block" key={block.id}>
              <div className="block-head">
                <h3>{labels[block.type]}</h3>
                <div className="block-actions">
                  <IconButton label="블록 위로 이동" icon="up" disabled={!index} onClick={() => onMove(block.id, -1)} />
                  <IconButton label="블록 아래로 이동" icon="down" disabled={index === doc.blocks.length - 1} onClick={() => onMove(block.id, 1)} />
                  <IconButton label="블록 삭제" icon="x" onClick={() => onRemove(block.id)} />
                </div>
              </div>
              {block.type === 'text' && <textarea data-block-text={block.id} aria-label={'텍스트 블록 ' + (index + 1)}
                value={block.text} maxLength={10000} rows={4} placeholder="재료, 게이지, 뜨는 순서 등을 적으세요."
                onChange={event => onWrite(block.id, event.target.value)} />}
              {chart && <p className="block-caption"><Icon name={TYPES[chart.type].icon} size={16} /><span>{chart.title || '제목 없음'}</span></p>}
              {block.type === 'image' && <img className="block-image" src={block.src} alt="첨부 사진" />}
            </div>
          );
        })}
        {!doc.blocks.length && <p className="muted empty-blocks">텍스트, 도안 또는 사진을 추가하세요.</p>}
        {full && <p className="muted empty-blocks">페이퍼당 블록은 최대 40개입니다.</p>}
      </div>
    </aside>
  );
}
