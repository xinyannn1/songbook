// Firebase：公開歌本與觀眾點歌
// 設定放在 firebase-config.js；沒有設定時，這些功能會自動隱藏。
import { firebaseConfig } from './firebase-config.js';

export const enabled = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);

let mods = null, app, auth, db;
async function load() {
  if (mods) return mods;
  const [a, au, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
  mods = { ...a, ...au, ...fs };
  app = a.initializeApp(firebaseConfig);
  auth = au.getAuth(app);
  db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true });
  // 本機測試用：http://localhost…?emu 連到 Firebase 模擬器
  if (location.hostname === 'localhost' && /[?&]emu\b/.test(location.search)) {
    au.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
    window.__emuSignIn = () => au.signInWithCredential(auth, au.GoogleAuthProvider.credential(JSON.stringify({ sub: 'perf1', email: 'perf@example.com', email_verified: true })));
  }
  return mods;
}

/* ---------- 登入 ---------- */
export async function onUser(cb) {
  if (!enabled) return cb(null);
  const m = await load();
  m.onAuthStateChanged(auth, u => cb(u && !u.isAnonymous ? u : null));
}
export async function signIn() {
  const m = await load();
  const p = new m.GoogleAuthProvider();
  try { return (await m.signInWithPopup(auth, p)).user; }
  catch (e) {
    if (/popup-blocked|operation-not-supported|web-storage/.test(e.code || '')) { await m.signInWithRedirect(auth, p); return null; }
    throw e;
  }
}
export async function signOut() { const m = await load(); await m.signOut(auth); }
async function anon() {
  const m = await load();
  if (!auth.currentUser) await m.signInAnonymously(auth);
  return auth.currentUser;
}

/* ---------- 表演者 ---------- */
export const publicUrl = uid => location.origin + location.pathname.replace(/index\.html$/, '') + '?b=' + encodeURIComponent(uid);

export async function publish({ name, links, songs, open }) {
  const m = await load(); const u = auth.currentUser;
  if (!u || u.isAnonymous) throw new Error('not-signed-in');
  await m.setDoc(m.doc(db, 'books', u.uid), { name: name.slice(0, 60), links: links.slice(0, 12), songs, open: !!open, updatedAt: m.serverTimestamp() });
  return publicUrl(u.uid);
}
export async function setOpen(open) {
  const m = await load(); const u = auth.currentUser;
  await m.updateDoc(m.doc(db, 'books', u.uid), { open: !!open, updatedAt: m.serverTimestamp() });
}
export async function getMyBook() {
  const m = await load(); const u = auth.currentUser; if (!u) return null;
  const s = await m.getDoc(m.doc(db, 'books', u.uid)); return s.exists() ? s.data() : null;
}
// 即時收點歌；回傳取消函式
export async function watchRequests(cb) {
  const m = await load(); const u = auth.currentUser;
  const q = m.query(m.collection(db, 'books', u.uid, 'requests'), m.orderBy('at', 'desc'), m.limit(200));
  return m.onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data(), at: d.data().at?.toMillis?.() || Date.now() })), snap.docChanges().filter(c => c.type === 'added').map(c => c.doc.id)), () => cb(null));
}
export async function removeRequest(id) {
  const m = await load(); const u = auth.currentUser;
  await m.deleteDoc(m.doc(db, 'books', u.uid, 'requests', id));
}

/* ---------- 觀眾 ---------- */
export async function loadBook(uid) {
  const m = await load();
  const s = await m.getDoc(m.doc(db, 'books', uid));
  return s.exists() ? s.data() : null;
}
export async function watchBook(uid, cb) {
  const m = await load();
  return m.onSnapshot(m.doc(db, 'books', uid), s => cb(s.exists() ? s.data() : null), () => {});
}
export async function sendRequest(uid, { songId, title, artist, name, msg }) {
  const m = await load(); const u = await anon();
  await m.addDoc(m.collection(db, 'books', uid, 'requests'), {
    songId: String(songId).slice(0, 40), title: String(title).slice(0, 120), artist: String(artist || '').slice(0, 120),
    name: String(name || '').slice(0, 30), msg: String(msg || '').slice(0, 120), at: m.serverTimestamp(), by: u.uid,
  });
}

/* ---------- 整本歌本雲端同步（users/{uid}/...） ---------- */
export const currentUid = () => (auth && auth.currentUser && !auth.currentUser.isAnonymous) ? auth.currentUser.uid : null;
export async function watchSongs(uid, since, cb) {
  const m = await load();
  const q = m.query(m.collection(db, 'users', uid, 'songs'), m.where('modAt', '>', since));
  return m.onSnapshot(q, snap => cb(snap.docChanges().filter(c => c.type !== 'removed').map(c => c.doc.data())), e => console.warn('sync', e));
}
export async function putSongs(uid, songs) {
  const m = await load();
  for (let i = 0; i < songs.length; i += 400) {
    const b = m.writeBatch(db);
    songs.slice(i, i + 400).forEach(s => b.set(m.doc(db, 'users', uid, 'songs', s.id), s));
    await b.commit();
  }
}
export async function putSheet(uid, id, data) {
  const m = await load();
  await m.setDoc(m.doc(db, 'users', uid, 'sheets', id), { data });
}
export async function getSheet(uid, id) {
  const m = await load();
  const s = await m.getDoc(m.doc(db, 'users', uid, 'sheets', id));
  return s.exists() ? s.data().data : null;
}
export async function deleteSheet(uid, id) {
  const m = await load();
  await m.deleteDoc(m.doc(db, 'users', uid, 'sheets', id));
}
export async function watchMeta(uid, cb) {
  const m = await load();
  return m.onSnapshot(m.doc(db, 'users', uid), s => cb(s.exists() ? s.data() : null), () => {});
}
export async function putMeta(uid, data) {
  const m = await load();
  await m.setDoc(m.doc(db, 'users', uid), data, { merge: true });
}
