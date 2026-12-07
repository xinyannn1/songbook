// 本機資料庫：IndexedDB，失敗時退回 localStorage，再不行就只存在記憶體
const DB = 'songbook', STORE = 'songs', LS = 'songbook.songs';
let dbp = null, mode = 'idb';

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}

function tx(db, kind, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, kind);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out && out.result);
    t.onerror = () => rej(t.error);
  });
}

const mem = new Map();
function lsSave() { try { localStorage.setItem(LS, JSON.stringify([...mem.values()])); } catch { mode = 'memory'; } }

export async function loadAll() {
  try {
    const db = await open();
    return await tx(db, 'readonly', s => s.getAll());
  } catch {
    mode = 'local';
    try { (JSON.parse(localStorage.getItem(LS)) || []).forEach(s => mem.set(s.id, s)); }
    catch { mode = 'memory'; }
    return [...mem.values()];
  }
}

const clean = s => { const { _k, ...rest } = s; return rest; };

export async function put(song) {
  if (mode === 'idb') return tx(await open(), 'readwrite', s => s.put(clean(song)));
  mem.set(song.id, clean(song)); lsSave();
}
export async function putMany(songs) {
  if (mode === 'idb') return tx(await open(), 'readwrite', s => songs.forEach(x => s.put(clean(x))));
  songs.forEach(x => mem.set(x.id, clean(x))); lsSave();
}
export async function remove(id) {
  if (mode === 'idb') return tx(await open(), 'readwrite', s => s.delete(id));
  mem.delete(id); lsSave();
}
export const storageMode = () => mode;

export function persist() {
  try { navigator.storage?.persist?.(); } catch {}
}
