import { TYPES, isPaper } from '../lib/patterns';
import { Choice, Dialog } from './controls';

export default function StudioDialog({ state, doc, docs, dialogRef, close, actions }) {
  let title;
  let content;
  switch (state?.name) {
    case 'new':
      title = '새 작업 만들기';
      content = <div className="dialog-choices">{Object.entries(TYPES).map(([type, info]) => (
        <Choice key={type} icon={info.icon} label={info.document} onClick={() => actions.create(type)} />
      ))}</div>;
      break;
    case 'export':
      title = '파일 내보내기';
      content = <>
        {isPaper(doc) && <p className="dialog-note">이미지는 현재 페이지를, PDF는 전체 문서를 저장합니다.</p>}
        <div className="dialog-choices">{[['png', 'PNG 이미지', 'image'], ['jpg', 'JPG 이미지', 'image'], ['pdf', 'PDF 문서', 'page']].map(([type, name, icon]) => (
          <Choice key={type} icon={icon} label={name} tail="download" onClick={() => actions.exportFile(type)} />
        ))}</div>
      </>;
      break;
    case 'color': {
      const shade = doc.palette.find(color => color.id === state.id);
      title = shade ? '실 색상 편집' : '실 색상 추가';
      content = <form key={state.id || 'new'} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        actions.saveColor(state.id, String(fields.get('name')).trim(), String(fields.get('hex')));
      }}>
        <div className="color-fields">
          <label>실 이름<input name="name" required maxLength={24} defaultValue={shade?.name || '실 ' + (doc.palette.length + 1)} /></label>
          <label>색상<input name="hex" type="color" defaultValue={shade?.hex || '#608db0'} /></label>
        </div>
        <button type="submit" className="primary-button full">저장</button>
      </form>;
      break;
    }
    case 'attach':
      title = '도안을 넣을 페이퍼 선택';
      content = <>
        <p className="dialog-note">{doc.title || '제목 없음'}</p>
        <div className="dialog-choices">
          {docs.filter(item => isPaper(item) && item.blocks.length < 40).map(paper => (
            <Choice key={paper.id} icon="page" label={paper.title || '제목 없음'} onClick={() => actions.attach(doc.id, paper.id)} />
          ))}
          <Choice icon="plus" label="새 페이퍼 만들기" onClick={() => actions.attach(doc.id)} />
        </div>
      </>;
      break;
    case 'insert': {
      title = '페이퍼에 넣을 도안 선택';
      const charts = docs.filter(item => !isPaper(item));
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
