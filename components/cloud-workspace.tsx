import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Doc, Workspace } from '../lib/types';

interface CloudError extends Error { status?: number }
interface AccountState { email: string; revision: number; snapshot: Workspace | null }
interface SavedVersion { revision: number; saved_at: string }
interface CloudWorkspaceProps {
  doc?: Doc;
  getWorkspace: () => Workspace;
  onLoad: (snapshot: Workspace) => void;
  onVersion: (doc: Doc) => void;
}

async function cloudRequest(init?: RequestInit, query = '') {
  const response = await fetch('/api/workspace' + query, { cache: 'no-store', ...init });
  const result = await response.json();
  if (!response.ok) {
    const failure: CloudError = new Error(result.error || '계정에 로그인하세요.');
    failure.status = response.status;
    throw failure;
  }
  return result;
}
const cloudAction = (action: string, fields: object = {}) => cloudRequest({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...fields }),
});

export default function CloudWorkspace({ doc, getWorkspace, onLoad, onVersion }: CloudWorkspaceProps) {
  const [account, setAccount] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [serverSnapshot, setServerSnapshot] = useState<Workspace | null>(null);
  const [shareUrl, setShareUrl] = useState('');
  const [versionList, setVersionList] = useState<SavedVersion[] | null>(null);
  const [confirmLoad, setConfirmLoad] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [conflict, setConflict] = useState(false);

  function showAccount(result: AccountState) {
    setAccount(result.email);
    setRevision(result.revision);
    setServerSnapshot(result.snapshot);
  }
  useEffect(() => {
    const controller = new AbortController();
    cloudRequest({ signal: controller.signal }).then(showAccount, (failure: CloudError) => {
      if (!controller.signal.aborted && failure.status !== 401) setError(failure.message);
    }).finally(() => { if (!controller.signal.aborted) setChecked(true); });
    return () => controller.abort();
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (failure) {
      setError((failure as CloudError).message);
      if ((failure as CloudError).status === 409) setConflict(true);
    } finally { setBusy(false); }
  }
  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    run(async () => {
      await cloudAction(signup ? 'signup' : 'login', values);
      showAccount(await cloudRequest());
    });
  }
  function save() {
    run(async () => {
      const snapshot = getWorkspace();
      const next = await cloudAction('save', { revision, snapshot });
      setRevision(next.revision);
      setServerSnapshot(snapshot);
      setConfirmSave(false);
      setVersionList(null);
      setNotice('서버에 이 작업공간을 저장했습니다.');
    });
  }
  function load() {
    run(async () => {
      const next = await cloudRequest();
      if (!next.snapshot) throw new Error('서버에 저장한 작업이 없습니다.');
      onLoad(next.snapshot);
      showAccount(next);
      setConflict(false);
      setConfirmLoad(false);
      setNotice('서버에 저장한 작업을 열었습니다.');
    });
  }
  function share(enabled: boolean) {
    run(async () => {
      const result = await cloudAction('share', { doc: doc!.id, enabled });
      setShareUrl(result.token ? new URL('/share/' + result.token, window.location.origin).href : '');
      setNotice(enabled ? '읽기 전용 공유 링크를 만들었습니다.' : '공유 링크를 해제했습니다.');
    });
  }
  function history(before?: number) {
    const params = new URLSearchParams({ doc: doc!.id });
    if (before) params.set('before', String(before));
    run(async () => {
      const result = await cloudRequest(undefined, '?' + params);
      setVersionList(previous => before ? [...previous!, ...result.versions] : result.versions);
    });
  }
  function openVersion(version: number) {
    run(async () => {
      const params = new URLSearchParams({ doc: doc!.id, version: String(version) });
      const result = await cloudRequest(undefined, '?' + params);
      onVersion(result.doc);
    });
  }
  if (!checked) return <p role="status">계정 상태를 확인하는 중…</p>;
  return <div className="assistant-form cloud-workspace">
    {account ? <>
      <p className="dialog-note">{account}</p>
      <div className="crochet-actions">
        <button type="button" className="primary-button" disabled={busy || conflict} onClick={() => serverSnapshot ? setConfirmSave(true) : save()}>서버에 작업 저장</button>
        <button type="button" className="soft-button" disabled={busy || (!serverSnapshot && !conflict)} onClick={() => setConfirmLoad(true)}>서버 작업 불러오기</button>
        <button type="button" className="soft-button" disabled={busy} onClick={() => run(async () => {
          await cloudAction('logout'); setAccount(null); setShareUrl(''); setVersionList(null); setConflict(false);
          setConfirmSave(false); setConfirmLoad(false);
        })}>로그아웃</button>
      </div>
      {confirmSave && <div>
        <p>이 브라우저의 작업 목록을 서버 작업공간에 저장합니다.</p>
        <button type="button" className="soft-button" disabled={busy || conflict} onClick={save}>현재 작업 저장 확인</button>
      </div>}
      {confirmLoad && <div>
        <p>서버 작업으로 이 브라우저의 작업 목록을 바꿉니다.</p>
        <button type="button" className="soft-button" disabled={busy} onClick={load}>불러오기 확인</button>
      </div>}
      {doc && <div className="crochet-actions">
        <button type="button" className="soft-button" disabled={busy} onClick={() => history()}>현재 작업 버전 기록</button>
        {doc.type !== 'apparel' && <>
          <button type="button" className="soft-button" disabled={busy} onClick={() => share(true)}>읽기 전용 링크 만들기</button>
          <button type="button" className="soft-button" disabled={busy} onClick={() => share(false)}>공유 해제</button>
        </>}
      </div>}
      {shareUrl && <label>공유 링크<input readOnly value={shareUrl} onFocus={e => e.currentTarget.select()} /></label>}
      {versionList && <section>
        <h3>저장한 버전</h3>
        {!versionList.length && <p>이 작업의 버전 기록이 없습니다.</p>}
        {versionList.map(version => <div key={version.revision} className="apparel-version">
          <time dateTime={version.saved_at}>{new Date(version.saved_at).toLocaleString('ko-KR')}</time>
          <button type="button" className="soft-button" disabled={busy} onClick={() => openVersion(version.revision)}>사본으로 열기</button>
        </div>)}
        {versionList.length >= 30 && <button type="button" className="soft-button" disabled={busy}
          onClick={() => history(versionList.at(-1)!.revision)}>이전 기록 더 보기</button>}
      </section>}
    </> : <form className="assistant-form" onSubmit={login}>
      <label>이메일<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
      <label>비밀번호<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={10} maxLength={256} /></label>
      {signup && <label>초대 코드<input name="invite" type="password" autoComplete="off" /></label>}
      <div className="crochet-actions">
        <button type="submit" className="primary-button" disabled={busy}>{signup ? '계정 만들기' : '로그인'}</button>
        <button type="button" className="soft-button" disabled={busy} onClick={() => setSignup(!signup)}>{signup ? '로그인 화면' : '새 계정'}</button>
      </div>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="assistant-error">{error}</p>}
  </div>;
}
