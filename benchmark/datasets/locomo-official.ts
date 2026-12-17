/**
 * LoCoMo 官方判分轨（程序化 token-F1，不走判分模型）。
 * 移植官方仓 task_eval/evaluation.py 的 eval_question_answering / f1 / f1_score /
 * normalize_answer（含 Porter 词干）：multi-hop 拆逗号子答案取 partial F1；temporal/
 * open-domain/single-hop 整句 F1（open-domain 金标取分号前首段）；adversarial 按官方
 * 关键词判「承认无信息」。对/错二值化沿用 harness 官方轨口径：f1 > 0 记对。
 */
import type { OfficialJudge } from './adapter.ts';
import type { PackQuestion } from '../shared/pack.ts';

export const LOCOMO_OFFICIAL_VERSION = 'official-locomo-f1-r1';

/** 官方 normalize_answer：小写、去逗号、去冠词与 and、去标点、压空白（顺序同官方）。 */
export function normalizeAnswer(s: string): string {
  const lower = s.toLowerCase().replace(/,/g, '');
  const noArticles = lower.replace(/\b(a|an|the|and)\b/g, ' ');
  const noPunc = noArticles.replace(/[!"#$%&'()*+\-./:;<=>?@[\]^_`{|}~\\]/g, '');
  return noPunc.split(/\s+/).filter(Boolean).join(' ');
}

// ---- Porter stemmer（官方 nltk.PorterStemmer 的经典算法移植，判分词面口径用）-----
// 按 Martin Porter 1980 参考实现逐条移植（cons/m/doublec/cvc 与 step1a-5b）。

function porter(word: string): string {
  if (word.length < 3) return word;
  const b = word.toLowerCase().split('');
  const k = { i: b.length - 1 }; // 末位游标（随删尾收缩）
  const ends = (s: string): boolean => {
    if (s.length > k.i + 1) return false;
    return b.slice(k.i - s.length + 1, k.i + 1).join('') === s;
  };
  const cut = (n: number): string => b.slice(0, k.i - n + 1).join('');
  const replace = (n: number, rep: string): void => {
    const head = cut(n);
    b.length = 0;
    b.push(...(head + rep).split(''));
    k.i = b.length - 1;
  };

  const isCons = (i: number): boolean => {
    switch (b[i]) {
      case 'a': case 'e': case 'i': case 'o': case 'u': return false;
      case 'y': return i === 0 ? true : !isCons(i - 1);
      default: return true;
    }
  };
  const m = (end: number): number => {
    let n = 0, i = 0;
    const at = (j: number) => j <= end && isCons(j);
    while (i <= end && at(i)) i++; // 跳过开头的 C
    while (true) {
      while (i <= end && !at(i)) i++; // 跳过 V
      if (i > end) return n;
      n++;
      while (i <= end && at(i)) i++; // 跳过 C
      if (i > end) return n;
    }
  };
  const hasVowel = (end: number): boolean => {
    for (let i = 0; i <= end; i++) if (!isCons(i)) return true;
    return false;
  };
  const doublec = (end: number): boolean =>
    end >= 1 && b[end] === b[end - 1] && isCons(end);
  const cvc = (i: number): boolean =>
    i >= 2 && isCons(i) && !isCons(i - 1) && isCons(i - 2) &&
    !'wxy'.includes(b[i]);

  // step 1a
  if (ends('sses')) replace(4, 'ss');
  else if (ends('ies')) replace(3, 'i');
  else if (ends('ss')) { /* keep */ }
  else if (ends('s')) replace(1, '');

  // step 1b
  let extra = false;
  if (ends('eed')) { if (m(k.i - 3) > 0) replace(3, 'ee'); }
  else if (ends('ed') && hasVowel(k.i - 2)) { replace(2, ''); extra = true; }
  else if (ends('ing') && hasVowel(k.i - 3)) { replace(3, ''); extra = true; }
  if (extra) {
    if (ends('at') || ends('bl') || ends('iz')) replace(0, 'e');
    else if (doublec(k.i) && !'lsz'.includes(b[k.i])) replace(1, '');
    else if (m(k.i) === 1 && cvc(k.i)) replace(0, 'e');
  }

  // step 1c（nltk 变体：y 前是非首字母的辅音 → i，如 fly→fli、cry→cri；say/by 不变）
  if (k.i > 1 && ends('y') && isCons(k.i - 1)) replace(1, 'i');

  // step 2（同后缀长度互斥，按序试一个）
  const S2: Array<[string, string, string]> = [
    ['ational', 'ate', ''], ['tional', 'tion', ''], ['enci', 'ence', ''], ['anci', 'ance', ''],
    ['izer', 'ize', ''], ['abli', 'able', ''], ['alli', 'al', ''], ['entli', 'ent', ''],
    ['eli', 'e', ''], ['ousli', 'ous', ''], ['ization', 'ize', ''], ['ation', 'ate', ''],
    ['ator', 'ate', ''], ['alism', 'al', ''], ['iveness', 'ive', ''], ['fulness', 'ful', ''],
    ['ousness', 'ous', ''], ['aliti', 'al', ''], ['iviti', 'ive', ''], ['biliti', 'ble', ''],
  ];
  for (const [suf, rep] of S2) {
    if (ends(suf) && m(k.i - suf.length) > 0) { replace(suf.length, rep); break; }
  }

  // step 3
  const S3: Array<[string, string]> = [
    ['icate', 'ic'], ['ative', ''], ['alize', 'al'], ['iciti', 'ic'],
    ['ical', 'ic'], ['ful', ''], ['ness', ''],
  ];
  for (const [suf, rep] of S3) {
    if (ends(suf) && m(k.i - suf.length) > 0) { replace(suf.length, rep); break; }
  }

  // step 4
  const S4 = ['ance', 'ence', 'able', 'ible', 'ment', 'ant', 'ent', 'ism', 'ate', 'iti', 'ous', 'ive', 'ize', 'al', 'er', 'ic', 'ou'];
  let did4 = false;
  for (const suf of S4) {
    if (ends(suf)) { if (m(k.i - suf.length) > 1) replace(suf.length, ''); did4 = true; break; }
  }
  if (!did4 && ends('ion') && 'st'.includes(b[k.i - 3] ?? '') && m(k.i - 3) > 1) replace(3, '');

  // step 5a
  if (ends('e')) {
    const em = m(k.i - 1);
    if (em > 1 || (em === 1 && !cvc(k.i - 1))) replace(1, '');
  }
  // step 5b
  if (m(k.i) > 1 && doublec(k.i) && b[k.i] === 'l') replace(1, '');

  return b.join('');
}

export function stem(w: string): string {
  return porter(w);
}

/** 官方 f1_score：归一化 + 词干后的 token F1。 */
export function f1ScoreOfficial(prediction: string, groundTruth: string): number {
  const pt = normalizeAnswer(prediction).split(/\s+/).filter(Boolean).map(stem);
  const gt = normalizeAnswer(groundTruth).split(/\s+/).filter(Boolean).map(stem);
  if (pt.length === 0 || gt.length === 0) return 0;
  const common: Record<string, number> = {};
  for (const t of pt) common[t] = (common[t] ?? 0) + 1;
  let numSame = 0;
  for (const t of gt) if (common[t]) { numSame++; common[t]--; }
  if (numSame === 0) return 0;
  const precision = numSame / pt.length;
  const recall = numSame / gt.length;
  return (2 * precision * recall) / (precision + recall);
}

/** 官方 f1（multi-hop）：预测与金标各自按逗号拆子答案，逐金标取最优子预测，求均值。 */
export function f1MultiAnswer(prediction: string, groundTruth: string): number {
  const preds = prediction.split(',').map(p => p.trim());
  const golds = groundTruth.split(',').map(g => g.trim());
  const vals = golds.map(g => Math.max(...preds.map(p => f1ScoreOfficial(p, g))));
  return vals.reduce((a, b) => a + b, 0) / golds.length;
}

export const locomoOfficial: OfficialJudge = {
  version: LOCOMO_OFFICIAL_VERSION,
  score(q: PackQuestion, pred: string): boolean {
    const cat = q.categoryLabel ?? '';
    if (cat === 'adversarial') {
      const low = pred.toLowerCase();
      return low.includes('no information available') || low.includes('not mentioned');
    }
    if (cat !== 'multi-hop' && cat !== 'temporal' && cat !== 'open-domain' && cat !== 'single-hop') {
      throw new Error(`LoCoMo 官方轨：未知题型 ${cat}（${q.id}）——官方脚本对未知类别 fail fast`); // 官方 ValueError 同款
    }
    if (q.goldAnswer === null) throw new Error(`LoCoMo 官方轨：非对抗题金标缺失 ${q.id}`);
    let gold = q.goldAnswer;
    if (cat === 'open-domain') gold = gold.split(';')[0].trim(); // 官方：cat3 金标取分号前首段
    const f1 = cat === 'multi-hop' ? f1MultiAnswer(pred, gold) : f1ScoreOfficial(pred, gold);
    return f1 > 0;
  },
};
