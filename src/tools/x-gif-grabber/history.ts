import type { GifHistoryEntry } from './types';

const DB_NAME = 'vv-x-gif-grabber';
const DB_VERSION = 1;
const STORE_NAME = 'gifs';

export const MAX_HISTORY_ITEMS = 24;
const MAX_HISTORY_BYTES = 45 * 1024 * 1024; // ~45 MB cap for mobile friendliness

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openHistoryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function readAllSorted(db: IDBDatabase): Promise<GifHistoryEntry[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as GifHistoryEntry[] | undefined) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function loadGifHistory(): Promise<GifHistoryEntry[]> {
  const db = await openHistoryDb();
  if (!db) return [];
  return readAllSorted(db);
}

export async function saveGifHistoryEntry(
  entry: GifHistoryEntry
): Promise<GifHistoryEntry[]> {
  const db = await openHistoryDb();
  if (!db) return [];

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  const sorted = await readAllSorted(db);
  const keysToDelete: string[] = [];
  let runningBytes = 0;

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const overCount = i >= MAX_HISTORY_ITEMS;
    const overBytes = i > 0 && runningBytes + item.sizeBytes > MAX_HISTORY_BYTES;
    if (overCount || overBytes) {
      keysToDelete.push(item.key);
    } else {
      runningBytes += item.sizeBytes;
    }
  }

  if (keysToDelete.length > 0) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        for (const key of keysToDelete) {
          store.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    return sorted.filter((item) => !keysToDelete.includes(item.key));
  }

  return sorted;
}

export async function deleteGifHistoryEntry(
  key: string
): Promise<GifHistoryEntry[]> {
  const db = await openHistoryDb();
  if (!db) return [];

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  return readAllSorted(db);
}

export async function clearGifHistory(): Promise<void> {
  const db = await openHistoryDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
