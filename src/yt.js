// YouTube 網址解析與標題抓取（oEmbed，免金鑰）
export function videoId(url) {
  try {
    const u = new URL(url.trim());
    const h = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    if (h === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
    if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
      if (m) return m[1];
    }
  } catch {}
  return null;
}

export function isYouTube(url) { return !!videoId(url || ''); }

async function getJSON(url, ms = 6000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function fetchInfo(url) {
  const id = videoId(url);
  if (!id) return null;
  const watch = 'https://www.youtube.com/watch?v=' + id;
  const tries = [
    'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(watch),
    'https://noembed.com/embed?url=' + encodeURIComponent(watch),
  ];
  for (const u of tries) {
    try {
      const j = await getJSON(u);
      if (j && j.title) return { title: j.title, author: j.author_name || '' };
    } catch {}
  }
  return null;
}

const NOISE = [
  /official\s*(music\s*)?(video|mv|audio|lyric\s*video|hd\s*mv)/gi, /官方(完整版)?\s*(高畫質)?\s*(hd)?\s*(mv|music video)/gi,
  /\b(hd|4k|mv|m\/v|lyrics?|lyric video|audio|karaoke|instrumental|off vocal)\b/gi,
  /(高畫質|完整版|動態歌詞|歌詞版|伴奏版|伴唱版|伴奏|伴唱|純音樂|卡拉\s*ok|ktv|導唱|消音)/gi,
  /\b(vevo|official)\b/gi,
];
function strip(s) {
  let out = s;
  for (const r of NOISE) out = out.replace(r, ' ');
  return out.replace(/[\(\[（【「《][\s\-_|]*[\)\]）】」》]/g, ' ').replace(/[\s\-_|｜:：]+$/g, '').replace(/^[\s\-_|｜:：]+/g, '').replace(/\s{2,}/g, ' ').trim();
}
// 同時有中文和英文時，留中文的部分（例如「周杰倫 Jay Chou」→「周杰倫」）
function preferHan(s) {
  const m = s.match(/^([^a-z]*\p{Script=Han}[^a-z]*?)\s+[a-z].*$/iu);
  return (m ? m[1] : s).trim();
}

// 從影片標題猜歌名與歌手
export function guessSong(raw, author = '') {
  const t = raw.replace(/\s+/g, ' ').trim();
  let title = '', artist = '';
  // 先拿掉只裝雜訊的括號，例如【KTV】【MV】
  const t2 = t.replace(/[【《「『\[(（]([^】》」』\])）]*)[】》」』\])）]/g, (m, x) => strip(x) ? m : ' ').trim();
  const br = t2.match(/^(.*?)[【《「『]([^】》」』]+)[】》」』]/);
  if (br && strip(br[2])) {
    title = strip(br[2]);
    artist = strip(br[1]);
  } else {
    let parts = t2.split(/\s+[-–—|｜]\s+/);
    if (parts.length < 2) parts = t2.split(/\s*[–—]\s*/);
    if (parts.length >= 2) { artist = strip(parts[0]); title = strip(parts.slice(1).join(' ')); }
    else title = strip(t2);
  }
  title = preferHan(title.replace(/^[《【「]|[》】」]$/g, ''));
  artist = preferHan(artist);
  if (!artist && author) artist = preferHan(strip(author.replace(/(official|vevo|channel|頻道|官方)/gi, '')));
  return { title, artist };
}
