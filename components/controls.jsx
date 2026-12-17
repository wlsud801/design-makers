import { useEffect } from 'react';
import Icon from './icon';

export function IconButton({ label, icon, ...props }) {
  return (
    <button type="button" className="icon-button" title={label} aria-label={label} {...props}>
      <Icon name={icon} size={17} />
    </button>
  );
}

export function Dialog({ dialogRef, title, onClose, children }) {
  const open = Boolean(title);
  useEffect(() => {
    const element = dialogRef.current;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [dialogRef, open]);

  return (
    <dialog ref={dialogRef} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); onClose(); }}>
      {open && <>
        <div className="dialog-head">
          <h2 id="dialog-title">{title}</h2>
          <IconButton label="닫기" icon="x" onClick={onClose} />
        </div>
        {children}
      </>}
    </dialog>
  );
}

export function Choice({ icon, label, onClick, tail = 'right', danger = false }) {
  return (
    <button type="button" className={'choice' + (danger ? ' danger' : '')} onClick={onClick}>
      <span className="choice-icon"><Icon name={icon} /></span>
      <strong>{label}</strong>
      <Icon name={tail} size={16} />
    </button>
  );
}
