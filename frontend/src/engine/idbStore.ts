// Browser IndexedDB save & user persistence + Native Gzip Static Data Loader

const DB_NAME = 'PitchChronicleDB';
const DB_VERSION = 2;
const STORE_SAVES = 'saves';
const STORE_USERS = 'users';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SAVES)) {
        db.createObjectStore(STORE_SAVES, { keyPath: 'save_id' });
      }
      if (!db.objectStoreNames.contains(STORE_USERS)) {
        db.createObjectStore(STORE_USERS, { keyPath: 'email' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ---- Saves ----

export async function idbPutSave(saveObj: any): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAVES, 'readwrite');
    tx.objectStore(STORE_SAVES).put(saveObj);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGetSave(saveId: string): Promise<any | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAVES, 'readonly');
    const req = tx.objectStore(STORE_SAVES).get(saveId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbListSaves(): Promise<any[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAVES, 'readonly');
    const req = tx.objectStore(STORE_SAVES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbDeleteSave(saveId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAVES, 'readwrite');
    tx.objectStore(STORE_SAVES).delete(saveId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---- Users ----

export async function idbPutUser(userObj: any): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_USERS, 'readwrite');
    tx.objectStore(STORE_USERS).put(userObj);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGetUser(email: string): Promise<any | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_USERS, 'readonly');
    const req = tx.objectStore(STORE_USERS).get(email.toLowerCase());
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

// ---- Static gzipped JSON cache ----

const dataCache = new Map<string, any>();

export async function fetchGzipJson<T = any>(relativePath: string): Promise<T> {
  if (dataCache.has(relativePath)) {
    return dataCache.get(relativePath);
  }
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  const url = `${base}/data/${relativePath}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load dataset ${relativePath} (${res.status})`);
  }

  let json: T;
  const ce = (res.headers.get('content-encoding') || '').toLowerCase();
  if (ce.includes('gzip')) {
    json = await res.json();
  } else {
    const ds = new DecompressionStream('gzip');
    const decompressed = res.body!.pipeThrough(ds);
    const text = await new Response(decompressed).text();
    json = JSON.parse(text);
  }
  dataCache.set(relativePath, json);
  return json;
}
