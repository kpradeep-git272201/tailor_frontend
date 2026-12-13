import { Injectable } from '@angular/core';

const DB_NAME = 'tailor_app_media';
const STORE = 'images';

/**
 * MOCK BACKEND ONLY — the "file storage" of the mock media server: image files kept in the
 * device's IndexedDB (not in localStorage JSON), keyed by image id. Falls back to memory
 * where IndexedDB is missing (unit tests). The backend replaces this with object storage (S3).
 */
@Injectable({
  providedIn: 'root',
})
export class MockMediaStore {
  private readonly memory = new Map<string, Blob>();
  private readonly urls = new Map<string, string>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  public async put(id: string, blob: Blob): Promise<void> {
    const db = await this.db();
    if (!db) {
      this.memory.set(id, blob);
      return;
    }
    await this.request(db, 'readwrite', (s) => s.put(blob, id));
  }

  public async get(id: string): Promise<Blob | null> {
    const db = await this.db();
    if (!db) return this.memory.get(id) ?? null;
    return ((await this.request(db, 'readonly', (s) => s.get(id))) as Blob | undefined) ?? null;
  }

  public async delete(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      const url = this.urls.get(id);
      if (url) URL.revokeObjectURL(url);
      this.urls.delete(id);
      this.memory.delete(id);
    }
    const db = await this.db();
    if (!db) return;
    for (const id of ids) await this.request(db, 'readwrite', (s) => s.delete(id));
  }

  /** A displayable URL for the stored file (cached per id), or null when it is gone. */
  public async objectUrl(id: string): Promise<string | null> {
    const cached = this.urls.get(id);
    if (cached) return cached;
    const blob = await this.get(id);
    if (!blob || typeof URL.createObjectURL !== 'function') return null;
    const url = URL.createObjectURL(blob);
    this.urls.set(id, url);
    return url;
  }

  private db(): Promise<IDBDatabase | null> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve) => {
        if (typeof indexedDB === 'undefined') return resolve(null);
        try {
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(STORE);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private request(db: IDBDatabase, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const req = op(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
}
