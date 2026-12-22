import type { ReactNode } from 'react';

const glyphs: Record<string, ReactNode> = {
  logo: <><path d="M5 5c4 0 4 5 7 5s3-5 7-5M5 12c4 0 4 5 7 5s3-5 7-5M7 3v15m10-15v15"/></>,
  grid: <><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9 4v16m6-16v16M4 9h16M4 15h16"/></>,
  knit: <><path d="m4 4 16 16M20 4 4 20M4 4l-1 3m17-3 1 3"/><path d="M7 17c-2-3-1-6 3-6 5 0 7 5 4 8"/></>,
  crochet: <><path d="M5 19 18 6a2.4 2.4 0 0 0-3.4-3.4L13 4.2M5 19l-2 2"/></>,
  page: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8m-8 4h6"/></>,
  translate: <><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="4" ry="8.5"/><path d="M3.5 12h17"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  minus: <><path d="M5 12h14"/></>,
  cloud: <path d="M6 18a4 4 0 1 1 .4-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9Z" />,
  save: <><path d="m8 12 2.5 2.5 5.5-5.5"/><circle cx="12" cy="12" r="9"/></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/></>,
  chevron: <><path d="m7 10 5 5 5-5"/></>,
  right: <><path d="m9 7 5 5-5 5"/></>,
  left: <><path d="m15 7-5 5 5 5"/></>,
  pencil: <><path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11z"/></>,
  brush: <><path d="m16 4 4 4-9 9-4-4zM7 13c-3 0-4 2-4 5 2 1 5 0 6-2"/></>,
  paint: <><path d="M12 3c-2 4-6 7-6 11a6 6 0 0 0 12 0c0-4-4-7-6-11Z"/><path d="M9 15a3 3 0 0 0 3 3"/></>,
  eraser: <><path d="m9 18-5-5a2 2 0 0 1 0-3l7-7a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-7 7a2 2 0 0 1-3 0ZM8 7l8 8m-5 4h10"/></>,
  mirror: <><path d="M12 3v18m-3-16L3 18h6Zm6 0 6 13h-6Z"/></>,
  undo: <><path d="M9 6 4 11l5 5M5 11h10a5 5 0 0 1 5 5"/></>,
  redo: <><path d="m15 6 5 5-5 5m4-5H9a5 5 0 0 0-5 5"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  ring: <><circle cx="12" cy="12" r="8" strokeDasharray="2 3"/><circle cx="12" cy="12" r="3"/></>,
  crosshair: <><circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/></>,
  select: <><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2"/></>,
  x: <><path d="m6 6 12 12M18 6 6 18"/></>,
  image: <><rect x="3.5" y="4" width="17" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 4-4 3 3 4-5 5 5"/></>,
  up: <><path d="m6 14 6-6 6 6"/></>,
  down: <><path d="m6 10 6 6 6-6"/></>,
  trash: <><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  folder: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9H3z"/></>,
  external: <><path d="M13 5h6v6m0-6-8 8m6 0v6H5V7h6"/></>,
};
export default function Icon({ name, size = 19 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{glyphs[name]}</svg>;
}
