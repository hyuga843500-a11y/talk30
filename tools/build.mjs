import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { toPinyin, spokenTones } from './pinyin.mjs';
import { segment } from './segment.mjs';
import * as drills from '../content/drills.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, 'content', f), 'utf8').split(/\r?\n/).filter(l => l.trim() && !/^# /.test(l));
const need = (c, m) => { if (!c) throw new Error(m); };
function zhText(t) { const p = toPinyin(t); return { t, p: p.join(' '), s: spokenTones(t, p) }; }
const text = (lang, t) => lang === 'zh' ? zhText(t) : { t };

function days(lang) {
  const out = []; let d;
  for (const l of [...read(`${lang}-a.txt`), ...read(`${lang}-b.txt`)]) {
    if (l[0] === '@') { const [n, title, scene, tag] = l.slice(1).split('|'); d = { day: +n, title, scene, tag, phrases: [], words: [] }; out.push(d); continue; }
    const k = l[0], f = l.slice(2).split('|');
    if (k === 'G') d.grammar = f.join('|');
    else if (k === 'R') { need(f.length === 3, l); d.register = f; }
    else if (k === 'X') { need(f.length === 3, l); d.pitfall = f; }
    else if (k === 'P') {
      need(f.length === 7 && f.every(x => x.trim()), `項目数: ${l}`);
      const [t, ja, sound, note, alt, reply, replyJa] = f;
      d.phrases.push({ id: `${lang}-${d.day}-${d.phrases.length + 1}`, ...text(lang, t), ja, sound, note, alt: text(lang, alt), reply: text(lang, reply), replyJa, ...(lang === 'zh' ? { tok: segment(t) } : {}) });
    } else if (k === 'W') d.words = f[0].split(';').map((w, i) => { const [a, ja] = w.split('='); need(ja, l); return { id: `${lang}-w${d.day}-${i + 1}`, ...text(lang, a), ja }; });
    else if (k === 'S') { need(f.length === 6, l); d.story = { ...text(lang, f[0]), ja: f[1], q: f[2], a: f[3], x: [f[4], f[5]] }; }
    else throw new Error('不明な行: ' + l);
  }
  need(out.length === 30, `${lang} 日数 ${out.length}`);
  out.forEach((x, i) => need(x.day === i + 1 && x.phrases.length === 8 && x.words.length === 6 && x.grammar && x.register && x.pitfall && x.story, `${lang} ${x.day}日目が不完全`));
  return out;
}
function scenes(lang) {
  const out = []; let s;
  for (const l of read(`${lang}-scenes.txt`)) {
    if (l[0] === '#') { const [id, name, sit] = l.slice(1).split('|'); s = { id, name, sit, steps: [] }; out.push(s); continue; }
    const f = l.split('|'); need(f.length === 7, `場面の項目数: ${l}`);
    const [n, say, ja, intent, model, react, reactJa] = f;
    (s.steps[n - 1] ||= []).push({ say: text(lang, say), ja, intent, model: text(lang, model), react: text(lang, react), reactJa });
  }
  out.forEach(x => need(x.steps.length === 5 && x.steps.every(y => y.length >= 1), `${lang} ${x.id}`));
  return out;
}
function grammar() {
  const r = { en: [], zh: [] }; let g;
  for (const l of read('grammar.txt')) {
    if (l[0] === '=') { const [lang, tag, name] = l.slice(1).split('|'); g = { tag, name, qs: [] }; r[lang].push(g); continue; }
    const f = l.split('|'); need(f.length === 5, `文法: ${l}`); g.qs.push({ q: f[0], a: f[1], x: [f[2], f[3]], why: f[4] });
  }
  return r;
}
const g = grammar();
const pair = x => ({ t: x, p: toPinyin(x).join(' ') });
const data = {
  en: { lang: 'en', days: days('en'), scenes: scenes('en'), grammar: g.en, drills: { sounds: drills.enSounds, linking: drills.linking } },
  zh: { lang: 'zh', days: days('zh'), scenes: scenes('zh'), grammar: g.zh, drills: { tones: drills.tonePairs.map(r => r.map(c => c && pair(c))), toneWords: drills.toneWords.map(([t, ja]) => ({ ...zhText(t), ja })), sounds: drills.zhSounds } }
};
for (const l of ['en', 'zh']) {
  const tags = new Set(data[l].grammar.map(x => x.tag)), sc = new Set(data[l].scenes.map(x => x.id));
  data[l].days.forEach(d => { need(tags.has(d.tag), `${l} ${d.day} 文法タグ ${d.tag}`); need(sc.has(d.scene), `${l} ${d.day} 場面 ${d.scene}`); });
  fs.writeFileSync(path.join(root, 'app/data', `${l}.json`), JSON.stringify(data[l]));
}
// サービスワーカーの事前キャッシュ一覧とバージョンを実ファイルから生成
const tpl = path.join(root, 'tools/sw.template.js');
if (fs.existsSync(tpl)) {
  const app = path.join(root, 'app'), files = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.relative(app, path.join(d, e.name)).replaceAll('\\', '/')));
  walk(app);
  const list = files.filter(f => f !== 'sw.js' && !f.startsWith('.')).sort(), h = crypto.createHash('sha256');
  list.forEach(f => h.update(f).update(fs.readFileSync(path.join(app, f))));
  fs.writeFileSync(path.join(app, 'sw.js'), fs.readFileSync(tpl, 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...list])));
}
console.log('build ok', Object.entries(data).map(([l, d]) => `${l}: ${d.days.length}日 ${d.days.reduce((a, x) => a + x.phrases.length, 0)}フレーズ ${d.scenes.length}場面 文法${d.grammar.length}`).join(' / '));
