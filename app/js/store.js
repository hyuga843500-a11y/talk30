import { jstDate, dayDiff } from './util.js';
const VERSION = 1, DB = 'talk30', KEY = 'state';
export const defaults = () => ({
  v: VERSION, start: null,
  settings: { minutes: 120, zhShare: 50, rate: { en: .9, zh: .75 }, voice: { en: '', zh: '' }, theme: 'auto', show: { han: true, pin: true, ja: true }, level: { en: 2, zh: 1 } },
  cards: {}, days: {}, gram: {}, scenes: {}, tests: [], custom: [], ptr: { en: 0, zh: 0 }, plan: null, advanced: null, sound: {}, diag: {}, lastBackup: 0
});
export let S = defaults();
let db, timer, onError = () => {};
export const setErrorHandler = f => { onError = f; };
const req = r => new Promise((ok, ng) => { r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
const os = mode => db.transaction('kv', mode).objectStore('kv');

export function merge(raw) {
  const d = defaults(), s = { ...d, ...raw };
  s.settings = { ...d.settings, ...raw.settings };
  for (const k of ['rate', 'voice', 'show', 'level']) s.settings[k] = { ...d.settings[k], ...raw.settings?.[k] };
  s.ptr = { ...d.ptr, ...raw.ptr }; s.v = VERSION;
  return s;
}
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
export function validate(raw) {
  if (!isObj(raw) || raw.app !== 'talk30' || !isObj(raw.state)) throw new Error('このアプリのバックアップではありません');
  const s = raw.state;
  if (!(s.v <= VERSION)) throw new Error('新しいバージョンのバックアップです。アプリを更新してください');
  if (s.start !== null && !/^\d{4}-\d\d-\d\d$/.test(s.start)) throw new Error('開始日が壊れています');
  for (const k of ['settings', 'cards', 'days', 'gram', 'scenes', 'ptr', 'diag']) if (!isObj(s[k])) throw new Error(`${k} が壊れています`);
  for (const k of ['tests', 'custom']) if (!Array.isArray(s[k])) throw new Error(`${k} が壊れています`);
  for (const c of Object.values(s.cards)) if (!isObj(c) || !isObj(c.f) || !Number.isFinite(c.f.due) || !Number.isFinite(c.f.stability) || !Number.isFinite(c.n)) throw new Error('学習カードが壊れています');
  if (!s.custom.every(c => isObj(c) && typeof c.id === 'string' && typeof c.t === 'string' && typeof c.ja === 'string' && ['en', 'zh'].includes(c.lang))) throw new Error('追加フレーズが壊れています');
  return merge(s);
}
export async function open() {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  db = await req(r);
  const raw = await req(os('readonly').get(KEY));
  if (raw) S = merge(raw);
  navigator.storage?.persist?.().catch(() => {});
  return S;
}
export const save = () => { clearTimeout(timer); timer = setTimeout(flush, 250); };
export async function flush() {
  clearTimeout(timer);
  if (!db) return;
  try {
    const t = db.transaction('kv', 'readwrite'), o = t.objectStore('kv'), snap = structuredClone(S);
    o.put(snap, KEY);
    if (S.start) o.put(snap, 'snap:' + jstDate()); // 1日1つの自動控え
    await new Promise((ok, ng) => { t.oncomplete = ok; t.onerror = t.onabort = () => ng(t.error); });
  } catch (e) { onError(e); }
}
export async function snapshots() {
  const keys = (await req(os('readonly').getAllKeys())).filter(k => String(k).startsWith('snap:')).sort().reverse();
  for (const k of keys.slice(7)) await req(os('readwrite').delete(k));
  return keys.slice(0, 7).map(k => k.slice(5));
}
export async function restoreSnapshot(date) { const s = await req(os('readonly').get('snap:' + date)); if (s) await replace(merge(s)); }
export async function replace(s) { S = s; await flush(); }
export const exportData = () => JSON.stringify({ app: 'talk30', exported: new Date().toISOString(), state: S });

// 今日の記録
export function today() {
  return (S.days[jstDate()] ||= { sec: 0, cat: {}, lang: {}, spk: [0, 0], lis: [0, 0], gra: [0, 0], news: 0, done: 0 });
}
export const tally = (key, ok) => { const t = today()[key]; t[1]++; if (ok) t[0]++; save(); };
export const courseDay = (date = jstDate()) => S.start ? Math.max(1, dayDiff(S.start, date) + 1) : 0;
