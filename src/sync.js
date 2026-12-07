// 雲端同步整本歌本：登入 Google 後自動上傳／下載，多台裝置互相同步。
// 規則：每首歌以 modAt（最後修改時間）較新的為準；刪除會留下「已刪除」紀錄同步到其他裝置。
// 譜圖片另外存成 users/{uid}/sheets/{id}，避免單筆資料超過 1MB。
import * as cloud from './cloud.js';
import * as db from './db.js';

const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const hash = str => { let h = 5381; for (let i = 0; i < str.length; i += 7) h = (h * 33 + str.charCodeAt(i)) >>> 0; return h.toString(36) + str.length.toString(36); };
const modOf = s => s.modAt || s.updatedAt || 0;
const strip = s => { const { _k, sheets, dirty, cloud: c, ...rest } = s; return rest; };

let ctx, uid = null, unSongs = null, unMeta = null, timer = 0, busy = false, again = false, ready = false;
let st = { uid: null, lastPull: 0, sheets: [] };
let status = { state: 'off', at: 0, err: '' };

export function initSync(c) {
  ctx = c;
  db.changes.addEventListener('change', () => schedule());
  addEventListener('online', () => schedule(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(500); });
}
export const syncStatus = () => status;
function setStatus(state, err = '') { status = { state, at: state === 'ok' ? Date.now() : status.at, err }; ctx.onStatus?.(status); }

export async function startSync(u) {
  stopSync();
  if (!u) return;
  uid = u;
  st = ls.get('sb.sync', st);
  if (st.uid !== uid) {
    // 第一次在這台裝置用這個帳號：本機所有歌都要上傳（和雲端合併）
    st = { uid, lastPull: 0, sheets: [] };
    ls.set('sb.sync', st);
    ls.set('sb.metaPushed', '');
    const all = ctx.songs();
    all.forEach(s => { s.dirty = true; s.cloud = false; });
    await db.putMany(all, { fromCloud: true });
  }
  setStatus('syncing');
  let first = true;
  unSongs = await cloud.watchSongs(uid, Math.max(0, st.lastPull - 10 * 60 * 1000), async list => {
    try { await applyRemote(list); } catch (e) { console.warn(e); }
    if (first) { first = false; ready = true; schedule(0); } else setStatus('ok');
  });
  unMeta = await cloud.watchMeta(uid, meta => {
    if (!meta) return;
    if ((meta.metaAt || 0) > ls.get('sb.metaAt', 0)) {
      if (meta.setlists && Array.isArray(meta.setlists.lists)) ls.set('sb.setlists', meta.setlists);
      else if (Array.isArray(meta.setlist)) { ls.set('sb.setlist', meta.setlist); try { localStorage.removeItem('sb.setlists'); } catch {} }
      if (meta.profile) ls.set('sb.profile', meta.profile);
      ls.set('sb.metaAt', meta.metaAt);
      ls.set('sb.metaPushed', JSON.stringify([meta.setlists || null, meta.profile || {}]));
      ctx.reloadBusker();
    }
  });
}
export function stopSync() {
  unSongs?.(); unMeta?.(); unSongs = unMeta = null; uid = null; ready = false;
  setStatus('off');
}
export function syncNow() { schedule(0); }

async function applyRemote(list) {
  if (!list.length) return;
  const songs = ctx.songs();
  const byId = new Map(songs.map(s => [s.id, s]));
  const byName = new Map(songs.filter(s => !s.cloud).map(s => [s.title + '|' + s.artist, s]));
  let changed = false;
  for (const r of list) {
    st.lastPull = Math.max(st.lastPull, r.modAt || 0);
    let local = byId.get(r.id);
    if (r.deleted) {
      if (local && !(local.dirty && modOf(local) > r.modAt)) { await ctx.removeLocal(local.id); changed = true; }
      continue;
    }
    if (!local) {
      // 另一台裝置也有同一首歌（例如預載歌曲）但 ID 不同：合併成雲端那一筆
      const dup = byName.get(r.title + '|' + r.artist);
      if (dup) {
        byName.delete(dup.title + '|' + dup.artist);
        const localNewer = modOf(dup) > r.modAt;
        const merged = localNewer ? { ...dup, id: r.id, createdAt: r.createdAt || dup.createdAt } : await fromRemote(r, dup);
        merged.cloud = true; merged.dirty = localNewer;
        await ctx.removeLocal(dup.id, r.id);
        await ctx.upsertLocal(merged);
        changed = true;
        continue;
      }
    } else if (local.dirty && modOf(local) >= r.modAt) continue; // 本機比較新，等一下上傳
    else if (!local.dirty && modOf(local) === r.modAt) { if (!local.cloud) { local.cloud = true; await db.put(local, { fromCloud: true }); } continue; }
    else if (modOf(local) > r.modAt) continue;
    const s = await fromRemote(r, local);
    s.cloud = true; s.dirty = false;
    await ctx.upsertLocal(s);
    changed = true;
  }
  ls.set('sb.sync', st);
  if (changed) ctx.rerender();
}

async function fromRemote(r, local) {
  const have = new Map((local?.sheets || []).map(d => [hash(d), d]));
  const sheets = [];
  for (const id of r.sheetIds || []) {
    const key = id.split('_').pop();
    let d = have.get(key);
    if (!d) { try { d = await cloud.getSheet(uid, id); } catch {} }
    if (d) { sheets.push(d); if (!st.sheets.includes(id)) st.sheets.push(id); }
  }
  const { sheetIds, ...rest } = r;
  return { ...rest, sheets };
}

function schedule(ms = 1500) {
  if (!uid) return;
  clearTimeout(timer); timer = setTimeout(push, ms);
}

async function push() {
  if (!uid || !ready) return;
  if (busy) { again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  busy = true; setStatus('syncing');
  try {
    const dirty = ctx.songs().filter(s => s.dirty);
    const docs = [];
    for (const s of dirty) {
      const sheetIds = [];
      for (const d of s.sheets || []) {
        const id = s.id + '_' + hash(d);
        if (!st.sheets.includes(id)) { await cloud.putSheet(uid, id, d); st.sheets.push(id); }
        sheetIds.push(id);
      }
      docs.push({ ...strip(s), sheetIds, modAt: modOf(s) });
    }
    if (docs.length) await cloud.putSongs(uid, docs);
    for (const s of dirty) { s.dirty = false; s.cloud = true; }
    if (dirty.length) await db.putMany(dirty, { fromCloud: true });

    const dels = ls.get('sb.deleted', []);
    if (dels.length) {
      await cloud.putSongs(uid, dels.map(d => ({ id: d.id, deleted: true, modAt: d.at })));
      const sheetsGone = st.sheets.filter(id => dels.some(d => id.startsWith(d.id + '_')));
      for (const id of sheetsGone) { try { await cloud.deleteSheet(uid, id); } catch {} }
      st.sheets = st.sheets.filter(id => !sheetsGone.includes(id));
      const left = ls.get('sb.deleted', []).filter(d => !dels.some(x => x.id === d.id && x.at === d.at));
      ls.set('sb.deleted', left);
    }

    const meta = JSON.stringify([ls.get('sb.setlists', null), (ls.get('sb.profile', null) || { name: '', links: [] })]);
    if (meta !== ls.get('sb.metaPushed', '')) {
      const at = Date.now();
      await cloud.putMeta(uid, { setlists: ls.get('sb.setlists', null) || { active: 'today', lists: [] }, profile: (ls.get('sb.profile', null) || { name: '', links: [] }), metaAt: at });
      ls.set('sb.metaAt', at); ls.set('sb.metaPushed', meta);
    }
    ls.set('sb.sync', st);
    setStatus('ok');
  } catch (e) {
    console.warn('push', e);
    setStatus('error', e.code || e.message);
  } finally {
    busy = false;
    if (again) { again = false; schedule(500); }
  }
}

// 今日歌單和表演資訊改變時也要同步（它們存在 localStorage）
export function metaChanged() { schedule(); }
