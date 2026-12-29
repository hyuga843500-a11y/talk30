import { h, jstDate, addDays, fmtMin, sum } from './util.js';
import * as store from './store.js';
import { S, save, courseDay } from './store.js';
import { C, loadContent, LANG, itemOf } from './content.js';
import { buildPlan, oralShare, TYPES, unseen } from './planner.js';
import { dueIds } from './srs.js';
import { summary, weakRanking } from './stats.js';
import { runBlock, diagnose, applyShow } from './session.js';
import { aiPanel } from './aipanel.js';
import * as A from './audio.js';

const $ = s => document.querySelector(s);
const TABS = [['home', 'ホーム'], ['learn', '学習'], ['ai', 'AI会話'], ['review', '復習'], ['stats', '成績'], ['settings', '設定']];
const ICON = { home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z', learn: 'M4 5h7v15H4zM13 5h7v15h-7z', ai: 'M4 5h16v11H11l-5 4v-4H4z', review: 'M5 12a7 7 0 1 1 2 5M5 20v-4h4', stats: 'M5 20V11M12 20V4M19 20v-6', settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6' };
let tab = 'home', pickLang = 'zh';
const btn = (t, f, c = '') => h('button.btn' + c, { onclick: f }, t);
const pct = x => x == null ? '—' : Math.round(x * 100) + '%';
const langSeg = () => h('div.seg', { role: 'group', 'aria-label': '言語' }, ['zh', 'en'].map(l => h('button', { 'aria-pressed': String(pickLang === l), onclick: () => { pickLang = l; draw(); } }, LANG[l])));

function nav() {
  $('#nav').replaceChildren(...TABS.map(([id, n]) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[id]); s.append(p);
    return h('button', { 'aria-current': tab === id ? 'page' : null, onclick: () => { tab = id; draw(); scrollTo(0, 0); } }, s, n);
  }));
}
export function draw() {
  nav(); A.stopAll();
  const v = $('#view'); v.replaceChildren(...[S.start ? VIEWS[tab]() : welcome()].flat(9).filter(Boolean));
  $('#nav').hidden = !S.start;
}
async function play(block) {
  const ok = await runBlock(block);
  if (ok && block.id != null && S.plan?.blocks[block.id]?.type === block.type) { S.plan.blocks[block.id].done = true; store.today().done++; }
  save(); draw(); return ok;
}
async function playAll() { // 今日の計画を続けて実行。×で止まる
  for (;;) { const b = plan().blocks.find(x => !x.done); if (!b || !await play(b)) return; }
}
const plan = () => S.plan?.date === jstDate() ? S.plan : (buildPlan(S), save(), S.plan);

// ---------- 初回 ----------
function welcome() {
  let min = 120, share = 50;
  return [h('section.hero', {}, h('h1', {}, '30日で、旅先で友達をつくれる会話力へ'), h('p', {}, '毎日、聞いて声に出す練習を中心に進めます。1日の学習時間を選んでください。あとでいつでも変えられます。')),
    h('div.card', {}, timeSlider(min, v => { min = v; }), shareSlider(share, v => { share = v; })),
    btn('今日から始める', async () => { S.start = jstDate(); S.settings.minutes = min; S.settings.zhShare = share; buildPlan(S); save(); if (share < 100) { await diagnose('en'); S.plan = null; buildPlan(S); save(); } draw(); }, '.primary.wide'),
    h('p.note', {}, share < 100 ? '最初に英語の文法診断（約6分）があります。途中でやめても始められます。' : ''),
    h('label.link', {}, '以前のバックアップから復元する', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile }))];
}
const timeSlider = (v, on) => { const o = h('output', {}, fmtMin(v * 60)); return h('label.slider', {}, h('span', {}, '1日の学習時間', o), h('input', { type: 'range', min: '60', max: '240', step: '15', value: String(v), oninput: e => { o.textContent = fmtMin(e.target.value * 60); on(+e.target.value); } })); };
const shareSlider = (v, on) => { const t = x => `中国語${x}%・英語${100 - x}%`, o = h('output', {}, t(v)); return h('label.slider', {}, h('span', {}, '配分', o), h('input', { type: 'range', min: '0', max: '100', step: '10', value: String(v), oninput: e => { o.textContent = t(+e.target.value); on(+e.target.value); } })); };

// ---------- ホーム ----------
function home() {
  const p = plan(), day = courseDay(), d = S.days[jstDate()] || { sec: 0 }, left = p.blocks.filter(b => !b.done), nxt = left[0], s = summary(S);
  const behind = Math.min(30, day) - Math.min(S.ptr.en || 99, S.ptr.zh || 99);
  const row = b => h('button.blk' + (b.done ? '.done' : ''), { onclick: () => play(b) }, h('i.dot.' + b.lang), h('span', {}, TYPES[b.type].name, h('small', {}, blockSub(b))), h('em', {}, b.done ? '済' : `${b.min}分`));
  return [h('section.hero', {}, h('p.eyebrow', {}, day <= 30 ? `${day}日目 / 30日` : `30日を終えて${day - 30}日`), h('h1', {}, nxt ? `次は${LANG[nxt.lang]}の${TYPES[nxt.type].name}` : '今日の計画は完了です'),
      h('div.meter', { role: 'img', 'aria-label': `今日 ${fmtMin(d.sec)}` }, h('i', { style: { width: Math.min(100, d.sec / S.settings.minutes / .6) + '%' } })), h('p.sub', {}, `今日 ${fmtMin(d.sec)} / 目標 ${fmtMin(S.settings.minutes * 60)}　連続${s.streak}日`)),
    nxt ? btn(d.sec ? '続きから始める' : '学習を始める', playAll, '.primary.wide.big') : btn('もう少し練習する', () => { tab = 'learn'; draw(); }, '.wide.big'),
    behind > 1 && p.minutes < 120 && h('p.note', {}, `計画より${behind}課遅れています。1日2時間以上にすると、1日2課ずつ進めて追いつけます。`),
    S.start && Date.now() - (S.lastBackup || Date.parse(S.start)) > 7 * 864e5 && h('div.card.warn', {}, h('p', {}, '1週間以上バックアップしていません。'), btn('今バックアップする', backup)),
    h('div.card', {}, timeSlider(S.settings.minutes, v => { S.settings.minutes = v; clearTimeout(home.t); home.t = setTimeout(() => { buildPlan(S); save(); draw(); }, 500); })),
    h('div.card', {}, h('div.head', {}, h('h2', {}, '今日の計画'), h('span.note', {}, `聞く・話すが${pct(oralShare(p.blocks))}`)), p.blocks.map(row))];
}
function blockSub(b) {
  if (b.scene) return C[b.lang].scenes.find(s => s.id === b.scene).name;
  if (b.type === 'fresh') { const u = unseen(S, b.lang)[0]; return `${u ? C[b.lang].days[u.day - 1].title : ''}`; }
  if (b.last) return '今日覚えた分の仕上げ';
  if (b.tag) return C[b.lang].tagName[b.tag];
  return LANG[b.lang];
}

// ---------- 学習 ----------
function learn() {
  const l = pickLang, go = (type, p = {}) => () => play({ type, lang: l, min: TYPES[type].min || 5, ...p });
  const drills = ['speed', 'shadow', 'dictation', 'sound', 'numbers', 'auto'];
  return [h('h1', {}, '学習'), langSeg(),
    h('div.card', {}, h('h2', {}, '自由練習'), h('div.grid2', {}, drills.map(t => btn(TYPES[t].name, go(t))))),
    h('div.card', {}, h('h2', {}, '30日の教材'), C[l].days.map(d => {
      const n = d.phrases.filter(p => S.cards[p.id + ':S']).length, open = d.day <= Math.max(1, S.ptr[l]);
      return h('details.day', {}, h('summary', {}, h('b', {}, d.day), h('span', {}, d.title, h('small', {}, C[l].tagName[d.tag])), h('em', {}, n ? `${n}/8` : open ? '学習可' : '')),
        h('p.body', {}, d.grammar), d.phrases.map(p => h('button.word', { onclick: () => A.speak(p.t, l) }, l === 'zh' ? h('span', { lang: 'zh-CN' }, p.t, h('small', {}, p.p)) : h('span', { lang: 'en' }, p.t), h('span.ja', {}, p.ja))),
        h('div.grid2', {}, btn('文法', go('grammar', { tag: d.tag, day: d.day })), btn('単語', go('words', { day: d.day })), btn('話を聞く', go('story', { day: d.day })), btn('会話', go('roleplay', { scene: d.scene })),
          !open && btn('ここまで進める', () => { if (confirm(`${LANG[l]}を${d.day}日目まで進めます。途中のフレーズは順番に出題されます。`)) { S.ptr[l] = d.day; buildPlan(S); save(); draw(); } })));
    }))];
}

// ---------- AI会話 ----------
function ai() {
  const l = pickLang;
  return [h('h1', {}, '会話'), langSeg(),
    h('div.card', {}, h('h2', {}, 'アプリ内ロールプレイ'), h('p.note', {}, 'オフラインで使えます。相手の返答は毎回変わります。'), h('div.grid2', {}, C[l].scenes.map(s => { const r = S.scenes[`${l}:${s.id}`]; return h('button.btn.scene', { onclick: () => play({ type: 'roleplay', lang: l, min: 6, scene: s.id }) }, s.name, h('small', {}, r?.runs ? `${r.runs}回` : '未挑戦')); }))),
    aiPanel(l, C[l].days[Math.max(1, S.ptr[l]) - 1].scene)];
}

// ---------- 復習 ----------
function review() {
  const ids = dueIds(S.cards, Date.now(), id => !!itemOf(id)), n = l => ids.filter(i => itemOf(i).lang === l).length, w = weakRanking(S);
  const soon = [1, 2, 3].map(i => { const d = addDays(jstDate(), i); return [d, Object.values(S.cards).filter(c => jstDate(c.f.due) === d).length]; });
  return [h('h1', {}, '復習'), h('div.card', {}, ['zh', 'en'].map(l => h('div.row', {}, h('span', {}, LANG[l], h('b.bigger', {}, ` ${n(l)}件`)), btn('復習する', () => play({ type: 'review', lang: l, min: Math.max(3, Math.ceil(n(l) * .25)) }), n(l) ? '.primary' : ''))), h('p.note', {}, `今後の予定：${soon.map(([d, c]) => `${+d.slice(5, 7)}/${+d.slice(8)} ${c}件`).join('、')}`)),
    h('div.card', {}, h('h2', {}, '苦手だけ練習'), h('div.grid2', {}, ['zh', 'en'].map(l => btn(LANG[l], () => play({ type: 'weak', lang: l, min: 5 }))))),
    rank('苦手なフレーズ', w.phrase), rank('苦手な単語', w.word),
    S.custom.length ? h('div.card', {}, h('h2', {}, '会話から追加した表現'), S.custom.slice(-30).reverse().map(c => h('div.row', {}, h('span', {}, c.t, h('small', {}, c.ja)), h('button.chip', { onclick: () => { S.custom = S.custom.filter(x => x !== c); delete S.cards[c.id + ':S']; save(); draw(); } }, '削除')))) : null];
}
const rank = (t, a) => h('div.card', {}, h('h2', {}, t), a.length ? a.map(x => h('div.row', {}, h('span', {}, x.name, h('small', {}, x.sub)), h('em', {}, `${pct(x.bad)} 誤り（${x.n}回中）`))) : h('p.note', {}, '3回以上練習したものの中に、まだ苦手は見つかっていません。'));

// ---------- 成績 ----------
function stats() {
  const s = summary(S), w = weakRanking(S), day = courseDay(), tile = (k, v, sub) => h('div.tile-s', {}, h('span', {}, k), h('b', {}, v), h('small', {}, sub));
  const days = Array.from({ length: 30 }, (_, i) => { const d = addDays(S.start, i); return { d, i: i + 1, sec: S.days[d]?.sec || 0 }; }), max = Math.max(S.settings.minutes * 60, ...days.map(d => d.sec));
  const cats = { speak: '話す', listen: '聞く', talk: '会話', grammar: '文法' }, cs = Object.keys(cats).map(k => [cats[k], sum(Object.values(S.days).map(d => d.cat[k] || 0))]), ct = sum(cs.map(c => c[1]));
  const tests = [...S.tests].sort((a, b) => a.day - b.day);
  return [h('h1', {}, '成績'),
    h('div.card', {}, h('h2', {}, '30日間の進捗'), h('div.bars', { role: 'img', 'aria-label': '日ごとの学習時間' }, days.map(d => h('i' + (d.i === day ? '.now' : d.i > day ? '.future' : ''), { title: `${d.i}日目 ${fmtMin(d.sec)}`, style: { height: Math.max(3, 100 * d.sec / max) + '%' } }))), h('div.axis', {}, h('span', {}, '1日目'), h('span', {}, `最大 ${fmtMin(Math.max(...days.map(d => d.sec)))}`), h('span', {}, '30日目')),
      h('p', {}, `教材：中国語 ${S.ptr.zh}/30課、英語 ${S.ptr.en}/30課`)),
    h('div.tiles', {}, tile('累計学習', fmtMin(s.total), `今日 ${fmtMin(S.days[jstDate()]?.sec || 0)}`), tile('連続学習', `${s.streak}日`, '1分以上の日'), tile('定着した単語', s.words, `学習中 ${s.seenW - s.words}`), tile('定着したフレーズ', s.phrases, `学習中 ${s.seenP - s.phrases}`),
      tile('言えた割合', pct(s.speak), `${s.speakN}回・自己判定`), tile('聞き取り正答率', pct(s.listen), `${s.listenN}問`), tile('文法正答率', pct(s.grammar), `${s.grammarN}問`), tile('復習待ち', `${s.due}件`, '今日が期限')),
    h('p.note', {}, '「定着」は、2回以上思い出せて、復習の計算上7日後も約9割の確率で思い出せる見込みのものです。検定などのレベルを表す数値ではありません。'),
    ct ? h('div.card', {}, h('h2', {}, '時間の使い方'), cs.map(([k, v]) => h('div.hbar', {}, h('span', {}, k), h('div', {}, h('i', { style: { width: 100 * v / ct + '%' } })), h('em', {}, pct(v / ct))))) : null,
    h('div.card', {}, h('h2', {}, '7日ごとの実力テスト'), tests.length ? tests.map(t => h('div.test', {}, h('b', {}, `${t.day}日目`), Object.entries(t.r).map(([l, r]) => h('p', {}, `${LANG[l]}：聞き取り ${r.listen.join('/')}　発話 ${r.speak.join('/')}　文法 ${r.grammar.join('/')}`)))) : h('p.note', {}, '7・14・21・28・30日目の計画に入ります。')),
    rank('苦手な文法', w.grammar), rank('苦手な会話場面', w.scene), rank('苦手なフレーズ', w.phrase), rank('苦手な単語', w.word)];
}

// ---------- 設定 ----------
async function backup() {
  await store.flush(); const name = `talk30-${jstDate()}.json`, file = new File([store.exportData()], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) await navigator.share({ files: [file] });
    else { const u = URL.createObjectURL(file), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); }
    S.lastBackup = Date.now(); save(); draw();
  } catch (e) { if (e.name !== 'AbortError') toast('書き出せませんでした：' + e.message); }
}
async function importFile(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const s = store.validate(JSON.parse(await f.text())); if (S.start && !confirm('今の学習記録を、選んだバックアップの内容に置き換えます。よろしいですか？')) return; await store.replace(s); applyTheme(); applyShow(); draw(); toast('復元しました'); }
  catch (err) { toast('復元できませんでした：' + (err instanceof SyntaxError ? 'ファイルが壊れています' : err.message)); }
}
function settings() {
  const st = S.settings, set = f => e => { f(e.target.value); save(); }, check = h('div', { 'aria-live': 'polite' }), snaps = h('div');
  store.snapshots().then(a => snaps.replaceChildren(h('details.more', {}, h('summary', {}, '自動の控えから戻す（直近7日）'), a.length ? a.map(d => h('div.row', {}, h('span', {}, d), h('button.chip', { onclick: async () => { if (confirm(`${d} の記録に戻します。よろしいですか？`)) { await store.restoreSnapshot(d); draw(); toast('戻しました'); } } }, '戻す'))) : h('p.note', {}, 'まだありません。'))));
  const voice = l => { const vs = A.voices(l), cur = A.voiceFor(l); return h('div.field-row', {}, h('label', {}, `${LANG[l]}の声`, h('select.field', { onchange: set(v => { st.voice[l] = v; }) }, vs.length ? vs.map(v => h('option', { value: v.voiceURI, selected: v === cur }, v.name)) : h('option', {}, '見つかりません'))),
    h('label.slider', {}, h('span', {}, '基本の速さ', h('output', {}, st.rate[l])), h('input', { type: 'range', min: '.5', max: '1.2', step: '.05', value: String(st.rate[l]), oninput: e => { st.rate[l] = +e.target.value; e.target.previousSibling.lastChild.textContent = e.target.value; save(); } })),
    h('button.chip', { onclick: () => A.speak(l === 'en' ? "Hey, how's it going?" : '你好，很高兴认识你！', l) }, '試し聞き')); };
  const diag = async () => {
    const zh = A.voices('zh').length, en = A.voices('en').length, line = (k, ok, t) => h('div.row', {}, h('span', {}, k, h('small', {}, t)), h('em.' + (ok ? 'ok' : 'ng'), {}, ok ? '使える' : '使えない'));
    const sr = h('div'), rows = [line('中国語の読み上げ', zh, zh ? `${zh}種類の声` : 'iPhoneの設定で中国語（中国本土）の声を追加してください'), line('英語の読み上げ', en, `${en}種類の声`), line('録音', A.recOK(), '初回にマイクの許可を求められます'), line('ホーム画面から起動', matchMedia('(display-mode: standalone)').matches || navigator.standalone === true, '記録が消えにくくなります'), line('オフライン', !!navigator.serviceWorker?.controller, '一度開いた後に有効になります'), line('記録の保護', await navigator.storage?.persisted?.().catch(() => false), '使えない表示でも保存はされます。週1回バックアップを'), sr];
    sr.append(A.srExists() ? h('div.row', {}, h('span', {}, '音声認識', h('small', {}, '押して Hello と話すと確かめられます')), h('button.chip', { onclick: async () => { try { const r = await A.recognize('en').result; sr.replaceChildren(line('音声認識', true, `「${r[0]}」と聞き取りました`)); } catch { sr.replaceChildren(line('音声認識', false, '録音での聞き比べと、キーボードのマイクで代わりに練習できます')); } } }, '試す')) : line('音声認識', false, '録音での聞き比べと、キーボードのマイクで代わりに練習できます'));
    check.replaceChildren(...rows);
  };
  return [h('h1', {}, '設定'),
    h('div.card', {}, h('h2', {}, '学習'), timeSlider(st.minutes, v => { st.minutes = v; S.plan && (S.plan.stale = true); save(); }), shareSlider(st.zhShare, v => { st.zhShare = v; S.plan && (S.plan.stale = true); save(); }), btn('計画に反映する', () => { buildPlan(S); save(); tab = 'home'; draw(); }), btn('英語の文法診断を受け直す', async () => { if (await diagnose('en')) buildPlan(S); save(); draw(); })),
    h('div.card', {}, h('h2', {}, '表示'), h('label', {}, '画面の色', h('select.field', { onchange: set(v => { st.theme = v; applyTheme(); }) }, [['auto', '端末に合わせる'], ['light', 'ライト'], ['dark', 'ダーク']].map(([v, t]) => h('option', { value: v, selected: st.theme === v }, t)))),
      [['han', '漢字（簡体字）'], ['pin', 'ピンインと声調の線'], ['ja', '日本語訳']].map(([k, t]) => h('label.switch', {}, t, h('input', { type: 'checkbox', checked: st.show[k], onchange: e => { st.show[k] = e.target.checked; applyShow(); save(); } })))),
    h('div.card', {}, h('h2', {}, '音声'), voice('zh'), voice('en'), h('details.more', {}, h('summary', {}, 'iPhoneの声を良くする・音が出ないとき'), h('ul', {}, h('li', {}, '「設定」→「アクセシビリティ」→「読み上げコンテンツ」→「声」で、英語と中国語（中国本土）の高品質な声を追加できます。項目名はiOSの版で異なり、追加した声がアプリに出ない場合もあります。'), h('li', {}, '音が出ないときは、本体横の消音を解除し、音量を上げてください。'), h('li', {}, '中国語が広東語で読まれるときは、Siriの言語が広東語になっていないか確認してください。'), h('li', {}, 'キーボードのマイクを使うには、「設定」→「一般」→「キーボード」で英語と簡体字中国語を追加し、音声入力をオンにしてください。')))),
    h('div.card', {}, h('h2', {}, 'この端末で使える機能'), btn('確認する', diag), check),
    h('div.card', {}, h('h2', {}, 'データ'), h('p.note', {}, S.lastBackup ? `最後のバックアップ：${jstDate(S.lastBackup)}` : 'まだバックアップしていません。'), btn('バックアップを書き出す', backup, '.primary'), h('label.btn', {}, 'バックアップから復元', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile })), snaps,
      h('p.note', {}, '学習記録はこの端末の中だけに保存されます。録音は保存も送信もされません。')),
    h('div.card', {}, h('h2', {}, '最初からやり直す'), btn('学習記録を消す', async () => { if (confirm('学習記録をすべて消します。先にバックアップしましたか？') && confirm('本当に消しますか？この操作は取り消せません。')) { await store.replace(store.defaults()); tab = 'home'; draw(); } }, '.danger'))];
}
const VIEWS = { home, learn, ai, review, stats, settings };

function applyTheme() { const t = S.settings.theme; t === 'auto' ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = t; }
export function toast(t) { const e = h('div.toast', { role: 'status' }, t); document.body.append(e); setTimeout(() => e.remove(), 4500); }

(async () => {
  try {
    await Promise.all([store.open(), loadContent()]);
    store.setErrorHandler(e => toast('記録を保存できませんでした：' + e.message));
    applyTheme(); applyShow(); draw();
    speechSynthesis?.addEventListener?.('voiceschanged', () => tab === 'settings' && !document.body.classList.contains('in-session') && draw());
  } catch (e) { $('#view').replaceChildren(h('div.card', {}, h('h2', {}, '起動できませんでした'), h('p', {}, e.message), h('p.note', {}, 'プライベートブラウズでは記録を保存できません。通常のSafariで開いてください。'))); console.error(e); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('新しい版を準備しました。次に開いたときに切り替わります。'); }); })).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); else if (S.start && S.plan?.date !== jstDate() && !document.body.classList.contains('in-session')) draw(); });
  addEventListener('novoice', e => toast(`この端末に${LANG[e.detail]}の声が見つからないため、標準の声で読みます。「設定」→「音声」の案内で声を追加できます。`));
  addEventListener('ttsfail', e => toast(`${LANG[e.detail]}の読み上げが始まりません。消音の解除と音量を確かめ、アプリを閉じて開き直してください。`));
  addEventListener('pagehide', () => store.flush());
})();
