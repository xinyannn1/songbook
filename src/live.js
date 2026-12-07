// 表演者端：登入、發布公開歌本、開關點歌、即時收點歌
import * as cloud from './cloud.js';
import { startSync, stopSync, syncNow } from './sync.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let ctx, user = null, reqs = [], unwatch = null, book = null;

export function initLive(c) {
  ctx = c;
  if (!cloud.enabled) { $('#pubGrp').hidden = true; return; }
  $('#pubGrp').hidden = false;
  $('#pubLogin').onclick = async () => {
    try { await cloud.signIn(); } catch (e) { $('#pubMsg').textContent = '登入失敗：' + (e.code || e.message) + '。如果是從主畫面開啟的 App，請改用 Safari 或 Chrome 開啟網址再登入一次。'; }
  };
  $('#pubLogout').onclick = async () => { await cloud.signOut(); };
  $('#syncNow').onclick = () => syncNow();
  $('#pubSkipWant').checked = ls.get('sb.pubSkipWant', false);
  $('#pubSkipWant').onchange = e => ls.set('sb.pubSkipWant', e.target.checked);
  $('#pubBtn').onclick = publish;
  $('#pubOpen').onchange = async e => {
    if (!book) { e.target.checked = false; $('#pubMsg').textContent = '請先發布公開歌本。'; return; }
    try { await cloud.setOpen(e.target.checked); book.open = e.target.checked; drawState(); ctx.toast(e.target.checked ? '已開放點歌' : '已暫停點歌'); }
    catch { e.target.checked = !e.target.checked; ctx.toast('設定失敗，請檢查網路'); }
  };
  $('#pubCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#pubUrl').textContent); ctx.toast('已複製連結'); } catch { ctx.toast('無法複製，請長按連結自行複製'); } };
  $('#btnReq').onclick = () => { drawInbox(); ctx.openSheet($('#inbox')); };
  $('#inList').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const r = reqs.find(x => x.id === b.closest('[data-id]').dataset.id); if (!r) return;
    if (b.dataset.act === 'setlist') {
      if (ctx.find(r.songId)) { if (!ctx.inSetlist(r.songId)) ctx.toggleSetlist(r.songId); ctx.toast('已加入目前的歌單'); ctx.rerender(); }
      else ctx.toast('這首歌已經不在你的歌本裡');
    }
    if (b.dataset.act === 'done') { try { await cloud.removeRequest(r.id); } catch { ctx.toast('刪除失敗，請檢查網路'); } }
  });
  $('#inClear').onclick = async () => {
    if (!reqs.length || !(await ctx.confirm(`清除全部 ${reqs.length} 筆點歌？`))) return;
    for (const r of reqs) { try { await cloud.removeRequest(r.id); } catch {} }
  };

  cloud.onUser(async u => {
    user = u;
    if (unwatch) { unwatch(); unwatch = null; }
    reqs = []; book = null;
    if (u) startSync(u.uid); else stopSync();
    if (u) {
      try { book = await cloud.getMyBook(); } catch {}
      if (book) ls.set('sb.pubUrl', cloud.publicUrl(u.uid));
      unwatch = await cloud.watchRequests(onRequests);
    }
    drawState(); badge();
  });
}

const seen = new Set(ls.get('sb.reqSeen', []));
async function onRequests(list, added) {
  if (!list) return;
  reqs = list;
  // 新進來的點歌：計入「被點次數」並提醒
  const fresh = added.filter(id => !seen.has(id));
  for (const id of fresh) {
    seen.add(id);
    const r = reqs.find(x => x.id === id), s = r && ctx.find(r.songId);
    if (s) { s.requestCount = (s.requestCount || 0) + 1; await ctx.save(s); }
  }
  if (fresh.length) {
    ls.set('sb.reqSeen', [...seen].slice(-500));
    const r = reqs.find(x => x.id === fresh[0]);
    ctx.toast(`新點歌：${r?.title || ''}${r?.name ? '（' + r.name + '）' : ''}`);
    try { navigator.vibrate?.(200); } catch {}
    ctx.rerender();
  }
  badge();
  if (!$('#inbox').hidden) drawInbox();
}
function badge() {
  $('#btnReq').hidden = !user;
  const b = $('#reqBadge'); b.hidden = !reqs.length; b.textContent = reqs.length;
}

function drawState() {
  $('#pubOut').hidden = !!user; $('#pubIn').hidden = !user;
  if (!user) return;
  $('#pubWho').textContent = user.email || user.displayName || '已登入';
  $('#pubOpen').checked = !!book?.open;
  $('#pubOpenRow').hidden = !book;
  $('#pubLink').hidden = !book;
  if (book) $('#pubUrl').textContent = cloud.publicUrl(user.uid);
  $('#pubBtn').textContent = book ? '更新公開歌本' : '發布公開歌本';
}

async function publish() {
  const skip = $('#pubSkipWant').checked;
  const songs = ctx.songs().filter(s => !(skip && s.status === 'want')).map(s => ({
    id: s.id, title: s.title, artist: s.artist || '', lang: s.lang || '', genre: s.genre || '', aka: s.aka || '',
  }));
  const p0 = ls.get('sb.profile', null) || {}; const profile = { name: p0.name || '', links: Array.isArray(p0.links) ? p0.links : [] };
  if (!songs.length) { $('#pubMsg').textContent = '沒有可以公開的歌。取消勾選「不公開想學的歌」再試試。'; return; }
  $('#pubBtn').disabled = true; $('#pubMsg').textContent = '發布中…';
  try {
    const url = await cloud.publish({ name: profile.name || '我的歌本', links: (profile.links || []).filter(l => /^https?:\/\//.test(l.url)), songs, open: book ? !!book.open : true });
    book = { ...(book || {}), open: book ? !!book.open : true, songs };
    ls.set('sb.pubUrl', url);
    $('#pubMsg').textContent = `已發布 ${songs.length} 首。觀眾掃「觀眾 QR」裡的「點歌」就能看到。`;
    drawState();
  } catch (e) { $('#pubMsg').textContent = '發布失敗：' + (e.code || e.message); }
  finally { $('#pubBtn').disabled = false; }
}

function ago(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return '剛剛'; if (s < 3600) return Math.floor(s / 60) + ' 分鐘前';
  return new Date(t).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
}
function drawInbox() {
  $('#inSum').textContent = reqs.length ? `${reqs.length} 筆點歌，最新的在最上面` : (book?.open ? '還沒有人點歌。' : '目前沒有開放點歌，到「設定」打開「開放點歌」。');
  $('#inList').innerHTML = reqs.map(r => `<li class="in-item" data-id="${esc(r.id)}">
      <div class="in-main"><b>${esc(r.title)}</b><small>${esc(r.artist)} · ${ago(r.at)}${r.name ? ' · ' + esc(r.name) : ''}</small>${r.msg ? `<p>${esc(r.msg)}</p>` : ''}</div>
      <button type="button" class="btn" data-act="setlist">＋ 歌單</button>
      <button type="button" class="sl-chk" data-act="done" aria-label="處理完成，移除這筆點歌">✓</button>
    </li>`).join('');
}
