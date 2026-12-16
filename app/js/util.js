// 日付はすべて日本時間（UTC+9、夏時間なし）で扱う
const JST = 9 * 3600e3;
export const DAY = 864e5;
export const jstDate = (t = Date.now()) => new Date(+t + JST).toISOString().slice(0, 10);
export const jstEnd = (t = Date.now()) => Date.parse(jstDate(t) + 'T00:00:00Z') - JST + DAY; // その日の終わり
export const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const addDays = (d, n) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

export const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
export const sum = a => a.reduce((x, y) => x + y, 0);

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(e.style, v);
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false).map(x => x instanceof Node ? x : String(x)));
  return e;
}

const HAN = /\p{Script=Han}/u;
export const isHan = c => HAN.test(c);
const CONTR = { "wanna": 'want to', "gonna": 'going to', "i'm": 'i am', "it's": 'it is', "what's": 'what is', "where's": 'where is', "that's": 'that is', "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'can not', "cannot": 'can not', "isn't": 'is not', "i'll": 'i will', "i've": 'i have', "you're": 'you are', "we're": 'we are', "let's": 'let us', "there's": 'there is', "i'd": 'i would' };
export function norm(text, lang) {
  const t = text.normalize('NFKC').toLowerCase().replace(/[’‘`]/g, "'");
  if (lang === 'zh') return [...t].filter(c => isHan(c) || /[a-z0-9]/.test(c));
  return t.replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean).flatMap(w => (CONTR[w] || w).split(' '));
}
// 文字（英語は単語）の一致率。発音や声調の評価ではない。
export function matchRate(said, model, lang) {
  const a = norm(said, lang), b = norm(model, lang);
  if (!b.length) return { rate: 0, missing: [] };
  const d = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = a[i - 1] === b[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]);
  const missing = []; let i = a.length, j = b.length;
  while (j > 0) { if (i > 0 && a[i - 1] === b[j - 1]) { i--; j--; } else if (i > 0 && d[i - 1][j] >= d[i][j - 1]) i--; else missing.unshift(b[--j]); }
  return { rate: 2 * d[a.length][b.length] / (a.length + b.length), missing };
}

// 数字の読み（聞き取りドリル用、0〜9999）
export function numZh(n) {
  const D = '零一二三四五六七八九', U = ['', '十', '百', '千'];
  if (n === 0) return D[0];
  let s = '', zero = false; const ds = [...String(n)].map(Number);
  ds.forEach((d, i) => { const u = ds.length - 1 - i; if (!d) { zero = !!s; return; } if (zero) { s += D[0]; zero = false; } s += (d === 2 && u >= 2 ? '两' : D[d]) + U[u]; });
  return s.replace(/^一十/, '十');
}
export const fmtMin = sec => { const m = Math.round(sec / 60); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? m % 60 + '分' : ''}`; };
