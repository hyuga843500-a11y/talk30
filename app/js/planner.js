import { C, phrases, itemOf, kindOf } from './content.js';
import { dueIds, weakness } from './srs.js';
import { jstDate, dayDiff, sum } from './util.js';

// 分類: speak/listen/talk が「発話・リスニング・実践会話」
export const TYPES = {
  test:     { name: '実力テスト', cat: 'listen', min: 8 },
  review:   { name: '復習', cat: 'speak', min: 5 },
  fresh:    { name: '新しいフレーズ', cat: 'speak', min: 10 },
  words:    { name: '頻出単語', cat: 'listen', min: 2 },
  sound:    { name: '音の聞き分け', cat: 'listen', min: 4 },
  grammar:  { name: '文法', cat: 'grammar', min: 4 },
  story:    { name: 'まとまった話を聞く', cat: 'listen', min: 3 },
  roleplay: { name: 'ロールプレイ', cat: 'talk', min: 6 },
  speed:    { name: '瞬間作文', cat: 'speak', min: 5 },
  shadow:   { name: 'シャドーイング', cat: 'speak', min: 5 },
  dictation:{ name: 'ディクテーション', cat: 'listen', min: 5 },
  numbers:  { name: '数字・金額の聞き取り', cat: 'listen', min: 3 },
  weak:     { name: '苦手の集中練習', cat: 'speak', min: 5 },
  ai:       { name: 'ChatGPT音声会話', cat: 'talk', min: 15 },
  auto:     { name: '聞き流し', cat: 'listen', min: 10 }
};
const ORAL = new Set(['speak', 'listen', 'talk']);
export const oralShare = blocks => { const t = sum(blocks.map(b => b.min)); return t ? sum(blocks.filter(b => ORAL.has(TYPES[b.type].cat)).map(b => b.min)) / t : 1; };
export const TEST_DAYS = [7, 14, 21, 28, 30];

export const unseen = (S, lang) => phrases(lang).filter(p => p.day <= S.ptr[lang] && !S.cards[p.id + ':S']);
export const learned = (S, lang) => phrases(lang).filter(p => S.cards[p.id + ':S']);
export function weakTag(S, lang) {
  return C[lang].grammar.filter(g => { const r = S.gram[`${lang}:${g.tag}`]; return r && !r.mastered && r.n; })
    .sort((a, b) => ratio(S.gram[`${lang}:${a.tag}`]) - ratio(S.gram[`${lang}:${b.tag}`]))[0]?.tag;
}
const ratio = r => r.ok / r.n;

// 日ごとに1回だけレッスンを進める。前のフレーズが残っていれば進めず、遅れていて時間が十分なら1日に2つ進める。
export function advance(S, date, budgets) {
  if (S.advanced === date) return;
  const day = Math.min(30, Math.max(1, dayDiff(S.start, date) + 1));
  for (const l of ['en', 'zh']) {
    if (unseen(S, l).length > 4) continue;
    const step = day - S.ptr[l] > 1 && budgets[l] >= 60 ? 2 : 1;
    S.ptr[l] = Math.min(day, S.ptr[l] + step, 30);
  }
  S.advanced = date;
}
function langBlocks(S, lang, budget, now) {
  const L = C[lang].days[Math.max(1, S.ptr[lang]) - 1], core = [], extra = [];
  const add = (a, type, p = {}) => a.push({ type, lang, min: TYPES[type].min, ...p });
  const due = dueIds(S.cards, now, id => itemOf(id)?.lang === lang).length;
  if (due) add(core, 'review', { min: Math.max(2, Math.min(Math.round(budget * .3), Math.ceil(due * .25))) });
  const left = unseen(S, lang).length, n = Math.min(left, budget < 20 ? 6 : budget < 60 ? 12 : 16);
  if (n) add(core, 'fresh', { min: Math.ceil(n * 1.3), n });
  const close = n ? { type: 'review', lang, min: 3, last: true } : null; // 今日覚えた分を最後にもう一度思い出す
  if (close) budget -= close.min;
  if (n) add(core, 'words', { day: L.day });
  add(core, 'roleplay', { scene: L.scene });
  if (lang === 'zh' || budget >= 40) add(core, 'sound');
  const known = S.gram[`${lang}:${L.tag}`]?.mastered, tag = known ? weakTag(S, lang) : L.tag;
  if (tag) add(core, 'grammar', { tag, day: tag === L.tag ? L.day : 0 });
  add(core, 'story', { day: L.day });

  // 予算に収まる分だけ核を採用（復習と新出は必ず残す）
  const out = []; let used = 0;
  for (const b of core) if (out.length < 2 || used + b.min <= budget + 1) { out.push(b); used += b.min; }
  const scenes = C[lang].scenes.map(s => s.id).filter(id => id !== L.scene).sort((a, b) => sceneScore(S, lang, b) - sceneScore(S, lang, a));
  const order = ['speed', 'dictation', 'roleplay', 'shadow', 'ai', 'numbers', 'weak', 'auto'];
  if (lang === 'en') order.splice(5, 1, 'sound', 'numbers');
  let i = 0, idle = 0, sc = 0;
  while (used < budget - 1 && idle < order.length) {
    const type = order[i % order.length], round = Math.floor(i / order.length); i++;
    const rest = budget - used, b = { type, lang, min: TYPES[type].min };
    if (type === 'ai' && round) { idle++; continue; }
    if (type === 'weak' && !Object.entries(S.cards).some(([id, c]) => weakness(c) > .2 && itemOf(id)?.lang === lang)) { idle++; continue; }
    if (type === 'roleplay') b.scene = scenes[sc++ % scenes.length];
    if (b.min > rest + 1) { if (['speed', 'shadow', 'auto', 'dictation'].includes(type) && rest >= 2) b.min = Math.round(rest); else { idle++; continue; } }
    idle = 0; extra.push(b); used += b.min;
  }
  if (close) extra.push(close);
  return { core: out, extra };
}
export const sceneScore = (S, lang, id) => { const r = S.scenes[`${lang}:${id}`]; return r ? r.miss / Math.max(1, r.n) - r.runs * .1 : .5; };

export function buildPlan(S, now = Date.now()) {
  const date = jstDate(now), m = S.settings.minutes, budgets = { zh: m * S.settings.zhShare / 100 };
  budgets.en = m - budgets.zh;
  advance(S, date, budgets);
  const done = S.plan?.date === date ? S.plan.blocks.filter(b => b.done) : [];
  const day = dayDiff(S.start, date) + 1, blocks = [...done];
  const testDay = TEST_DAYS.filter(d => d <= day).pop();
  const testOn = l => testDay && !S.tests.find(t => t.day === testDay)?.r[l];
  const part = {};
  for (const l of ['zh', 'en']) {
    if (!budgets[l]) { part[l] = { core: [], extra: [] }; continue; }
    const pre = testOn(l) && learned(S, l).length >= 8 ? [{ type: 'test', lang: l, min: TYPES.test.min, day: testDay }] : [];
    const spent = sum(done.filter(b => b.lang === l).map(b => b.min)) + sum(pre.map(b => b.min));
    const r = langBlocks(S, l, Math.max(0, budgets[l] - spent), now);
    // 今日すでに終えた核の課題は繰り返さない
    r.core = r.core.filter(b => b.type === 'review' || b.type === 'fresh' || !done.some(d => d.lang === l && d.type === b.type));
    part[l] = { core: [...pre, ...r.core], extra: r.extra };
    if (budgets[l] - spent <= 1) part[l] = { core: pre, extra: [] };
  }
  blocks.push(...part.zh.core, ...part.en.core, ...part.zh.extra, ...part.en.extra);
  blocks.forEach((b, i) => { b.id = i; });
  return (S.plan = { date, minutes: m, zhShare: S.settings.zhShare, blocks });
}
