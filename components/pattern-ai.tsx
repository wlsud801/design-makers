import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { aiFileLimit, chartEditContext, importChartText, localInstruction, proposeChartEdit, readChartExchange } from '../lib/pattern-ai';
import { crochetRows } from '../lib/crochet-edit';
import { writtenPattern } from '../lib/written-pattern';
import type { ChartEditTarget, ChartResult, PatternChart } from '../lib/pattern-ai';
import type { PatternChartType } from '../lib/pattern-import';
import type { ReadingMode } from '../lib/types';

interface Proposal { chart: PatternChart; warning?: string }
interface PreviewProps {
  chart: PatternChart;
  warning?: string;
  onApply: () => void;
  label: string;
}

async function requestAI(form: FormData, signal: AbortSignal): Promise<{ text: string; warning?: string }> {
  const token = String(form.get('token') || '').trim();
  form.delete('token');
  const response = await fetch('/api/pattern-ai', {
    method: 'POST', body: form, signal, headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  const result = await response.json();
  if (!response.ok || !result.text?.trim()) throw new Error(result.error || result.warning || '도안의 뜨개 지시를 찾을 수 없습니다.');
  return result;
}

function Preview({ chart, warning, onApply, label }: PreviewProps) {
  const pattern = writtenPattern(chart);
  return <div className="assistant-preview">
    <strong>변환 결과</strong>
    {warning && <p>{warning}</p>}
    <ol>{pattern!.rows.map(row => <li key={row.label}>{row.label} · {row.steps.join(', ')}</li>)}</ol>
    <button type="button" className="primary-button" onClick={onApply}>{label}</button>
  </div>;
}

function useProposal() {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function reset() { setProposal(null); setMessage(''); }
  async function preview(build: (signal: AbortSignal) => Promise<Proposal>) {
    pending.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    reset();
    setBusy(true);
    try {
      const next = await build(signal);
      if (!signal.aborted) setProposal(next);
    } catch (error) {
      if (!signal.aborted) setMessage((error as Error).message);
    } finally {
      if (!signal.aborted) { pending.current = null; setBusy(false); }
    }
  }
  return { proposal, message, busy, reset, preview };
}

function TokenField() {
  return <details>
    <summary>서버 AI 설정</summary>
    <label>접근 토큰<input name="token" type="password" autoComplete="off" /></label>
    <p>서버 AI를 사용하면 선택한 파일 또는 입력한 지시를 해석 요청에 보냅니다.</p>
  </details>;
}

export function PatternFileForm({ initialType, onImport }: { initialType?: string; onImport: (chart: PatternChart) => void }) {
  const [useAI, setUseAI] = useState(false);
  const { proposal, message, busy, reset, preview } = useProposal();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('file') as File | null;
    const type = form.get('type') as PatternChartType;
    const mode = form.get('mode') as 'auto' | ReadingMode;
    await preview(async signal => {
      if (!file?.size || file.size > aiFileLimit) throw new Error('5MB 이하의 도안 파일을 선택하세요.');
      if (/\.json$/iu.test(file.name)) {
        const result = readChartExchange(await file.text());
        if (!result.chart) throw new Error(result.error);
        return result;
      }
      form.set('task', 'import');
      const textFile = /\.(?:txt|md)$/iu.test(file.name);
      if (textFile) {
        const text = await file.text();
        const local = importChartText(text, type, mode);
        if (local.chart) return local;
        if (!useAI) throw new Error(local.error);
        form.set('text', text);
        form.delete('file');
      } else {
        if (!useAI) throw new Error('PDF와 이미지 파일을 해석하려면 서버 AI 사용을 선택하세요.');
        form.set('text', '파일에서 선택한 종류의 단별 뜨개 지시를 추출해 주세요.');
      }
      const remote = await requestAI(form, AbortSignal.any([signal, AbortSignal.timeout(95000)]));
      const result = importChartText(remote.text, type, mode);
      if (!result.chart) throw new Error(result.error);
      return { ...result, warning: remote.warning };
    });
  }
  return <form className="assistant-form" onSubmit={submit} onChange={reset}>
    <fieldset disabled={busy}>
      <label>도안 종류<select name="type" defaultValue={initialType === 'crochet' ? 'crochet' : 'knit'}>
        <option value="knit">대바늘</option><option value="crochet">코바늘</option>
      </select></label>
      <label>뜨기 방식<select name="mode">
        <option value="auto">자동</option><option value="flat">평면·왕복뜨기</option><option value="round">원형뜨기</option>
      </select></label>
      <label>도안 파일<input name="file" type="file" accept=".txt,.md,.json,.pdf,.png,.jpg,.jpeg,.webp" required /></label>
      <label className="assistant-checkbox"><input type="checkbox" checked={useAI} onChange={e => setUseAI(e.target.checked)} /> 서버 AI로 해석</label>
      {useAI && <TokenField />}
      <button type="submit" className="primary-button">{busy ? '해석하는 중…' : '파일 변환 미리보기'}</button>
    </fieldset>
    {message && <p className="assistant-error" role="alert">{message}</p>}
    {proposal && <Preview chart={proposal.chart} warning={proposal.warning} label="새 도안으로 열기"
      onApply={() => onImport(proposal.chart)} />}
  </form>;
}

export function ChartAssistant({ doc, onApply }: { doc: PatternChart; onApply: (original: PatternChart, next: PatternChart) => void }) {
  const rows = doc.type === 'crochet' ? crochetRows(doc) : [];
  const defaultRow = rows[0]?.number || 1;
  const [useAI, setUseAI] = useState(false);
  const { proposal, message, busy, reset, preview } = useProposal();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const target: ChartEditTarget = { row: Number(form.get('row')), from: Number(form.get('from')), to: Number(form.get('to')), mode: form.get('mode') as string };
    const prompt = String(form.get('prompt')).trim();
    await preview(async signal => {
      const instruction = localInstruction(prompt, target.row);
      const local: ChartResult = instruction ? proposeChartEdit(doc, target, instruction) : { error: '입력한 단 번호와 선택한 단을 확인하세요.' };
      if (local.chart) return local;
      if (!useAI) throw new Error(local.error);
      form.set('task', 'edit');
      form.set('type', doc.type);
      form.set('text', JSON.stringify({ prompt, target, readingMode: ('knitReading' in doc && doc.knitReading) || 'flat' }));
      form.set('context', chartEditContext(doc, target));
      const remote = await requestAI(form, AbortSignal.any([signal, AbortSignal.timeout(95000)]));
      const result = proposeChartEdit(doc, target, remote.text);
      if (!result.chart) throw new Error(result.error);
      return { ...result, warning: remote.warning };
    });
  }
  return <form className="assistant-form" onSubmit={submit} onChange={reset}>
    <fieldset disabled={busy}>
      <div className="size-fields">
        <label>단 번호<input name="row" type="number" min={1} max={doc.height && doc.type === 'knit' ? doc.height : 80} defaultValue={defaultRow} required /></label>
        {doc.type === 'crochet' ? <label>단 종류<select name="mode" defaultValue={rows[0]?.circular ? 'round' : 'flat'}>
          <option value="flat">평면 단</option><option value="round">원형 단</option>
        </select></label> : <>
          <label>첫 코<input name="from" type="number" min={1} max={doc.width} defaultValue={1} required /></label>
          <label>마지막 코<input name="to" type="number" min={1} max={doc.width} defaultValue={doc.width} required /></label>
        </>}
      </div>
      <label>바꿀 내용<textarea name="prompt" rows={3} maxLength={4000} required
        placeholder={doc.type === 'crochet' ? '짧은뜨기 6코로 바꿔줘' : '겉뜨기 2코, 안뜨기 2코로 바꿔줘'} /></label>
      <label className="assistant-checkbox"><input type="checkbox" checked={useAI} onChange={e => setUseAI(e.target.checked)} /> 서버 AI로 일반 문장 해석</label>
      {useAI && <TokenField />}
      <button type="submit" className="primary-button">{busy ? '해석하는 중…' : '변경 미리보기'}</button>
    </fieldset>
    {message && <p className="assistant-error" role="alert">{message}</p>}
    {proposal && <Preview chart={proposal.chart} warning={proposal.warning} label="도안에 적용"
      onApply={() => onApply(doc, proposal.chart)} />}
  </form>;
}
