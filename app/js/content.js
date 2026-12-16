import { S } from './store.js';
export const C = {}; const index = {};
export async function loadContent(fetcher = async l => (await fetch(`data/${l}.json`)).json()) {
  for (const l of ['en', 'zh']) {
    C[l] = await fetcher(l);
    C[l].tagName = Object.fromEntries(C[l].grammar.map(g => [g.tag, g.name]));
    for (const d of C[l].days) {
      d.phrases.forEach(p => { index[p.id] = { ...p, lang: l, day: d.day, scene: d.scene, tag: d.tag, kind: 'p' }; });
      d.words.forEach(w => { index[w.id] = { ...w, lang: l, day: d.day, scene: d.scene, tag: d.tag, kind: 'w' }; });
    }
  }
}
// カードIDは「教材ID:種類」。S=話す L=聞く W=単語
export const itemOf = cardId => { const id = cardId.replace(/:[SLW]$/, ''); return index[id] || S.custom.find(c => c.id === id); };
export const kindOf = cardId => cardId.slice(-1);
export const phrases = lang => C[lang].days.flatMap(d => d.phrases.map(p => index[p.id]));
export const words = lang => C[lang].days.flatMap(d => d.words.map(w => index[w.id]));
export const LANG = { en: '英語', zh: '中国語' };
