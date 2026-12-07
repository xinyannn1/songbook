// 觀眾頁：?b=<表演者 ID>。看歌本、搜尋、點歌。
import * as cloud from './cloud.js';
import { indexSong, parseQuery, matchSong } from './search.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';

export async function startAudience(uid) {
  document.body.classList.add('aud-mode');
  document.title = '點歌';
  const root = $('#aud'); root.hidden = false;
  root.innerHTML = `<p class="aud-loading">載入歌本中…</p>`;
  if (!cloud.enabled) { root.innerHTML = `<p class="aud-loading">這個歌本還沒有開放線上點歌。</p>`; return; }

  let book = null, songs = [], q = '', pick = null;
  const sent = new Map(); // songId -> 時間，避免一直重複點

  const draw = () => {
    if (!book) { root.innerHTML = `<p class="aud-loading">找不到這個歌本，請再掃一次 QR Code。</p>`; return; }
    const terms = parseQuery(q);
    const rows = songs.map(s => ({ s, m: matchSong(s, terms) })).filter(x => x.m).sort((a, b) => (terms.length ? b.m.score - a.m.score : 0));
    $('#audList').innerHTML = rows.length ? rows.map(({ s }) => `<li class="aud-song">
        <div><b>${esc(s.title)}</b><small>${esc(s.artist || '')}${s.lang ? ' · ' + esc(s.lang) : ''}</small></div>
        ${book.open ? `<button type="button" class="btn primary" data-id="${esc(s.id)}" ${sent.has(s.id) ? 'disabled' : ''}>${sent.has(s.id) ? '已點' : '點這首'}</button>` : ''}
      </li>`).join('') : `<li class="aud-loading">找不到「${esc(q)}」</li>`;
    $('#audState').textContent = book.open ? `共 ${songs.length} 首，點一首歌給我唱吧！` : `共 ${songs.length} 首。現在沒有開放點歌，可以先逛逛。`;
    $('#audState').classList.toggle('closed', !book.open);
  };
  const frame = () => {
    root.innerHTML = `<header class="aud-head">
        <h1>${esc(book.name || '我的歌本')}</h1>
        <p id="audState" class="aud-state"></p>
        <div class="aud-links">${(book.links || []).filter(l => safeUrl(l.url)).map(l => `<a class="btn" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.type)}</a>`).join('')}</div>
      </header>
      <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
        <input id="audQ" type="search" placeholder="搜尋歌名、歌手、ㄍㄅ、gb" autocomplete="off" aria-label="搜尋歌曲"></label>
      <ul class="aud-list" id="audList"></ul>
      <div id="audReq" class="sheet center" hidden role="dialog" aria-modal="true" aria-labelledby="audReqT">
        <form class="sheet-body small" id="audForm">
          <h2 id="audReqT"></h2>
          <label class="fld"><span>你的名字（可不填）</span><input name="name" maxlength="30" autocomplete="nickname"></label>
          <label class="fld"><span>想說的話（可不填）</span><input name="msg" maxlength="120" placeholder="例如：送給今天生日的朋友"></label>
          <div class="btnrow end"><button type="button" class="btn" id="audCancel">取消</button><button type="submit" class="btn primary">送出點歌</button></div>
        </form>
      </div>`;
    $('#audQ').addEventListener('input', e => { q = e.target.value; draw(); });
    $('#audList').addEventListener('click', e => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      pick = songs.find(s => s.id === b.dataset.id); if (!pick) return;
      $('#audReqT').textContent = `點歌：${pick.title}`;
      $('#audReq').hidden = false; $('#audForm').name.focus();
    });
    $('#audCancel').onclick = () => { $('#audReq').hidden = true; };
    $('#audForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('[type=submit]');
      btn.disabled = true; btn.textContent = '送出中…';
      try {
        await cloud.sendRequest(uid, { songId: pick.id, title: pick.title, artist: pick.artist, name: f.name.value.trim(), msg: f.msg.value.trim() });
        try { localStorage.setItem('aud.name', f.name.value.trim()); } catch {}
        sent.set(pick.id, Date.now()); $('#audReq').hidden = true; f.msg.value = '';
        toast('已送出，謝謝點歌！'); draw();
      } catch (err) {
        toast(book.open ? '送出失敗，請檢查網路再試一次' : '現在沒有開放點歌');
      } finally { btn.disabled = false; btn.textContent = '送出點歌'; }
    });
    try { $('#audForm').name.value = localStorage.getItem('aud.name') || ''; } catch {}
    draw();
  };

  let framed = false;
  await cloud.watchBook(uid, b => {
    book = b;
    if (b) songs = (b.songs || []).map(s => indexSong({ ...s, tags: [], notes: '', lyrics: '', chords: '' }));
    if (b && !framed) { framed = true; frame(); } else if (b) draw(); else draw();
  });
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600);
}
