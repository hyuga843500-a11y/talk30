import { h, shuffle, pick, matchRate, numZh, fmtMin } from './util.js';
import { S, save, today, tally } from './store.js';
import { C, itemOf, kindOf, phrases, words, LANG } from './content.js';
import { grade, dueIds, weakness, Rating } from './srs.js';
import { TYPES, unseen, learned } from './planner.js';
import * as A from './audio.js';
import { textNode, zhNode, audioBar, recorder, checker } from './widgets.js';
import { addCustom } from './coach.js';
import { aiPanel } from './aipanel.js';

const RATE_SLOW = .55;
// 1つの学習ブロックを画面いっぱいで実行する。resolve(true)=完了、resolve(false)=中断
export function runBlock(block) {
  return new Promise(resolve => {
    const { lang, type } = block, T = TYPES[type];
    const stage = h('main.stage'), foot = h('div.foot'), bar = h('i');
    let last = Date.now(), wake;
    const poke = () => { last = Date.now(); };
    const show = S.settings.show;
    const toggles = lang === 'zh' ? h('div.toggles', {}, [['han', '漢字'], ['pin', 'ピンイン'], ['ja', '訳']].map(([k, n]) => h('button.tog', { 'aria-pressed': String(show[k]), onclick: e => { show[k] = !show[k]; e.currentTarget.setAttribute('aria-pressed', String(show[k])); applyShow(); save(); } }, n))) : null;
    const root = h('section.session.' + lang, { onpointerdown: poke, onkeydown: poke }, h('header.sbar', {}, h('button.close', { 'aria-label': '中断して戻る', onclick: () => finish(false) }, '×'), h('div.sinfo', {}, h('span', {}, `${LANG[lang]}・${T.name}`), h('div.prog', {}, bar)), toggles), stage, foot);
    const ctx = {
      block, lang, alive: true, stage, foot,
      progress: (i, n) => { bar.style.width = `${Math.round(100 * i / Math.max(1, n))}%`; },
      render(body, buttons = []) { stage.replaceChildren(...[body].flat(9).filter(Boolean)); foot.replaceChildren(...[buttons].flat(9).filter(Boolean)); stage.scrollTop = 0; }
    };
    // 画面を見ている・操作している間だけ学習時間に数える（90秒無操作で停止）
    const tick = setInterval(() => {
      if (document.hidden || (Date.now() - last > 90e3 && type !== 'auto')) return;
      const d = today(); d.sec++; d.cat[T.cat] = (d.cat[T.cat] || 0) + 1; d.lang[lang] = (d.lang[lang] || 0) + 1;
      if (d.sec % 10 === 0) save();
    }, 1000);
    const finish = ok => {
      if (!ctx.alive) return; ctx.alive = false;
      clearInterval(tick); A.stopAll(); wake?.release?.().catch(() => {}); root.remove(); document.body.classList.remove('in-session');
      save(); resolve(ok);
    };
    document.body.append(root); document.body.classList.add('in-session'); applyShow();
    navigator.wakeLock?.request('screen').then(w => { wake = w; if (!ctx.alive) w.release(); }).catch(() => {});
    RUN[type](ctx).then(() => finish(true), e => { console.error(e); ctx.render(h('div.card', {}, h('h2', {}, 'この課題を開けませんでした'), h('p', {}, e.message)), btn('閉じる', () => finish(false))); });
  });
}
export function applyShow() { for (const k of ['han', 'pin', 'ja']) document.body.classList.toggle('no-' + k, !S.settings.show[k]); }

const btn = (label, onclick, cls = '') => h('button.btn' + cls, { onclick }, label);
const next = (ctx, label = '次へ') => new Promise(r => ctx.foot.replaceChildren(btn(label, r, '.primary')));
const ja = t => h('p.ja', {}, t);
const say = (ctx, t, rate) => ctx.alive ? A.speak(t, ctx.lang, rate) : Promise.resolve(false);
const wait = ms => new Promise(r => setTimeout(r, ms));
const gradeCard = (id, r, ms) => { grade(S.cards, id, r, ms); save(); };
const empty = async (ctx, msg) => { ctx.render(h('div.card', {}, h('h2', {}, 'まだ材料がありません'), h('p', {}, msg))); await next(ctx, '戻る'); };

// ---------- 共通の出題 ----------
const sceneName = it => C[it.lang].scenes.find(s => s.id === it.scene)?.name;
function details(it) {
  const L = it.day && C[it.lang].days[it.day - 1];
  const changed = it.lang === 'zh' && it.s && it.p && zhNode(it).querySelector('.changed');
  return h('div.details', {}, changed && h('p.note', {}, '線は声の高さの動き。青い点線は、続けて読むと声調が変わる字です。'),
    it.sound && h('p', {}, h('b', {}, it.lang === 'en' ? '音のつながり' : '発音のコツ'), it.sound),
    it.note && h('p', {}, h('b', {}, '使い方'), it.note),
    it.mine && h('p', {}, h('b', {}, '前に言った文'), it.mine),
    it.alt && h('div.alt', {}, h('b', {}, '言い換え'), textNode(it.alt, it.lang), h('button.chip', { onclick: () => A.speak(it.alt.t, it.lang) }, '聞く')),
    it.reply && h('div.alt', {}, h('b', {}, '返ってくる言葉の例'), textNode(it.reply, it.lang), h('p.ja', {}, it.replyJa), h('button.chip', { onclick: () => A.speak(it.reply.t, it.lang) }, '聞く')),
    L && h('details.more', {}, h('summary', {}, 'この課の注意点（丁寧さ・間違えやすい形）'),
      h('p', {}, h('b', {}, 'カジュアル'), L.register[0]), h('p', {}, h('b', {}, '丁寧'), L.register[1]), h('p.note', {}, L.register[2]),
      h('p', {}, h('b', {}, '×'), L.pitfall[0]), h('p', {}, h('b', {}, '○'), L.pitfall[1]), h('p.note', {}, L.pitfall[2])));
}
// 日本語を見て、声に出してから答え合わせ
function compose(ctx, it, { pretest = false, record = true, limit = 0 } = {}) {
  return new Promise(resolve => {
    const t0 = Date.now(), hint = h('p.hint', { hidden: true }, [...it.t].slice(0, ctx.lang === 'zh' ? 1 : it.t.indexOf(' ') > 0 ? it.t.indexOf(' ') : 2).join('') + ' …');
    const count = limit && h('div.count', { style: { animationDuration: limit + 's' } });
    ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, pretest ? 'もう言えるか試す' : `${LANG[ctx.lang]}で声に出して言う`, sceneName(it) && h('span', {}, sceneName(it))), h('h2.q', {}, it.ja), hint, count)],
      [h('button.btn', { onclick: () => { hint.hidden = false; } }, 'ヒント'), btn('答えを見る', reveal, '.primary')]);
    const timer = limit && setTimeout(() => ctx.alive && reveal(), limit * 1000);
    let shown = false;
    function reveal() {
      if (shown) return; shown = true; clearTimeout(timer);
      const ms = Date.now() - t0; say(ctx, it.t);
      const rate = r => () => { tally('spk', r >= 3); if (record) gradeCard(it.id + ':S', r, ms); resolve(r); };
      ctx.render([h('div.card', {}, h('p.q-sm', {}, it.ja), textNode(it), audioBar(it.t, ctx.lang), recorder(it.t, ctx.lang), checker(it.t, ctx.lang)), details(it)],
        pretest ? [btn('学ぶ', rate(Rating.Again)), btn('すぐ言えた（とばす）', rate(Rating.Easy), '.primary')]
          : [h('div.grades', {}, [['言えない', 1], ['あやふや', 2], ['言えた', 3], ['即答', 4]].map(([n, r]) => h('button.btn.g' + r, { onclick: rate(r) }, n)))]);
    }
  });
}
// 音だけ聞いて意味を選ぶ
function listenChoice(ctx, it, kind = 'L') {
  return new Promise(resolve => {
    const pool = (kind === 'W' ? words(ctx.lang) : phrases(ctx.lang)).filter(x => x.ja !== it.ja && x.id !== it.id);
    const near = shuffle(pool.filter(x => x.day <= (it.day || 30))), opts = shuffle([it, ...(near.length >= 3 ? near : shuffle(pool)).slice(0, 3)]);
    let t0 = Date.now(); say(ctx, it.t).then(() => { t0 = Math.max(t0, Date.now() - 300); });
    const box = h('div.options', {}, opts.map(o => h('button.opt', { onclick: e => answer(o, e.currentTarget) }, o.ja)));
    ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, '音だけで意味を選ぶ'), audioBar(it.t, ctx.lang)), box]);
    function answer(o, b) {
      if (box.dataset.done) return; box.dataset.done = 1;
      const ok = o === it, ms = Date.now() - t0;
      b.classList.add(ok ? 'right' : 'wrong'); if (!ok) box.children[opts.indexOf(it)].classList.add('right');
      tally('lis', ok); gradeCard(`${it.id}:${kind}`, !ok ? Rating.Again : ms > 12000 ? Rating.Hard : Rating.Good, ms);
      ctx.stage.append(h('div.card', {}, textNode(it), kind === 'L' && it.note ? h('p.note', {}, it.note) : null));
      if (!ok) say(ctx, it.t);
      ctx.stage.scrollTop = 9999; next(ctx).then(() => resolve(ok));
    }
  });
}
// 汎用の選択問題。optsの先頭が正解。
function quiz(ctx, { eyebrow, q, opts, why, audio, rate, after, unsure }) {
  return new Promise(resolve => {
    const right = opts[0], box = h('div.options', {}, shuffle(opts).map(o => h('button.opt', { onclick: e => done(o === right, e.currentTarget) }, o)), unsure && h('button.opt.quiet', { onclick: e => done(false, e.currentTarget) }, 'わからない'));
    if (audio) say(ctx, audio, rate);
    ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, eyebrow), q && h('h2.q', {}, q), audio && audioBar(audio, ctx.lang)), box]);
    function done(ok, b) {
      if (box.dataset.done) return; box.dataset.done = 1;
      b.classList.add(ok ? 'right' : 'wrong'); [...box.children].find(x => x.textContent === right)?.classList.add('right');
      const extra = [why && h('p', {}, why), after].flat().filter(Boolean);
      if (extra.length) ctx.stage.append(h('div.card', {}, extra));
      ctx.stage.scrollTop = 9999; next(ctx).then(() => resolve(ok));
    }
  });
}
// 「我昨天」と「昨天我」のように、主語と時の語の前後はどちらも正しい
export function sameOrder(a, b) {
  const canon = x => x.join(' ').replace(/(^| )(昨天|今天|明天|周末|晚上|下次|每天) (我们|我|你们|你|他)(?= |$)/g, '$1$3 $2');
  return canon(a) === canon(b);
}
// 語を正しい順に並べる（audio=trueなら聞き取り）
function order(ctx, it, byEar) {
  return new Promise(resolve => {
    const toks = ctx.lang === 'zh' ? it.tok : it.t.split(' '), line = h('div.line', { lang: ctx.lang }), bank = h('div.bank', { lang: ctx.lang });
    shuffle(toks).forEach(t => bank.append(h('button.tile', { onclick: e => { const b = e.currentTarget; (b.parentNode === bank ? line : bank).append(b); } }, t)));
    if (byEar) say(ctx, it.t);
    ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, byEar ? '聞こえた順に並べる' : '正しい語順に並べる'), byEar ? audioBar(it.t, ctx.lang) : h('h2.q', {}, it.ja)), line, bank],
      btn('答え合わせ', () => {
        const ok = sameOrder([...line.children].map(x => x.textContent), toks);
        line.classList.add(ok ? 'right' : 'wrong'); say(ctx, it.t);
        ctx.stage.append(h('div.card', {}, h('p', {}, ok ? '正解' : '正しくは'), textNode(it), ja(it.ja)));
        ctx.stage.scrollTop = 9999; next(ctx).then(() => resolve(ok));
      }, '.primary'));
  });
}
async function study(ctx, it, label = 'まねできた') {
  say(ctx, it.t);
  ctx.render([h('div.card', {}, h('p.eyebrow', {}, '聞いて、重ねて声に出す', sceneName(it) && h('span', {}, sceneName(it))), textNode(it), ja(it.ja), audioBar(it.t, ctx.lang), recorder(it.t, ctx.lang)), details(it)]);
  await next(ctx, label);
}
export function noteGrammar(lang, tag, ok) {
  const r = (S.gram[`${lang}:${tag}`] ||= { n: 0, ok: 0, mastered: false });
  r.n++; if (ok) r.ok++; else r.mastered = false;
  tally('gra', ok);
}
async function grammarQuiz(ctx, tag, n, eyebrow) {
  const g = C[ctx.lang].grammar.find(x => x.tag === tag); let good = 0;
  for (const q of shuffle(g.qs).slice(0, n)) { const ok = await quiz(ctx, { eyebrow: eyebrow || g.name, q: q.q, opts: [q.a, ...q.x], why: q.why, unsure: true }); noteGrammar(ctx.lang, tag, ok); if (ok) good++; }
  return good;
}
const sample = (ctx, n, min = 1) => { const l = learned(S, ctx.lang); return l.length < min ? null : shuffle(l).sort((a, b) => (S.cards[b.id + ':S'].miss > 0) - (S.cards[a.id + ':S'].miss > 0)).slice(0, n * 2).sort(() => Math.random() - .5).slice(0, n); };
const NEED = '先に「新しいフレーズ」を学習すると、そこから出題されます。';

// ---------- ブロック本体 ----------
const RUN = {
  async review(ctx) {
    const ids = dueIds(S.cards, Date.now(), id => itemOf(id)?.lang === ctx.lang).slice(0, Math.max(8, Math.round(ctx.block.min * 4)));
    if (!ids.length) return empty(ctx, '今、復習の期限が来ている教材はありません。');
    for (let i = 0; i < ids.length; i++) { ctx.progress(i, ids.length); const k = kindOf(ids[i]), it = itemOf(ids[i]); k === 'S' ? await compose(ctx, it) : await listenChoice(ctx, it, k); }
  },
  async fresh(ctx) {
    const items = unseen(S, ctx.lang).slice(0, ctx.block.n || 8), total = items.length * 3; let n = 0;
    if (!items.length) return empty(ctx, '今日の新しいフレーズは終わっています。');
    for (let g = 0; g < items.length; g += 4) {
      const group = items.slice(g, g + 4), known = new Set();
      for (const it of group) {
        ctx.progress(n++, total);
        // 英語は既習の可能性があるので先に試し、言えるものは解説をとばす
        if (ctx.lang === 'en' && await compose(ctx, it, { pretest: true, record: false }) === Rating.Easy) { known.add(it); gradeCard(it.id + ':S', Rating.Easy, 0); today().news++; continue; }
        await study(ctx, it);
      }
      for (const it of shuffle(group)) { ctx.progress(n++, total); await listenChoice(ctx, it); }
      for (const it of shuffle(group)) { ctx.progress(n++, total); if (known.has(it)) continue; await compose(ctx, it); today().news++; }
      save();
    }
  },
  async words(ctx) {
    const ws = C[ctx.lang].days[(ctx.block.day || S.ptr[ctx.lang] || 1) - 1].words.map(w => itemOf(w.id));
    ctx.render([h('div.card', {}, h('p.eyebrow', {}, '今日の頻出単語'), h('div.wordlist', {}, ws.map(w => h('button.word', { onclick: () => A.speak(w.t, ctx.lang) }, textNode(w), h('span.ja', {}, w.ja))))), h('p.note', {}, '押すと音が出ます。一通り声に出したら次へ。')]);
    await next(ctx);
    const q = shuffle(ws); for (let i = 0; i < q.length; i++) { ctx.progress(i, q.length); await listenChoice(ctx, q[i], 'W'); }
  },
  async grammar(ctx) {
    const { lang, tag, day } = ctx.block, L = day ? C[lang].days[day - 1] : C[lang].days.find(d => d.tag === tag), g = C[lang].grammar.find(x => x.tag === tag);
    if (L) { ctx.render(h('div.card', {}, h('p.eyebrow', {}, '要点だけ確認'), h('h2', {}, g.name), h('p.body', {}, L.grammar), h('div.pit', {}, h('p', {}, h('b', {}, '×'), L.pitfall[0]), h('p', {}, h('b', {}, '○'), L.pitfall[1]), h('p.note', {}, L.pitfall[2])))); await next(ctx, '問題を解く'); }
    const ok = await grammarQuiz(ctx, tag, 3);
    const items = shuffle((L?.phrases || []).map(p => itemOf(p.id)).filter(p => (lang === 'zh' ? p.tok.length : p.t.split(' ').length) >= 3)).slice(0, 3);
    let o = 0; for (let i = 0; i < items.length; i++) { ctx.progress(i + 3, 6); const r = await order(ctx, items[i]); noteGrammar(lang, tag, r); if (r) o++; }
    if (ok === 3 && o === items.length && S.gram[`${lang}:${tag}`].n >= 8) S.gram[`${lang}:${tag}`].mastered = true;
  },
  async sound(ctx) {
    const D = C[ctx.lang].drills, qs = [], snd = (S.sound ||= {});
    const weakFirst = (a, key) => shuffle(a).sort((x, y) => { const f = k => { const r = snd[k]; return r ? r.ok / r.n : .6; }; return f(key(x)) - f(key(y)); });
    const ask = (key, q) => qs.push(async () => { const ok = await quiz(ctx, q); const r = (snd[key] ||= { n: 0, ok: 0 }); r.n++; if (ok) r.ok++; tally('lis', ok); });
    if (ctx.lang === 'zh') {
      const N = ['1声（高く平ら）', '2声（上げる）', '3声（低く抑える）', '4声（下げる）'];
      for (const row of shuffle(D.tones).slice(0, 4)) { const i = pick(row.map((c, j) => c ? j : -1).filter(j => j >= 0)), c = row[i]; ask('tone' + (i + 1), { eyebrow: '何声に聞こえる？', audio: c.t, rate: .7, opts: [N[i], ...N.filter((_, j) => j !== i)], after: textNode({ ...c }, 'zh') }); }
      for (const w of weakFirst(D.toneWords, w => 'pat' + w.s).slice(0, 4)) {
        const name = s => [...s].map(x => x === '0' ? '軽' : x).join('→') + '声'; const others = shuffle([...new Set(D.toneWords.map(x => x.s))].filter(s => s !== w.s)).slice(0, 3);
        ask('pat' + w.s, { eyebrow: '声調の並びは？', audio: w.t, rate: .7, opts: [name(w.s), ...others.map(name)], after: [textNode(w, 'zh'), ja(w.ja)] });
      }
      for (const [name, a, b] of weakFirst(D.sounds, s => s[0]).slice(0, 4)) { const [x, y] = shuffle([a, b]); ask(name, { eyebrow: `${name} の聞き分け`, audio: x[0], rate: .7, opts: [x[1], y[1]], after: h('button.chip', { onclick: async () => { await A.speak(a[0], 'zh', .7); await A.speak(b[0], 'zh', .7); } }, `${a[1]} と ${b[1]} を続けて聞く`) }); }
    } else {
      for (const [name, a, b] of weakFirst(D.sounds, s => s[0]).slice(0, 6)) { const [x, y] = shuffle([a, b]); ask(name, { eyebrow: `${name} の聞き分け`, audio: x, opts: [x, y], after: h('button.chip', { onclick: async () => { await A.speak(a, 'en', .8); await A.speak(b, 'en', .8); } }, `${a} と ${b} を続けて聞く`) }); }
      for (const [t, kana, j] of shuffle(D.linking).slice(0, 5)) { const o = shuffle(D.linking.filter(x => x[0] !== t)).slice(0, 2); ask('linking', { eyebrow: '自然な速さで聞き取る', audio: t, rate: 1.1, opts: [t, ...o.map(x => x[0])], after: [h('p', {}, h('b', {}, '聞こえ方の目安'), kana), ja(j), h('p.note', {}, 'カタカナは目安です。音声をまねて一息で言ってみましょう。')] }); }
    }
    for (let i = 0; i < qs.length; i++) { ctx.progress(i, qs.length); await qs[i](); }
  },
  async story(ctx) {
    const s = C[ctx.lang].days[(ctx.block.day || S.ptr[ctx.lang] || 1) - 1].story;
    const ok = await quiz(ctx, { eyebrow: '文字を見ずに聞く', q: s.q, audio: s.t, opts: [s.a, ...s.x], unsure: true }); tally('lis', ok);
    ctx.progress(1, 3); say(ctx, s.t);
    ctx.render([h('div.card', {}, h('p.eyebrow', {}, '文字で確認'), textNode(s, ctx.lang), ja(s.ja), audioBar(s.t, ctx.lang))]); await next(ctx, 'まねして言う');
    ctx.progress(2, 3); say(ctx, s.t);
    ctx.render([h('div.card', {}, h('p.eyebrow', {}, '少し遅れて影のように重ねる'), textNode(s, ctx.lang), audioBar(s.t, ctx.lang), recorder(s.t, ctx.lang))]); await next(ctx, '終わる');
  },
  async speed(ctx) {
    const items = sample(ctx, Math.max(6, Math.round(ctx.block.min * 2.5)), 4); if (!items) return empty(ctx, NEED);
    for (let i = 0; i < items.length; i++) {
      ctx.progress(i, items.length); const it = items[i], r = await compose(ctx, it, { limit: ctx.lang === 'zh' ? 10 : 7, record: false });
      if (r === Rating.Again) gradeCard(it.id + ':S', r, 0); // 言えなかったものだけ復習に戻す
    }
  },
  async shadow(ctx) {
    const items = sample(ctx, Math.max(3, Math.round(ctx.block.min)), 3); if (!items) return empty(ctx, NEED);
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; ctx.progress(i, items.length);
      const status = h('p.eyebrow', {}, '準備'), run = async () => { for (const [n, r] of [['ゆっくり重ねる', RATE_SLOW + .1], ['普通の速さ', undefined], ['自然な速さ', ctx.lang === 'zh' ? 1 : 1.05]]) { status.textContent = n; if (!await say(ctx, it.t, r)) return; await wait(700); } status.textContent = '録音して聞き比べる'; };
      ctx.render([h('div.card', {}, status, textNode(it), ja(it.ja), h('button.chip.strong', { onclick: run }, '3段階で流す'), audioBar(it.t, ctx.lang), recorder(it.t, ctx.lang)), it.sound && h('div.card', {}, h('p', {}, h('b', {}, '音のコツ'), it.sound))]);
      run(); await next(ctx);
    }
  },
  async dictation(ctx) {
    const items = sample(ctx, Math.max(3, Math.round(ctx.block.min)), 3); if (!items) return empty(ctx, NEED);
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; ctx.progress(i, items.length);
      if (ctx.lang === 'zh') { if (it.tok.length > 2) tally('lis', await order(ctx, it, true)); else await listenChoice(ctx, it); continue; }
      tally('lis', await new Promise(resolve => {
        const f = h('input.field', { type: 'text', lang: 'en', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: '聞こえた通りに入力' }); say(ctx, it.t);
        const check = e => { e?.preventDefault(); const { rate, missing } = matchRate(f.value, it.t, 'en'); f.disabled = true; ctx.stage.append(h('div.card', {}, h('p', {}, rate >= .99 ? '正解' : `語の一致 ${Math.round(rate * 100)}%`, missing.length ? `　聞き逃した語：${missing.join(', ')}` : ''), textNode(it), ja(it.ja), h('p.note', {}, it.sound), audioBar(it.t, 'en'))); ctx.stage.scrollTop = 9999; next(ctx).then(() => resolve(rate >= .9)); };
        ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, '聞いて書き取る'), audioBar(it.t, 'en'), h('form', { onsubmit: check }, f))], btn('答え合わせ', check, '.primary'));
      }));
    }
  },
  async numbers(ctx) {
    const N = 8;
    for (let i = 0; i < N; i++) {
      ctx.progress(i, N); const zh = ctx.lang === 'zh', kind = i % 3 === 2 ? 'time' : 'price'; let text, ans, shown;
      if (kind === 'time') { const hh = 1 + Math.floor(Math.random() * 12), mm = pick([10, 15, 20, 30, 40, 45, 50]); text = zh ? `${hh === 2 ? '两' : numZh(hh)}点${numZh(mm)}分` : `${hh}:${mm}`; ans = `${hh}${mm}`; shown = `${hh}:${mm}`; }
      else { const n = pick([() => 10 + Math.floor(Math.random() * 90), () => 100 + Math.floor(Math.random() * 900), () => pick([13, 30, 14, 40, 15, 50, 16, 60, 18, 80])])(); text = zh ? numZh(n) + '块' : `${n} dollars`; ans = String(n); shown = zh ? `${n}元` : `$${n}`; }
      tally('lis', await new Promise(resolve => {
        const f = h('input.field.num', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: kind === 'time' ? '例 730 → 7:30' : '数字' }); say(ctx, text);
        const check = e => { e?.preventDefault(); const ok = f.value.replace(/\D/g, '') === ans; f.disabled = true; f.classList.add(ok ? 'right' : 'wrong'); ctx.stage.append(h('div.card', {}, h('h2', {}, shown), zh ? h('p', { lang: 'zh-CN' }, text) : null, h('p', {}, ok ? '正解' : '不正解。もう一度聞いてみましょう。'))); next(ctx).then(() => resolve(ok)); };
        ctx.render([h('div.card.ask', {}, h('p.eyebrow', {}, kind === 'time' ? '何時何分？' : 'いくら？'), audioBar(text, ctx.lang), h('form', { onsubmit: check }, f))], btn('答え合わせ', check, '.primary'));
      }));
    }
  },
  async weak(ctx) {
    const ids = Object.entries(S.cards).filter(([id, c]) => c.miss && itemOf(id)?.lang === ctx.lang).sort((a, b) => weakness(b[1]) - weakness(a[1])).slice(0, Math.max(4, Math.round(ctx.block.min * 1.2))).map(([id]) => id);
    if (!ids.length) return empty(ctx, '間違えた教材が増えると、ここに優先して出ます。');
    for (let i = 0; i < ids.length; i++) { ctx.progress(i, ids.length); const it = itemOf(ids[i]), k = kindOf(ids[i]); if (k === 'S') { await study(ctx, it); await compose(ctx, it); } else await listenChoice(ctx, it, k); }
  },
  async auto(ctx) {
    const pool = [...learned(S, ctx.lang)]; if (pool.length < 3) return empty(ctx, NEED);
    const end = Date.now() + ctx.block.min * 60e3; let stop = false;
    const card = h('div.card'); ctx.render([card, h('p.note', {}, '画面をつけたままにしてください（iPhoneでは画面を消すと読み上げが止まります）。聞こえたら小声で重ねると効果的です。')], btn('終わる', () => { stop = true; A.stop(); }, '.primary'));
    while (!stop && ctx.alive && Date.now() < end) for (const it of shuffle(pool)) {
      if (stop || !ctx.alive || Date.now() > end) break;
      card.replaceChildren(textNode(it), ja(it.ja)); ctx.progress(ctx.block.min * 60e3 - (end - Date.now()), ctx.block.min * 60e3);
      for (const r of [undefined, undefined]) { if (stop || !ctx.alive) break; if (!await say(ctx, it.t, r)) await wait(800); await wait(900); }
      if (it.reply && !stop && ctx.alive) { card.append(textNode(it.reply, ctx.lang), ja(it.replyJa)); await say(ctx, it.reply.t); await wait(900); }
    }
  },
  async ai(ctx) {
    const day = C[ctx.lang].days[Math.max(1, S.ptr[ctx.lang]) - 1];
    ctx.render(aiPanel(ctx.lang, ctx.block.scene || day.scene)); await next(ctx, '会話と取り込みを終えた');
  },
  roleplay, test
};

// ---------- ロールプレイ ----------
async function roleplay(ctx) {
  const { lang } = ctx, sc = C[lang].scenes.find(s => s.id === ctx.block.scene) || C[lang].scenes[0], key = `${lang}:${sc.id}`;
  const rec = (S.scenes[key] ||= { n: 0, miss: 0, runs: 0, seen: {} }), lv = ctx.block.level || S.settings.level[lang];
  const level = await new Promise(r => ctx.render([h('div.card', {}, h('p.eyebrow', {}, 'ロールプレイ'), h('h2', {}, sc.name), h('p', {}, sc.sit), h('p.note', {}, '相手の返答は毎回変わります。難しさを選ぶと始まります。'))],
    [[1, 'はじめて：文字・訳あり、ゆっくり'], [2, '慣れてきた：まず音だけ、あとから文字'], [3, '現地の速さ：音だけ、言う内容も自分で']].map(([n, t]) => btn(t, () => r(n), n === lv ? '.primary' : ''))));
  S.settings.level[lang] = level; save();
  const rate = [RATE_SLOW + .1, undefined, lang === 'zh' ? 1.05 : 1.1][level - 1], missed = [], log = [];
  for (let i = 0; i < sc.steps.length; i++) {
    ctx.progress(i, sc.steps.length);
    // まだ見ていない展開を優先し、同数ならランダム
    const v = shuffle(sc.steps[i].map((x, j) => ({ x, k: `${i}-${j}` }))).sort((a, b) => (rec.seen[a.k] || 0) - (rec.seen[b.k] || 0))[0];
    rec.seen[v.k] = (rec.seen[v.k] || 0) + 1; const t = v.x;
    const r = await new Promise(resolve => {
      const theirs = h('div.bubble.them', {}, textNode(t.say, lang), ja(t.ja)); theirs.hidden = level > 1;
      const intent = h('p.intent', {}, h('b', {}, 'あなた'), t.intent); intent.hidden = level === 3;
      const tools = h('div.audiobar', {}, h('button.chip.strong', { onclick: () => say(ctx, t.say.t, rate) }, 'もう一度'), h('button.chip', { onclick: async () => { await say(ctx, lang === 'en' ? 'Sorry, could you say that again?' : '不好意思，请再说一遍。'); await wait(400); say(ctx, t.say.t, RATE_SLOW); } }, '聞き返す（ゆっくり）'),
        level > 1 && h('button.chip', { onclick: () => { theirs.hidden = false; } }, '文字を見る'), level === 3 && h('button.chip', { onclick: () => { intent.hidden = false; } }, '何を言う？'));
      ctx.render([h('div.log', {}, log.slice(-2)), theirs, tools, h('div.card.ask', {}, intent, h('p.note', {}, '声に出して返事をしてから、答えを見ます。'))], btn('答えを見る', reveal, '.primary'));
      say(ctx, t.say.t, rate);
      function reveal() {
        theirs.hidden = intent.hidden = false; say(ctx, t.model.t);
        const g = n => async () => { tally('spk', n === 2); say(ctx, t.react.t, rate); log.push(h('div.bubble.them', {}, textNode(t.say, lang)), h('div.bubble.me', {}, textNode(t.model, lang)), h('div.bubble.them', {}, textNode(t.react, lang), ja(t.reactJa))); resolve(n); };
        ctx.render([theirs, h('div.bubble.me', {}, textNode(t.model, lang), ja(t.intent)), h('div.card', {}, audioBar(t.model.t, lang), recorder(t.model.t, lang), checker(t.model.t, lang)), h('p.note', {}, 'これは一例です。意味が通じる言い方なら「通じる」で構いません。')],
          h('div.grades', {}, btn('言えなかった', g(0), '.g1'), btn('惜しい', g(1), '.g2'), btn('通じる', g(2), '.g3')));
      }
    });
    rec.n++; if (r < 2) { if (r === 0) rec.miss++; missed.push(t); }
    if (i < sc.steps.length - 1) { ctx.render(h('div.log', {}, log.slice(-3))); await next(ctx, '会話を続ける'); }
  }
  rec.runs++;
  for (const t of missed) { const { id } = addCustom(S, { lang, t: t.model.t, p: t.model.p, s: t.model.s, ja: `「${t.ja}」に答えて：${t.intent}`, scene: sc.id }, 'roleplay'); gradeCard(id + ':S', Rating.Again, 0); }
  save();
  ctx.render([h('div.card', {}, h('p.eyebrow', {}, '会話のふりかえり'), h('h2', {}, `${sc.steps.length}回中${sc.steps.length - missed.length}回、通じる返事ができた`), h('p.note', {}, 'あなたの自己判定をもとにした結果です。')),
    missed.length ? h('div.card', {}, h('p', {}, '次の表現を復習に追加しました。'), missed.map(t => h('div.alt', {}, textNode(t.model, lang), ja(t.intent), h('button.chip', { onclick: () => A.speak(t.model.t, lang) }, '聞く')))) : h('div.card', {}, h('p', {}, level < 3 ? '次は一段上の難しさで試しましょう。' : '同じ場面をChatGPTの音声会話でも試すと、予想外の返答に慣れます。'))]);
  await next(ctx, '終わる');
}

// ---------- 7日ごとの実力テスト ----------
async function test(ctx) {
  const { lang } = ctx, pool = shuffle(learned(S, lang)), L = pool.slice(0, 8), P = pool.length >= 16 ? pool.slice(8, 16) : shuffle(pool).slice(0, 8);
  const tags = shuffle([...new Set(learned(S, lang).map(p => p.tag))]).slice(0, 4), score = { listen: [0, L.length], speak: [0, P.length], grammar: [0, tags.length] }, total = L.length + P.length + tags.length; let n = 0;
  ctx.render(h('div.card', {}, h('p.eyebrow', {}, `${ctx.block.day}日目の節目`), h('h2', {}, `${LANG[lang]}の実力テスト`), h('p', {}, `聞き取り${L.length}問、発話${P.length}問、文法${tags.length}問。これまでに学んだ範囲から出ます。`), h('p.note', {}, '発話は自己判定です。この教材の範囲での到達度であり、検定などのレベルを示すものではありません。')));
  await next(ctx, '始める');
  for (const it of L) { ctx.progress(n++, total); if (await listenChoice(ctx, it)) score.listen[0]++; }
  for (const it of P) { ctx.progress(n++, total); if (await compose(ctx, it) >= 3) score.speak[0]++; }
  for (const t of tags) { ctx.progress(n++, total); score.grammar[0] += await grammarQuiz(ctx, t, 1); }
  // 両言語を同じ回として1つにまとめる
  const rec = S.tests.find(t => t.day === ctx.block.day) || (S.tests.push({ day: ctx.block.day, at: Date.now(), r: {} }), S.tests.at(-1));
  rec.r[lang] = score; save();
  ctx.render(h('div.card', {}, h('h2', {}, '結果'), [['聞き取り', score.listen], ['発話（自己判定）', score.speak], ['文法', score.grammar]].map(([k, [a, b]]) => h('p.row', {}, h('span', {}, k), h('b', {}, `${a} / ${b}`)))));
  await next(ctx, '終わる');
}

// ---------- 初回の英語文法診断：2問とも正解した項目は解説をとばす ----------
export function diagnose(lang = 'en') {
  return new Promise(resolve => {
    RUN.diag = async ctx => {
      const gs = C[lang].grammar, total = gs.length * 2; let n = 0;
      ctx.render(h('div.card', {}, h('h2', {}, `${LANG[lang]}の文法診断`), h('p', {}, `${gs.length}項目を2問ずつ、全${total}問。約6分です。わからなければ「わからない」を押してください。`), h('p.note', {}, '2問とも正解した項目は、以後の文法解説をとばします。'))); await next(ctx, '始める');
      const res = {};
      for (const g of gs) { const r = { n: 0, ok: 0, mastered: false }; for (const q of shuffle(g.qs).slice(0, 2)) { ctx.progress(n++, total); r.n++; const ok = await quiz(ctx, { eyebrow: g.name, q: q.q, opts: [q.a, ...q.x], why: q.why, unsure: true }); tally('gra', ok); if (ok) r.ok++; } r.mastered = r.ok === 2; S.gram[`${lang}:${g.tag}`] = r; res[g.tag] = r; save(); }
      S.diag[lang] = Date.now(); save();
      const ng = gs.filter(g => !res[g.tag].mastered);
      ctx.render([h('div.card', {}, h('h2', {}, `${gs.length - ng.length}項目は解説をとばします`), ng.length ? h('p', {}, '優先して学ぶ項目：') : h('p', {}, '基礎文法はそろっています。会話練習に時間を使いましょう。'), h('ul', {}, ng.map(g => h('li', {}, g.name)))), h('p.note', {}, fmtMin(today().sec) + '学習しました。')]); await next(ctx, '計画に反映する');
    };
    TYPES.diag ||= { name: '文法診断', cat: 'grammar', min: 6 };
    runBlock({ type: 'diag', lang, min: 6 }).then(resolve);
  });
}
