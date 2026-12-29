import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { jstDate, jstEnd, dayDiff, addDays, matchRate, numZh } from '../app/js/util.js';
import { grade, isDue, isKept, dueIds, Rating } from '../app/js/srs.js';
import { defaults, validate, merge } from '../app/js/store.js';
import * as store from '../app/js/store.js';
import { C, loadContent, itemOf, phrases } from '../app/js/content.js';
import { buildPlan, oralShare, unseen, TYPES, TEST_DAYS } from '../app/js/planner.js';
import { parseFeedback, addCustom, talkPrompt } from '../app/js/coach.js';
import { streak, summary, weakRanking } from '../app/js/stats.js';
import { toPinyin, spokenTones } from '../tools/pinyin.mjs';

await loadContent(async l => JSON.parse(fs.readFileSync(new URL(`../app/data/${l}.json`, import.meta.url))));
const T = s => Date.parse(s);

test('日付は日本時間の0時で切り替わる', () => {
  assert.equal(jstDate(T('2026-12-17T14:59:59Z')), '2026-12-17');
  assert.equal(jstDate(T('2026-12-17T15:00:00Z')), '2026-12-18');
  assert.equal(jstEnd(T('2026-12-17T03:00:00Z')), T('2026-12-17T15:00:00Z'));
  assert.equal(dayDiff('2026-12-31', '2027-01-01'), 1);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
test('FSRS：正答で間隔が延び、誤答で縮み、14日を超えない', () => {
  const c = {}; let t = T('2026-12-17T00:00:00Z'); const gaps = [];
  for (let i = 0; i < 8; i++) { grade(c, 'a', Rating.Good, 3000, t); gaps.push(c.a.f.due - t); t = c.a.f.due; }
  assert.ok(gaps.at(-1) > gaps[1]); assert.ok(gaps.every(g => g <= 14 * 864e5 + 1)); assert.ok(isKept(c.a));
  grade(c, 'a', Rating.Again, 3000, t); assert.equal(c.a.miss, 1); assert.ok(!isKept(c.a)); assert.ok(c.a.f.due - t < 864e5);
  assert.deepEqual(JSON.parse(JSON.stringify(c)), c); // 保存しても変わらない
});
test('復習段階のカードはその日のうちなら期限扱い、苦手が先に来る', () => {
  const c = {}, t = T('2026-12-17T00:00:00Z');
  for (const id of ['x', 'y']) { grade(c, id, Rating.Good, 0, t); grade(c, id, Rating.Good, 0, t + 1e6); }
  grade(c, 'y', Rating.Again, 0, t + 2e6);
  const due = c.x.f.due; assert.ok(isDue(c.x, jstEnd(due) - 1000)); assert.ok(!isDue(c.x, t + 2e6));
  assert.equal(dueIds(c, due + 864e5)[0], 'y');
});
test('30日×2言語の教材がそろい、IDが重複しない', () => {
  const ids = new Set();
  for (const l of ['en', 'zh']) {
    assert.equal(C[l].days.length, 30); assert.equal(phrases(l).length, 240); assert.equal(C[l].scenes.length, 19);
    for (const d of C[l].days) for (const p of [...d.phrases, ...d.words]) { assert.ok(!ids.has(p.id)); ids.add(p.id); assert.ok(p.t && p.ja); }
    for (const s of C[l].scenes) assert.ok(s.steps.every(x => x.length >= 2), `${l} ${s.id} は毎段2通り以上`);
  }
  assert.deepEqual(C.en.scenes.map(s => s.id), C.zh.scenes.map(s => s.id));
});
test('中国語は漢字とピンインの数が一致し、フレーズの重複がない', () => {
  const walk = o => { if (o && typeof o === 'object') { if (o.t && typeof o.p === 'string') { const n = [...o.t].filter(c => /\p{Script=Han}/u.test(c)).length; assert.equal(o.p.split(' ').filter(Boolean).length, n, o.t); if (o.s != null) assert.equal(o.s.length, n, o.t); } Object.values(o).forEach(walk); } };
  walk(C.zh);
  for (const l of ['en', 'zh']) { const ts = phrases(l).map(p => p.t); assert.deepEqual(ts.filter((t, i) => ts.indexOf(t) !== i), []); }
});
test('並べ替え問題の語をつなぐと元の文に戻る', () => {
  for (const p of phrases('zh')) assert.equal(p.tok.join(''), p.t.replace(/[^\p{Script=Han}A-Za-z0-9-]/gu, ''), p.t);
});
test('声調変化と軽声', () => {
  const s = t => spokenTones(t, toPinyin(t));
  assert.equal(s('你好'), '23'); assert.equal(s('不是'), '24'); assert.equal(s('不好'), '43'); assert.equal(s('一起'), '43'); assert.equal(s('一个'), '20'); assert.equal(s('一定'), '24');
  assert.equal(s('第一次'), '414'); assert.equal(s('星期一'), '111'); assert.equal(s('十一'), '21'); assert.equal(s('谢谢'), '40');
  assert.equal(toPinyin('听不懂').join(' '), 'tīng bu dǒng'); assert.equal(toPinyin('哪儿').join(' '), 'nǎ r'); for (const [t, p] of [['大城市', 'dà chéng shì'], ['厉害', 'lì hai'], ['我待五天', 'wǒ dāi wǔ tiān'], ['没有没有', 'méi yǒu méi yǒu'], ['不会不会', 'bù huì bù huì'], ['会不会', 'huì bu huì'], ['拜拜', 'bái bái'], ['谁', 'shéi']]) assert.equal(toPinyin(t).join(' '), p);
  assert.equal(s('让我想想'), '4220');
  assert.equal(toPinyin('银行').join(' '), 'yín háng');
});
test('一致率：短縮形・大小文字・句読点を吸収し、抜けた語を返す', () => {
  assert.equal(matchRate('i am from japan', "I'm from Japan.", 'en').rate, 1);
  assert.deepEqual(matchRate('I from Japan', "I'm from Japan.", 'en').missing, ['am']);
  assert.equal(matchRate('你好', '你好！', 'zh').rate, 1); assert.equal(matchRate('', 'Hello', 'en').rate, 0);
});
test('中国語の数字', () => {
  for (const [n, z] of [[0, '零'], [10, '十'], [12, '十二'], [20, '二十'], [105, '一百零五'], [110, '一百一十'], [200, '两百'], [222, '两百二十二'], [1005, '一千零五'], [2050, '两千零五十']]) assert.equal(numZh(n), z);
});
function fresh(minutes, share = 50) { const s = defaults(); s.start = '2026-12-01'; s.settings.minutes = minutes; s.settings.zhShare = share; return s; }
test('1〜4時間のどの設定でも計画が時間に収まり、聞く・話すが50%以上', () => {
  for (let m = 60; m <= 240; m += 15) for (const share of [0, 30, 50, 80, 100]) {
    const s = fresh(m, share), p = buildPlan(s, T('2026-12-01T01:00:00Z')), t = p.blocks.reduce((a, b) => a + b.min, 0);
    assert.ok(t >= m * .85 && t <= m * 1.15 + 6, `${m}分 配分${share} → ${t}分`); assert.ok(oralShare(p.blocks) >= .5); assert.ok(p.blocks.every(b => TYPES[b.type]));
  }
});
test('毎日続けると30日で全480フレーズが出題され、テストは節目に入る', () => {
  for (const m of [60, 120, 240]) {
    const s = fresh(m), tests = [];
    for (let d = 0; d < 30; d++) {
      const now = T('2026-12-01T01:00:00Z') + d * 864e5, p = buildPlan(s, now);
      for (const b of p.blocks) {
        if (b.type === 'fresh') unseen(s, b.lang).slice(0, b.n).forEach(x => { grade(s.cards, x.id + ':S', 3, 0, now); grade(s.cards, x.id + ':S', 3, 0, now + 7e5); });
        if (b.type === 'review') dueIds(s.cards, now, id => itemOf(id).lang === b.lang).slice(0, b.min * 4).forEach(id => grade(s.cards, id, 3, 0, now));
        if (b.type === 'test') { tests.push(b.day); const t = s.tests.find(x => x.day === b.day) || (s.tests.push({ day: b.day, r: {} }), s.tests.at(-1)); t.r[b.lang] = {}; }
        b.done = true;
      }
    }
    assert.equal(Object.keys(s.cards).length, 480, `${m}分`); assert.deepEqual([...new Set(tests)], TEST_DAYS);
  }
});
test('3日休んでも飛ばさず、時間があれば1日2課で追いつく', () => {
  const s = fresh(180); buildPlan(s, T('2026-12-01T01:00:00Z')); assert.equal(s.ptr.zh, 1);
  buildPlan(s, T('2026-12-05T01:00:00Z')); assert.equal(s.ptr.zh, 1, '未学習が残る間は進まない');
  unseen(s, 'zh').forEach(x => grade(s.cards, x.id + ':S', 3, 0, T('2026-12-05T02:00:00Z')));
  buildPlan(s, T('2026-12-06T01:00:00Z')); assert.equal(s.ptr.zh, 3);
});
test('途中で学習時間を変えても、終えた課題は残り二重に出ない', () => {
  const s = fresh(60), now = T('2026-12-01T01:00:00Z'), p = buildPlan(s, now); p.blocks.filter(b => b.type === 'words').forEach(b => { b.done = true; });
  s.settings.minutes = 180; const q = buildPlan(s, now + 1000); assert.equal(q.blocks.filter(b => b.type === 'words').length, 2); assert.equal(new Set(q.blocks.map(b => b.id)).size, q.blocks.length); assert.equal(s.ptr.zh, 1);
});
test('片方の言語だけテストを終えても、もう片方は残る', () => {
  const s = fresh(120), now = T('2026-12-07T01:00:00Z'); for (const l of ['en', 'zh']) phrases(l).slice(0, 8).forEach(x => grade(s.cards, x.id + ':S', 3, 0, now));
  s.tests.push({ day: 7, r: { zh: {} } }); assert.deepEqual(buildPlan(s, now).blocks.filter(b => b.type === 'test').map(b => b.lang), ['en']);
});
test('習得済みの文法は出さず、苦手な文法に置き換える', () => {
  const s = fresh(120), tag = C.en.days[0].tag; s.gram['en:' + tag] = { n: 2, ok: 2, mastered: true }; s.gram['en:perfect'] = { n: 2, ok: 0, mastered: false };
  assert.equal(buildPlan(s, T('2026-12-01T01:00:00Z')).blocks.find(b => b.type === 'grammar' && b.lang === 'en').tag, 'perfect');
});
test('バックアップ：往復で一致し、壊れたものや別物は拒否する', () => {
  const s = fresh(120); grade(s.cards, 'zh-1-1:S', 3); const raw = JSON.parse(JSON.stringify({ app: 'talk30', state: s }));
  assert.deepEqual(validate(raw), merge(s));
  for (const bad of [null, {}, { app: 'x', state: s }, { app: 'talk30', state: { ...s, cards: [] } }, { app: 'talk30', state: { ...s, v: 99 } }, { app: 'talk30', state: { ...s, cards: { a: {} } } }, { app: 'talk30', state: { ...s, custom: [{}] } }]) assert.throws(() => validate(bad));
});
test('ChatGPTの振り返りの取り込み：前後の文章を無視し、不正な値を除く', () => {
  const s = fresh(120), txt = '良かった点…\n```json\n{"items":[{"say":"I went there.","ja":"そこへ行った","note":"過去形"},{"say":5,"ja":"x"},{"say":"","ja":"y"}]}\n```\nまた話しましょう';
  const it = parseFeedback(txt, 'en'); assert.equal(it.length, 1);
  const a = addCustom(s, it[0], 'ai'), b = addCustom(s, it[0], 'ai'); assert.ok(a.isNew); assert.ok(!b.isNew); assert.equal(a.id, b.id); assert.equal(s.custom.length, 1);
  assert.equal(addCustom(s, { lang: 'en', t: 'Cheers!', ja: '' }, 'ai').id, 'en-15-5');
  assert.throws(() => parseFeedback('こんにちは', 'en')); assert.throws(() => parseFeedback(txt, 'zh'));
});
test('会話プロンプトに場面・習った表現・苦手が入る', () => {
  const s = fresh(120); grade(s.cards, 'zh-1-1:S', 1); const p = talkPrompt(s, 'zh', 'bar', 1); assert.match(p, /バー/); assert.match(p, /你好！/); assert.match(p, /苦手な表現/);
});
test('連続日数と成績', () => {
  const d = { '2026-12-15': { sec: 100 }, '2026-12-16': { sec: 100 } }; assert.equal(streak(d, '2026-12-17'), 2); assert.equal(streak(d, '2026-12-18'), 0);
  const s = fresh(120); assert.equal(summary(s).speak, null); for (let i = 0; i < 3; i++) grade(s.cards, 'en-1-1:S', 1); assert.equal(weakRanking(s).phrase[0].bad, 1);
});
test('配信ファイルがすべてオフライン用の一覧に入っている', () => {
  const sw = fs.readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8'), list = JSON.parse(sw.match(/FILES = (\[.*?\]);/)[1]);
  for (const f of ['./', 'index.html', 'js/app.js', 'js/session.js', 'data/zh.json', 'data/en.json', 'vendor/fsrs.js', 'manifest.webmanifest']) assert.ok(list.includes(f), f);
  for (const f of list) assert.ok(f === './' || fs.existsSync(new URL('../app/' + f, import.meta.url)), f);
});
void store;

test('読み上げ：鳴らない声を避け、声が見つからなくても標準の声で読む', async () => {
  const spoken = [], events = [];
  const V = (name, lang, mute) => ({ name, lang, voiceURI: name, mute });
  let list = [V('Tingting (Premium)', 'zh-CN', true), V('Tingting', 'zh-CN'), V('Samantha', 'en-US')];
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  globalThis.speechSynthesis = { speaking: false, pending: false, getVoices: () => list, cancel() {},
    speak(u) { spoken.push(u.voice?.name || 'default:' + u.lang); if (u.voice?.mute || globalThis.__mute) return; setTimeout(() => { u.onstart?.(); setTimeout(() => u.onend?.(), 5); }, 5); } };
  globalThis.dispatchEvent = e => events.push(e.type); globalThis.CustomEvent = class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
  const A = await import('../app/js/audio.js?tts');
  // 1回目：高品質版は鳴らない → 声の指定を外して言い直す
  assert.equal(await A.speak('你好', 'zh'), true);
  assert.deepEqual(spoken, ['Tingting (Premium)', 'default:zh-CN']);
  // 2回目からは鳴らない声を使わない
  spoken.length = 0; assert.equal(await A.speak('你好', 'zh'), true);
  assert.deepEqual(spoken, ['Tingting']);
  // 中国本土の声が一覧にない：読み上げを止めず、標準の声で読む
  list = [V('Sinji', 'zh-HK'), V('Samantha', 'en-US')]; spoken.length = 0;
  assert.equal(await A.speak('你好', 'zh'), true);
  assert.deepEqual(spoken, ['default:zh-CN']); assert.ok(events.includes('novoice'));
  // まったく鳴らない：知らせる
  globalThis.__mute = true; assert.equal(await A.speak('你好', 'zh'), false); assert.ok(events.includes('ttsfail'));
  delete globalThis.__mute;
});

test('読み上げ：始まらずにすぐ終わったら、鳴っていないものとして扱う', async () => {
  const events = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  globalThis.speechSynthesis = { speaking: false, pending: false, getVoices: () => [], cancel() {}, speak(u) { setTimeout(() => u.onend?.(), 2); } };
  globalThis.dispatchEvent = e => events.push(e.type); globalThis.CustomEvent = class { constructor(t) { this.type = t; } };
  const A = await import('../app/js/audio.js?silent');
  assert.equal(await A.speak('你好', 'zh'), false);
  assert.ok(events.includes('ttsfail'));
});
