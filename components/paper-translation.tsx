import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createTranslatedPaper, PAPER_LANGUAGES, paperTextBlocks, translatePaper } from '../lib/paper-translation';
import type { PaperTranslation as TranslationDraft, PaperTranslator } from '../lib/paper-translation';
import type { PaperDoc } from '../lib/types';

interface LanguagePair { sourceLanguage: string; targetLanguage: string }
interface TranslatorApi {
  availability(options: LanguagePair): Promise<string>;
  create(options: LanguagePair & { signal: AbortSignal; monitor(monitor: EventTarget): void }): Promise<PaperTranslator & { destroy(): void }>;
}
interface PaperTranslationProps {
  doc: PaperDoc;
  onSave: (paper: PaperDoc) => void;
  onCancel: () => void;
}
const translatorApi = () => (globalThis as { Translator?: TranslatorApi }).Translator;

const cannotTranslate: Record<string, string> = {
  unsupported: '이 브라우저에서 자동 번역을 사용할 수 없습니다. 번역을 지원하는 Chrome에서 열어 보세요.',
  unavailable: '이 기기에서 선택한 언어 조합의 자동 번역을 사용할 수 없습니다.',
  failed: '번역 언어를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.',
};

function translationError(error: Error) {
  if (error.name === 'NetworkError') return '언어 팩을 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요.';
  if (error.name === 'NotSupportedError') return cannotTranslate.unavailable;
  if (error.name === 'NotAllowedError') return '브라우저가 언어 팩을 차단했습니다. 브라우저 설정을 확인하거나 번역문을 직접 입력하세요.';
  return '페이퍼를 번역하지 못했습니다. 다시 시도하거나 번역문을 직접 입력하세요.';
}

export default function PaperTranslation({ doc, onSave, onCancel }: PaperTranslationProps) {
  const originalLanguage = doc.language !== undefined && Object.hasOwn(PAPER_LANGUAGES, doc.language) ? doc.language : 'ko';
  const [source, setSource] = useState(originalLanguage);
  const [target, setTarget] = useState(originalLanguage === 'ko' ? 'en' : 'ko');
  const [availability, setAvailability] = useState<{ pair: string; state: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<TranslationDraft | null>(null);
  const active = useRef<AbortController | null>(null);
  const sourceTexts = paperTextBlocks(doc);
  const pair = source + '/' + target;
  const ready = availability?.pair === pair ? availability.state : 'checking';

  useEffect(() => {
    let mounted = true;
    const api = translatorApi();
    if (typeof api?.availability !== 'function' || typeof api?.create !== 'function') {
      setAvailability({ pair, state: 'unsupported' });
    } else {
      api.availability({ sourceLanguage: source, targetLanguage: target }).then(
        state => { if (mounted) setAvailability({ pair, state }); },
        () => { if (mounted) setAvailability({ pair, state: 'failed' }); },
      );
    }
    return () => { mounted = false; };
  }, [pair, source, target, attempt]);

  useEffect(() => () => active.current?.abort(), []);

  function selectLanguage(field: 'source' | 'target', value: string) {
    if (field === 'source') {
      setSource(value);
      if (value === target) setTarget(source);
    } else setTarget(value);
    setResult(null);
    setError('');
  }

  async function run() {
    if (active.current || !['available', 'downloadable', 'downloading'].includes(ready)) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setError('');
    setStatus('번역을 준비하고 있습니다.');
    let translator;
    try {
      translator = await translatorApi()!.create({
        sourceLanguage: source,
        targetLanguage: target,
        signal,
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', event => {
            if (!signal.aborted) setStatus('언어 팩 받는 중 · ' + Math.round((event as ProgressEvent).loaded * 100) + '%');
          });
        },
      });
      const translated = await translatePaper(translator, doc, signal, (done, total) => {
        if (!signal.aborted) setStatus('번역 중 · ' + done + ' / ' + total);
      });
      if (!signal.aborted) setResult(translated);
    } catch (failure) {
      if (!signal.aborted) setError(translationError(failure as Error));
    } finally {
      if (!signal.aborted) translator?.destroy();
      if (active.current === controller) {
        active.current = null;
        if (!signal.aborted) setStatus('');
      }
    }
  }

  function beginManual() {
    setResult({
      title: doc.title,
      blocks: Object.fromEntries(sourceTexts.map(({ block }) => [block.id, block.text])),
    });
    setError('');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const translated = createTranslatedPaper(doc, result!, target);
    if (translated.error) { setError(translated.error); return; }
    onSave(translated.paper!);
  }

  const languageOptions = Object.entries(PAPER_LANGUAGES);
  const available = ['available', 'downloadable', 'downloading'].includes(ready);
  const hasText = Boolean(doc.title.trim() || sourceTexts.length);
  return <div className="paper-translation">
    <div className="paper-language-fields">
      <label>원본 언어
        <select value={source} disabled={Boolean(status)} onChange={event => selectLanguage('source', event.target.value)}>
          {languageOptions.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <label>번역 언어
        <select value={target} disabled={Boolean(status)} onChange={event => selectLanguage('target', event.target.value)}>
          {languageOptions.filter(([code]) => code !== source).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
    </div>
    {result ? <form className="paper-translation-review" onSubmit={save}>
      <p className="paper-translation-note">번역문을 확인하고 편집할 수 있습니다. 차트와 사진은 기존 순서대로 사본에 들어갑니다.</p>
      <div className="paper-translation-pair">
        <div><h3>원본 제목</h3><p lang={source}>{doc.title || '제목 없음'}</p></div>
        <label>번역 제목<input value={result.title} lang={target} onChange={event => {
          const title = event.currentTarget.value;
          setError('');
          setResult(current => ({ ...current!, title }));
        }} /></label>
      </div>
      {sourceTexts.map(({ block, number }) => <div className="paper-translation-pair" key={block.id}>
        <div><h3>원본 텍스트 {number}</h3><p lang={source}>{block.text}</p></div>
        <label>번역 텍스트 {number}
          <textarea lang={target} rows={4} value={result.blocks[block.id] ?? block.text} onChange={event => {
            const text = event.currentTarget.value;
            setError('');
            setResult(current => ({ ...current!, blocks: { ...current!.blocks, [block.id]: text } }));
          }} />
        </label>
      </div>)}
      {error && <p className="paper-translation-error" role="alert">{error}</p>}
      <div className="dialog-buttons">
        <button type="button" className="soft-button" onClick={onCancel}>취소</button>
        <button type="submit" className="primary-button">번역본 새 페이퍼로 저장</button>
      </div>
    </form> : <>
      <p className="paper-translation-note">제목과 텍스트를 기기에서 번역합니다. 처음에는 언어 팩을 내려받을 수 있습니다.</p>
      {status && <p className="paper-translation-progress" role="status">{status}</p>}
      {!status && !error && ready === 'checking' && <p className="paper-translation-progress" role="status">지원하는 언어 조합인지 확인 중입니다.</p>}
      {!hasText && <p className="paper-translation-note">페이퍼에 번역할 제목이나 설명을 추가하세요.</p>}
      {(error || cannotTranslate[ready]) && <p className="paper-translation-error" role="alert">{error || cannotTranslate[ready]}</p>}
      <div className="dialog-buttons">
        <button type="button" className="soft-button" onClick={onCancel}>{status ? '번역 취소' : '취소'}</button>
        {!status && hasText && (cannotTranslate[ready] || error) && (
          <button type="button" className="soft-button" onClick={beginManual}>번역문 직접 입력</button>
        )}
        {ready === 'failed' && <button type="button" className="soft-button" onClick={() => {
          setAvailability(null);
          setAttempt(value => value + 1);
        }}>다시 확인</button>}
        <button type="button" className="primary-button" disabled={!available || Boolean(status) || !hasText} onClick={run}>번역하기</button>
      </div>
    </>}
  </div>;
}
