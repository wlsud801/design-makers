import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import type { Doc, Workspace } from './types.ts';

interface UserRow { id: string; email: string; password_hash: string }
export type AccountResult = { error: string; status: number } | { token: string; email: string };

const scryptKey = promisify(scrypt) as (password: string, salt: string, keylen: number) => Promise<Buffer>;
let pool: pg.Pool | undefined;
let initialized: Promise<void> | undefined;
const schema = `
CREATE TABLE IF NOT EXISTS looproom_users (
  id text PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS looproom_sessions (
  token_hash text PRIMARY KEY, user_id text NOT NULL REFERENCES looproom_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS looproom_workspaces (
  user_id text PRIMARY KEY REFERENCES looproom_users(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 0, snapshot jsonb
);
CREATE TABLE IF NOT EXISTS looproom_versions (
  user_id text NOT NULL REFERENCES looproom_users(id) ON DELETE CASCADE,
  doc_id text NOT NULL, revision integer NOT NULL, saved_at timestamptz NOT NULL DEFAULT NOW(),
  doc jsonb NOT NULL, PRIMARY KEY (user_id, doc_id, revision)
);
CREATE TABLE IF NOT EXISTS looproom_shares (
  token text PRIMARY KEY, user_id text NOT NULL REFERENCES looproom_users(id) ON DELETE CASCADE,
  doc_id text NOT NULL, UNIQUE (user_id, doc_id)
);
`;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const id = () => randomBytes(18).toString('base64url');
const tokenPattern = /^[A-Za-z0-9_-]{24}$/u;

async function database() {
  if (!process.env.DATABASE_URL) throw new Error('Database not configured');
  if (!pool) pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000, max: 6 });
  if (!initialized) initialized = initSchema().catch(error => { initialized = undefined; throw error; });
  await initialized;
  return pool;
}

async function initSchema() {
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(577501)');
    await client.query(schema);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function passwordHash(password: string, salt: string) {
  return (await scryptKey(password, salt, 64)).toString('hex');
}

const attempts = new Map<string, { count: number; expires: number }>();
function permitAttempt(email: string) {
  const time = Date.now();
  for (const [key, value] of attempts) if (value.expires < time) attempts.delete(key);
  let entry = attempts.get(email);
  if (!entry) {
    if (attempts.size > 3000) return false;
    entry = { count: 0, expires: time + 5 * 60 * 1000 };
    attempts.set(email, entry);
  }
  return ++entry.count <= 12;
}

export async function connectAccount(email: string, password: string, signup: boolean): Promise<AccountResult> {
  if (!permitAttempt(email)) return { error: '잠시 후 다시 시도하세요.', status: 429 };
  const db = await database();
  let user: UserRow | undefined;
  if (signup) {
    const salt = id();
    const encoded = salt + ':' + await passwordHash(password, salt);
    const result = await db.query(
      'INSERT INTO looproom_users (id,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id,email',
      [id(), email, encoded],
    );
    user = result.rows[0];
    if (!user) return { error: '이 이메일로 가입할 수 없습니다.', status: 409 };
  } else {
    const result = await db.query('SELECT id,email,password_hash FROM looproom_users WHERE email=$1', [email]);
    user = result.rows[0];
    const [salt, stored] = user?.password_hash.split(':') ?? ['unused-account-salt', '0'.repeat(128)];
    const actual = await passwordHash(password, salt);
    if (!timingSafeEqual(Buffer.from(stored), Buffer.from(actual)) || !user) return { error: '이메일과 비밀번호를 확인하세요.', status: 401 };
  }
  const token = id();
  await db.query('INSERT INTO looproom_sessions (token_hash,user_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL \'30 days\')', [digest(token), user.id]);
  attempts.delete(email);
  return { token, email: user.email };
}

export async function session(token: unknown): Promise<{ id: string; email: string } | null> {
  if (typeof token !== 'string' || !tokenPattern.test(token)) return null;
  const db = await database();
  const result = await db.query(`
    SELECT u.id, u.email FROM looproom_sessions s JOIN looproom_users u ON u.id=s.user_id
    WHERE s.token_hash=$1 AND s.expires_at > NOW()`, [digest(token)]);
  return result.rows[0] ?? null;
}

export async function disconnectAccount(token: unknown) {
  if (typeof token === 'string' && tokenPattern.test(token)) {
    const db = await database();
    await db.query('DELETE FROM looproom_sessions WHERE token_hash=$1', [digest(token)]);
  }
}

export async function cloudWorkspace(user: string): Promise<{ revision: number; snapshot: Workspace | null }> {
  const db = await database();
  const result = await db.query('SELECT revision,snapshot FROM looproom_workspaces WHERE user_id=$1', [user]);
  return result.rows[0] ?? { revision: 0, snapshot: null };
}

export async function saveWorkspace(user: string, revision: number, snapshot: Workspace): Promise<{ revision: number; conflict?: boolean }> {
  const db = await database();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO looproom_workspaces (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user]);
    const locked = await client.query('SELECT revision,snapshot FROM looproom_workspaces WHERE user_id=$1 FOR UPDATE', [user]);
    const previous = locked.rows[0];
    if (previous.revision !== revision) {
      await client.query('ROLLBACK');
      return { conflict: true, revision: previous.revision };
    }
    const next = revision + 1;
    const serialized = JSON.stringify(snapshot);
    await client.query(`
      INSERT INTO looproom_versions (user_id,doc_id,revision,doc)
      SELECT $1, fresh.value->>'id', $2, fresh.value
      FROM jsonb_array_elements($3::jsonb->'docs') fresh
      LEFT JOIN jsonb_array_elements(COALESCE($4::jsonb->'docs','[]'::jsonb)) old
        ON fresh.value->>'id'=old.value->>'id'
      WHERE fresh.value IS DISTINCT FROM old.value`, [user, next, serialized, previous.snapshot]);
    await client.query('UPDATE looproom_workspaces SET revision=$2,snapshot=$3::jsonb WHERE user_id=$1', [user, next, serialized]);
    await client.query('COMMIT');
    return { revision: next };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function versions(user: string, id: string, before = 2147483647) {
  const db = await database();
  const result = await db.query(`
    SELECT revision,saved_at FROM looproom_versions
    WHERE user_id=$1 AND doc_id=$2 AND revision<$3 ORDER BY revision DESC LIMIT 30`, [user, id, before]);
  return result.rows;
}

export async function savedVersion(user: string, id: string, revision: number) {
  const db = await database();
  const result = await db.query('SELECT doc FROM looproom_versions WHERE user_id=$1 AND doc_id=$2 AND revision=$3', [user, id, revision]);
  return result.rows[0]?.doc ?? null;
}

export async function setShare(user: string, doc: string, enabled: boolean): Promise<string | null> {
  const db = await database();
  if (!enabled) {
    await db.query('DELETE FROM looproom_shares WHERE user_id=$1 AND doc_id=$2', [user, doc]);
    return null;
  }
  const result = await db.query(`
    INSERT INTO looproom_shares (token,user_id,doc_id)
    SELECT $1,$2,$3 WHERE EXISTS (
      SELECT 1 FROM looproom_workspaces w, jsonb_array_elements(w.snapshot->'docs') d
      WHERE w.user_id=$2 AND d->>'id'=$3 AND d->>'type' IN ('crochet','knit','color','paper')
    )
    ON CONFLICT (user_id,doc_id) DO UPDATE SET doc_id=EXCLUDED.doc_id RETURNING token`,
    [id(), user, doc]);
  return result.rows[0]?.token ?? null;
}

export async function sharedWorkspace(token: string): Promise<{ doc: Doc; docs: Doc[] } | null> {
  if (!process.env.DATABASE_URL || !tokenPattern.test(token)) return null;
  const db = await database();
  const result = await db.query(`
    SELECT s.doc_id,w.snapshot FROM looproom_shares s JOIN looproom_workspaces w ON w.user_id=s.user_id
    WHERE s.token=$1`, [token]);
  const entry: { doc_id: string; snapshot: Workspace | null } | undefined = result.rows[0];
  if (!entry?.snapshot) return null;
  const source = entry.snapshot.docs.find(doc => doc.id === entry.doc_id);
  if (!source || !['crochet', 'knit', 'color', 'paper'].includes(source.type)) return null;
  if (source.type !== 'paper') return { doc: source, docs: [] };
  const ids = new Set(source.blocks.filter(block => block.type === 'chart').map(block => block.source));
  return { doc: source, docs: entry.snapshot.docs.filter(doc => ids.has(doc.id) && ['crochet', 'knit', 'color'].includes(doc.type)) };
}
