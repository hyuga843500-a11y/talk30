import { h } from './util.js';
import { S, save } from './store.js';
import { C, LANG } from './content.js';
import { grade, Rating } from './srs.js';
import { talkPrompt, reviewPrompt, parseFeedback, addCustom } from './coach.js';
import { copyText } from './widgets.js';

// ChatGPTの音声モードで話し、振り返りをアプリへ戻す一連の画面（APIもキーも使わない）
export function aiPanel(lang, sceneId) {
  let scene = sceneId, level = S.settings.level[lang];
  const pre = h('pre.prompt'), refresh = () => { pre.textContent = talkPrompt(S, lang, scene, level); };
  const sel = h('select.field', { 'aria-label': '場面', onchange: e => { scene = e.target.value; refresh(); } }, C[lang].scenes.map(s => h('option', { value: s.id, selected: s.id === scene }, s.name)));
  const lv = h('select.field', { 'aria-label': '難しさ', onchange: e => { level = +e.target.value; S.settings.level[lang] = level; save(); refresh(); } }, ['やさしく、ゆっくり', '日常会話を少しゆっくり', '自然な速さ'].map((t, i) => h('option', { value: String(i + 1), selected: i + 1 === level }, t)));
  const box = h('textarea.field', { rows: '5', placeholder: 'ChatGPTの回答をここに貼り付け', 'aria-label': 'ChatGPTの回答' }), out = h('div', { 'aria-live': 'polite' });
  const take = () => {
    try {
      const items = parseFeedback(box.value, lang); let n = 0;
      for (const it of items) { const { id, isNew } = addCustom(S, { ...it, scene }, 'ai'); grade(S.cards, id + ':S', Rating.Again); if (isNew) n++; }
      save(); box.value = '';
      out.replaceChildren(h('p', {}, `${items.length}件を復習に入れました（新規${n}件）。`), h('ul', {}, items.map(i => h('li', {}, `${i.t} — ${i.ja}`))));
    } catch (e) { out.replaceChildren(h('p.err', {}, e.message)); }
  };
  refresh();
  return [h('div.card', {}, h('p.eyebrow', {}, `${LANG[lang]}をAIと声で話す`), h('div.two', {}, sel, lv),
    h('ol.steps', {}, h('li', {}, h('b', {}, '会話用の指示をコピー'), h('button.btn.primary', { onclick: e => copyText(talkPrompt(S, lang, scene, level), e.currentTarget) }, '会話の指示をコピー')),
      h('li', {}, h('b', {}, 'ChatGPTに貼り付けて送信し、音声モードで話す'), h('a.btn', { href: 'https://chatgpt.com/', target: '_blank', rel: 'noopener noreferrer' }, 'ChatGPTを開く')),
      h('li', {}, h('b', {}, '話し終えたら、同じチャットに振り返りの指示を送る'), h('button.btn', { onclick: e => copyText(reviewPrompt(lang), e.currentTarget) }, '振り返りの指示をコピー')),
      h('li', {}, h('b', {}, '回答を貼り付けて復習に登録'), box, h('button.btn', { onclick: take }, '復習に取り込む'), out)),
    h('details.more', {}, h('summary', {}, '送る内容を確認する'), pre),
    h('p.note', {}, '無料版のChatGPTでも音声は使えますが、利用量に上限があります。会話は設定により学習に使われることがあるので、本名・連絡先・旅券番号などは話さないでください。'))];
}
