import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { COLOR_LIMIT, CROCHET, CROCHET_CATEGORIES, KNIT, KNIT_CATEGORIES, PAPER_BLOCK_LIMIT, PAPER_TEXT_LIMIT, TYPES, crochetGeometry, isPaper } from '../lib/patterns';
import { drawChart, symbolInk } from '../lib/chart';
import { GAUGE_MAX, GAUGE_MIN, colorGauge, finishedSizeCm, validGaugeCount } from '../lib/color-gauge';
import { COLOR_GRID_MAX, colorFrame, colorGaugeField, colorTechnique } from '../lib/color-edit';
import { planPaperPages, renderPaperPage, resolveBlockChart } from '../lib/print';
import Icon from './icon';
import { IconButton } from './controls';
import { CrochetTools } from './crochet-tools';
import { KnitColors } from './knit-tools';
import { ColorBorderSettings, ColorPalette, ColorTechniqueSettings } from './color-tools';
import type { CrochetEditing } from './crochet-tools';
import type { ColorFrame } from '../lib/color-edit';
import type { PaperPlan } from '../lib/print';
import type { ChartDoc, ColorDoc, CustomSymbol, Doc, Gauge, PaperDoc } from '../lib/types';

interface HeaderProps {
  paper: boolean;
  mode: (paper: boolean) => void;
  status: string;
  onAccount: () => void;
  onManage: () => void;
  onExport: (() => void) | null;
  busy: boolean;
  hasDocument: boolean;
}
interface SidebarProps {
  docs: Doc[];
  selected: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
}
interface DocumentHeadingProps {
  doc: Doc;
  inputRef: RefObject<HTMLInputElement | null>;
  onTitle: (title: string) => void;
}
interface ChartToolsProps {
  doc: ChartDoc;
  symbol: string;
  crochetEditing: CrochetEditing | null;
  knitTool: string;
  knitPaint: string | null | undefined;
  onKnitPaint: (id: string | null) => void;
  onKnitRow: () => void;
  onSymbol: (id: string) => void;
  onEditColor: (id: string | null) => void;
  onSize: (width: number, height: number) => void;
  onGauge: (gauge: Gauge | null) => void;
  onRing: (count: number, radius: number) => void;
  onImport: () => void;
  onPaper: () => void;
  onColorTechnique: (technique: string) => void;
  onColorFrame: (frame: ColorFrame) => void;
  onAssistant?: () => void;
  onPatternFile?: () => void;
  onPreview: () => void;
}
interface PaperPreviewProps {
  doc: PaperDoc;
  docs: Doc[];
  page: number;
  setPage: (page: number) => void;
  hasUndo?: boolean;
  hasRedo?: boolean;
  undo?: () => void;
  redo?: () => void;
}
interface PaperToolsProps {
  doc: PaperDoc;
  docs: Doc[];
  onAddText: () => void;
  onAddChart: () => void;
  onPhoto: (file: File | undefined) => void;
  onWrite: (id: string, text: string) => void;
  onMove: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onTranslate: () => void;
}

export function Header({ paper, mode, status, onAccount, onManage, onExport, busy, hasDocument }: HeaderProps) {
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
        <IconButton label="계정과 공유" icon="cloud" onClick={onAccount} />
        {hasDocument && <>
          <IconButton label="작업 관리" icon="more" onClick={onManage} />
          {onExport && <button type="button" className="primary-button export-button" disabled={busy} onClick={onExport}>
            <Icon name="download" size={17} /><span>{busy ? '내보내는 중…' : '내보내기'}</span>
          </button>}
        </>}
      </div>
    </header>
  );
}

function Thumbnail({ doc }: { doc: Doc }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const ctx = canvas.current.getContext('2d')!;
    ctx.fillStyle = '#fffef9';
    ctx.fillRect(0, 0, 72, 72);
    drawChart(ctx, doc as ChartDoc, { x: 6, y: 6, width: 60, height: 60 }, { axes: false, mini: true });
  }, [doc]);
  return (
    <span className={'thumbnail thumbnail-' + doc.type}>
      {isPaper(doc) || doc.type === 'apparel' ? <Icon name={TYPES[doc.type].icon} size={20} /> : <canvas ref={canvas} width={72} height={72} aria-hidden="true" />}
    </span>
  );
}

export function Sidebar({ docs, selected, onOpen, onNew }: SidebarProps) {
  const renderItems = (records: Doc[]) => records.map(doc => (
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

export function DocumentHeading({ doc, inputRef, onTitle }: DocumentHeadingProps) {
  const type = TYPES[doc.type];
  return (
    <div className="document-heading">
      <div className="document-kicker"><Icon name={type.icon} size={16} />{type.document}</div>
      <div className="document-title">
        <input id="title-input" ref={inputRef} maxLength={100} aria-label="작업 제목" value={doc.title} placeholder="제목 없음" onChange={event => onTitle(event.target.value)} />
        <IconButton label="제목 편집" icon="pencil" onClick={() => { inputRef.current!.focus(); inputRef.current!.select(); }} />
      </div>
    </div>
  );
}

function SymbolSample({ symbol, custom }: { symbol: string; custom?: CustomSymbol }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    ctx.clearRect(0, 0, 44, 44);
    symbolInk(ctx, symbol, 22, 22, 39, 0, custom);
  }, [symbol, custom]);
  return <canvas ref={canvas} width={44} height={44} aria-hidden="true" />;
}

const cmFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });

function ColorGaugeSettings({ doc, onGauge }: { doc: ColorDoc; onGauge: (gauge: Gauge | null) => void }) {
  const countLabel = colorTechnique(doc) === 'filet' ? '모눈 칸 수' : '코 수';
  const applied = colorGauge(doc);
  const appliedStitches = applied?.stitches;
  const appliedRows = applied?.rows;
  const [stitches, setStitches] = useState(String(appliedStitches ?? ''));
  const [rows, setRows] = useState(String(appliedRows ?? ''));

  useEffect(() => {
    setStitches(value => Number(value) === appliedStitches ? value : String(appliedStitches ?? ''));
    setRows(value => Number(value) === appliedRows ? value : String(appliedRows ?? ''));
  }, [appliedStitches, appliedRows]);

  function applyIfComplete(stitchValue: string, rowValue: string) {
    const gauge = { stitches: Number(stitchValue), rows: Number(rowValue) };
    if (validGaugeCount(gauge.stitches) && validGaugeCount(gauge.rows)) onGauge(gauge);
  }

  const invalid = [stitches, rows].some(value => value !== '' && !validGaugeCount(Number(value)));
  const size = finishedSizeCm(doc);
  return (
    <section className="inspector-section" aria-labelledby="color-gauge-heading">
      <div className="section-head"><h3 id="color-gauge-heading">게이지</h3></div>
      <div className="size-fields">
        <label>10cm당 {countLabel}
          <input type="number" min={GAUGE_MIN} max={GAUGE_MAX} step="any" placeholder="20" value={stitches}
            onChange={event => { const value = event.target.value; setStitches(value); applyIfComplete(value, rows); }} />
        </label>
        <label>10cm당 단 수
          <input type="number" min={GAUGE_MIN} max={GAUGE_MAX} step="any" placeholder="28" value={rows}
            onChange={event => { const value = event.target.value; setRows(value); applyIfComplete(stitches, value); }} />
        </label>
      </div>
      {invalid && <p className="gauge-hint" role="alert">{countLabel}와 단 수는 {GAUGE_MIN}~{GAUGE_MAX} 사이로 입력하세요.</p>}
      {!invalid && !size && <p className="gauge-hint">두 값을 입력하면 격자 비율과 예상 완성 크기가 표시됩니다.</p>}
      {!invalid && size && (!stitches || !rows) && <p className="gauge-hint">두 값이 채워지면 새 게이지가 적용됩니다.</p>}
      {size && <div className="gauge-result">
        <output aria-label="예상 완성 크기">
          <span>예상 완성 크기</span>
          <strong>가로 {cmFormatter.format(size.width)} cm · 세로 {cmFormatter.format(size.height)} cm</strong>
        </output>
        <button type="button" className="soft-button gauge-clear" onClick={() => {
          setStitches('');
          setRows('');
          onGauge(null);
        }}>게이지 지우기</button>
      </div>}
    </section>
  );
}

export function ChartTools({ doc, symbol, crochetEditing, knitTool, knitPaint, onKnitPaint, onKnitRow, onSymbol, onEditColor, onSize, onGauge, onRing, onImport, onPaper, onColorTechnique, onColorFrame, onAssistant, onPatternFile, onPreview }: ChartToolsProps) {
  const [symbolSearch, setSymbolSearch] = useState('');
  const [openCategory, setOpenCategory] = useState('기본');
  const colorDoc = doc.type === 'color' ? doc : null;
  const frame = colorDoc ? colorFrame(colorDoc) : null;
  const filet = doc.type === 'color' && colorTechnique(doc) === 'filet';
  const frameKey = frame && [frame.width, frame.height, ...Object.values(frame.border)].join(':');
  const geometry = doc.type === 'crochet' ? crochetGeometry(doc) : null;
  const maxRadius = geometry ? Math.floor(Math.min(geometry.cx, geometry.cy, geometry.height - geometry.cy)) - 1 : 8;
  const symbolCategories = doc.type === 'knit' ? KNIT_CATEGORIES : CROCHET_CATEGORIES;
  const symbolMatchCount = symbolCategories.reduce((total, category) => total + category.symbols.filter(([id, name]) => !symbolSearch || (name + ' ' + id).toLowerCase().includes(symbolSearch.toLowerCase())).length, 0);
  return (
    <aside className="inspector" aria-label="편집 설정">
      <div className="inspector-top"><h2>편집 설정</h2></div>
      {colorDoc ? <ColorPalette doc={colorDoc} symbol={symbol} onSymbol={onSymbol} onEditColor={onEditColor} />
        : <section className="inspector-section">
          <div className="section-head"><h3>뜨개 기호</h3><span className="symbol-count">{Object.keys(doc.type === 'knit' ? KNIT : CROCHET).length}개</span></div>
          <label className="symbol-search"><input type="search" aria-label="기호 검색" value={symbolSearch} placeholder="기호 이름 검색" onChange={event => setSymbolSearch(event.target.value)} /></label>
          <div className="symbol-categories">
            {symbolCategories.map(category => {
              const visible = category.symbols.filter(([id, name]) => !symbolSearch || (name + ' ' + id).toLowerCase().includes(symbolSearch.toLowerCase()));
              if (!visible.length) return null;
              const open = symbolSearch ? true : openCategory === category.name;
              return <section className="symbol-category" key={category.name}>
                <button type="button" className="symbol-category-toggle" aria-expanded={open} onClick={() => setOpenCategory(open ? '' : category.name)}>
                  <span>{category.name}</span><small>{visible.length}</small><Icon name={open ? 'down' : 'right'} size={14} />
                </button>
                {open && <div className="symbols">{visible.map(([id, name]) => (
                  <button key={id} type="button" title={name} className="symbol-button" aria-pressed={symbol === id} onClick={() => onSymbol(id)}>
                    <SymbolSample symbol={id} /><span>{name}</span>
                  </button>
                ))}</div>}
              </section>;
            })}
            {symbolSearch && !symbolMatchCount && <p className="symbol-empty">일치하는 기호가 없습니다.</p>}
          </div>
        </section>}
      {colorDoc && <ColorTechniqueSettings doc={colorDoc} onTechnique={onColorTechnique} />}
      {crochetEditing && doc.type === 'crochet' && <>
        <section className="inspector-section">
          <div className="section-head"><h3>내 기호</h3>
            <IconButton label="사용자 기호 만들기" icon="plus" onClick={crochetEditing.newSymbol} />
          </div>
          {crochetEditing.customSymbols.length > 0 && <div className="symbols">
            {crochetEditing.customSymbols.map(custom => (
              <button key={custom.id} type="button" className="symbol-button" aria-pressed={symbol === custom.id} onClick={() => onSymbol(custom.id)}>
                <SymbolSample symbol={custom.id} custom={custom} /><span>{custom.name}</span>
              </button>
            ))}
          </div>}
        </section>
        <CrochetTools doc={doc} editing={crochetEditing} />
      </>}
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
              <label>반지름<input aria-label="원형 단 반지름" required type="number" name="radius" min={0.5} max={maxRadius} step={0.5} defaultValue={Math.min(maxRadius, 2 + doc.rings)} /></label>
            </div>
            <button type="submit" className="soft-button full"><Icon name="plus" size={15} />원형 단 추가</button>
          </form>
        </> : <>
          <div className="section-head"><h3>{frame ? '모티프 크기' : '격자 크기'}</h3></div>
          <form key={frameKey || doc.width + ':' + doc.height} onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const width = Number(fields.get('width'));
            const height = Number(fields.get('height'));
            if (frame) onColorFrame({ width, height, border: frame.border });
            else onSize(width, height);
          }}>
            <div className="size-fields">
              <label>{filet ? '모눈 칸 수' : '코 수'}
                <input required type="number" name="width" min={2} max={COLOR_GRID_MAX - (frame ? doc.width - frame.width : 0)}
                  step={1} defaultValue={frame?.width ?? doc.width} />
              </label>
              <label>단 수
                <input required type="number" name="height" min={2} max={COLOR_GRID_MAX - (frame ? doc.height - frame.height : 0)}
                  step={1} defaultValue={frame?.height ?? doc.height} />
              </label>
            </div>
            <button type="submit" className="soft-button full">크기 적용</button>
          </form>
        </>}
      </section>
      {doc.type === 'knit' && <KnitColors doc={doc} tool={knitTool} paint={knitPaint}
        onPaint={onKnitPaint} onEdit={onEditColor} canAdd={doc.palette.length < COLOR_LIMIT} />}
      {colorDoc && frame && <>
        <ColorBorderSettings key={frameKey} frame={frame} filet={filet} onApply={onColorFrame} />
        <ColorGaugeSettings key={colorGaugeField(colorDoc)} doc={colorDoc} onGauge={onGauge} />
      </>}
      <div className="inspector-end">
        <button type="button" className="soft-button full" onClick={onPreview}>
          <Icon name="knit" size={17} />편물 3D 미리보기
        </button>
        {onPatternFile && <button type="button" className="soft-button full" onClick={onPatternFile}>
          <Icon name="page" size={17} />도안 파일 가져오기
        </button>}
        {onAssistant && <button type="button" className="soft-button full" onClick={onAssistant}>
          <Icon name="pencil" size={17} />문장으로 도안 편집
        </button>}
        {crochetEditing && <button className="soft-button full" type="button" onClick={crochetEditing.openTemplates}>
          <Icon name="ring" size={17} />코바늘 템플릿<span className="button-tail"><Icon name="right" size={15} /></span>
        </button>}
        {doc.type === 'knit' && <button className="soft-button full" type="button" onClick={onKnitRow}>
          <Icon name="pencil" size={17} />단별 뜨는 법 입력<span className="button-tail"><Icon name="right" size={15} /></span>
        </button>}
        <button className="soft-button full pattern-link" type="button" onClick={onImport}>
          <Icon name={doc.type === 'color' ? 'image' : 'page'} size={17} />
          {doc.type === 'color' ? '이미지·글자 변환' : '서술 도안 가져오기'}
          <span className="button-tail"><Icon name="right" size={15} /></span>
        </button>
        <a className="soft-button full pattern-link" href="#written-pattern">
          <Icon name="page" size={17} />{doc.type === 'color' ? '단별 배색 순서 보기' : '단별 뜨는 법 보기'}
          <span className="button-tail"><Icon name="down" size={15} /></span>
        </a>
        <button className="soft-button full" type="button" onClick={onPaper}>
          <Icon name="page" size={17} />페이퍼에 넣기<span className="button-tail"><Icon name="right" size={15} /></span>
        </button>
      </div>
    </aside>
  );
}

export function PaperPreview({ doc, docs, page, setPage, hasUndo, hasRedo, undo, redo }: PaperPreviewProps) {
  const [pages, setPages] = useState<PaperPlan>([]);
  const viewport = useRef<HTMLDivElement>(null);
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
    viewport.current!.replaceChildren(canvas);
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

export function PaperTools({ doc, docs, onAddText, onAddChart, onPhoto, onWrite, onMove, onRemove, onTranslate }: PaperToolsProps) {
  const file = useRef<HTMLInputElement>(null);
  const labels = { text: '텍스트', chart: '도안', image: '사진' };
  const full = doc.blocks.length >= PAPER_BLOCK_LIMIT;
  return (
    <aside className="inspector paper-inspector" aria-label="페이퍼 내용">
      <div className="inspector-top"><h2>페이퍼 내용</h2></div>
      <div className="paper-add">
        <button type="button" className="soft-button" disabled={full} onClick={onAddText}><Icon name="plus" size={16} />텍스트</button>
        <button type="button" className="soft-button" disabled={full} onClick={onAddChart}><Icon name="grid" size={15} />도안</button>
        <button type="button" className="soft-button" disabled={full} onClick={() => file.current!.click()}><Icon name="image" size={15} />사진</button>
        <input type="file" id="photo-input" accept="image/*" ref={file} hidden onChange={event => {
          const image = event.target.files![0];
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
              {block.type === 'text' && <textarea data-block-text={block.id} aria-label={'텍스트 블록 ' + (index + 1)} lang={doc.language}
                value={block.text} maxLength={PAPER_TEXT_LIMIT} rows={4} placeholder="재료, 게이지, 뜨는 순서 등을 적으세요."
                onChange={event => onWrite(block.id, event.target.value)} />}
              {chart && <p className="block-caption"><Icon name={TYPES[chart.type].icon} size={16} /><span>{chart.title || '제목 없음'}</span></p>}
              {block.type === 'image' && <img className="block-image" src={block.src} alt="첨부 사진" />}
            </div>
          );
        })}
        {!doc.blocks.length && <p className="muted empty-blocks">텍스트, 도안 또는 사진을 추가하세요.</p>}
        {full && <p className="muted empty-blocks">페이퍼당 블록은 최대 {PAPER_BLOCK_LIMIT}개입니다.</p>}
      </div>
      <div className="inspector-end">
        <button type="button" className="soft-button full" onClick={onTranslate}>
          <Icon name="translate" size={17} />문서 번역<span className="button-tail"><Icon name="right" size={15} /></span>
        </button>
      </div>
    </aside>
  );
}
