'use client';

import { useEffect, useRef, useState } from 'react';
import { addRing, CROCHET, isPaper, KNIT, makeDoc, makeId, makeSample, resizeGrid } from '../lib/patterns';
import { readWorkspace, writeWorkspace } from '../lib/storage';
import { makeCanvas } from '../lib/chart';
import { canvasBlob, downloadFile, makePdf, planPaperPages, renderChartPage, renderPaperPage } from '../lib/print';
import { ChartTools, DocumentHeading, Header, PaperPreview, PaperTools, Sidebar } from './workspace-ui';
import ChartBoard from './chart-board';
import StudioDialog from './studio-dialog';
import Icon from './icon';

export default function Studio() {
  const [workspace, setWorkspace] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatus] = useState('작업실을 여는 중…');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const [tool, setTool] = useState('brush');
  const [brush, setBrush] = useState(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const model = useRef(null);
  const sequence = useRef(0);
  const timer = useRef(null);
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  const previousByMode = useRef({});
  const histories = useRef(new Map());
  const doc = workspace?.docs.find(item => item.id === workspace.selected);
  const brushes = doc?.type === 'color' ? doc.palette.map(item => item.id) : Object.keys(doc?.type === 'crochet' ? CROCHET : KNIT);
  const symbol = brushes.includes(brush) ? brush : brushes[0];

  function toast(text) {
    setNotice(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 2700);
  }

  function publish(next) {
    model.current = next;
    setWorkspace(next);
    const id = ++sequence.current;
    setStatus('저장 중…');
    writeWorkspace(next).then(() => {
      if (sequence.current === id) setStatus('이 브라우저에 저장됨');
    }, () => {
      if (sequence.current !== id) return;
      setStatus('저장 실패');
      toast('브라우저에 저장하지 못했습니다. 내보내기로 작업물을 보관하세요.');
    });
  }

  useEffect(() => {
    let active = true;
    readWorkspace().then(saved => {
      if (!active) return;
      const valid = saved && Array.isArray(saved.docs);
      const initial = valid ? saved : makeSample();
      if (!initial.docs.some(item => item.id === initial.selected)) initial.selected = initial.docs[0]?.id ?? null;
      if (valid) {
        model.current = initial;
        setWorkspace(initial);
        setStatus('이 브라우저에 저장됨');
      } else publish(initial);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; clearTimeout(timer.current); };
  }, []);

  const getDoc = id => model.current?.docs.find(item => item.id === id);
  const getActive = () => getDoc(model.current?.selected);

  function historyFor(id) {
    if (!histories.current.has(id)) histories.current.set(id, { undo: [], redo: [] });
    return histories.current.get(id);
  }

  function change(id, edit, undoable = true) {
    const current = getDoc(id);
    if (!current) return;
    const draft = structuredClone(current);
    edit(draft);
    if (undoable) {
      const history = historyFor(id);
      history.undo.push(current);
      if (history.undo.length > 35) history.undo.shift();
      history.redo.length = 0;
    }
    const { docs, selected } = model.current;
    publish({ docs: docs.map(item => item.id === id ? draft : item), selected });
  }

  function traverse(direction) {
    const active = getActive();
    if (!active) return;
    const history = historyFor(active.id);
    const previous = history[direction].pop();
    if (!previous) return;
    history[direction === 'undo' ? 'redo' : 'undo'].push(active);
    change(active.id, draft => {
      Object.assign(draft, structuredClone(previous), { title: active.title });
      if (isPaper(draft)) {
        for (const block of draft.blocks) {
          const live = active.blocks.find(item => item.id === block.id);
          if (block.type === 'text' && live) block.text = live.text;
        }
      }
    }, false);
  }

  function select(id, docs = model.current.docs) {
    if (model.current.selected !== id) {
      const active = getActive();
      if (active) previousByMode.current[isPaper(active) ? 'paper' : 'chart'] = active.id;
      setBrush(null);
      setTool('brush');
      setPage(0);
    }
    setDialog(null);
    publish({ docs, selected: id });
  }

  function create(type) {
    const next = makeDoc(type);
    select(next.id, [...model.current.docs, next]);
    requestAnimationFrame(() => { titleRef.current?.focus(); titleRef.current?.select(); });
  }

  function mode(paper) {
    const active = getActive();
    if (active && isPaper(active) === paper) return;
    const preferred = getDoc(previousByMode.current[paper ? 'paper' : 'chart']);
    const first = preferred || model.current.docs.find(item => isPaper(item) === paper);
    if (first) select(first.id);
    else if (paper) create('paper');
    else setDialog({ name: 'new' });
  }

  function attach(sourceId, paperId) {
    const chart = getDoc(sourceId);
    if (!chart || isPaper(chart)) return;
    const block = { id: makeId(), type: 'chart', source: chart.id, snapshot: structuredClone(chart) };
    if (paperId) {
      const paper = getDoc(paperId);
      if (!isPaper(paper) || paper.blocks.length >= 40) return;
      change(paper.id, draft => draft.blocks.push(block));
      select(paper.id);
    } else {
      const paper = makeDoc('paper', ((chart.title || '도안') + ' · 페이퍼').slice(0, 100));
      paper.blocks.push(block);
      select(paper.id, [...model.current.docs, paper]);
    }
    toast('페이퍼에 도안을 넣었습니다.');
  }

  function saveColor(id, name, hex) {
    const active = getActive();
    if (!active || active.type !== 'color') return;
    if (!name) { toast('실 이름을 입력하세요.'); return; }
    if (!id && active.palette.length >= 18) return;
    const key = id || makeId();
    change(active.id, draft => {
      const color = draft.palette.find(item => item.id === key);
      if (color) Object.assign(color, { name, hex });
      else draft.palette.push({ id: key, name, hex });
    });
    setBrush(key);
    setDialog(null);
  }

  function deleteDoc() {
    const active = getActive();
    if (!active) return;
    const docs = model.current.docs.filter(item => item.id !== active.id).map(item => {
      if (!isPaper(item) || !item.blocks.some(block => block.source === active.id)) return item;
      return { ...item, blocks: item.blocks.map(block => block.source === active.id ? { ...block, snapshot: structuredClone(active) } : block) };
    });
    histories.current.delete(active.id);
    select((docs.find(item => item.type === active.type) || docs[0])?.id ?? null, docs);
    toast('작업을 삭제했습니다.');
  }

  async function exportFile(type) {
    if (busy || !doc) return;
    const actual = structuredClone(doc);
    const docs = structuredClone(model.current.docs);
    setDialog(null);
    setBusy(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 24));
      const paper = isPaper(actual);
      const plans = paper ? await planPaperPages(actual, docs) : null;
      const index = paper ? Math.min(page, plans.length - 1) : 0;
      const renderPage = i => paper ? renderPaperPage(actual, plans, i, 2) : renderChartPage(actual, 2);
      const blob = type === 'pdf' ? await makePdf(paper ? plans.length : 1, renderPage)
        : await canvasBlob(renderPage(index), type === 'png' ? 'image/png' : 'image/jpeg', 0.95);
      const label = (actual.title || '제목 없음').replace(/[\u0000-\u001f<>:"/\\|?*]/g, '-').trim() || '뜨개-작업';
      downloadFile(blob, label + (paper && type !== 'pdf' ? '-' + (index + 1) + '쪽' : '') + '.' + type);
      toast(type.toUpperCase() + ' 파일을 만들었습니다.');
    } catch {
      toast('파일을 내보내지 못했습니다. 다시 시도하세요.');
    } finally {
      setBusy(false);
    }
  }

  async function addPhoto(file, id) {
    if (!file) return;
    if (file.size > 35 * 1024 * 1024) { toast('35MB 이하의 사진을 선택하세요.'); return; }
    const url = URL.createObjectURL(file);
    try {
      if (file.type && !file.type.startsWith('image/')) throw new Error('Invalid image type');
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const { canvas, ctx } = makeCanvas(width, height);
      ctx.drawImage(image, 0, 0, width, height);
      const paper = getDoc(id);
      if (!isPaper(paper) || paper.blocks.length >= 40) return;
      change(id, draft => draft.blocks.push({ id: makeId(), type: 'image', src: canvas.toDataURL('image/jpeg', 0.88) }));
      toast('사진을 추가했습니다.');
    } catch {
      toast('사진을 열 수 없습니다. PNG 또는 JPG 파일을 선택하세요.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (!workspace) return <p className="boot">{loadError ? '작업실을 열지 못했습니다. 페이지를 새로고침해 주세요.' : '작업실을 여는 중…'}</p>;

  const paper = isPaper(doc);
  const history = doc ? historyFor(doc.id) : null;
  const historyProps = {
    undo: () => traverse('undo'),
    redo: () => traverse('redo'),
    hasUndo: Boolean(history?.undo.length),
    hasRedo: Boolean(history?.redo.length),
  };
  const actions = {
    create, attach, saveColor, exportFile, deleteDoc,
    newDialog: () => setDialog({ name: 'new' }),
    confirmDelete: () => setDialog({ name: 'delete' }),
    duplicate: () => {
      const active = getActive();
      const copy = { ...structuredClone(active), id: makeId(), title: (active.title || '제목 없음').slice(0, 94) + ' 복사본' };
      select(copy.id, [...model.current.docs, copy]);
    },
  };
  const onKeyDown = event => {
    if (dialog || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
    if ((event.metaKey || event.ctrlKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      traverse(event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo');
    }
  };

  return (
    <div onKeyDown={onKeyDown}>
      <Header paper={paper} mode={mode} status={status} hasDocument={Boolean(doc)} busy={busy}
        onManage={() => setDialog({ name: 'manage' })} onExport={() => setDialog({ name: 'export' })} />
      <main className="layout">
        <Sidebar docs={workspace.docs} selected={workspace.selected} onOpen={id => select(id)} onNew={actions.newDialog} />
        {doc ? <>
          <section className={'workspace ' + (paper ? 'paper-workspace' : 'chart-workspace')} aria-label={paper ? '페이퍼 편집기' : '도안 편집기'}>
            <DocumentHeading doc={doc} inputRef={titleRef} onTitle={title => change(doc.id, draft => { draft.title = title; }, false)} />
            {paper ? <PaperPreview key={doc.id} doc={doc} docs={workspace.docs} page={page} setPage={setPage} {...historyProps} />
              : <ChartBoard key={doc.id} doc={doc} tool={tool} symbol={symbol} setTool={setTool} {...historyProps}
                onCommit={next => change(next.id, draft => {
                  if (next.type === 'crochet') draft.marks = next.marks;
                  else draft.cells = next.cells;
                })}
                toggleMirror={() => change(doc.id, draft => { draft.mirror = !draft.mirror; })} />}
          </section>
          {paper ? <PaperTools doc={doc} docs={workspace.docs}
            onAddText={() => {
              const id = makeId();
              change(doc.id, draft => draft.blocks.push({ id, type: 'text', text: '' }));
              requestAnimationFrame(() => document.querySelector('[data-block-text="' + id + '"]')?.focus());
            }}
            onAddChart={() => setDialog({ name: 'insert' })}
            onPhoto={file => addPhoto(file, doc.id)}
            onWrite={(id, text) => change(doc.id, draft => { draft.blocks.find(item => item.id === id).text = text; }, false)}
            onMove={(id, delta) => change(doc.id, draft => {
              const index = draft.blocks.findIndex(item => item.id === id);
              if (index < 0 || index + delta < 0 || index + delta >= draft.blocks.length) return;
              const [block] = draft.blocks.splice(index, 1);
              draft.blocks.splice(index + delta, 0, block);
            })}
            onRemove={id => change(doc.id, draft => { draft.blocks = draft.blocks.filter(item => item.id !== id); })} />
            : <ChartTools doc={doc} symbol={symbol} onSymbol={id => { setBrush(id); setTool('brush'); }}
              onEditColor={id => setDialog({ name: 'color', id })}
              onSize={(width, height) => {
                if (width !== doc.width || height !== doc.height) change(doc.id, draft => resizeGrid(draft, width, height));
              }}
              onRing={(count, radius) => change(doc.id, draft => addRing(draft, symbol, count, radius))}
              onPaper={() => setDialog({ name: 'attach' })} />}
        </> : <section className="workspace empty-workspace">
          <h1>첫 도안을 만들어 보세요</h1>
          <button type="button" className="primary-button" onClick={actions.newDialog}><Icon name="plus" size={17} />새 작업</button>
        </section>}
      </main>
      <StudioDialog state={dialog} doc={doc} docs={workspace.docs} dialogRef={dialogRef} close={() => setDialog(null)} actions={actions} />
      <div id="notice" role="status" aria-live="polite" className={notice ? 'visible' : ''}>{notice}</div>
    </div>
  );
}
