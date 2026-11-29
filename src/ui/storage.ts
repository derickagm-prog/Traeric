import type { Snapshot } from '../engine/types';

/** Local persistence of universes in IndexedDB. Nothing leaves the browser. */

export interface SavedMeta {
  /** 'autosave' or a restore-point id. */
  id: string;
  label: string;
  tick: number;
  population: number;
  seed: string;
  size: number;
  /** Human time, ms since epoch. */
  savedAt: number;
}

interface Row extends SavedMeta {
  snapshot: Snapshot;
}

const DB = 'genesis';
const STORE = 'universes';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        t.oncomplete = () => db.close();
      }),
  );
}

export function metaOf(id: string, label: string, s: Snapshot): SavedMeta {
  return {
    id,
    label,
    tick: s.tick,
    population: s.organisms.length,
    seed: s.config.seed,
    size: s.config.size,
    savedAt: Date.now(),
  };
}

export async function save(id: string, label: string, snapshot: Snapshot): Promise<SavedMeta> {
  const meta = metaOf(id, label, snapshot);
  await tx('readwrite', (s) => s.put({ ...meta, snapshot } satisfies Row));
  return meta;
}

export async function load(id: string): Promise<Snapshot | null> {
  const row = (await tx('readonly', (s) => s.get(id))) as Row | undefined;
  return row ? row.snapshot : null;
}

export async function remove(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}

export async function list(): Promise<SavedMeta[]> {
  const rows = (await tx('readonly', (s) => s.getAll())) as Row[];
  return rows
    .map(({ snapshot: _snapshot, ...meta }) => meta)
    .sort((a, b) => b.savedAt - a.savedAt);
}
