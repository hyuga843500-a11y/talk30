import { h, isHan, matchRate } from './util.js';
import * as A from './audio.js';

// ---- 中国語の表示：漢字の上にピンインと、実際の声調の動きを描く ----
const PATH = { 1: 'M2 3H18', 2: 'M2 11L18 3', 3: 'M2 8Q8 14 18 9', 4: 'M2 3L18 12', 0: 'M9 8h2' };
export function contour(tone, changed) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 20 15'); s.setAttribute('class', 'contour' + (changed ? ' changed' : '')); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATH[tone] || PATH[0]); s.append(p);
  return s;
}
const MARK = ['āēīōūǖ', 'áéíóúǘ', 'ǎěǐǒǔǚ', 'àèìòùǜ'];
const toneOf = syl => { for (const c of (syl || '').normalize('NFC')) { const i = MARK.findIndex(m => m.includes(c)); if (i >= 0) return i + 1; } return 0; };
export function zhNode(it) {
  const py = (it.p || '').split(/\s+/).filter(Boolean), hans = [...it.t].filter(isHan);
  if (py.length !== hans.length) return h('div.zh', { lang: 'zh-CN' }, it.p && h('div.pin.whole', {}, it.p), h('div.han', {}, it.t));
  const tones = it.s || py.map(toneOf).join('');
  let k = 0;
  return h('div.zh', { lang: 'zh-CN' }, [...it.t].map(c => {
    if (!isHan(c)) return h('span.syl.punct', {}, h('span.han', {}, c));
    const p = py[k], t = tones[k++];
    if (p === 'r') return h('span.syl', {}, h('span.pin', {}, 'r'), h('span.han', {}, c));
    return h('span.syl', {}, h('span.pin', {}, contour(+t, +t !== toneOf(p)), p), h('span.han', {}, c));
  }));
}
export const textNode = (it, lang = it.lang) => lang === 'zh' ? zhNode(it) : h('div.en', { lang: 'en' }, it.t);

// ---- 音声ボタン ----
export function audioBar(text, lang) {
  const play = (rate, times = 1) => async e => {
    const b = e?.currentTarget; b?.classList.add('on');
    for (let i = 0; i < times; i++) { if (!await A.speak(text, lang, rate)) break; if (i < times - 1) await new Promise(r => setTimeout(r, 900)); }
    b?.classList.remove('on');
  };
  return h('div.audiobar', {}, h('button.chip.strong', { onclick: play() }, '聞く'), h('button.chip', { onclick: play(.55) }, 'ゆっくり'), h('button.chip', { onclick: play(lang === 'zh' ? 1 : 1.05) }, '自然な速さ'), h('button.chip', { onclick: play(undefined, 3) }, '3回'));
}

// ---- 録音して聞き比べ ----
export function recorder(text, lang, onRec = () => {}) {
  const box = h('div.rec'), msg = h('p.note');
  if (!A.recOK()) { box.append(h('p.note', {}, 'この環境では録音できません。声に出してお手本と比べてください。')); return box; }
  let rec, url;
  const btn = h('button.btn.rec-btn', { onclick: async () => {
    if (rec) { rec.stop(); return; }
    try { rec = await A.record(); }
    catch { msg.textContent = 'マイクを使えませんでした。iPhoneの「設定」→「アプリ」→「Safari」→「マイク」で許可を確認してください。録音なしでも続けられます。'; return; }
    btn.textContent = '録音を止める'; btn.classList.add('live');
    const u = await rec.done; rec = null; if (url) URL.revokeObjectURL(url); url = u;
    btn.textContent = '録り直す'; btn.classList.remove('live'); cmp.hidden = false; onRec();
    A.playUrl(url);
  } }, '録音して比べる');
  const cmp = h('div.audiobar', { hidden: true }, h('button.chip', { onclick: () => A.playUrl(url) }, '自分の声'), h('button.chip', { onclick: () => A.speak(text, lang) }, 'お手本'),
    h('button.chip.strong', { onclick: async () => { await A.speak(text, lang); await A.playUrl(url); } }, 'お手本→自分'));
  box.append(btn, cmp, msg);
  return box;
}

// ---- 言った内容を文字で確かめる（音声認識 or キーボードのマイク） ----
export function checker(model, lang) {
  const out = h('div.check-out', { 'aria-live': 'polite' });
  const show = said => {
    const { rate, missing } = matchRate(said, model, lang);
    out.replaceChildren(h('p', {}, `聞き取られた文：${said}`), h('p', {}, h('b', {}, `文字一致率 ${Math.round(rate * 100)}%`), missing.length ? `　抜けた・違った語：${missing.join(lang === 'zh' ? '・' : ', ')}` : ''),
      h('p.note', {}, lang === 'zh' ? '同じ音の別の漢字に変換されると下がります。声調や発音の良し悪しを示す数値ではありません。' : '発音の良し悪しを示す数値ではありません。通じる別の言い方でも下がります。'));
  };
  const input = h('input.field', { type: 'text', lang: lang === 'zh' ? 'zh-CN' : 'en', placeholder: 'ここを押し、キーボードのマイクで話す', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' });
  const kids = [];
  if (A.srExists()) {
    const b = h('button.chip.strong', { onclick: async () => {
      b.textContent = '話してください…'; b.disabled = true;
      try {
        const alts = await A.recognize(lang).result;
        show(alts.sort((x, y) => matchRate(y, model, lang).rate - matchRate(x, model, lang).rate)[0]);
      } catch (e) {
        out.replaceChildren(h('p.note', {}, /not-allowed|service/.test(e.message) ? '音声認識は、この端末のホーム画面アプリでは使えないようです。下の欄でキーボードのマイクを使ってください。' : '聞き取れませんでした。もう一度試すか、下の欄でキーボードのマイクを使ってください。'));
      }
      b.textContent = '音声認識で確かめる'; b.disabled = false;
    } }, '音声認識で確かめる');
    kids.push(b);
  }
  kids.push(h('form.inline', { onsubmit: e => { e.preventDefault(); if (input.value.trim()) show(input.value.trim()); input.blur(); } }, input, h('button.chip', {}, '照合')), out);
  return h('details.more', {}, h('summary', {}, '言った内容を文字で確かめる'), kids);
}
export async function copyText(text, btn) {
  let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch { const t = h('textarea', {}); t.value = text; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
  const old = btn.textContent; btn.textContent = ok ? 'コピーしました' : 'コピーできませんでした'; setTimeout(() => { btn.textContent = old; }, 1800);
  return ok;
}
