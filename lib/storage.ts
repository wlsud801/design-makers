import type { Workspace } from './types.ts';

const STORAGE_KEY = 'looproom-projects-v1';
let database: IDBDatabase | null = null;
let pendingSave: Promise<void> = Promise.resolve();

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(STORAGE_KEY, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('작업실 저장소가 사용 중입니다.'));
  });
}

async function readWorkspace(): Promise<Workspace | null | undefined> {
  try {
    const opened = await openDatabase();
    database = opened;
    return await new Promise<Workspace | undefined>((resolve, reject) => {
      const request = opened.transaction('workspace').objectStore('workspace').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    database = null;
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) as string); }
    catch { return null; }
  }
}

function writeWorkspace(data: Workspace) {
  const snapshot = structuredClone(data);
  const save = (): void | Promise<void> => {
    const opened = database;
    if (!opened) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      return;
    }
    return new Promise<void>((resolve, reject) => {
      const transaction = opened.transaction('workspace', 'readwrite');
      transaction.objectStore('workspace').put(snapshot, 'current');
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  };
  pendingSave = pendingSave.then(save, save);
  return pendingSave;
}

export { readWorkspace, writeWorkspace };
