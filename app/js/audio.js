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
// 一覧にあっても鳴らない声（未ダウンロードの高品質版など）は、この起動中は使わない
const bad = new Set();
export const voiceFor = lang => { const v = voices(lang).filter(x => !bad.has(x.voiceURI)); return v.find(x => x.voiceURI === S.settings.voice[lang]) || v[0]; };

let cur = null, seq = 0, live = null; const warned = {}, note = (k, lang) => { if (!warned[k + lang]) { warned[k + lang] = 1; globalThis.dispatchEvent?.(new CustomEvent(k, { detail: lang })); } };
export function stop() { seq++; live = null; const c = cur; cur = null; if (synth?.speaking || synth?.pending) synth.cancel(); c?.(false); }
// iPhoneは画面に触れた直後でないと読み上げを始めない。最初のタッチで無音の読み上げをして許可を得る
let unlocked = false;
export function unlock() { if (unlocked || !ttsOK()) return; unlocked = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); }
for (const ev of ['pointerdown', 'touchend', 'keydown']) globalThis.addEventListener?.(ev, unlock, { capture: true, passive: true });

export function speak(text, lang, rate) {
  if (!ttsOK()) return Promise.resolve(false);
  const busy = synth.speaking || synth.pending;
  stop();
  // 声が見つからなくても止めない（端末の標準の声で読ませる）
  if (synth.getVoices().length && !voiceFor(lang)) note('novoice', lang);
  const my = ++seq;
  return new Promise(resolve => {
    let t, w;
    const end = ok => { clearTimeout(t); clearTimeout(w); if (cur === end) cur = null; live = null; globalThis.__utt = null; resolve(ok); };
    const go = (voice, tried) => {
      if (my !== seq) return end(false);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang || TAG[lang]; if (voice) u.voice = voice;
      u.rate = rate ?? S.settings.rate[lang];
      let started = false;
      u.onstart = () => { started = true; if (tried) bad.add(tried.voiceURI); };
      const t1 = Date.now();
      // 始まらずにすぐ終わる＝実際には鳴っていない（声が使えない端末で起きる）
      u.onend = () => { if (live !== u) return; if (started || Date.now() - t1 > 400) end(true); else if (voice) again(voice); else { note('ttsfail', lang); end(false); } };
      u.onerror = e => { if (live !== u) return; if (!started && voice) again(voice); else end(false); };
      live = u; globalThis.__utt = u; // 参照を保持しないとiOSでonendが来ないことがある
      clearTimeout(t); clearTimeout(w);
      // onendが来ない端末向けの保険
      t = setTimeout(() => live === u && end(true), (lang === 'zh' ? [...text].length * 330 : text.length * 85) / u.rate + 5000);
      // 始まらないとき：声の指定を外して言い直す。それでもだめなら知らせる
      w = setTimeout(() => { if (live !== u || started) return; if (voice) again(voice); else { note('ttsfail', lang); end(false); } }, voice ? 1500 : 3000);
      synth.speak(u);
    };
    const again = voice => { live = null; synth.cancel(); setTimeout(() => go(null, voice), 60); };
    cur = end;
    const v = voiceFor(lang);
    // 止めた直後のspeakは無視されることがあるので、そのときだけ少し待つ。それ以外はタッチの直後にそのまま読む
    if (busy) setTimeout(() => go(v), 60); else go(v);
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
