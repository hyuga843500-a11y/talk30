import { fsrs, generatorParameters, createEmptyCard, Rating, State } from '../vendor/fsrs.js';
import { jstEnd, DAY } from './util.js';
// 30日で仕上げる計画なので、間隔の上限を14日にして全教材が期間内に再登場するようにする
const engine = fsrs(generatorParameters({ request_retention: 0.9, maximum_interval: 14, enable_fuzz: false }));
export { Rating, State };
const revive = f => ({ ...f, due: new Date(f.due), last_review: f.last_review ? new Date(f.last_review) : undefined });
const pack = f => ({ ...f, due: +f.due, last_review: f.last_review ? +f.last_review : 0 });

// cards[id] = { f: FSRSの状態, n: 回答数, ok: 正答数, miss: 間違えた回数, ms: 回答時間の移動平均, last }
export function grade(cards, id, rating, ms = 0, now = Date.now()) {
  const c = cards[id] || { f: pack(createEmptyCard(new Date(now))), n: 0, ok: 0, miss: 0, ms: 0 };
  const { card } = engine.next(revive(c.f), new Date(now), rating);
  const good = rating >= Rating.Good;
  return (cards[id] = { f: pack(card), n: c.n + 1, ok: c.ok + (good ? 1 : 0), miss: c.miss + (rating === Rating.Again ? 1 : 0), ms: Math.round(c.ms && ms ? c.ms * .7 + ms * .3 : ms || c.ms), last: now });
}
// 学習ステップ中は時刻で、復習段階のカードは日本時間の「その日のうち」で期限とみなす
export const isDue = (c, now = Date.now()) => c.f.state === State.Review ? c.f.due < jstEnd(now) : c.f.due <= now;
// 「定着」＝2回以上正答し、推定で7日後も9割思い出せる状態。検定レベル等とは無関係の内部指標。
export const isKept = c => !!c && c.f.state === State.Review && c.f.stability >= 7 && c.ok >= 2;
export function dueIds(cards, now = Date.now(), filter = () => true) {
  return Object.keys(cards).filter(id => filter(id) && isDue(cards[id], now))
    .sort((a, b) => weakness(cards[b]) - weakness(cards[a]) || cards[a].f.due - cards[b].f.due);
}
export const weakness = c => (c.miss + (c.n - c.ok) * .5) / (c.n + 1);
export { DAY };
