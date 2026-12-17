const STORAGE_KEY = 'looproom-projects-v1';
let database = null;
let pendingSave = Promise.resolve();

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STORAGE_KEY, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('작업실 저장소가 사용 중입니다.'));
  });
}

async function readWorkspace() {
  try {
    database = await openDatabase();
    return await new Promise((resolve, reject) => {
      const request = database.transaction('workspace').objectStore('workspace').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    database = null;
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
    catch { return null; }
  }
}

function writeWorkspace(data) {
  const snapshot = structuredClone(data);
  const save = () => {
    if (!database) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      return;
    }
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('workspace', 'readwrite');
      transaction.objectStore('workspace').put(snapshot, 'current');
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  };
  pendingSave = pendingSave.then(save, save);
  return pendingSave;
}

export { readWorkspace, writeWorkspace };
