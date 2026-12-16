import { C, LANG, itemOf, kindOf } from './content.js';
import { learned } from './planner.js';
import { weakness } from './srs.js';
import { isHan } from './util.js';

const LEVEL = {
  en: ['Use very short, simple sentences and speak slowly.', 'Use everyday English at a slightly slow pace.', 'Speak at natural speed with common slang and contractions.'],
  zh: ['Use only HSK1-level words, one short sentence at a time, and speak slowly.', 'Use simple everyday Mandarin and speak a little slowly.', 'Speak natural everyday Mandarin at normal speed.']
};
export function weakItems(S, lang, n = 8) {
  return Object.entries(S.cards).filter(([id, c]) => c.miss && kindOf(id) === 'S' && itemOf(id)?.lang === lang).sort((a, b) => weakness(b[1]) - weakness(a[1])).slice(0, n).map(([id]) => itemOf(id));
}
// ChatGPTの音声モードに渡す会話用プロンプト（APIは使わない）
export function talkPrompt(S, lang, sceneId, level) {
  const sc = C[lang].scenes.find(s => s.id === sceneId), name = lang === 'en' ? 'English' : 'Mandarin Chinese (Putonghua, simplified characters)';
  const known = learned(S, lang).slice(-12).map(p => p.t), weak = weakItems(S, lang).map(p => p.t);
  return `あなたは私の${LANG[lang]}の会話相手です。これから音声で会話練習をします。

【私について】
日本語ネイティブ。${lang === 'en' ? '接客で最低限の英語は使えるが、文法の基礎が弱い。' : '中国語は学び始めたばかりの初心者。'}目標は、海外旅行先で現地の人と日常会話をして友達を作ること。

【場面】${sc.name}（${sc.sit}）
あなたはその場にいる現地の人を演じてください。毎回、性格・状況・話の展開を変えてください。

【話し方】
- Speak ${name}. ${LEVEL[lang][level - 1]}
- 1回の発言は1〜2文。質問は一度に1つだけ。
- 私が話し終わるまで待つ。沈黙しても急かさない。
- 私が「ヒント」と言ったら、言いたいことの候補を日本語で1つと、その${LANG[lang]}を教える。
- 私が「もう一回」と言ったら、同じ内容をゆっくり言い直す。
- 意味が通じる間違いは会話を止めずに、あなたの返答の中で正しい言い方を自然に使って示す。通じない間違いだけ短く直して言い直させる。
${known.length ? `\n【最近習った表現】会話の中で私が使えるように水を向けてください。\n${known.map(t => '- ' + t).join('\n')}\n` : ''}${weak.length ? `\n【苦手な表現】特に使う機会を作ってください。\n${weak.map(t => '- ' + t).join('\n')}\n` : ''}
10分ほど続けて、私が「おしまい」と言ったら会話を終えてください。
では、あなたから最初の一言をどうぞ。`;
}
export const reviewPrompt = lang => `今の会話を振り返ってください。まず日本語で、良かった点を1つ、直すと伝わりやすくなる点を2つ、短く教えてください。発音や声調は、はっきり判断できたものだけに触れ、推測で評価しないでください。

そのあと、私が復習すべき表現を最大8個、次の形式のコードブロック1つで出力してください。コードブロックの中はJSONだけにしてください。

\`\`\`json
{"items":[{"say":"${lang === 'en' ? '自然な英語の文' : '自然な中国語の文（簡体字）'}","ja":"日本語訳",${lang === 'zh' ? '"pinyin":"声調記号付きピンイン（1漢字ごとに空白で区切る）",' : ''}"mine":"私が言った元の文（あれば）","note":"直した理由を日本語で短く"}]}
\`\`\``;

// 貼り付けられた振り返りを復習カードに変換。外部の文章なので型と長さを必ず確認する。
export function parseFeedback(text, lang) {
  const clean = text.replace(/[“”]/g, '"'), a = clean.indexOf('{'), b = clean.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('{"items": …} の部分が見つかりません。コードブロックごとコピーしてください');
  let raw; for (const src of [text, clean]) { try { raw = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1)); break; } catch { /* 次を試す */ } }
  if (!raw) throw new Error('JSONとして読めませんでした。もう一度出力してもらってください');
  if (!Array.isArray(raw.items)) throw new Error('items がありません');
  const str = (v, n = 200) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const items = raw.items.slice(0, 20).map(x => ({ lang, t: str(x?.say), ja: str(x?.ja), p: str(x?.pinyin), mine: str(x?.mine), note: str(x?.note, 300) })).filter(x => x.t && x.ja)
    .filter(x => lang === 'zh' ? [...x.t].some(isHan) : /[a-z]/i.test(x.t));
  if (!items.length) throw new Error(`${LANG[lang]}の表現が見つかりませんでした。言語の選択を確認してください`);
  return items;
}
export function addCustom(S, item, src) {
  const same = S.custom.find(c => c.lang === item.lang && c.t === item.t) || Object.values(C[item.lang].days).flatMap(d => d.phrases).find(p => p.t === item.t);
  if (same) return { id: same.id, isNew: false };
  const c = { id: 'c' + Date.now().toString(36) + S.custom.length, kind: 'p', src, scene: item.scene, lang: item.lang, t: item.t, ja: item.ja, p: item.p || '', s: item.s || '', note: item.note || '', mine: item.mine || '' };
  S.custom.push(c);
  return { id: c.id, isNew: true };
}
