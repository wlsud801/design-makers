'use client';
import { useEffect, useRef, useState } from 'react';
import { PaperPreview } from './workspace-ui';
import { renderChartPage } from '../lib/print';
import type { ChartDoc, Doc } from '../lib/types';

export default function SharedWork({ doc, docs }: { doc: Doc; docs: Doc[] }) {
  const mount = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (mount.current) {
      const canvas = renderChartPage(doc as ChartDoc, 1);
      canvas.setAttribute('aria-label', doc.title || '공유 도안');
      mount.current.replaceChildren(canvas);
    }
  }, [doc]);
  return <main className="shared-work">
    <h1>{doc.title || '제목 없음'}</h1>
    {doc.type === 'paper' ? <PaperPreview doc={doc} docs={docs} page={page} setPage={setPage} /> : <div ref={mount} />}
  </main>;
}
