import dynamic from 'next/dynamic';
import type { ReactNode, RefObject } from 'react';
import { TYPES, isPaper, PAPER_BLOCK_LIMIT } from '../lib/patterns';
import { CROCHET_TEMPLATES } from '../lib/crochet-edit';
import { Choice, Dialog } from './controls';
import PatternImportForm from './pattern-import-form';
import ColorImportForm from './color-import-form';
import { CustomSymbolForm, MotifNameForm } from './crochet-tools';
import { KnitRowForm } from './knit-tools';
import PaperTranslation from './paper-translation';
import CloudWorkspace from './cloud-workspace';
import { ChartAssistant, PatternFileForm } from './pattern-ai';
import type { CrochetTemplate } from '../lib/crochet-edit';
import type { PatternChart } from '../lib/pattern-ai';
import type { ApparelDoc, Cells, ChartDoc, Doc, DocType, GridDoc, KnitDoc, PaperDoc, SymbolPath, Workspace } from '../lib/types';

export interface DialogState {
  name: string;
  type?: string;
  id?: string | null;
  written?: boolean;
}
export interface StudioActions {
  create: (type: DocType) => void;
  attach: (sourceId: string, paperId?: string, written?: boolean) => void;
  saveColor: (id: string | null | undefined, name: string, hex: string) => void;
  exportFile: (type: string) => void;
  deleteDoc: () => void;
  newDialog: () => void;
  patternFileDialog: (type?: string) => void;
  getWorkspace: () => Workspace;
  loadCloud: (snapshot: Workspace) => void;
  openCloudVersion: (original: Doc) => void;
  applyChartProposal: (original: PatternChart, next: PatternChart) => void;
  exportChartExchange: () => void;
  importDialog: (type?: string) => void;
  colorImportDialog: () => void;
  saveTranslatedPaper: (next: PaperDoc) => void;
  templatesDialog: () => void;
  saveKnitRow: (number: number, cells: Cells) => void;
  useTemplate: (template: CrochetTemplate) => void;
  saveSymbol: (name: string, paths: SymbolPath[]) => void;
  saveMotif: (name: string) => void;
  importChart: (chart: ChartDoc, message?: string) => void;
  confirmDelete: () => void;
  duplicate: () => void;
}
interface StudioDialogProps {
  state: DialogState | null;
  doc: Doc | undefined;
  docs: Doc[];
  dialogRef: RefObject<HTMLDialogElement | null>;
  writtenBlockCount: number;
  close: () => void;
  actions: StudioActions;
}

const ThreePreview = dynamic(() => import('./three-preview'), { ssr: false, loading: () => <p>3D 화면을 여는 중…</p> });

export default function StudioDialog({ state, doc: current, docs, dialogRef, writtenBlockCount, close, actions }: StudioDialogProps) {
  const doc = current!;
  let title: string | undefined;
  let content: ReactNode;
  switch (state?.name) {
    case 'new':
      title = '새 작업 만들기';
      content = <div className="dialog-choices">{Object.entries(TYPES).map(([type, info]) => (
        <Choice key={type} icon={info.icon} label={info.document} onClick={() => actions.create(type as DocType)} />
      ))}
        <Choice icon="ring" label="코바늘 템플릿" onClick={actions.templatesDialog} />
        <Choice icon="page" label="서술 도안 가져오기" onClick={() => actions.importDialog()} />
        <Choice icon="page" label="도안 파일 가져오기" onClick={() => actions.patternFileDialog()} />
        <Choice icon="image" label="이미지·글자로 배색 도안 만들기" onClick={actions.colorImportDialog} />
      </div>;
      break;
    case 'crochet-templates':
      title = '코바늘 템플릿';
      content = <div className="dialog-choices">{Object.entries(CROCHET_TEMPLATES).map(([id, label]) => (
        <Choice key={id} icon={id === 'flat' ? 'grid' : 'ring'} label={label} onClick={() => actions.useTemplate(id as CrochetTemplate)} />
      ))}</div>;
      break;
    case 'crochet-symbol':
      title = '사용자 기호 만들기';
      content = <CustomSymbolForm onSave={actions.saveSymbol} onCancel={close} />;
      break;
    case 'crochet-motif':
      title = '모티프로 저장';
      content = <MotifNameForm onSave={actions.saveMotif} onCancel={close} />;
      break;
    case 'pattern-file':
      title = '도안 파일 가져오기';
      content = <PatternFileForm initialType={state.type} onImport={actions.importChart} />;
      break;
    case 'chart-assistant':
      title = '문장으로 도안 편집';
      content = <ChartAssistant doc={doc as PatternChart} onApply={actions.applyChartProposal} />;
      break;
    case 'pattern-import':
      title = '서술 도안 가져오기';
      content = <PatternImportForm initialType={state.type} onImport={actions.importChart} onCancel={close} />;
      break;
    case 'knit-row':
      title = '단별 뜨는 법 입력';
      content = <KnitRowForm doc={doc as KnitDoc} onSave={actions.saveKnitRow} onCancel={close} />;
      break;
    case 'color-import':
      title = '이미지·글자 변환';
      content = <ColorImportForm onImport={chart => actions.importChart(chart, '변환한 배색 도안을 열었습니다.')} onCancel={close} />;
      break;
    case 'paper-translation':
      title = '문서 번역';
      content = <PaperTranslation doc={doc as PaperDoc} onSave={actions.saveTranslatedPaper} onCancel={close} />;
      break;
    case 'fabric-preview':
      title = doc.type === 'apparel' ? '3D 착용 미리보기' : '편물 3D 미리보기';
      content = <ThreePreview doc={doc as ChartDoc | ApparelDoc} />;
      break;
    case 'cloud':
      title = '계정과 공유';
      content = <CloudWorkspace doc={current} getWorkspace={actions.getWorkspace} onLoad={actions.loadCloud} onVersion={actions.openCloudVersion} />;
      break;
    case 'export':
      title = '파일 내보내기';
      content = <>
        {isPaper(current) && <p className="dialog-note">이미지는 현재 페이지를, PDF는 전체 문서를 저장합니다.</p>}
        <div className="dialog-choices">{[['png', 'PNG 이미지', 'image'], ['jpg', 'JPG 이미지', 'image'], ['pdf', 'PDF 문서', 'page'], ...(!isPaper(current) ? [['ai', 'Illustrator 벡터 (.ai)', 'page']] : [])].map(([type, name, icon]) => (
          <Choice key={type} icon={icon} label={name} tail="download" onClick={() => actions.exportFile(type)} />
        ))}</div>
      </>;
      break;
    case 'color': {
      const { palette } = doc as GridDoc;
      const shade = palette.find(color => color.id === state.id);
      title = shade ? '실 색상 편집' : '실 색상 추가';
      content = <form key={state.id || 'new'} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        actions.saveColor(state.id, String(fields.get('name')).trim(), String(fields.get('hex')));
      }}>
        <div className="color-fields">
          <label>실 이름<input name="name" required maxLength={24} defaultValue={shade?.name || '실 ' + (palette.length + 1)} /></label>
          <label>색상<input name="hex" type="color" defaultValue={shade?.hex || '#608db0'} /></label>
        </div>
        <button type="submit" className="primary-button full">저장</button>
      </form>;
      break;
    }
    case 'attach': {
      const blockCount = state.written ? writtenBlockCount : 1;
      const contentLabel = state.written ? (doc.type === 'color' ? '배색 순서를' : '뜨는 법을') : '도안을';
      title = contentLabel + ' 넣을 페이퍼 선택';
      content = <>
        <p className="dialog-note">{doc.title || '제목 없음'}{state.written && ' · 편집할 수 있는 텍스트로 추가됩니다.'}</p>
        {blockCount > PAPER_BLOCK_LIMIT && <p className="dialog-note">뜨는 법이 길어 페이퍼 한 개에 담을 수 없습니다.</p>}
        <div className="dialog-choices">
          {blockCount > 0 && docs.filter(item => isPaper(item) && item.blocks.length + blockCount <= PAPER_BLOCK_LIMIT).map(paper => (
            <Choice key={paper.id} icon="page" label={paper.title || '제목 없음'} onClick={() => actions.attach(doc.id, paper.id, state.written)} />
          ))}
          {blockCount > 0 && blockCount <= PAPER_BLOCK_LIMIT && (
            <Choice icon="plus" label="새 페이퍼 만들기" onClick={() => actions.attach(doc.id, undefined, state.written)} />
          )}
        </div>
      </>;
      break;
    }
    case 'insert': {
      title = '페이퍼에 넣을 도안 선택';
      const charts = docs.filter(item => !isPaper(item) && item.type !== 'apparel');
      content = charts.length ? <div className="dialog-choices">{charts.map(chart => (
        <Choice key={chart.id} icon={TYPES[chart.type].icon} label={chart.title || '제목 없음'} onClick={() => actions.attach(chart.id, doc.id)} />
      ))}</div> : <>
        <p className="dialog-note">먼저 새 도안을 만들고 저장하세요.</p>
        <button type="button" className="soft-button full" onClick={actions.newDialog}>새 작업</button>
      </>;
      break;
    }
    case 'manage':
      title = '작업 관리';
      content = <div className="dialog-choices">
        <Choice icon="copy" label="작업 복제" onClick={actions.duplicate} />
        {['crochet', 'knit'].includes(doc.type) && <Choice icon="download" label="도안 JSON 저장" onClick={actions.exportChartExchange} />}
        <Choice icon="trash" label="작업 삭제" danger onClick={actions.confirmDelete} />
      </div>;
      break;
    case 'delete':
      title = '이 작업을 삭제할까요?';
      content = <>
        <p className="dialog-note">{doc.title || '제목 없음'}</p>
        <div className="dialog-buttons">
          <button type="button" className="soft-button" onClick={close}>취소</button>
          <button type="button" className="danger-button" onClick={actions.deleteDoc}>삭제</button>
        </div>
      </>;
      break;
  }
  return <Dialog dialogRef={dialogRef} title={title} onClose={close}>{content}</Dialog>;
}
