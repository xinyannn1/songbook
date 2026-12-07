// 搜尋索引：歌名、歌手的拼音首字母、注音首字、完整拼音
import { pinyin } from 'pinyin-pro';
import { chartText } from './chords.js';

const ZY_INIT = { b:'ㄅ',p:'ㄆ',m:'ㄇ',f:'ㄈ',d:'ㄉ',t:'ㄊ',n:'ㄋ',l:'ㄌ',g:'ㄍ',k:'ㄎ',h:'ㄏ',
  j:'ㄐ',q:'ㄑ',x:'ㄒ',r:'ㄖ',z:'ㄗ',c:'ㄘ',s:'ㄙ',zh:'ㄓ',ch:'ㄔ',sh:'ㄕ' };
const ZY_FINAL = [['ang','ㄤ'],['eng','ㄥ'],['ai','ㄞ'],['ao','ㄠ'],['an','ㄢ'],['ei','ㄟ'],['en','ㄣ'],
  ['er','ㄦ'],['ou','ㄡ'],['a','ㄚ'],['o','ㄛ'],['e','ㄜ']];

const HAN = /\p{Script=Han}/u;

// 一個拼音音節的第一個注音符號
export function zhuyinFirst(py) {
  py = py.replace('ü', 'v');
  const two = py.slice(0, 2);
  if (ZY_INIT[two]) return ZY_INIT[two];
  const c = py[0];
  if (c === 'y') return /^yu|^yo/.test(py) ? 'ㄩ' : 'ㄧ';
  if (c === 'w') return 'ㄨ';
  if (ZY_INIT[c]) return ZY_INIT[c];
  for (const [f, z] of ZY_FINAL) if (py.startsWith(f)) return z;
  return '';
}

// 把文字拆成 token：漢字一字一個，英數一個字一個
function tokens(text) {
  return (text || '').toLowerCase().match(/\p{Script=Han}|[a-z0-9]+/gu) || [];
}

export function buildKeys(text) {
  const toks = tokens(text);
  let ini = '', zy = '', full = '';
  for (const t of toks) {
    if (HAN.test(t)) {
      const py = pinyin(t, { toneType: 'none', type: 'string', v: true });
      ini += py[0] || '';
      zy += zhuyinFirst(py);
      full += py;
    } else {
      ini += t[0];
      zy += t[0];
      full += t;
    }
  }
  return { ini, zy, full };
}

export function indexSong(s) {
  const title = buildKeys(s.title), artist = buildKeys(s.artist), aka = buildKeys(s.aka);
  s._k = {
    plain: [s.title, s.artist, s.aka, s.genre, (s.tags || []).join(' '), s.notes].join('\n').toLowerCase(),
    lyrics: ((s.lyrics || '') + '\n' + chartText(s.chords)).toLowerCase(),
    ini: title.ini + ' ' + artist.ini + ' ' + aka.ini,
    zy: title.zy + ' ' + artist.zy + ' ' + aka.zy,
    full: title.full + ' ' + artist.full + ' ' + aka.full,
  };
  return s;
}

const TONES = /[ˊˇˋ˙]/g;
export function parseQuery(q) {
  return q.trim().toLowerCase().replace(TONES, '').split(/\s+/).filter(Boolean);
}

// 回傳 0 = 不符合；數字越大越相關；lyric 表示只在歌詞裡找到
export function matchSong(s, terms) {
  if (!terms.length) return { score: 1 };
  let score = 0, lyricHit = null;
  for (const t of terms) {
    const k = s._k;
    const compact = t.replace(/\s/g, '');
    if (s.title.toLowerCase().includes(t)) score += 10;
    else if ((s.artist || '').toLowerCase().includes(t)) score += 8;
    else if (k.plain.includes(t)) score += 6;
    else if (k.zy.includes(compact)) score += k.zy.startsWith(compact) ? 7 : 5;
    else if (/^[a-z]+$/.test(compact) && k.ini.includes(compact)) score += k.ini.startsWith(compact) ? 7 : 5;
    else if (/^[a-z]+$/.test(compact) && compact.length > 1 && k.full.includes(compact)) score += 4;
    else if (k.lyrics.includes(t)) { score += 2; lyricHit = lyricHit || t; }
    else return null;
  }
  return { score, lyricHit };
}
