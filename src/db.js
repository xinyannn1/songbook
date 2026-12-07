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

// 本機修改會標記 dirty 並廣播，讓雲端同步知道要上傳；從雲端下載的不標記
export const changes = new EventTarget();
// seed：預載歌曲，修改時間記為最舊，和其他裝置合併時以使用者改過的版本為準
const mark = (song, o) => { if (!o.fromCloud) { song.dirty = true; song.modAt = o.seed ? 1 : Date.now(); } };
const emit = o => { if (!o.fromCloud) changes.dispatchEvent(new Event('change')); };

export async function put(song, o = {}) {
  mark(song, o);
  if (mode === 'idb') await tx(await open(), 'readwrite', s => s.put(clean(song)));
  else { mem.set(song.id, clean(song)); lsSave(); }
  emit(o);
}
export async function putMany(songs, o = {}) {
  songs.forEach(x => mark(x, o));
  if (mode === 'idb') await tx(await open(), 'readwrite', s => songs.forEach(x => s.put(clean(x))));
  else { songs.forEach(x => mem.set(x.id, clean(x))); lsSave(); }
  emit(o);
}
export async function remove(id, o = {}) {
  if (mode === 'idb') await tx(await open(), 'readwrite', s => s.delete(id));
  else { mem.delete(id); lsSave(); }
  if (!o.fromCloud) {
    try { const d = JSON.parse(localStorage.getItem('sb.deleted') || '[]'); d.push({ id, at: Date.now() }); localStorage.setItem('sb.deleted', JSON.stringify(d.slice(-2000))); } catch {}
  }
  emit(o);
}
export const storageMode = () => mode;

export function persist() {
  try { navigator.storage?.persist?.(); } catch {}
}
