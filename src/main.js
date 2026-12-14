import './style.css';
import * as db from './db.js';
import { indexSong, parseQuery, matchSong } from './search.js';
import { isYouTube, fetchInfo, guessSong } from './yt.js';
import { ARTISTS, TITLE_AKA, PACK2, PACK3, KARAOKE } from './presets.js';
import { KEYS, transposeKey } from './chords.js';
import { initBusker, inSetlist, toggleSetlist, openStage, fmtDur, parseDur, reloadBusker, remapSetlist, setlistName, allSetlists, inList, toggleInList, createSetlist, setInList } from './busker.js';
import { initSync, metaChanged } from './sync.js';
import { initLive } from './live.js';
import { startAudience } from './audience.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STATUS = [
  { v: 'want', label: '想學', c: 'var(--s-want)' },
  { v: 'practice', label: '練習中', c: 'var(--s-prac)' },
  { v: 'mastered', label: '已掌握', c: 'var(--s-done)' },
  { v: 'ktv', label: 'KTV 必點', c: 'var(--s-ktv)' },
];
const ST = Object.fromEntries(STATUS.map(s => [s.v, s]));
const LANGS = ['國語', '台語', '粵語', '英文', '日文', '韓文', '客語', '其他'];
const GENRES = ['演歌', '抒情', '流行', '搖滾', '民謠', 'R&B', '嘻哈', '電音', '爵士', '情歌對唱', '動漫', '經典老歌'];
const GENDERS = [
  { v: 'male', label: '男歌手' }, { v: 'female', label: '女歌手' }, { v: 'group', label: '團體' }, { v: 'duet', label: '男女對唱' },
];
const GD = Object.fromEntries(GENDERS.map(g => [g.v, g]));
const NOTES = (() => { const n = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], o = []; for (let i = 2; i <= 6; i++) n.forEach(x => o.push(x + i)); return o; })();

const SAMPLES = [
  { title: '告白氣球', artist: '周杰倫', gender: 'male', lang: '國語', genre: '流行', tags: ['輕快'], status: 'ktv', key: 0, high: 'E5', low: 'B3', passaggio: '', notes: '副歌「親愛的」不要搶拍。' },
  { title: '小幸運', artist: '田馥甄', gender: 'female', lang: '國語', genre: '抒情', tags: ['電影主題曲'], status: 'practice', key: -2, high: 'D5', low: 'A3', passaggio: 'C5', notes: '最後一段高音用假音帶過。' },
  { title: '家後', artist: '江蕙', gender: 'female', lang: '台語', genre: '經典老歌', tags: ['長輩愛聽'], status: 'mastered', key: -1, high: 'C5', low: 'G3', passaggio: '', notes: '' },
  { title: '愛你', artist: '王心凌', gender: 'female', lang: '國語', genre: '流行', tags: ['炒熱氣氛'], status: 'ktv', key: 0, high: 'D5', low: 'B3', passaggio: '', notes: '' },
  { title: 'Shallow', artist: 'Lady Gaga & Bradley Cooper', gender: 'duet', lang: '英文', genre: '情歌對唱', tags: ['對唱'], status: 'want', key: -3, high: 'G5', low: 'G3', passaggio: 'D5', notes: '高潮段先練氣息。' },
  { title: 'Lemon', artist: '米津玄師', gender: 'male', lang: '日文', genre: '抒情', tags: ['日劇'], status: 'practice', key: 0, high: 'D5', low: 'A3', passaggio: '', notes: '' },
];

// 預載的日本演歌（只放歌名、歌手與譯名，連結與歌詞請自行加入）
const ENKA = [
  ['天城越え', '石川さゆり', 'female', '天城越 石川小百合'],
  ['津軽海峡・冬景色', '石川さゆり', 'female', '津輕海峽冬景色 石川小百合'],
  ['川の流れのように', '美空ひばり', 'female', '川流不息 美空雲雀'],
  ['愛燦燦', '美空ひばり', 'female', '愛燦燦 美空雲雀'],
  ['舟唄', '八代亜紀', 'female', '舟歌 八代亞紀'],
  ['雨の慕情', '八代亜紀', 'female', '雨的慕情 八代亞紀'],
  ['北の宿から', '都はるみ', 'female', '北國旅宿 都春美'],
  ['夜桜お七', '坂本冬美', 'female', '夜櫻阿七 坂本冬美'],
  ['氷雨', '日野美歌', 'female', '冰雨 日野美歌'],
  ['越冬つばめ', '森昌子', 'female', '越冬燕 森昌子'],
  ['珍島物語', '天童よしみ', 'female', '珍島物語 天童芳美'],
  ['命くれない', '瀬川瑛子', 'female', '生命之紅 瀨川瑛子'],
  ['北国の春', '千昌夫', 'male', '北國之春 千昌夫'],
  ['星影のワルツ', '千昌夫', 'male', '星影圓舞曲 千昌夫'],
  ['与作', '北島三郎', 'male', '與作 北島三郎'],
  ['函館の女', '北島三郎', 'male', '函館之女 北島三郎'],
  ['まつり', '北島三郎', 'male', '祭典 北島三郎'],
  ['雪國', '吉幾三', 'male', '雪國 吉幾三'],
  ['酒よ', '吉幾三', 'male', '酒啊 吉幾三'],
  ['襟裳岬', '森進一', 'male', '襟裳岬 森進一'],
  ['長良川艶歌', '五木ひろし', 'male', '長良川豔歌 五木宏'],
  ['兄弟船', '鳥羽一郎', 'male', '兄弟船 鳥羽一郎'],
  ['北酒場', '細川たかし', 'male', '北酒場 細川貴志'],
  ['矢切の渡し', '細川たかし', 'male', '矢切渡口 細川貴志'],
];

let songs = [];
const state = { sel: null, q: '', status: 'all', lang: '', genre: '', gender: '', tag: '', sort: localStorage.getItem('sb.sort') || 'updated' };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- 載入 ---------- */
async function init() {
  songs = (await db.loadAll()).map(indexSong);
  if (!songs.length && !localStorage.getItem('sb.seeded')) {
    const now = Date.now();
    songs = SAMPLES.map((s, i) => indexSong({ id: uid(), mv: '', karaoke: '', lyrics: '', sample: true, createdAt: now - i * 1000, updatedAt: now - i * 1000, ...s }));
    await db.putMany(songs, { seed: true });
    try { localStorage.setItem('sb.seeded', '1'); } catch {}
  }
  if (!localStorage.getItem('sb.enka1')) {
    const have = new Set(songs.map(x => x.title + '|' + x.artist));
    const now = Date.now();
    const add = ENKA.filter(([t, a]) => !have.has(t + '|' + a)).map(([title, artist, gender, aka], i) => indexSong({
      id: uid(), title, artist, gender, aka, lang: '日文', genre: '演歌', tags: ['日本演歌'], status: 'want', key: 0,
      mv: '', karaoke: '', high: '', low: '', passaggio: '', notes: '', lyrics: '', createdAt: now - 10000 - i, updatedAt: now - 10000 - i,
    }));
    if (add.length) { await db.putMany(add, { seed: true }); songs.push(...add); }
    try { localStorage.setItem('sb.enka1', '1'); } catch {}
  }
  await applyPack(PACK2, 'sb.pack2');
  await applyPack(PACK3, 'sb.pack3');
  db.persist();
  $('#fSort').value = state.sort;
  render();
}

// 套用一批預載歌曲：新歌加入；歌本裡已有的歌只補上空白的 MV 連結
async function applyPack(pack, flag) {
  if (localStorage.getItem(flag)) return;
  const byKey = new Map(songs.map(x => [x.title + '|' + x.artist, x]));
  const now = Date.now(), changed = [];
  pack.forEach(([title, artist, vid], i) => {
    const url = 'https://www.youtube.com/watch?v=' + vid;
    const old = byKey.get(title + '|' + artist);
    if (old) { if (!old.mv) { old.mv = url; changed.push(old); } return; }
    const m = ARTISTS[artist];
    if (!m) return; // 使用者已刪掉的範例歌，不再加回來
    const s = indexSong({
      id: uid(), title, artist, gender: m.gender, aka: [TITLE_AKA[title], m.zh !== artist ? m.zh : ''].filter(Boolean).join(' '),
      lang: '日文', genre: m.genre, tags: m.genre === '演歌' ? ['日本演歌'] : [], status: 'want', key: 0,
      mv: url, karaoke: '', high: '', low: '', passaggio: '', notes: '', lyrics: '', createdAt: now - 20000 - i, updatedAt: now - 20000 - i,
    });
    songs.push(s); changed.push(s);
  });
  if (changed.length) await db.putMany(changed, { seed: true });
  try { localStorage.setItem(flag, '1'); } catch {}
}

/* ---------- 清單 ---------- */
function shortDate(t) { if (!t) return ''; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; }
function keyLabel(k) { return !k ? '原調' : (k > 0 ? '+' : '−') + Math.abs(k) + ' Key'; }
function hl(text, terms) {
  let out = esc(text);
  for (const t of terms) {
    if (!t) continue;
    const e = esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(e, 'gi'), m => `<mark>${m}</mark>`);
  }
  return out;
}
function snippet(lyrics, term) {
  const i = lyrics.toLowerCase().indexOf(term);
  if (i < 0) return '';
  const a = lyrics.lastIndexOf('\n', i) + 1, b = lyrics.indexOf('\n', i);
  const line = lyrics.slice(a, b < 0 ? undefined : b);
  if (line.length <= 50) return line;
  const st = Math.max(0, i - a - 15);
  return (st ? '…' : '') + line.slice(st, st + 50) + '…';
}

function filtered() {
  const terms = parseQuery(state.q);
  const rows = [];
  for (const s of songs) {
    if (state.status !== 'all' && s.status !== state.status) continue;
    if (state.lang && s.lang !== state.lang) continue;
    if (state.genre && s.genre !== state.genre) continue;
    if (state.gender && s.gender !== state.gender) continue;
    if (state.tag && !(s.tags || []).includes(state.tag)) continue;
    const m = matchSong(s, terms);
    if (m) rows.push({ s, ...m });
  }
  const order = { ktv: 0, mastered: 1, practice: 2, want: 3 };
  const cmp = {
    updated: (a, b) => b.s.updatedAt - a.s.updatedAt,
    title: (a, b) => a.s.title.localeCompare(b.s.title, 'zh-Hant-TW-u-co-zhuyin'),
    artist: (a, b) => (a.s.artist || '').localeCompare(b.s.artist || '', 'zh-Hant-TW-u-co-zhuyin'),
    status: (a, b) => (order[a.s.status] ?? 9) - (order[b.s.status] ?? 9),
    stale: (a, b) => (a.s.lastPlayed || 0) - (b.s.lastPlayed || 0),
    requested: (a, b) => (b.s.requestCount || 0) - (a.s.requestCount || 0),
    played: (a, b) => (b.s.playCount || 0) - (a.s.playCount || 0) || (b.s.lastPlayed || 0) - (a.s.lastPlayed || 0),
  }[state.sort] || ((a, b) => b.s.updatedAt - a.s.updatedAt);
  rows.sort((a, b) => (terms.length ? b.score - a.score : 0) || cmp(a, b));
  return { rows, terms };
}

const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>';
const ICON_MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';

// 伴奏連結：使用者自己填的優先，沒填就用預載的伴奏影片
const karaokeOf = s => s.karaoke || (KARAOKE[s.title + '|' + s.artist] ? 'https://www.youtube.com/watch?v=' + KARAOKE[s.title + '|' + s.artist] : '');
const ytSearch = (s, extra) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${s.title} ${s.artist || ''} ${extra}`.replace(/\s+/g, ' ').trim());
let lastRows = [];
function render() {
  renderFilters();
  const { rows, terms } = filtered();
  lastRows = rows;
  if (state.sel) { for (const id of state.sel) if (!songs.some(s => s.id === id)) state.sel.delete(id); renderSelBar(); }
  const n = songs.length;
  $('#count').textContent = n ? `${n} 首歌` + (rows.length !== n ? `，顯示 ${rows.length} 首` : '') : '還沒有歌';
  const list = $('#list');
  if (!n) {
    list.innerHTML = `<div class="empty"><b>歌本是空的</b>按右下角「新增歌曲」，貼上 YouTube 網址就能開始。</div>`;
    return;
  }
  if (!rows.length) {
    list.innerHTML = `<div class="empty"><b>找不到「${esc(state.q)}」</b>試試歌手名、注音首字（例如 ㄍㄅㄑㄑ）或拼音縮寫（例如 gbqq）。</div>`;
    return;
  }
  list.innerHTML = rows.map(({ s, lyricHit }) => {
    const st = ST[s.status];
    const sn = lyricHit ? snippet(s.lyrics, lyricHit) : '';
    const on = state.sel?.has(s.id);
    return `<article class="song" data-id="${esc(s.id)}" style="--sc:${st ? st.c : 'var(--line)'}" tabindex="0"${state.sel ? ` role="checkbox" aria-checked="${!!on}"` : ''}>
      <span class="sck" aria-hidden="true">${on ? '✓' : ''}</span>
      <div class="t">${hl(s.title, terms)}</div>
      <div class="links">
        <a class="lk mv ${s.mv ? '' : 'find'}" href="${esc(s.mv || ytSearch(s, ''))}" target="_blank" rel="noopener" title="${s.mv ? '原曲 MV' : '還沒有連結，點了會搜尋 YouTube'}">${ICON_PLAY}<span>原曲</span></a>
        ${(() => { const k = karaokeOf(s); return `<a class="lk ${k ? '' : 'find'}" href="${esc(k || ytSearch(s, s.lang === '日文' ? 'カラオケ' : '伴奏'))}" target="_blank" rel="noopener" title="${k ? '伴奏' : '還沒有連結，點了會搜尋 YouTube 伴奏版'}">`; })()}${ICON_MIC}<span>伴奏</span></a>
      </div>
      <div class="a">${hl(s.artist || '未填歌手', terms)}${terms.length && s.aka ? `<span class="aka">${hl(s.aka, terms)}</span>` : ''}</div>
      <div class="meta">
        ${st ? `<span class="pill st">${st.label}</span>` : ''}
        ${s.key ? `<span class="pill key">${keyLabel(s.key)}</span>` : ''}
        ${s.high ? `<span class="pill key">最高 ${esc(s.high)}</span>` : ''}
        ${GD[s.gender] ? `<span class="pill">${GD[s.gender].label}</span>` : ''}
        ${s.lang ? `<span class="pill">${esc(s.lang)}</span>` : ''}
        ${s.genre ? `<span class="pill">${esc(s.genre)}</span>` : ''}
        ${(s.tags || []).map(t => `<span class="pill">#${esc(t)}</span>`).join('')}
        ${s.chords ? '<span class="pill">和弦譜</span>' : ''}${(s.sheets || []).length ? `<span class="pill">譜圖 ${s.sheets.length}</span>` : ''}
        ${s.requestCount ? `<span class="pill">被點 ${s.requestCount} 次</span>` : ''}
        ${s.playCount ? `<span class="pill">唱過 ${s.playCount} 次 · ${shortDate(s.lastPlayed)}</span>` : ''}
      </div>
      <div class="acts">
        <button type="button" class="act" data-act="stage">▶ 演出</button>
        ${(() => { const n = allSetlists().filter(l => inList(l.id, s.id)).length; return `<button type="button" class="act" data-act="setlist" aria-pressed="${n > 0}">${n ? `✓ 在 ${n} 個歌單` : '＋ 歌單'}</button>`; })()}
      </div>
      ${sn ? `<div class="snip">歌詞：${hl(sn, [lyricHit])}</div>` : ''}
    </article>`;
  }).join('');
}

function renderFilters() {
  const counts = { all: songs.length };
  songs.forEach(s => counts[s.status] = (counts[s.status] || 0) + 1);
  $('#statusChips').innerHTML = [{ v: 'all', label: '全部' }, ...STATUS].map(s =>
    `<button class="chip" data-v="${s.v}" aria-pressed="${state.status === s.v}">${s.label}<span class="n">${counts[s.v] || 0}</span></button>`).join('');
  const langs = [...new Set(songs.map(s => s.lang).filter(Boolean))];
  $('#fLang').innerHTML = `<option value="">所有語言</option>` + langs.map(l => `<option ${l === state.lang ? 'selected' : ''}>${esc(l)}</option>`).join('');
  $('#fGender').innerHTML = `<option value="">所有歌手</option>` + GENDERS.map(g => `<option value="${g.v}" ${g.v === state.gender ? 'selected' : ''}>${g.label}</option>`).join('');
  const tags = allTags();
  if (state.tag && !tags.includes(state.tag)) state.tag = '';
  $('#fTag').innerHTML = `<option value="">所有標籤</option>` + tags.map(t => `<option value="${esc(t)}" ${t === state.tag ? 'selected' : ''}>#${esc(t)}</option>`).join('');
}
const allTags = () => [...new Set(songs.flatMap(s => s.tags || []))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));

$('#q').addEventListener('input', e => { state.q = e.target.value; render(); });
$('#statusChips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { state.status = b.dataset.v; render(); } });
$('#fLang').addEventListener('change', e => { state.lang = e.target.value; render(); });
$('#fGender').addEventListener('change', e => { state.gender = e.target.value; render(); });
$('#fTag').addEventListener('change', e => { state.tag = e.target.value; render(); });
$('#fSort').addEventListener('change', e => { state.sort = e.target.value; try { localStorage.setItem('sb.sort', state.sort); } catch {} render(); });
$('#list').addEventListener('click', e => {
  if (state.sel) {
    const c = e.target.closest('.song'); if (!c) return;
    e.preventDefault();
    const id = c.dataset.id, on = !state.sel.has(id);
    if (on) state.sel.add(id); else state.sel.delete(id);
    c.setAttribute('aria-checked', on); c.querySelector('.sck').textContent = on ? '✓' : '';
    renderSelBar();
    return;
  }
  if (e.target.closest('a')) return;
  const act = e.target.closest('[data-act]');
  if (act) {
    const id = act.closest('.song').dataset.id;
    if (act.dataset.act === 'stage') openStage(id, inSetlist(id));
    else openPickList(id);
    return;
  }
  const c = e.target.closest('.song'); if (c) openEditor(songs.find(s => s.id === c.dataset.id));
});
$('#list').addEventListener('keydown', e => { if ((e.key === 'Enter' || (e.key === ' ' && state.sel)) && e.target.classList.contains('song')) { e.preventDefault(); e.target.click(); } });

/* ---------- 多選 ---------- */
function setSelecting(on) {
  state.sel = on ? new Set() : null;
  document.body.classList.toggle('selecting', on);
  $('#btnSelect').setAttribute('aria-pressed', on);
  $('#selBar').hidden = !on;
  render();
}
function renderSelBar() {
  const n = state.sel.size;
  $('#selCount').textContent = `已選 ${n} 首`;
  const all = lastRows.length && lastRows.every(r => state.sel.has(r.s.id));
  $('#selAll').textContent = all ? '全不選' : (lastRows.length < songs.length ? `全選 ${lastRows.length} 首` : '全選');
  ['#selList', '#selStatus', '#selDel'].forEach(k => $(k).disabled = !n);
}
$('#btnSelect').addEventListener('click', () => setSelecting(!state.sel));
$('#selDone').addEventListener('click', () => setSelecting(false));
$('#selAll').addEventListener('click', () => {
  const all = lastRows.every(r => state.sel.has(r.s.id));
  lastRows.forEach(r => all ? state.sel.delete(r.s.id) : state.sel.add(r.s.id));
  render();
});
$('#selList').addEventListener('click', () => { if (state.sel.size) openPickList([...state.sel]); });
$('#selStatus').addEventListener('click', () => {
  if (!state.sel.size) return;
  $('#psTitle').textContent = `把 ${state.sel.size} 首歌的熟練度改成`;
  $('#psList').innerHTML = STATUS.map(x => `<button type="button" class="pl-item" data-v="${x.v}" style="color:${x.c}"><span>${x.label}</span></button>`).join('');
  openSheet($('#pickStatus'));
});
$('#psList').addEventListener('click', async e => {
  const b = e.target.closest('[data-v]'); if (!b) return;
  const v = b.dataset.v, now = Date.now(), upd = [];
  for (const s of songs) if (state.sel.has(s.id) && s.status !== v) { s.status = v; s.updatedAt = now; upd.push(s); }
  if (upd.length) await db.putMany(upd);
  closeSheet($('#pickStatus')); render();
  toast(`已把 ${state.sel.size} 首改成「${ST[v].label}」`);
});
$('#selDel').addEventListener('click', async () => {
  const n = state.sel.size; if (!n || !(await confirmBox(`確定刪除選取的 ${n} 首歌？刪除後無法復原。`))) return;
  for (const id of state.sel) await db.remove(id);
  songs = songs.filter(s => !state.sel.has(s.id));
  state.sel.clear(); render(); toast(`已刪除 ${n} 首`);
});

/* ---------- 面板 ---------- */
let lastFocus = null;
function openSheet(el) { lastFocus = document.activeElement; el.hidden = false; document.body.style.overflow = 'hidden'; }
function closeSheet(el) { el.hidden = true; if ([...document.querySelectorAll('.sheet')].every(s => s.hidden)) document.body.style.overflow = ''; lastFocus?.focus?.(); }
document.querySelectorAll('.sheet').forEach(sh => {
  sh.addEventListener('click', e => { if (e.target === sh || e.target.closest('[data-close]')) closeSheet(sh); });
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#qr').hidden) { $('#qrClose').click(); return; }
  if (!$('#stage').hidden) return;
  const open = [...document.querySelectorAll('.sheet')].reverse().find(s => !s.hidden);
  if (open) closeSheet(open);
  else if (state.sel) setSelecting(false);
});

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2200);
}
function confirmBox(msg) {
  return new Promise(res => {
    const box = $('#confirm'); $('#cfMsg').textContent = msg; openSheet(box);
    const done = v => { closeSheet(box); $('#cfYes').onclick = $('#cfNo').onclick = null; res(v); };
    $('#cfYes').onclick = () => done(true); $('#cfNo').onclick = () => done(false);
    $('#cfNo').focus();
  });
}

/* ---------- 編輯 ---------- */
const form = $('#form');
let editing = null, draft = null;

form.lang.innerHTML = `<option value="">未選</option>` + LANGS.map(l => `<option>${l}</option>`).join('');
$('#notes').innerHTML = NOTES.map(n => `<option value="${n}">`).join('');
$('#genreList').innerHTML = GENRES.map(g => `<option value="${esc(g)}">`).join('');
$('#genderSeg').innerHTML = GENDERS.map(g => `<button type="button" role="radio" data-v="${g.v}">${g.label}</button>`).join('');
form.origKey.innerHTML = `<option value="">未填</option>` + KEYS.map(k => `<option>${k}</option>`).join('') + KEYS.map(k => `<option>${k}m</option>`).join('');
$('#statusSeg').innerHTML = STATUS.map(s => `<button type="button" role="radio" data-v="${s.v}" style="--sc:${s.c}">${s.label}</button>`).join('');

function openEditor(song) {
  editing = song || null;
  draft = song ? { ...song, tags: [...(song.tags || [])], sheets: [...(song.sheets || [])] } : { tags: [], sheets: [], status: 'want', key: 0, lang: '', mv: '', karaoke: '' };
  $('#edTitle').textContent = song ? '編輯歌曲' : '新增歌曲';
  for (const f of ['mv', 'karaoke', 'title', 'artist', 'aka', 'lang', 'genre', 'high', 'low', 'passaggio', 'notes', 'lyrics', 'origKey', 'chords']) form[f].value = draft[f] || '';
  if (song && !form.karaoke.value) form.karaoke.value = karaokeOf(song);
  form.capo.value = draft.capo || ''; form.bpm.value = draft.bpm || ''; form.duration.value = draft.duration ? fmtDur(draft.duration) : '';
  $('#edActions').hidden = !song;
  if (song) {
    $('#edStats').textContent = song.playCount ? `唱過 ${song.playCount} 次，上次 ${new Date(song.lastPlayed).toLocaleDateString('zh-TW')}` : '還沒有演唱紀錄';
  }
  renderThumbs(); renderEdLists();
  $('#mvHint').textContent = ''; $('#karaokeHint').textContent = '';
  $('#btnDelete').hidden = !song;
  const artists = [...new Set(songs.map(s => s.artist).filter(Boolean))];
  $('#artistList').innerHTML = artists.map(a => `<option value="${esc(a)}">`).join('');
  renderTags(); renderStatus(); renderKey(); renderGender();
  openSheet($('#editor'));
  form.scrollTop = 0; $('#editor .sheet-body').scrollTop = 0;
  if (!song) setTimeout(() => form.mv.focus(), 50);
}
$('#btnAdd').addEventListener('click', () => openEditor(null));

function renderThumbs() {
  $('#thumbs').innerHTML = draft.sheets.map((src, i) => `<div class="thumb"><img src="${esc(src)}" alt="譜圖片 ${i + 1}"><button type="button" data-i="${i}" aria-label="刪除譜圖片 ${i + 1}">×</button></div>`).join('');
}
$('#thumbs').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { draft.sheets.splice(+b.dataset.i, 1); renderThumbs(); } });
// 壓縮圖片：長邊最多 1800px，存成 JPEG
async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    // 雲端每張圖上限約 1MB，太大就降低畫質
    let q = 0.82, out = c.toDataURL('image/jpeg', q);
    while (out.length > 850000 && q > 0.4) { q -= 0.12; out = c.toDataURL('image/jpeg', q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
$('#imgInput').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  for (const f of files) { try { draft.sheets.push(await compress(f)); } catch { toast('有一張圖片讀不到'); } }
  renderThumbs();
});
$('#lyFind').addEventListener('click', () => {
  const t = form.title.value.trim(); if (!t) { toast('請先填歌名'); form.title.focus(); return; }
  findLyrics(t, form.artist.value.trim());
});
function findLyrics(title, artist) {
  const q = `${title} ${artist || ''} 歌詞`.replace(/\s+/g, ' ').trim();
  window.open('https://www.google.com/search?q=' + encodeURIComponent(q), '_blank', 'noopener');
}
$('#edStage').addEventListener('click', async () => { const s = await saveForm(); if (s) openStage(s.id, inSetlist(s.id)); });
// 歌曲卡片「＋ 歌單」：選擇加入哪個歌單，或新建歌單
// 多選時 pickIds 為多首：全部都在 → ✓（點了整批移出）；部分在 → –（點了補齊）
let pickIds = [];
function drawPickList() {
  pickIds = pickIds.filter(id => songs.some(x => x.id === id)); if (!pickIds.length) return;
  const one = pickIds.length === 1 ? songs.find(x => x.id === pickIds[0]) : null;
  $('#plTitle').textContent = one ? `把「${one.title}」加入歌單` : `把 ${pickIds.length} 首歌加入／移出歌單`;
  $('#plList').innerHTML = allSetlists().map(l => {
    const k = pickIds.filter(id => inList(l.id, id)).length, all = k === pickIds.length, part = k > 0 && !all;
    const info = one ? `${l.n} 首` : `${l.n} 首${k ? ` · 已含 ${k}` : ''}`;
    return `<button type="button" class="pl-item" aria-pressed="${all}" data-part="${part}" data-l="${esc(l.id)}"><span>${esc(l.name)} <small>${info}</small></span><span class="ck">${all ? '✓' : part ? '–' : ''}</span></button>`;
  }).join('');
}
function openPickList(ids) { pickIds = [].concat(ids); $('#plName').value = ''; drawPickList(); openSheet($('#pickList')); }
$('#plList').addEventListener('click', e => {
  const b = e.target.closest('[data-l]'); if (!b) return;
  const name = b.querySelector('span').firstChild.textContent.trim();
  const all = b.getAttribute('aria-pressed') === 'true';
  const n = setInList(b.dataset.l, pickIds, !all);
  if (pickIds.length === 1) toast(all ? '已移出歌單' : `已加入「${name}」`);
  else toast(all ? `已從「${name}」移出 ${n} 首` : `已加入「${name}」${n} 首`);
  drawPickList(); render();
});
$('#plNew').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#plName').value.trim(); if (!name) { $('#plName').focus(); return; }
  createSetlist(name, pickIds); $('#plName').value = '';
  toast(`已建立「${name}」並加入 ${pickIds.length > 1 ? pickIds.length + ' 首' : ''}`.trim()); drawPickList(); render();
});

// 編輯畫面：勾選要加入哪些歌單
function renderEdLists() {
  const ls = allSetlists();
  $('#edListsGrp').hidden = !editing;
  if (!editing) return;
  $('#edLists').innerHTML = ls.map(l => { const on = inList(l.id, editing.id); return `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-l="${esc(l.id)}">${on ? '✓ ' : '＋ '}${esc(l.name)}</button>`; }).join('');
}
$('#edLists').addEventListener('click', e => {
  const b = e.target.closest('[data-l]'); if (!b || !editing) return;
  toggleInList(b.dataset.l, editing.id); renderEdLists(); render();
});

function renderStatus() {
  $('#statusSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === draft.status));
}
$('#statusSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { draft.status = b.dataset.v; renderStatus(); } });

function renderGender() {
  $('#genderSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === draft.gender));
}
$('#genderSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  draft.gender = draft.gender === b.dataset.v ? '' : b.dataset.v; renderGender();
});
// 輸入已知歌手時，自動帶入歌手類別
form.artist.addEventListener('change', () => {
  if (draft.gender) return;
  const hit = songs.find(s => s.artist === form.artist.value.trim() && s.gender);
  if (hit) { draft.gender = hit.gender; renderGender(); }
});
function renderKey() { $('#keyOut').textContent = keyLabel(draft.key || 0); }
$('#keyUp').onclick = () => { draft.key = Math.min(12, (draft.key || 0) + 1); renderKey(); };
$('#keyDown').onclick = () => { draft.key = Math.max(-12, (draft.key || 0) - 1); renderKey(); };

function renderTags() {
  const box = $('#tagBox'), input = $('#tagInput');
  box.querySelectorAll('.tag').forEach(t => t.remove());
  draft.tags.forEach((t, i) => {
    const el = document.createElement('span'); el.className = 'tag'; el.textContent = t;
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', '移除標籤 ' + t);
    x.onclick = () => { draft.tags.splice(i, 1); renderTags(); };
    el.append(x); box.insertBefore(el, input);
  });
  const sug = allTags().filter(t => !draft.tags.includes(t)).slice(0, 12);
  $('#tagSuggest').innerHTML = sug.map(t => `<button type="button" class="chip sm" data-t="${esc(t)}">+ ${esc(t)}</button>`).join('');
}
function addTag(v) {
  v = v.trim().replace(/^#/, '');
  if (v && !draft.tags.includes(v)) draft.tags.push(v);
  $('#tagInput').value = ''; renderTags();
}
$('#tagInput').addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ',' || e.key === '，') && !e.isComposing) { e.preventDefault(); addTag(e.target.value); }
  else if (e.key === 'Backspace' && !e.target.value && draft.tags.length) { draft.tags.pop(); renderTags(); }
});
$('#tagInput').addEventListener('blur', e => { if (e.target.value.trim()) addTag(e.target.value); });
$('#tagSuggest').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) addTag(b.dataset.t); });

// 貼上 YouTube 網址 → 自動帶入
async function onLink(field) {
  const url = form[field].value.trim(), hint = $('#' + field + 'Hint');
  hint.className = 'hint';
  if (!url) { hint.textContent = ''; return; }
  if (!isYouTube(url)) { hint.textContent = '不是 YouTube 網址，會直接存成連結。'; return; }
  if (url === hint.dataset.url) return;
  hint.dataset.url = url;
  hint.textContent = '正在讀取影片標題…';
  const info = await fetchInfo(url);
  if (form[field].value.trim() !== url) return;
  if (!info) { hint.textContent = '讀不到影片標題（可能沒有網路），請手動輸入歌名。'; return; }
  const g = guessSong(info.title, info.author);
  const filled = [];
  if (!form.title.value.trim() && g.title) { form.title.value = g.title; filled.push('歌名'); }
  if (!form.artist.value.trim() && g.artist) { form.artist.value = g.artist; filled.push('歌手'); form.artist.dispatchEvent(new Event('change')); }
  hint.className = 'hint ok';
  hint.textContent = `影片：${info.title}` + (filled.length ? `（已帶入${filled.join('、')}，可再修改）` : '');
}
['mv', 'karaoke'].forEach(f => {
  form[f].addEventListener('change', () => onLink(f));
  form[f].addEventListener('paste', () => setTimeout(() => onLink(f), 0));
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const wasNew = !editing;
  if (await saveForm()) toast(wasNew ? '已加入歌本' : '已更新');
});

async function saveForm() {
  if ($('#tagInput').value.trim()) addTag($('#tagInput').value);
  const title = form.title.value.trim();
  if (!title) { toast('請填寫歌名'); form.title.focus(); return null; }
  const now = Date.now();
  const s = { ...draft, id: draft.id || uid(), createdAt: draft.createdAt || now, updatedAt: now, title };
  for (const f of ['mv', 'karaoke', 'artist', 'aka', 'lang', 'genre', 'high', 'low', 'passaggio', 'notes', 'lyrics', 'origKey']) s[f] = form[f].value.trim();
  s.chords = form.chords.value.replace(/\s+$/, '');
  s.capo = Math.max(0, Math.min(11, parseInt(form.capo.value) || 0));
  s.bpm = Math.max(0, Math.min(300, parseInt(form.bpm.value) || 0));
  s.duration = parseDur(form.duration.value);
  s.high = s.high.toUpperCase(); s.low = s.low.toUpperCase(); s.passaggio = s.passaggio.toUpperCase();
  delete s.sample;
  indexSong(s);
  await db.put(s);
  const i = songs.findIndex(x => x.id === s.id);
  if (i >= 0) songs[i] = s; else songs.unshift(s);
  closeSheet($('#editor'));
  render();
  return s;
}

$('#btnDelete').addEventListener('click', async () => {
  if (!editing || !(await confirmBox(`確定刪除「${editing.title}」？`))) return;
  await db.remove(editing.id);
  songs = songs.filter(s => s.id !== editing.id);
  closeSheet($('#editor')); render(); toast('已刪除');
});

/* ---------- 設定 ---------- */
function applyTheme(t) {
  const sys = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t === 'auto' ? sys : t;
  document.querySelector('meta[name=theme-color]').content = document.documentElement.dataset.theme === 'light' ? '#f1ede8' : '#2a2827';
  $('#themeSeg').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', b.dataset.v === t));
}
// 改版為莫蘭迪淺色預設：舊版存的外觀設定重設一次
try { if (!localStorage.getItem('sb.morandi')) { localStorage.removeItem('sb.theme'); localStorage.setItem('sb.morandi', '1'); } } catch {}
let theme = (() => { try { return localStorage.getItem('sb.theme'); } catch { return null; } })() || 'light';
applyTheme(theme);
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => theme === 'auto' && applyTheme('auto'));
$('#themeSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  theme = b.dataset.v; try { localStorage.setItem('sb.theme', theme); } catch {} applyTheme(theme);
});

$('#btnSettings').addEventListener('click', () => {
  $('#sampleGrp').hidden = !songs.some(s => s.sample);
  $('#backupMsg').textContent = db.storageMode() === 'memory' ? '注意：這個瀏覽器不允許儲存資料，關閉後會消失，請盡快匯出備份。' : '';
  openSheet($('#settings'));
});
const backupJSON = () => JSON.stringify({ app: 'songbook', version: 1, exportedAt: new Date().toISOString(), songs: songs.map(({ _k, ...s }) => s) }, null, 1);
const today = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
$('#btnExport').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([backupJSON()], { type: 'application/json' }));
  a.download = `歌本備份-${today()}.json`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  $('#backupMsg').textContent = `已匯出 ${songs.length} 首。若沒有開始下載，請改用「複製備份內容」。`;
});
$('#btnCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(backupJSON()); $('#backupMsg').textContent = '已複製，可以貼到記事本或雲端硬碟保存。'; }
  catch { $('#backupMsg').textContent = '這個瀏覽器不允許複製，請改用「匯出備份檔」。'; }
});
$('#fileImport').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const list = Array.isArray(data) ? data : data.songs;
    if (!Array.isArray(list)) throw 0;
    const valid = list.filter(s => s && typeof s.title === 'string' && s.title.trim()).map(s => indexSong({
      id: String(s.id || uid()), title: s.title.trim(), chords: String(s.chords || ''), origKey: String(s.origKey || ''),
      capo: parseInt(s.capo) || 0, requestCount: parseInt(s.requestCount) || 0, bpm: parseInt(s.bpm) || 0, duration: parseInt(s.duration) || 0, playCount: parseInt(s.playCount) || 0, lastPlayed: +s.lastPlayed || 0,
      sheets: Array.isArray(s.sheets) ? s.sheets.filter(x => typeof x === 'string' && x.startsWith('data:image/')) : [], artist: String(s.artist || ''), aka: String(s.aka || ''), gender: GD[s.gender] ? s.gender : '', lang: String(s.lang || ''), genre: String(s.genre || ''),
      tags: Array.isArray(s.tags) ? s.tags.map(String) : [], mv: String(s.mv || ''), karaoke: String(s.karaoke || ''),
      status: ST[s.status] ? s.status : 'want', key: Math.max(-12, Math.min(12, parseInt(s.key) || 0)),
      high: String(s.high || ''), low: String(s.low || ''), passaggio: String(s.passaggio || ''), notes: String(s.notes || ''), lyrics: String(s.lyrics || ''),
      createdAt: +s.createdAt || Date.now(), updatedAt: +s.updatedAt || Date.now(),
    }));
    if (!(await confirmBox(`要匯入 ${valid.length} 首歌嗎？同一首歌（相同 ID）會被備份裡的版本取代。`))) return;
    await db.putMany(valid);
    const map = new Map(songs.map(s => [s.id, s])); valid.forEach(s => map.set(s.id, s));
    songs = [...map.values()];
    render(); $('#backupMsg').textContent = `已匯入 ${valid.length} 首。`;
  } catch { $('#backupMsg').textContent = '這個檔案不是歌本備份，無法匯入。'; }
});
$('#btnClearSamples').addEventListener('click', async () => {
  const ids = songs.filter(s => s.sample).map(s => s.id);
  for (const id of ids) await db.remove(id);
  songs = songs.filter(s => !s.sample); $('#sampleGrp').hidden = true; render(); toast(`已移除 ${ids.length} 首範例`);
});

// 安裝提示與離線快取
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#btnInstall').hidden = false; });
$('#btnInstall').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#btnInstall').hidden = true; });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  try { navigator.serviceWorker?.register('sw.js').catch(() => {}); } catch {}
}

const audienceOf = new URLSearchParams(location.search).get('b');
if (audienceOf) startAudience(audienceOf);
else {
initBusker({
  find: id => songs.find(s => s.id === id),
  save: async s => { s.updatedAt = s.updatedAt || Date.now(); indexSong(s); await db.put(s); },
  openSheet, closeSheet, toast, confirm: confirmBox, rerender: () => render(),
});
initSync({
  songs: () => songs,
  upsertLocal: async s => { indexSong(s); await db.put(s, { fromCloud: true }); const i = songs.findIndex(x => x.id === s.id); if (i >= 0) songs[i] = s; else songs.push(s); },
  removeLocal: async (id, newId) => { await db.remove(id, { fromCloud: true }); songs = songs.filter(s => s.id !== id); if (newId) remapSetlist(id, newId); },
  rerender: () => render(), reloadBusker,
  onStatus: st => {
    const t = { off: '雲端同步：未登入', syncing: '雲端同步中…', ok: '雲端同步：已同步 ' + new Date(st.at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }), offline: '雲端同步：目前離線，連上網路後會自動同步', error: '雲端同步失敗：' + st.err }[st.state];
    const el = document.querySelector('#syncState'); if (el) el.textContent = t;
  },
});
addEventListener('sb-meta', () => metaChanged());
initLive({
  songs: () => songs, find: id => songs.find(s => s.id === id), inSetlist, toggleSetlist,
  save: async s => { indexSong(s); await db.put(s); },
  openSheet, closeSheet, toast, confirm: confirmBox, rerender: () => render(),
});
init();
}
