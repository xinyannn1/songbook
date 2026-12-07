// 和弦譜：解析、移調、轉成 HTML
// 支援兩種寫法：
//   1. ChordPro 行內：[C]月亮代表[G]我的心
//   2. 和弦寫在歌詞上一行：  C        G
//                           月亮代表我的心
// 另外支援 {c: 副歌}、{comment: …}、[Verse] 這類段落標示。

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PREF = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']; // 常見寫法
export const KEYS = PREF;

const CHORD = /^([A-G])([#b♯♭]?)((?:maj|min|m|M|dim|aug|sus|add|°|ø|\+|-|\d|\(|\)|#|b|♯|♭)*)(?:\/([A-G])([#b♯♭]?))?$/;

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function isChord(tok) { return CHORD.test(tok.trim()); }

function noteIndex(root, acc) {
  let i = SHARP.indexOf(root);
  if (acc === '#' || acc === '♯') i++;
  if (acc === 'b' || acc === '♭') i--;
  return (i + 12) % 12;
}
function noteName(i, flats) { return (flats ? FLAT : SHARP)[((i % 12) + 12) % 12]; }

// 目標調偏好降記號的話，用降記號寫
function prefersFlats(keyName) { return /b|♭/.test(keyName || '') || ['F', 'Dm', 'Gm', 'Cm', 'Fm'].includes(keyName); }

export function transposeKey(key, n) {
  if (!key) return '';
  const m = key.match(/^([A-G])([#b♯♭]?)(m?)$/);
  if (!m) return key;
  return PREF[(noteIndex(m[1], m[2]) + n + 120) % 12] + m[3];
}

export function transposeChord(ch, n, flats) {
  if (!n) return ch;
  const m = ch.trim().match(CHORD);
  if (!m) return ch;
  const [, r, a, q, br, ba] = m;
  let out = noteName(noteIndex(r, a) + n, flats) + q;
  if (br) out += '/' + noteName(noteIndex(br, ba) + n, flats);
  return out;
}

function isChordLine(line) {
  const toks = line.trim().split(/\s+/).filter(Boolean);
  return toks.length > 0 && toks.every(t => isChord(t) || /^[|:\-/%x×.]+$/.test(t)) && toks.some(isChord);
}

// 回傳 HTML；n = 移調半音數；showChords = 是否顯示和弦
export function renderChart(text, { n = 0, key = '', showChords = true } = {}) {
  const flats = prefersFlats(transposeKey(key, n)) || (!key && n < 0);
  const tr = c => esc(transposeChord(c, n, flats));
  const out = [];
  let afterRow = false;
  for (const raw of (text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/\t/g, '    ');
    const dir = line.match(/^\s*\{\s*(?:c|comment|ci|soc|start_of_chorus|title|t|subtitle|st)\s*:?\s*(.*?)\s*\}\s*$/i);
    if (dir) { if (dir[1]) out.push(`<div class="ch-sec">${esc(dir[1])}</div>`); continue; }
    if (/^\s*\{.*\}\s*$/.test(line)) continue; // 其他 ChordPro 指令略過
    const sec = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (sec && !isChord(sec[1])) { out.push(`<div class="ch-sec">${esc(sec[1])}</div>`); continue; }
    if (!line.trim()) { out.push('<div class="ch-gap"></div>'); afterRow = false; continue; }

    if (/\[[^\]]+\]/.test(line)) {
      // ChordPro 行內和弦
      const parts = line.split(/\[([^\]]+)\]/);
      let html = '';
      if (parts[0]) html += `<span class="ch-seg"><b></b><span>${esc(parts[0])}</span></span>`;
      for (let i = 1; i < parts.length; i += 2) {
        const c = parts[i], lyr = parts[i + 1] || '';
        if (!isChord(c)) { html += `<span class="ch-seg"><b></b><span>[${esc(c)}]${esc(lyr)}</span></span>`; continue; }
        html += `<span class="ch-seg">${showChords ? `<b>${tr(c)}</b>` : '<b></b>'}<span>${esc(lyr) || '&nbsp;'}</span></span>`;
      }
      out.push(`<div class="ch-line${showChords ? '' : ' nochord'}">${html}</div>`);
      continue;
    }
    if (isChordLine(line)) {
      if (!showChords) continue;
      // 保留空白對齊，只替換和弦名稱
      const html = line.replace(/\S+/g, t => isChord(t) ? `<b>${tr(t)}</b>` : esc(t));
      out.push(`<div class="ch-row">${html}</div>`);
      afterRow = true;
      continue;
    }
    // 緊接在和弦行下面的歌詞用等寬字，才能和上面的和弦對齊
    out.push(`<div class="ch-lyr${afterRow && showChords ? ' mono' : ''}">${esc(line)}</div>`);
    afterRow = false;
  }
  return out.join('');
}

// 去掉和弦，只留歌詞文字（用於搜尋）
export function chartText(text) {
  return (text || '').split('\n').filter(l => !isChordLine(l)).join('\n').replace(/\[[^\]]+\]/g, '').replace(/\{[^}]*\}/g, '');
}
