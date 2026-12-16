import { pinyin, customPinyin } from 'pinyin-pro';
// 辞書で誤りやすい軽声・多音字を明示する
customPinyin({
  '不客气':'bú kè qi','没关系':'méi guān xi','关系':'guān xi','意思':'yì si','怎么':'zěn me','什么':'shén me','多少':'duō shao','行李':'xíng li','师傅':'shī fu','护照':'hù zhào',
  '便宜':'pián yi','看看':'kàn kan','试试':'shì shi','尝尝':'cháng chang','帮帮':'bāng bang','听听':'tīng ting','问问':'wèn wen','谢谢':'xiè xie','喜欢':'xǐ huan','朋友':'péng you','认识':'rèn shi','觉得':'jué de',
  '漂亮':'piào liang','舒服':'shū fu','明白':'míng bai','称呼':'chēng hu','名字':'míng zi','告诉':'gào su','时候':'shí hou','热闹':'rè nao','知道':'zhī dao','豆腐':'dòu fu','饺子':'jiǎo zi','筷子':'kuài zi','勺子':'sháo zi','盒子':'hé zi','肚子':'dù zi','猴子':'hóu zi',
  '我们':'wǒ men','你们':'nǐ men','他们':'tā men','先生':'xiān sheng','衣服':'yī fu','了解':'liǎo jiě','去不了了':'qù bu liǎo le','不了了':'bu liǎo le','找不到':'zhǎo bu dào','听不懂':'tīng bu dǒng','听不见':'tīng bu jiàn','听不清':'tīng bu qīng','看不出来':'kàn bu chū lái','想不起来':'xiǎng bu qǐ lái','吃不完':'chī bu wán','舍不得':'shě bu de','差不多':'chà bu duō','远不远':'yuǎn bu yuǎn','累不累':'lèi bu lèi','堵不堵':'dǔ bu dǔ','忙不忙':'máng bu máng','快不快':'kuài bu kuài','会不会':'huì bu huì','要不要':'yào bu yào','有没有':'yǒu mei yǒu','是不是':'shì bu shì','不会不会':'bú huì bú huì',
  '不好意思':'bù hǎo yì si','有空':'yǒu kòng','空调':'kōng tiáo','银行':'yín háng','觉得怎么样':'jué de zěn me yàng','好玩儿':'hǎo wánr','教你':'jiāo nǐ','长大':'zhǎng dà','地方':'dì fang','客人':'kè rén','哥哥':'gē ge','开朗':'kāi lǎng','跟你聊天':'gēn nǐ liáo tiān','漂亮的':'piào liang de',
  '去过':'qù guo','来过':'lái guo','吃过':'chī guo','见过':'jiàn guo','吃得':'chī de','说得':'shuō de','跳得':'tiào de','玩得':'wán de','开得':'kāi de','住得':'zhù de','长得':'zhǎng de','哥们儿':'gē menr','对象':'duì xiàng','东西':'dōng xi','晚上':'wǎn shang','早上':'zǎo shang','妈妈':'mā ma','消息':'xiāo xi','彩票':'cǎi piào','介意':'jiè yì','小李':'xiǎo lǐ','乐':'lè','没有没有':'méi yǒu méi yǒu','一会儿':'yí huìr','还要':'hái yào','还想':'hái xiǎng','还有':'hái yǒu','便宜点儿':'pián yi diǎnr'
});
const HAN = /\p{Script=Han}/u;
export const isHan = c => HAN.test(c);
const MARKS = { ā:1,ē:1,ī:1,ō:1,ū:1,ǖ:1, á:2,é:2,í:2,ó:2,ú:2,ǘ:2, ǹ:4, ǎ:3,ě:3,ǐ:3,ǒ:3,ǔ:3,ǚ:3, à:4,è:4,ì:4,ò:4,ù:4,ǜ:4 };
export const toneOf = syl => { for (const c of syl.normalize('NFC')) if (MARKS[c]) return MARKS[c]; return 0; };

// 「听不懂」「对不起」「远不远」のように挟まれた「不」は軽声
const INFIX = ['对不起','听不懂','听不见','听不清','找不到','看不出','想不起','吃不完','舍不得','差不多','去不了'];
function neutralBu(h, i) {
  if (h[i - 1] && h[i - 1] === h[i + 1] && h[i - 2] !== '不') return true;
  return INFIX.includes(h.slice(i - 1, i + 2).join(''));
}
// 漢字1字につき1音節。儿化の「儿」は r。
export function toPinyin(text) {
  const hans = [...text].filter(isHan);
  const raw = pinyin(text, { type: 'array', toneSandhi: false, nonZh: 'removed' });
  if (raw.length !== hans.length) throw new Error(`pinyin数が不一致: ${text} / ${raw.join(' ')}`);
  return hans.map((h, i) => {
    let s = raw[i];
    if (h === '儿') return 'r';
    if (hans[i + 1] === '儿' && s.endsWith('r') && s.length > 2) s = s.slice(0, -1);
    if (h === '不') s = neutralBu(hans, i) ? 'bu' : 'bù';
    if (h === '个') s = 'ge';
    if (h === '拜') s = 'bái';
    if (h === '大' && hans[i + 1] !== '夫') s = 'dà';
    if (h === '待' && hans[i - 1] === '我') s = 'dāi';
    if (h === '嗨') s = 'hāi';
    if (h === '害' && hans[i - 1] === '厉') s = 'hai';
    if (h === '里' && '间票'.includes(hans[i - 1] || '-')) s = 'li';
    if (h === '上' && hans[i - 1] === '卡') s = 'shang';
    if (h === '谁') s = 'shéi';
    if (h === '只') s = 'zhǐ';
    if (h === '嘞') s = 'lei';
    if (h === '烦' && hans[i - 1] === '麻') s = 'fan';
    if (h === '夫' && hans[i - 1] === '功') s = 'fu';
    if (h === '气' && hans[i - 1] === '客') s = 'qi';
    if (h === '想' && hans[i - 1] === '想') s = 'xiang';
    if (h === '教' && hans[i + 1] !== '师') s = 'jiāo';
    if (h === '为' && hans[i + 1] === '定') s = 'wéi';
    if (h === '中' && hans[i + 1] === '了') s = 'zhòng';
    if (h === '一') s = 'yī';
    return s;
  });
}
// 実際に発音される声調（声調変化を適用）。0=軽声、r は '-'
export function spokenTones(text, py) {
  const items = []; let k = 0, brk = false;
  for (const c of text) { if (isHan(c)) { items.push({ c, t: py[k] === 'r' ? '-' : toneOf(py[k]), brk }); k++; brk = false; } else if (c !== ' ') brk = true; }
  const next = i => { let j = i + 1; while (items[j]?.t === '-') j++; return items[j] && !items[j].brk ? items[j] : null; };
  const out = items.map(x => x.t);
  const NUM = /[零一二三四五六七八九十点]/;
  items.forEach((x, i) => {
    const n = next(i);
    if (x.c === '不' && x.t === 4 && n?.t === 4) out[i] = 2;
    if (x.c === '一') {
      const prev = items[i - 1]?.brk === undefined ? null : items[i - 1]?.c;
      const ordinal = prev && /[第期周十零]/.test(prev);
      if (!n || ordinal || NUM.test(n.c)) return;
      out[i] = n.t === 4 || n.c === '个' ? 2 : 4;
    }
  });
  for (let i = 0; i < items.length; i++) { const n = next(i); if (items[i].t === 3 && n?.t === 3) out[i] = 2; }
  // 3声の動詞を重ねた「想想」は前が2声になる
  items.forEach((x, i) => { if (x.c === '想' && items[i + 1]?.c === '想') out[i] = 2; });
  return out.join('');
}
