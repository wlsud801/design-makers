import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { cloudWorkspace, connectAccount, disconnectAccount, saveWorkspace, savedVersion, session, setShare, versions } from '../../../lib/cloud-store.ts';
import { validDocId, validWorkspace } from '../../../lib/validate-workspace.ts';

export const dynamic = 'force-dynamic';
const sessionCookie = 'looproom_session';
const maxBytes = 32 * 1024 * 1024;
const reply = (result: object, status = 200) => NextResponse.json(result, { status, headers: { 'Cache-Control': 'no-store' } });
const unsupported = () => reply({ error: '서버에 계정 저장이 연결되지 않았습니다.' }, 503);

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  const expected = process.env.LOOPROOM_PUBLIC_ORIGIN || request.nextUrl.origin;
  return origin === expected;
}

async function readBody(request: NextRequest) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Empty request');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function GET(request: NextRequest) {
  if (!process.env.DATABASE_URL) return unsupported();
  try {
    const user = await session(request.cookies.get(sessionCookie)?.value);
    const query = request.nextUrl.searchParams;
    if (!user) return reply({ user: null }, 401);
    if (query.has('doc')) {
      const doc = query.get('doc');
      if (!validDocId(doc)) return reply({ error: '도안을 확인하세요.' }, 400);
      if (query.has('version')) {
        const revision = Number(query.get('version'));
        if (!Number.isInteger(revision) || revision < 1 || revision > 2147483647) return reply({ error: '버전을 확인하세요.' }, 400);
        const value = await savedVersion(user.id, doc, revision);
        return value ? reply({ doc: value }) : reply({ error: '저장한 버전을 찾을 수 없습니다.' }, 404);
      }
      const before = query.has('before') ? Number(query.get('before')) : undefined;
      if (before !== undefined && (!Number.isInteger(before) || before < 1 || before > 2147483647)) return reply({ error: '버전을 확인하세요.' }, 400);
      return reply({ versions: await versions(user.id, doc, before) });
    }
    return reply({ email: user.email, ...await cloudWorkspace(user.id) });
  } catch { return reply({ error: '계정 작업물을 불러오지 못했습니다.' }, 500); }
}

export async function POST(request: NextRequest) {
  if (!process.env.DATABASE_URL) return unsupported();
  if (!sameOrigin(request)) return reply({ error: '이 작업실에서 계정 요청을 다시 시도하세요.' }, 403);
  if (Number(request.headers.get('content-length')) > maxBytes) return reply({ error: '작업 데이터가 32MB를 넘습니다.' }, 413);
  let value;
  try { value = await readBody(request); }
  catch { return reply({ error: '요청 형식을 확인하세요.' }, 400); }
  if (!value) return reply({ error: '요청 데이터 크기를 확인하세요.' }, 413);
  const { action } = value;
  const secure = new URL(process.env.LOOPROOM_PUBLIC_ORIGIN || request.nextUrl.origin).protocol === 'https:';
  const cookie = { httpOnly: true, sameSite: 'lax', secure, path: '/' } as const;
  const token = request.cookies.get(sessionCookie)?.value;
  try {
    if (['signup', 'login'].includes(action)) {
      const email = typeof value.email === 'string' ? value.email.trim().toLowerCase() : '';
      const password = value.password;
      const signup = action === 'signup';
      if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email) || typeof password !== 'string'
        || password.length < 10 || password.length > 256) return reply({ error: '이메일과 10자 이상의 비밀번호를 입력하세요.' }, 400);
      if (signup && process.env.LOOPROOM_SIGNUP_TOKEN && value.invite !== process.env.LOOPROOM_SIGNUP_TOKEN) {
        return reply({ error: '가입용 초대 코드를 확인하세요.' }, 403);
      }
      const result = await connectAccount(email, password, signup);
      if ('error' in result) return reply({ error: result.error }, result.status);
      const response = reply({ email: result.email });
      response.cookies.set(sessionCookie, result.token, { ...cookie, maxAge: 30 * 86400 });
      return response;
    }
    if (action === 'logout') {
      await disconnectAccount(token);
      const response = reply({ ok: true });
      response.cookies.set(sessionCookie, '', { ...cookie, maxAge: 0 });
      return response;
    }
    const user = await session(token);
    if (!user) return reply({ error: '계정에 로그인하세요.' }, 401);
    if (action === 'save') {
      if (!Number.isInteger(value.revision) || value.revision < 0 || !validWorkspace(value.snapshot)) return reply({ error: '작업물 형식을 확인하세요.' }, 400);
      const result = await saveWorkspace(user.id, value.revision, value.snapshot);
      if (result.conflict) return reply({ error: '다른 기기에서 먼저 저장했습니다. 서버 작업을 불러온 뒤 저장하세요.', revision: result.revision }, 409);
      return reply(result);
    }
    if (action === 'share' && validDocId(value.doc) && typeof value.enabled === 'boolean') {
      const result = await setShare(user.id, value.doc, value.enabled);
      if (value.enabled && !result) return reply({ error: '이 작업을 계정에 저장한 뒤 링크를 만드세요.' }, 409);
      return reply({ token: result });
    }
    return reply({ error: '지원하는 작업을 선택하세요.' }, 400);
  } catch { return reply({ error: '계정 요청을 처리하지 못했습니다.' }, 500); }
}
