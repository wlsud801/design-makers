'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { addRing, COLOR_LIMIT, CROCHET, isPaper, KNIT, makeDoc, makeId, makeSample, PAPER_BLOCK_LIMIT, resizeGrid } from '../lib/patterns';
import { readWorkspace, writeWorkspace } from '../lib/storage';
import { makeCanvas } from '../lib/chart';
import { chartExchange, chartTypes } from '../lib/pattern-ai';
import { canJoinCrochetMarks, clearCrochetJoins, makeCrochetMotif, makeCrochetTemplate, placeCrochetMotif, preserveLegacyRounds, protectedMarks } from '../lib/crochet-edit';
import { COLOR_TECHNIQUES, colorGaugeField, colorTechnique, reframeColorGrid } from '../lib/color-edit';
import { canvasBlob, downloadFile, makePdf, planPaperPages, renderChartPage, renderPaperPage } from '../lib/print';
import { writtenPattern, writtenPatternTextBlocks } from '../lib/written-pattern';
import { ChartTools, DocumentHeading, Header, PaperPreview, PaperTools, Sidebar } from './workspace-ui';
import ChartBoard from './chart-board';
import StudioDialog from './studio-dialog';
import WrittenPattern from './written-pattern';
import ApparelEditor from './apparel-editor';
import Icon from './icon';
import type { CrochetEditing, JoinType } from './crochet-tools';
import type { DialogState, StudioActions } from './studio-dialog';
import type { ColorFrame } from '../lib/color-edit';
import type { PatternChart } from '../lib/pattern-ai';
import type { PaperPlan } from '../lib/print';
import type { ApparelDoc, ColorDoc, ColorTechnique, KnitDoc, TextBlock } from '../lib/types';
import type { ChartDoc, CrochetDoc, CrochetLibrary, CrochetMotif, Doc, DocType, GridDoc, LibrarySymbol, PaperBlock, PaperDoc, Point, Workspace } from '../lib/types';

interface DocHistory { undo: Doc[]; redo: Doc[] }

export default function Studio() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatus] = useState('작업실을 여는 중…');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState('');
  const [tool, setTool] = useState('brush');
  const [brush, setBrush] = useState<string | null>(null);
  const [knitPaint, setKnitPaint] = useState<string | null | undefined>(undefined);
  const [selection, setSelection] = useState<number[]>([]);
  const [motifId, setMotifId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const model = useRef<Workspace>(null!);
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const previousByMode = useRef<{ paper?: string; chart?: string }>({});
  const histories = useRef(new Map<string, DocHistory>());
  const doc = workspace?.docs.find(item => item.id === workspace.selected);
  const pattern = useMemo(() => writtenPattern(doc), [doc]);
  const writtenBlockCount = dialog?.written ? writtenPatternTextBlocks(doc, pattern).length : 0;
  const library = workspace?.crochetLibrary;
  const customSymbols = library?.symbols || [];
  const motifs = library?.motifs || [];
  const brushes = doc?.type === 'color' ? doc.palette.map(item => item.id)
    : doc?.type === 'crochet' ? [...Object.keys(CROCHET), ...customSymbols.map(item => item.id)] : Object.keys(KNIT);
  const symbol = brush !== null && brushes.includes(brush) ? brush : brushes[0];
  const custom = doc?.type === 'crochet' ? customSymbols.find(item => item.id === symbol) : undefined;
  const paint = doc?.type === 'knit' && knitPaint !== null
    ? (doc.palette.find(color => color.id === knitPaint) || doc.palette[0])?.id : null;
  const motif = tool === 'motif' ? motifs.find(item => item.id === motifId) : undefined;

  function toast(text: string) {
    setNotice(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 2700);
  }

  function publish(patch: Partial<Workspace>) {
    const next = { ...model.current, ...patch };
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

  const getDoc = (id: string | null | undefined) => model.current?.docs.find(item => item.id === id);
  const getActive = () => getDoc(model.current?.selected);

  function historyFor(id: string) {
    if (!histories.current.has(id)) histories.current.set(id, { undo: [], redo: [] });
    return histories.current.get(id)!;
  }

  function change<T extends Doc = Doc>(id: string, edit: (draft: T) => void, undoable = true) {
    const current = getDoc(id);
    if (!current) return;
    const draft = structuredClone(current);
    edit(draft as T);
    if (undoable) {
      const history = historyFor(id);
      history.undo.push(current);
      if (history.undo.length > 35) history.undo.shift();
      history.redo.length = 0;
    }
    const { docs, selected } = model.current;
    publish({ docs: docs.map(item => item.id === id ? draft : item), selected });
  }

  function traverse(direction: 'undo' | 'redo') {
    const active = getActive();
    if (!active) return;
    const history = historyFor(active.id);
    const previous = history[direction].pop();
    if (!previous) return;
    setSelection([]);
    history[direction === 'undo' ? 'redo' : 'undo'].push(active);
    change(active.id, draft => {
      if (!isPaper(draft)) {
        const fields = draft as unknown as Record<string, unknown>;
        for (const key of Object.keys(draft)) if (!Object.hasOwn(previous, key)) delete fields[key];
      }
      Object.assign(draft, structuredClone(previous), { title: active.title });
      if (draft.type === 'knit') draft.knitReading = (previous as typeof draft).knitReading || 'flat';
      if (isPaper(draft)) {
        for (const block of draft.blocks) {
          const live = (active as PaperDoc).blocks.find(item => item.id === block.id);
          if (block.type === 'text' && live) block.text = (live as typeof block).text;
        }
      }
    }, false);
  }

  function select(id: string | null, docs = model.current.docs, workspaceFields: Partial<Workspace> = {}) {
    if (model.current.selected !== id) {
      const active = getActive();
      if (active) previousByMode.current[isPaper(active) ? 'paper' : 'chart'] = active.id;
      setBrush(null);
      setKnitPaint(undefined);
      setTool('brush');
      setSelection([]);
      setMotifId(null);
      setPage(0);
    }
    setDialog(null);
    publish({ ...workspaceFields, docs, selected: id });
  }

  function create(type: DocType) {
    const next = makeDoc(type);
    select(next.id, [...model.current.docs, next]);
    requestAnimationFrame(() => { titleRef.current?.focus(); titleRef.current?.select(); });
  }

  function saveLibrary(key: keyof CrochetLibrary, item: LibrarySymbol | CrochetMotif) {
    const current = model.current.crochetLibrary;
    publish({ crochetLibrary: { ...current, [key]: [...(current?.[key] || []), item] } });
  }

  function pickMotif(id: string) {
    setMotifId(id);
    setTool('motif');
    setSelection([]);
    requestAnimationFrame(() => document.getElementById('board')?.focus());
  }

  function placeMotif(point: Point) {
    if (!motif) return;
    const next = placeCrochetMotif(getActive() as CrochetDoc, motif, point);
    if (typeof next === 'string') { toast(next); return; }
    commitChart(next);
  }

  function editableJoinIds(active: CrochetDoc, indices: number[]) {
    const ids = new Set(indices.map(index => active.marks[index]?.joinId).filter(Boolean) as string[]);
    const protectedIndices = protectedMarks(active);
    for (const index of protectedIndices) ids.delete(active.marks[index].joinId as string);
    return ids;
  }

  function joinStitches(type: JoinType) {
    const active = getActive();
    if (!active || active.type !== 'crochet') return;
    if (type && !canJoinCrochetMarks(active, selection)) return;
    const oldJoins = editableJoinIds(active, selection);
    if (!type && !oldJoins.size) return;
    if (type && selection.some(index => active.marks[index].joinId && !oldJoins.has(active.marks[index].joinId))) {
      toast('연결을 바꾸려면 연결된 단의 잠금을 해제하거나 다시 표시하세요.');
      return;
    }
    change<CrochetDoc>(active.id, draft => {
      preserveLegacyRounds(draft);
      clearCrochetJoins(draft.marks, oldJoins);
      if (type) {
        const joinId = makeId();
        for (const index of selection) Object.assign(draft.marks[index], { joinId, joinType: type });
      }
    });
    toast(type ? (type === 'inc' ? '늘림' : '줄임') + '으로 연결했습니다.' : '연결을 해제했습니다.');
  }

  function commitChart(next: ChartDoc) {
    setSelection([]);
    change(next.id, draft => {
      if (next.type === 'crochet') {
        const chart = draft as CrochetDoc;
        chart.marks = next.marks;
        chart.rings = next.rings;
        if (next.crochetLayers) chart.crochetLayers = next.crochetLayers;
      } else {
        (draft as GridDoc).cells = next.cells;
        if (next.type === 'knit' && next.knitColors) (draft as typeof next).knitColors = next.knitColors;
      }
    });
  }

  function mode(paper: boolean) {
    const active = getActive();
    if (active && isPaper(active) === paper) return;
    const preferred = getDoc(previousByMode.current[paper ? 'paper' : 'chart']);
    const first = preferred || model.current.docs.find(item => isPaper(item) === paper);
    if (first) select(first.id);
    else if (paper) create('paper');
    else setDialog({ name: 'new' });
  }

  function attach(sourceId: string, paperId?: string, written = false) {
    const chart = getDoc(sourceId);
    if (!chart || isPaper(chart) || chart.type === 'apparel') return;
    const blocks: PaperBlock[] = written
      ? writtenPatternTextBlocks(chart, writtenPattern(chart)).map(text => ({ id: makeId(), type: 'text', text }))
      : [{ id: makeId(), type: 'chart', source: chart.id, snapshot: structuredClone(chart) }];
    if (!blocks.length || blocks.length > PAPER_BLOCK_LIMIT) return;
    if (paperId) {
      const paper = getDoc(paperId);
      if (!isPaper(paper) || paper.blocks.length + blocks.length > PAPER_BLOCK_LIMIT) return;
      change<PaperDoc>(paper.id, draft => draft.blocks.push(...blocks));
      select(paper.id);
    } else {
      const paper = makeDoc('paper', ((chart.title || '도안') + ' · 페이퍼').slice(0, 100));
      paper.blocks.push(...blocks);
      select(paper.id, [...model.current.docs, paper]);
    }
    const content = written ? (chart.type === 'color' ? '배색 순서를' : '뜨는 법을') : '도안을';
    toast('페이퍼에 ' + content + ' 넣었습니다.');
  }

  function saveColor(id: string | null | undefined, name: string, hex: string) {
    const active = getActive() as GridDoc | undefined;
    if (!active || !['color', 'knit'].includes(active.type)) return;
    if (!name) { toast('실 이름을 입력하세요.'); return; }
    if (!id && active.palette.length >= COLOR_LIMIT) return;
    const key = id || makeId();
    change<GridDoc>(active.id, draft => {
      const color = draft.palette.find(item => item.id === key);
      if (color) Object.assign(color, { name, hex });
      else draft.palette.push({ id: key, name, hex });
    });
    if (active.type === 'knit') pickKnitPaint(key);
    else setBrush(key);
    setDialog(null);
  }

  function pickKnitPaint(id: string | null) {
    setKnitPaint(id);
    setTool('knit-color');
  }

  function applyColorFrame(id: string, frame: ColorFrame) {
    const active = getDoc(id);
    if (active?.type !== 'color') return;
    const next = { ...active };
    if (!reframeColorGrid(next, frame)) return;
    change<typeof next>(id, draft => {
      const { width, height, cells, colorBorder } = next;
      Object.assign(draft, { width, height, cells });
      if (colorBorder) draft.colorBorder = colorBorder;
      else delete draft.colorBorder;
    });
  }

  function deleteDoc() {
    const active = getActive();
    if (!active) return;
    const docs = model.current.docs.filter(item => item.id !== active.id).map(item => {
      if (!isPaper(item) || !item.blocks.some(block => block.type === 'chart' && block.source === active.id)) return item;
      return { ...item, blocks: item.blocks.map(block => block.type === 'chart' && block.source === active.id ? { ...block, snapshot: structuredClone(active as ChartDoc) } : block) };
    });
    histories.current.delete(active.id);
    select((docs.find(item => item.type === active.type) || docs[0])?.id ?? null, docs);
    toast('작업을 삭제했습니다.');
  }

  async function exportFile(type: string) {
    if (busy || !doc) return;
    const actual = structuredClone(doc);
    const docs = structuredClone(model.current.docs);
    setDialog(null);
    setBusy(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 24));
      if (type === 'ai') {
        const { illustratorChart } = await import('../lib/illustrator-export');
        const label = (actual.title || '도안').replace(/[^\p{L}\p{N} _-]/gu, '-').trim() || '도안';
        downloadFile(new Blob([illustratorChart(actual as ChartDoc)], { type: 'application/postscript' }), label + '.ai');
        toast('Illustrator 벡터 파일을 만들었습니다.');
        return;
      }
      const paper = isPaper(actual);
      const plans = (isPaper(actual) ? await planPaperPages(actual, docs) : null) as PaperPlan;
      const index = paper ? Math.min(page, plans.length - 1) : 0;
      const renderPage = (i: number) => isPaper(actual) ? renderPaperPage(actual, plans, i, 2) : renderChartPage(actual as ChartDoc, 2);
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

  async function addPhoto(file: File | undefined, id: string) {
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
      if (!isPaper(paper) || paper.blocks.length >= PAPER_BLOCK_LIMIT) return;
      change<PaperDoc>(id, draft => draft.blocks.push({ id: makeId(), type: 'image', src: canvas.toDataURL('image/jpeg', 0.88) }));
      toast('사진을 추가했습니다.');
    } catch {
      toast('사진을 열 수 없습니다. PNG 또는 JPG 파일을 선택하세요.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (!workspace) return <p className="boot">{loadError ? '작업실을 열지 못했습니다. 페이지를 새로고침해 주세요.' : '작업실을 여는 중…'}</p>;

  const paper = isPaper(doc);
  const apparel = doc?.type === 'apparel';
  const history = doc ? historyFor(doc.id) : null;
  const historyProps = {
    undo: () => traverse('undo'),
    redo: () => traverse('redo'),
    hasUndo: Boolean(history?.undo.length),
    hasRedo: Boolean(history?.redo.length),
  };
  const actions: StudioActions = {
    create, attach, saveColor, exportFile, deleteDoc,
    newDialog: () => setDialog({ name: 'new' }),
    patternFileDialog: type => setDialog({ name: 'pattern-file', type }),
    getWorkspace: () => model.current,
    loadCloud: snapshot => {
      histories.current.clear();
      select(snapshot.selected || snapshot.docs[0]?.id || null, snapshot.docs, { crochetLibrary: snapshot.crochetLibrary });
      toast('서버 작업공간을 불러왔습니다.');
    },
    openCloudVersion: original => {
      const next = structuredClone(original);
      next.id = makeId();
      next.title = (next.title || '제목 없음').slice(0, 88) + ' · 저장 버전';
      select(next.id, [...model.current.docs, next]);
      toast('저장 버전을 사본으로 열었습니다.');
    },
    applyChartProposal: (original, next) => {
      if (getDoc(original.id) !== original) {
        toast('도안이 변경됐습니다. 다시 미리 보기를 만들어 주세요.');
        return;
      }
      change(original.id, draft => Object.assign(draft, next));
      setSelection([]);
      setDialog(null);
      toast('도안에 변경을 적용했습니다.');
    },
    exportChartExchange: () => {
      const active = getActive();
      if (!active || !chartTypes.includes(active.type)) return;
      const blob = new Blob([JSON.stringify(chartExchange(active as PatternChart), null, 2)], { type: 'application/json' });
      downloadFile(blob, 'looproom-chart.json');
      setDialog(null);
    },
    importDialog: type => setDialog({ name: 'pattern-import', type }),
    colorImportDialog: () => setDialog({ name: 'color-import' }),
    saveTranslatedPaper: next => {
      select(next.id, [...model.current.docs, next]);
      toast('번역본을 새 페이퍼로 저장했습니다.');
    },
    templatesDialog: () => setDialog({ name: 'crochet-templates' }),
    saveKnitRow: (number, cells) => {
      const active = getActive();
      if (active?.type !== 'knit') return;
      change<typeof active>(active.id, draft => { draft.cells = cells; });
      setDialog(null);
      toast(number + '단에 뜨는 법을 적용했습니다.');
    },
    useTemplate: template => {
      const chart = makeCrochetTemplate(template);
      select(chart.id, [...model.current.docs, chart]);
      requestAnimationFrame(() => document.getElementById('board')?.focus());
      toast('템플릿을 새 코바늘 도안으로 열었습니다.');
    },
    saveSymbol: (name, paths) => {
      const id = makeId();
      saveLibrary('symbols', { id, name, paths });
      setBrush(id);
      setTool('brush');
      setSelection([]);
      setDialog(null);
      toast('내 기호에 저장했습니다.');
    },
    saveMotif: name => {
      const item = makeCrochetMotif(getActive() as CrochetDoc, selection, name);
      if (!item) return;
      saveLibrary('motifs', item);
      setDialog(null);
      pickMotif(item.id);
      toast('내 모티프에 저장했습니다. 캔버스를 눌러 배치하세요.');
    },
    importChart: (chart, message = '서술 도안을 새 차트로 가져왔습니다.') => {
      select(chart.id, [...model.current.docs, chart]);
      requestAnimationFrame(() => document.getElementById('board')?.focus());
      toast(message);
    },
    confirmDelete: () => setDialog({ name: 'delete' }),
    duplicate: () => {
      const active = getActive()!;
      const copy = { ...structuredClone(active), id: makeId(), title: (active.title || '제목 없음').slice(0, 94) + ' 복사본' };
      select(copy.id, [...model.current.docs, copy]);
    },
  };
  const crochetEditing: CrochetEditing | null = doc?.type === 'crochet' ? {
    selection, customSymbols, motifs, activeMotif: motif,
    canJoin: canJoinCrochetMarks(doc, selection),
    canUnlink: selection.length > 0 && editableJoinIds(doc, selection).size > 0,
    startSelection: () => {
      setTool('select');
      document.getElementById('board')?.focus();
    },
    selectLayer: indices => { setTool('select'); setSelection(indices); },
    clearSelection: () => setSelection([]),
    join: joinStitches,
    pickMotif,
    newMotif: () => setDialog({ name: 'crochet-motif' }),
    newSymbol: () => setDialog({ name: 'crochet-symbol' }),
    openTemplates: actions.templatesDialog,
    setLayer: (id, flag, value) => {
      setSelection([]);
      change<CrochetDoc>(doc.id, draft => {
        const previous = draft.crochetLayers?.[id];
        draft.crochetLayers = { ...draft.crochetLayers, [id]: { ...previous, [flag]: value } };
        preserveLegacyRounds(draft);
      });
    },
    setNumbers: patch => change<CrochetDoc>(doc.id, draft => {
      draft.crochetNumbers = { ...draft.crochetNumbers, ...patch };
    }),
  } : null;

  const onKeyDown = (event: KeyboardEvent) => {
    if (dialog || /INPUT|TEXTAREA|SELECT/.test((event.target as Element).tagName)) return;
    if ((event.metaKey || event.ctrlKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      traverse(event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo');
    }
  };

  return (
    <div onKeyDown={onKeyDown}>
      <Header paper={paper} mode={mode} status={status} hasDocument={Boolean(doc)} busy={busy}
        onAccount={() => setDialog({ name: 'cloud' })} onManage={() => setDialog({ name: 'manage' })} onExport={apparel ? null : () => setDialog({ name: 'export' })} />
      <main className="layout">
        <Sidebar docs={workspace.docs} selected={workspace.selected} onOpen={id => select(id)} onNew={actions.newDialog} />
        {doc ? <>
          <section className={'workspace ' + (apparel ? 'apparel-workspace' : paper ? 'paper-workspace' : 'chart-workspace')} aria-label={apparel ? '뜨개옷 제도 편집기' : paper ? '페이퍼 편집기' : '도안 편집기'}>
            <DocumentHeading doc={doc} inputRef={titleRef} onTitle={title => change(doc.id, draft => { draft.title = title; }, false)} />
            {apparel ? <ApparelEditor key={doc.id} doc={doc} {...historyProps}
              onChange={settings => change<ApparelDoc>(doc.id, draft => { draft.apparel = settings; })}
              onVersion={() => change<ApparelDoc>(doc.id, draft => {
                draft.apparelVersions.unshift({ id: makeId(), time: new Date().toISOString(), settings: structuredClone(draft.apparel) });
              })}
              onRestore={settings => change<ApparelDoc>(doc.id, draft => { draft.apparel = structuredClone(settings); })}
              onPreview={() => setDialog({ name: 'fabric-preview' })} />
              : paper ? <PaperPreview key={doc.id} doc={doc} docs={workspace.docs} page={page} setPage={setPage} {...historyProps} />
              : <ChartBoard key={doc.id} doc={doc} tool={tool} symbol={symbol} custom={custom} motif={motif}
                selection={selection} setTool={next => { setTool(next); if (next !== 'select') setSelection([]); }} {...historyProps}
                canJoin={crochetEditing?.canJoin} onJoin={crochetEditing?.join}
                knitPaint={paint} warningRows={pattern?.knittingCounts?.mismatches.map(row => row.number)} onNotice={toast}
                onPick={index => setSelection(items => items.includes(index) ? items.filter(item => item !== index) : [...items, index])}
                onSelect={(indices, additive) => setSelection(items => additive ? [...new Set([...items, ...indices])] : indices)}
                onPlaceMotif={placeMotif} onCommit={commitChart}
                toggleMirror={() => change<GridDoc>(doc.id, draft => { draft.mirror = !draft.mirror; })} />}
            {pattern && <WrittenPattern doc={doc} pattern={pattern}
              onReadingChange={value => change<ColorDoc | KnitDoc>(doc.id, draft => {
                if (draft.type === 'color') draft.colorReading = value;
                else draft.knitReading = value;
              })}
              onCopy={doc.type === 'crochet' ? async () => {
                const text = writtenPatternTextBlocks(doc, pattern).join('\n');
                try { await navigator.clipboard.writeText(text); toast('뜨는 법을 복사했습니다.'); }
                catch { toast('복사할 수 없습니다. 뜨는 법을 직접 선택해 복사하세요.'); }
              } : undefined}
              onPaper={() => setDialog({ name: 'attach', written: true })} />}
          </section>
          {apparel ? null : paper ? <PaperTools doc={doc} docs={workspace.docs}
            onAddText={() => {
              const active = getDoc(doc.id);
              if (!isPaper(active) || active.blocks.length >= PAPER_BLOCK_LIMIT) return;
              const id = makeId();
              change<PaperDoc>(doc.id, draft => draft.blocks.push({ id, type: 'text', text: '' }));
              requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-block-text="' + id + '"]')?.focus());
            }}
            onAddChart={() => setDialog({ name: 'insert' })}
            onTranslate={() => setDialog({ name: 'paper-translation' })}
            onPhoto={file => addPhoto(file, doc.id)}
            onWrite={(id, text) => change<PaperDoc>(doc.id, draft => { (draft.blocks.find(item => item.id === id) as TextBlock).text = text; }, false)}
            onMove={(id, delta) => change<PaperDoc>(doc.id, draft => {
              const index = draft.blocks.findIndex(item => item.id === id);
              if (index < 0 || index + delta < 0 || index + delta >= draft.blocks.length) return;
              const [block] = draft.blocks.splice(index, 1);
              draft.blocks.splice(index + delta, 0, block);
            })}
            onRemove={id => change<PaperDoc>(doc.id, draft => { draft.blocks = draft.blocks.filter(item => item.id !== id); })} />
            : <ChartTools key={doc.id} doc={doc} symbol={symbol} crochetEditing={crochetEditing}
              knitTool={tool} knitPaint={paint} onKnitPaint={pickKnitPaint} onKnitRow={() => setDialog({ name: 'knit-row' })}
              onSymbol={id => { setBrush(id); setTool('brush'); setSelection([]); }}
              onEditColor={id => setDialog({ name: 'color', id })}
              onSize={(width, height) => {
                if (width !== doc.width || height !== doc.height) change<GridDoc>(doc.id, draft => resizeGrid(draft, width, height));
              }}
              onColorFrame={frame => applyColorFrame(doc.id, frame)}
              onColorTechnique={technique => {
                if (Object.hasOwn(COLOR_TECHNIQUES, technique) && technique !== colorTechnique(doc as ColorDoc)) {
                  change<ColorDoc>(doc.id, draft => { draft.colorTechnique = technique as ColorTechnique; });
                }
              }}
              onGauge={gauge => {
                const active = getDoc(doc.id) as ColorDoc;
                const field = colorGaugeField(active);
                const previous = active[field];
                if (previous?.stitches !== gauge?.stitches || previous?.rows !== gauge?.rows) {
                  change<ColorDoc>(doc.id, draft => { draft[field] = gauge as typeof previous; });
                }
              }}
              onRing={(count, radius) => {
                setSelection([]);
                change<CrochetDoc>(doc.id, draft => {
                  preserveLegacyRounds(draft);
                  const start = draft.marks.length;
                  addRing(draft, symbol, count, radius);
                  if (custom) for (const mark of draft.marks.slice(start)) mark.custom = custom;
                });
              }}
              onImport={() => doc.type === 'color' ? actions.colorImportDialog() : actions.importDialog(doc.type)}
              onAssistant={chartTypes.includes(doc.type) ? () => setDialog({ name: 'chart-assistant' }) : undefined}
              onPatternFile={chartTypes.includes(doc.type) ? () => actions.patternFileDialog(doc.type) : undefined}
              onPreview={() => setDialog({ name: 'fabric-preview' })}
              onPaper={() => setDialog({ name: 'attach' })} />}
        </> : <section className="workspace empty-workspace">
          <h1>첫 도안을 만들어 보세요</h1>
          <button type="button" className="primary-button" onClick={actions.newDialog}><Icon name="plus" size={17} />새 작업</button>
        </section>}
      </main>
      <StudioDialog state={dialog} doc={doc} docs={workspace.docs} dialogRef={dialogRef}
        writtenBlockCount={writtenBlockCount} close={() => setDialog(null)} actions={actions} />
      <div id="notice" role="status" aria-live="polite" className={notice ? 'visible' : ''}>{notice}</div>
    </div>
  );
}
