// 街頭藝人功能：今日歌單、演出模式、觀眾 QR
import qrcode from 'qrcode-generator';
import { renderChart, transposeKey } from './chords.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
export const DEFAULT_DUR = 240;
export function fmtDur(sec) {
  sec = Math.round(sec || 0);
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h} 小時 ${m} 分` : `${m}:${String(s).padStart(2, '0')}`;
}
export function parseDur(v) {
  v = String(v || '').trim(); if (!v) return 0;
  const m = v.match(/^(\d{1,2})[:：.](\d{1,2})$/); if (m) return +m[1] * 60 + +m[2];
  return /^\d+$/.test(v) ? (+v > 20 ? +v : +v * 60) : 0;
}

let ctx;
// 多個自訂歌單：{ active, lists: [{ id, name, items: [{ id, done }] }] }
// 舊版只有一個「今日歌單」（sb.setlist），第一次載入時轉成新格式
function loadStore() {
  let s = ls.get('sb.setlists', null);
  if (!s || !Array.isArray(s.lists) || !s.lists.length) s = { active: 'today', lists: [{ id: 'today', name: '今日歌單', items: ls.get('sb.setlist', []) }] };
  s.lists.forEach(l => { l.name = String(l.name || '未命名歌單'); l.items = (Array.isArray(l.items) ? l.items : []).filter(x => x && x.id); });
  if (!s.lists.some(l => l.id === s.active)) s.active = s.lists[0].id;
  return s;
}
let store = loadStore();
const cur = () => store.lists.find(l => l.id === store.active);
let list = cur().items;
const metaEvt = () => dispatchEvent(new Event('sb-meta'));
const saveList = () => { cur().items = list; ls.set('sb.setlists', store); badge(); metaEvt(); };
export const setlistName = () => cur().name;
export const allSetlists = () => store.lists.map(l => ({ id: l.id, name: l.name, n: l.items.length }));
export const inList = (listId, songId) => !!store.lists.find(l => l.id === listId)?.items.some(x => x.id === songId);
export function toggleInList(listId, songId) {
  const l = store.lists.find(x => x.id === listId); if (!l) return false;
  if (l.id === store.active) return toggleSetlist(songId);
  if (l.items.some(x => x.id === songId)) l.items = l.items.filter(x => x.id !== songId); else l.items.push({ id: songId, done: false });
  saveList();
  return l.items.some(x => x.id === songId);
}
// 一次把多首歌加入（on=true）或移出（on=false）某個歌單，回傳變動的首數
export function setInList(listId, ids, on) {
  cur().items = list;
  const l = store.lists.find(x => x.id === listId); if (!l) return 0;
  const have = new Set(l.items.map(x => x.id));
  let n = 0;
  if (on) { for (const id of ids) if (!have.has(id)) { l.items.push({ id, done: false }); have.add(id); n++; } }
  else { const rm = new Set(ids); n = l.items.filter(x => rm.has(x.id)).length; l.items = l.items.filter(x => !rm.has(x.id)); }
  if (l.id === store.active) list = l.items;
  saveList();
  return n;
}
// 新建歌單並把歌放進去（不切換目前的歌單）；songId 可為單首或陣列
export function createSetlist(name, songId) {
  cur().items = list;
  const ids = Array.isArray(songId) ? songId : songId ? [songId] : [];
  const nl = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: String(name).slice(0, 40), items: ids.map(id => ({ id, done: false })) };
  store.lists.push(nl);
  saveList();
  return nl.id;
}
function switchTo(id) { cur().items = list; store.active = id; list = cur().items; saveList(); }

export function initBusker(c) {
  ctx = c;
  if (!localStorage.getItem('sb.setlists')) ls.set('sb.setlists', store);
  badge();
  bindSetlist(); bindStage(); bindQR(); bindProfile();
}

// 雲端同步下載了新的歌單或表演資訊時呼叫
export function reloadBusker() {
  store = loadStore(); list = cur().items; badge();
  if (!$('#setlist').hidden) renderSetlist();
  drawProfile();
}
// 合併重複歌曲時，把歌單裡的舊 ID 換成新 ID
export function remapSetlist(oldId, newId) {
  let hit = false;
  cur().items = list;
  store.lists.forEach(l => {
    l.items.forEach(x => { if (x.id === oldId) { x.id = newId; hit = true; } });
    l.items = l.items.filter((x, i, a) => a.findIndex(y => y.id === x.id) === i);
  });
  list = cur().items;
  if (hit) saveList();
}

/* ---------- 今日歌單 ---------- */
export const inSetlist = id => list.some(x => x.id === id);
export function toggleSetlist(id) {
  if (inSetlist(id)) list = list.filter(x => x.id !== id);
  else list.push({ id, done: false });
  saveList();
  return inSetlist(id);
}
function badge() {
  const b = $('#slBadge'); if (!b) return;
  const n = list.length; b.hidden = !n; b.textContent = n;
}
function items() { return list.map(x => ({ ...x, s: ctx.find(x.id) })).filter(x => x.s); }

function renderPicker() {
  $('#slPick').innerHTML = store.lists.map(l => `<option value="${esc(l.id)}" ${l.id === store.active ? 'selected' : ''}>${esc(l.name)}（${l.items.length}）</option>`).join('') + '<option value="__new">＋ 新增歌單…</option>';
  $('#slDel').disabled = store.lists.length < 2;
}
function renderSetlist() {
  renderPicker();
  const it = items();
  const total = it.reduce((a, x) => a + (x.s.duration || DEFAULT_DUR), 0);
  const left = it.filter(x => !x.done).reduce((a, x) => a + (x.s.duration || DEFAULT_DUR), 0);
  const done = it.filter(x => x.done).length;
  const guess = it.some(x => !x.s.duration);
  $('#slSum').textContent = it.length
    ? `${it.length} 首，約 ${fmtDur(total)}` + (done ? `，已唱 ${done} 首，剩約 ${fmtDur(left)}` : '') + (guess ? '（沒填長度的歌以 4 分鐘估算）' : '')
    : '這個歌單是空的。在歌本清單按「＋ 歌單」，或在歌曲編輯畫面勾選歌單，把歌加進來。';
  $('#slList').innerHTML = it.map((x, i) => `<li class="sl-item${x.done ? ' done' : ''}" data-id="${esc(x.id)}">
      <button type="button" class="sl-drag" aria-label="拖曳排序：${esc(x.s.title)}">≡</button>
      <span class="sl-n">${i + 1}</span>
      <button type="button" class="sl-main" data-act="stage"><b>${esc(x.s.title)}</b><small>${esc(x.s.artist || '')}${x.s.origKey ? ` · ${esc(transposeKey(x.s.origKey, x.s.key || 0))}` : ''}</small></button>
      <span class="sl-dur">${fmtDur(x.s.duration || DEFAULT_DUR)}</span>
      <button type="button" class="sl-chk" data-act="done" aria-pressed="${x.done}" aria-label="標記已唱">✓</button>
      <button type="button" class="sl-x" data-act="remove" aria-label="移出歌單">×</button>
    </li>`).join('');
  $('#slStart').disabled = !it.length;
}

export function openSetlist() { renderSetlist(); ctx.openSheet($('#setlist')); }

async function markDone(id, val) {
  const x = list.find(v => v.id === id); if (!x) return;
  if (x.done === val) return;
  x.done = val; saveList();
  const s = ctx.find(id);
  if (s) {
    if (val) { s.playCount = (s.playCount || 0) + 1; s.lastPlayed = Date.now(); }
    else if (s.playCount) s.playCount--;
    await ctx.save(s);
  }
}

function bindSetlist() {
  $('#btnSetlist').addEventListener('click', openSetlist);
  $('#slList').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('.sl-item').dataset.id;
    if (b.dataset.act === 'remove') { list = list.filter(x => x.id !== id); saveList(); }
    if (b.dataset.act === 'done') await markDone(id, !list.find(x => x.id === id).done);
    if (b.dataset.act === 'stage') { openStage(id, true); return; }
    renderSetlist(); ctx.rerender();
  });
  $('#slStart').addEventListener('click', () => {
    const first = list.find(x => !x.done && ctx.find(x.id)) || list.find(x => ctx.find(x.id));
    if (first) openStage(first.id, true);
  });
  // 歌單管理：切換、新增、改名、複製、刪除
  const nameBox = (mode, initial) => {
    $('#slNameRow').hidden = false; $('#slNameRow').dataset.mode = mode;
    $('#slName').value = initial; $('#slName').focus(); $('#slName').select();
  };
  $('#slPick').addEventListener('change', e => {
    if (e.target.value === '__new') { renderPicker(); nameBox('new', ''); return; }
    switchTo(e.target.value); renderSetlist(); ctx.rerender();
  });
  $('#slRename').onclick = () => nameBox('rename', cur().name);
  $('#slCopy').onclick = () => nameBox('copy', cur().name + ' 副本');
  $('#slDel').onclick = async () => {
    if (store.lists.length < 2 || !(await ctx.confirm(`刪除歌單「${cur().name}」？歌曲本身不會被刪除。`))) return;
    store.lists = store.lists.filter(l => l.id !== store.active); store.active = store.lists[0].id; list = cur().items;
    saveList(); renderSetlist(); ctx.rerender(); ctx.toast('已刪除歌單');
  };
  $('#slNameCancel').onclick = () => { $('#slNameRow').hidden = true; };
  $('#slNameRow').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#slName').value.trim().slice(0, 40); if (!name) { $('#slName').focus(); return; }
    const mode = $('#slNameRow').dataset.mode;
    if (mode === 'rename') cur().name = name;
    else {
      cur().items = list;
      const nl = { id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, items: mode === 'copy' ? list.map(x => ({ id: x.id, done: false })) : [] };
      store.lists.push(nl); store.active = nl.id; list = nl.items;
    }
    saveList(); $('#slNameRow').hidden = true; renderSetlist(); ctx.rerender();
    ctx.toast(mode === 'rename' ? '已改名' : `已建立「${name}」`);
  });

  $('#slReset').addEventListener('click', () => { list.forEach(x => x.done = false); saveList(); renderSetlist(); });
  $('#slClear').addEventListener('click', async () => {
    if (!list.length || !(await ctx.confirm(`清空「${cur().name}」？歌曲本身不會被刪除。`))) return;
    list = []; saveList(); renderSetlist(); ctx.rerender();
  });

  // 拖曳排序（手指或滑鼠按住 ≡）
  const ol = $('#slList');
  let drag = null;
  ol.addEventListener('pointerdown', e => {
    const h = e.target.closest('.sl-drag'); if (!h) return;
    e.preventDefault();
    drag = h.closest('.sl-item'); drag.classList.add('dragging');
    h.setPointerCapture(e.pointerId);
  });
  ol.addEventListener('pointermove', e => {
    if (!drag) return;
    const over = [...ol.children].find(li => { const r = li.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    if (!over || over === drag) return;
    const r = over.getBoundingClientRect();
    ol.insertBefore(drag, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  const end = () => {
    if (!drag) return;
    drag.classList.remove('dragging'); drag = null;
    const order = [...ol.children].map(li => li.dataset.id);
    list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)); saveList(); renderSetlist();
  };
  ol.addEventListener('pointerup', end); ol.addEventListener('pointercancel', end);
  // 鍵盤：在 ≡ 上按上下鍵移動
  ol.addEventListener('keydown', e => {
    const h = e.target.closest('.sl-drag'); if (!h || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const id = h.closest('.sl-item').dataset.id, i = list.findIndex(x => x.id === id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]]; saveList(); renderSetlist();
    ol.querySelector(`[data-id="${CSS.escape(id)}"] .sl-drag`).focus();
  });
}

/* ---------- 演出模式 ---------- */
const st = { id: null, fromList: false, tr: 0, font: ls.get('sb.font', 24), chords: ls.get('sb.showChords', true), playing: false, speed: 0, raf: 0, wake: null };

export function openStage(id, fromList = false) {
  st.id = id; st.fromList = fromList && inSetlist(id);
  const s = ctx.find(id); if (!s) return;
  st.tr = s.key || 0;
  stop(); st.speed = 0;
  const el = $('#stage'); el.hidden = false; document.body.style.overflow = 'hidden';
  drawStage();
  $('#stBody').scrollTop = 0;
  wakeOn();
}
function closeStage() { stop(); $('#stage').hidden = true; if ([...document.querySelectorAll('.sheet')].every(x => x.hidden)) document.body.style.overflow = ''; wakeOff(); ctx.rerender(); if (!$('#setlist').hidden) renderSetlist(); }

function drawStage() {
  const s = ctx.find(st.id); if (!s) return;
  $('#stTitle').textContent = s.title;
  const bits = [s.artist];
  if (s.capo) bits.push('Capo ' + s.capo);
  if (s.bpm) bits.push(s.bpm + ' BPM');
  if (s.duration) bits.push(fmtDur(s.duration));
  $('#stMeta').textContent = bits.filter(Boolean).join(' · ');
  const keyTxt = s.origKey ? transposeKey(s.origKey, st.tr) + (st.tr ? `（${st.tr > 0 ? '+' : ''}${st.tr}）` : '') : (st.tr ? `${st.tr > 0 ? '+' : ''}${st.tr}` : '原調');
  $('#stKey').textContent = keyTxt;
  $('#stChords').setAttribute('aria-pressed', st.chords);
  const body = $('#stBody');
  body.style.setProperty('--fs', st.font + 'px');
  let html = '';
  if (s.chords && s.chords.trim()) html += `<div class="chart">${renderChart(s.chords, { n: st.tr, key: s.origKey, showChords: st.chords })}</div>`;
  else if (s.lyrics && s.lyrics.trim()) html += `<div class="chart">${s.lyrics.split('\n').map(l => l.trim() ? `<div class="ch-lyr">${esc(l)}</div>` : '<div class="ch-gap"></div>').join('')}</div>`;
  if (s.notes) html += `<p class="st-notes">${esc(s.notes)}</p>`;
  (s.sheets || []).forEach((src, i) => { html += `<img class="st-img" src="${esc(src)}" alt="譜圖片 ${i + 1}">`; });
  if (!html) html = `<div class="empty"><b>這首歌還沒有和弦譜或歌詞</b>到編輯畫面輸入和弦譜、貼上歌詞，或上傳譜圖片。</div>`;
  html += '<div class="st-end"></div>';
  body.innerHTML = html;
  // 歌單位置與按鈕
  const it = items(), i = it.findIndex(x => x.id === st.id);
  const inList = st.fromList && i >= 0;
  $('#stPos').textContent = inList ? `${i + 1} / ${it.length}` : '';
  $('#stPrev').disabled = !inList || i === 0;
  $('#stNext').disabled = !inList || i === it.length - 1;
  $('#stDone').hidden = !inList;
  if (inList) $('#stDone').setAttribute('aria-pressed', it[i].done);
  $('#stPlay').textContent = st.playing ? '❚❚' : '▶';
}

function autoSpeed() {
  const s = ctx.find(st.id), b = $('#stBody');
  const dist = b.scrollHeight - b.clientHeight;
  if (s?.duration && dist > 0) return Math.max(8, dist / (s.duration * 0.9));
  return 30;
}
function play() {
  if (!st.speed) st.speed = autoSpeed();
  st.playing = true; $('#stPlay').textContent = '❚❚';
  let last = performance.now(), acc = 0;
  const b = $('#stBody');
  const step = t => {
    if (!st.playing) return;
    acc += (t - last) / 1000 * st.speed; last = t;
    if (acc >= 1) { const px = Math.floor(acc); b.scrollTop += px; acc -= px; }
    if (b.scrollTop + b.clientHeight >= b.scrollHeight - 1) { stop(); return; }
    st.raf = requestAnimationFrame(step);
  };
  st.raf = requestAnimationFrame(step);
}
function stop() { st.playing = false; cancelAnimationFrame(st.raf); const p = $('#stPlay'); if (p) p.textContent = '▶'; }

async function wakeOn() { try { st.wake = await navigator.wakeLock?.request('screen'); } catch {} }
function wakeOff() { try { st.wake?.release(); } catch {} st.wake = null; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !$('#stage').hidden) wakeOn(); });

function go(d) {
  const it = items(), i = it.findIndex(x => x.id === st.id), n = it[i + d];
  if (n) openStage(n.id, true);
}

function bindStage() {
  $('#stClose').onclick = closeStage;
  $('#stPrev').onclick = () => go(-1);
  $('#stNext').onclick = () => go(1);
  $('#stFontUp').onclick = () => { st.font = Math.min(56, st.font + 2); ls.set('sb.font', st.font); drawKeep(); };
  $('#stFontDn').onclick = () => { st.font = Math.max(14, st.font - 2); ls.set('sb.font', st.font); drawKeep(); };
  $('#stTrUp').onclick = () => { st.tr = st.tr >= 11 ? -11 : st.tr + 1; drawKeep(); };
  $('#stTrDn').onclick = () => { st.tr = st.tr <= -11 ? 11 : st.tr - 1; drawKeep(); };
  $('#stChords').onclick = () => { st.chords = !st.chords; ls.set('sb.showChords', st.chords); drawKeep(); };
  $('#stPlay').onclick = () => st.playing ? stop() : play();
  $('#stFast').onclick = () => { st.speed = (st.speed || autoSpeed()) * 1.25; ctx.toast(`捲動速度 ${Math.round(st.speed)}`); };
  $('#stSlow').onclick = () => { st.speed = Math.max(4, (st.speed || autoSpeed()) / 1.25); ctx.toast(`捲動速度 ${Math.round(st.speed)}`); };
  $('#stDone').onclick = async () => {
    const x = list.find(v => v.id === st.id); if (!x) return;
    await markDone(st.id, !x.done);
    if (x.done) { ctx.toast('已唱'); const it = items(), i = it.findIndex(v => v.id === st.id); if (i < it.length - 1) { go(1); return; } }
    drawKeep();
  };
  // 點譜面中間＝開始／暫停捲動
  $('#stBody').addEventListener('click', e => { if (e.target.closest('img,a,button')) return; st.playing ? stop() : play(); });
  document.addEventListener('keydown', e => {
    if ($('#stage').hidden) return;
    if (e.key === 'Escape') closeStage();
    else if (e.key === ' ') { e.preventDefault(); st.playing ? stop() : play(); }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { if (st.fromList) go(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { if (st.fromList) go(-1); }
  });
}
function drawKeep() { const b = $('#stBody'), r = b.scrollTop / Math.max(1, b.scrollHeight); drawStage(); b.scrollTop = r * b.scrollHeight; }

/* ---------- 觀眾 QR 與表演資訊 ---------- */
const LINK_TYPES = ['Instagram', 'YouTube', 'Facebook', 'Threads', 'TikTok', '街口支付', 'LINE Pay', 'PayPal', '其他'];
const getProfile = () => { const p = ls.get('sb.profile', null) || {}; return { name: String(p.name || ''), links: Array.isArray(p.links) ? p.links : [] }; };
let profile = getProfile();
let drawProfile = () => {};

function bindProfile() {
  const box = $('#pfLinks');
  const draw = () => {
    $('#pfName').value = profile.name || '';
    box.innerHTML = profile.links.map((l, i) => `<div class="pf-row" data-i="${i}">
      <select aria-label="連結類型">${LINK_TYPES.map(t => `<option ${t === l.type ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input type="url" inputmode="url" placeholder="https://…" value="${esc(l.url)}" aria-label="連結網址">
      <button type="button" class="sl-x" aria-label="刪除連結">×</button></div>`).join('');
  };
  const save = () => { ls.set('sb.profile', profile); metaEvt(); };
  drawProfile = () => { profile = getProfile(); draw(); };
  $('#pfName').addEventListener('input', e => { profile.name = e.target.value; save(); });
  $('#pfAdd').onclick = () => { profile.links.push({ type: 'Instagram', url: '' }); save(); draw(); box.querySelector('.pf-row:last-child input')?.focus(); };
  box.addEventListener('input', e => {
    const row = e.target.closest('.pf-row'); if (!row) return; const l = profile.links[row.dataset.i];
    if (e.target.tagName === 'SELECT') l.type = e.target.value; else l.url = e.target.value.trim();
    save();
  });
  box.addEventListener('change', e => { const row = e.target.closest('.pf-row'); if (row && e.target.tagName === 'SELECT') { profile.links[row.dataset.i].type = e.target.value; save(); } });
  box.addEventListener('click', e => { const b = e.target.closest('.sl-x'); if (!b) return; profile.links.splice(b.closest('.pf-row').dataset.i, 1); save(); draw(); });
  draw();
}

function bindQR() {
  let cur = 0;
  const show = () => {
    const pub = ls.get('sb.pubUrl', '');
    const links = [...(pub ? [{ type: '點歌', url: pub }] : []), ...profile.links.filter(l => /^https?:\/\//.test(l.url))];
    $('#qrName').textContent = profile.name || '掃描 QR Code';
    if (!links.length) {
      $('#qrTabs').innerHTML = ''; $('#qrUrl').textContent = '';
      $('#qrCode').innerHTML = `<p class="qr-empty">到「設定」的「街頭表演資訊」加入你的社群或打賞連結，這裡就會顯示 QR Code 讓觀眾掃描。</p>`;
      return;
    }
    cur = Math.min(cur, links.length - 1);
    $('#qrTabs').innerHTML = links.map((l, i) => `<button type="button" class="chip" aria-pressed="${i === cur}" data-i="${i}">${esc(l.type)}</button>`).join('');
    const q = qrcode(0, 'M'); q.addData(links[cur].url); q.make();
    $('#qrCode').innerHTML = q.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    $('#qrUrl').textContent = links[cur].url;
  };
  $('#btnQR').onclick = () => { profile = getProfile(); cur = 0; show(); $('#qr').hidden = false; document.body.style.overflow = 'hidden'; wakeOn(); };
  $('#qrClose').onclick = () => { $('#qr').hidden = true; document.body.style.overflow = ''; if ($('#stage').hidden) wakeOff(); };
  $('#qrTabs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { cur = +b.dataset.i; show(); } });
}
