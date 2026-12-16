import { S } from './store.js';
const TAG = { en: 'en-US', zh: 'zh-CN' };
const synth = globalThis.speechSynthesis;
export const ttsOK = () => !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
export function voices(lang) {
  const all = synth?.getVoices?.() || [];
  // 広東語（zh-HK / yue）は普通話の教材に使わない
  return all.filter(v => { const l = v.lang.replace('_', '-').toLowerCase(); return lang === 'zh' ? /^(zh-cn|zh-hans-cn|cmn-cn|cmn-hans-cn)/.test(l) : /^en-(us|gb|au|ca)/.test(l) && !NOVELTY.test(v.name); })
    .sort((a, b) => score(b) - score(a));
}
const NOVELTY = /Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Ralph|Kathy|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley/i;
const score = v => (/premium|プレミアム/i.test(v.name) ? 8 : 0) + (/enhanced|拡張|natural/i.test(v.name) ? 6 : 0) + (/Samantha|Ava|Evan|Allison|Tingting|Ting-Ting|婷婷|Lili|Yue|Google/i.test(v.name) ? 3 : 0) + (/en-us/i.test(v.lang.replace('_', '-')) ? 1 : 0);
export const voiceFor = lang => { const v = voices(lang); return v.find(x => x.voiceURI === S.settings.voice[lang]) || v[0]; };

let cur = null, seq = 0; const warned = {};
export function stop() { seq++; const c = cur; cur = null; synth?.cancel(); c?.(false); }
export function speak(text, lang, rate) {
  if (!ttsOK()) return Promise.resolve(false);
  stop();
  if (synth.getVoices().length && !voiceFor(lang)) { if (!warned[lang]) { warned[lang] = 1; globalThis.dispatchEvent?.(new CustomEvent('novoice', { detail: lang })); } return Promise.resolve(false); }
  const my = ++seq;
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text), v = voiceFor(lang);
    u.lang = v?.lang || TAG[lang]; if (v) u.voice = v;
    u.rate = rate ?? S.settings.rate[lang];
    let t; const end = ok => { clearTimeout(t); if (cur === end) cur = null; globalThis.__utt = null; resolve(ok); };
    u.onend = () => end(true); u.onerror = () => end(false);
    cur = end; globalThis.__utt = u; // 参照を保持しないとiOSでonendが来ないことがある
    // onendが来ない端末向けの保険
    const est = (lang === 'zh' ? [...text].length * 330 : text.length * 85) / u.rate + 4000;
    t = setTimeout(() => end(true), est);
    setTimeout(() => { if (my === seq) synth.speak(u); else end(false); }, 40); // cancel直後のspeakは無視されることがある
  });
}
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* 未対応 */ } };
session('playback'); // 対応端末では消音スイッチの影響を受けにくくする

// 録音：保存も送信もせず、次の録音で破棄する
export const recOK = () => !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
export async function record() {
  stop(); session('play-and-record');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } }); }
  catch (e) { session('playback'); throw e; }
  const type = ['audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t));
  const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [];
  r.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(ok => { r.onstop = () => { stream.getTracks().forEach(t => t.stop()); session('playback'); ok(URL.createObjectURL(new Blob(chunks, { type: r.mimeType }))); }; });
  r.start();
  const limit = setTimeout(() => r.state !== 'inactive' && r.stop(), 20000);
  return { stop: () => { clearTimeout(limit); if (r.state !== 'inactive') r.stop(); return done; }, done };
}
let player;
export function playUrl(url) {
  stop(); player?.pause(); player = new Audio(url);
  return new Promise(ok => { player.onended = player.onerror = player.onpause = () => ok(); player.play().catch(() => ok()); });
}
export const stopAll = () => { stop(); player?.pause(); };

// 音声認識：ホーム画面のアプリでは使えない端末があるため、必ず失敗を想定する
const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const srExists = () => !!SR;
export function recognize(lang) {
  stop();
  const r = new SR(); r.lang = TAG[lang]; r.interimResults = false; r.maxAlternatives = 3;
  const p = new Promise((ok, ng) => {
    const t = setTimeout(() => { try { r.abort(); } catch { /* 済 */ } ng(new Error('timeout')); }, 12000);
    r.onresult = e => { clearTimeout(t); ok([...e.results[0]].map(a => a.transcript)); };
    r.onerror = e => { clearTimeout(t); ng(new Error(e.error)); };
    r.onend = () => { clearTimeout(t); ng(new Error('no-speech')); };
    try { r.start(); } catch (e) { clearTimeout(t); ng(e); }
  });
  return { result: p, stop: () => { try { r.stop(); } catch { /* 済 */ } } };
}
