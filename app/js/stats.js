import { C, itemOf, kindOf, LANG } from './content.js';
import { dueIds, isKept, weakness } from './srs.js';
import { jstDate, addDays, sum } from './util.js';
export function streak(days, today = jstDate()) {
  let n = 0, d = days[today]?.sec >= 60 ? today : addDays(today, -1);
  while (days[d]?.sec >= 60) { n++; d = addDays(d, -1); }
  return n;
}
const rate = ([ok, n]) => n ? ok / n : null;
export function summary(S, now = Date.now()) {
  const ds = Object.values(S.days), tot = k => ds.reduce((a, d) => [a[0] + d[k][0], a[1] + d[k][1]], [0, 0]);
  const kept = k => Object.entries(S.cards).filter(([id, c]) => kindOf(id) === k && isKept(c)).length;
  return { total: sum(ds.map(d => d.sec)), streak: streak(S.days, jstDate(now)), words: kept('W'), phrases: kept('S'), seenW: Object.keys(S.cards).filter(i => kindOf(i) === 'W').length, seenP: Object.keys(S.cards).filter(i => kindOf(i) === 'S').length,
    speak: rate(tot('spk')), speakN: tot('spk')[1], listen: rate(tot('lis')), listenN: tot('lis')[1], grammar: rate(tot('gra')), grammarN: tot('gra')[1], due: dueIds(S.cards, now, id => !!itemOf(id)).length };
}
// 苦手：3回以上試したものだけを、間違えた割合の順に並べる
export function weakRanking(S) {
  const out = { phrase: [], word: [], grammar: [], scene: [] };
  for (const [id, c] of Object.entries(S.cards)) {
    const it = itemOf(id); if (!it || c.n < 3 || c.ok === c.n) continue;
    out[kindOf(id) === 'W' ? 'word' : 'phrase'].push({ id, lang: it.lang, name: it.t, sub: `${it.ja}（${kindOf(id) === 'S' ? '話す' : '聞く'}）`, bad: 1 - c.ok / c.n, n: c.n, w: weakness(c) });
  }
  for (const [k, r] of Object.entries(S.gram)) { const [lang, tag] = k.split(':'); if (r.n >= 3 && r.ok < r.n) out.grammar.push({ id: tag, lang, name: C[lang].tagName[tag], sub: LANG[lang], bad: 1 - r.ok / r.n, n: r.n }); }
  for (const [k, r] of Object.entries(S.scenes)) { const [lang, id] = k.split(':'); if (r.n >= 3 && r.miss) out.scene.push({ id, lang, name: C[lang].scenes.find(s => s.id === id)?.name, sub: LANG[lang], bad: r.miss / r.n, n: r.n }); }
  for (const k in out) out[k].sort((a, b) => b.bad - a.bad || b.n - a.n).splice(5);
  return out;
}
