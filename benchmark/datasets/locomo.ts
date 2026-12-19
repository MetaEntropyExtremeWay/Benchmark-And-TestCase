/**
 * LoCoMo adapter（对话形态示例二）：官方 locomo10.json → pack。
 * 一段对话（sample）= 一组会话；全段 qa 都以整段对话为底座（scope = 全部会话）；
 * gold 单元 = 会话（evidence "D<n>:<m>" → session_n）；cat5 对抗题金标为 null
 * （正确行为 = 识别「未提及」，判分走对抗豁免）。
 */
import type { Pack, PackConversation, PackQuestion } from '../shared/pack.ts';
import type { DatasetAdapter } from './adapter.ts';
import { locomoOfficial } from './locomo-official.ts';
import { sessionsToRecords, type DialogueSession } from './dialogue.ts';

interface LocomoTurn {
  speaker: string;
  dia_id: string;
  text: string;
  /** 机器图片说明（部分行带）——照参照系形态当对话事实尾拼进正文，无特殊标注 */
  blip_caption?: string;
}

interface LocomoQa {
  question: string;
  answer?: string | number;
  evidence: string[];
  category: number;
  adversarial_answer?: string;
}

interface LocomoSample {
  sample_id: string;
  conversation: Record<string, unknown>;
  qa: LocomoQa[];
}

/** LoCoMo 官方分类 → 分桶标签（本数据集的专有映射，只住本 adapter）。 */
const LOCOMO_CATEGORY_LABELS: Record<number, string> = {
  1: 'multi-hop',
  2: 'temporal',
  3: 'open-domain',
  4: 'single-hop',
  5: 'adversarial',
};

function sanitizeId(s: string): string {
  return s.replace(/[^A-Za-z0-9_-]/g, '_');
}

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/** LoCoMo 会话日期原文（"1:56 pm on 8 May, 2023"）→ ISO "YYYY-MM-DD HH:mm"。
 *  原文形态做字典序排序完全失真（分钟段先于月日比较），replay 时序与 ts 注入
 *  都吃归一结果；坏日期抛错（静默漏 = 时间轴失真比报错更糟，与 formation
 *  dateToEpochMs 同纪律）。 */
export function parseLocomoDate(raw: string): string {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)\s+on\s+(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/.exec(raw.trim());
  if (!m) throw new Error(`LoCoMo 会话日期不可解析：${JSON.stringify(raw)}`);
  const mon = MONTHS[m[5].toLowerCase()];
  if (!mon) throw new Error(`LoCoMo 会话日期月份认不出：${JSON.stringify(raw)}`);
  const h24 = (Number(m[1]) % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0); // 12am=0、12pm=12
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${m[6]}-${p2(mon)}-${p2(Number(m[4]))} ${p2(h24)}:${m[2]}`;
}

/** 双人对话 → replay 角色映射：sample 首轮说话人 = user（记忆主体），另一人 =
 *  assistant；出现第三人不映射直接抛（灌录输入不许脏数据静默跳行）。返回
 *  [userSpeaker, Map<原名, role>]。 */
export function locomoRoleMap(allTurns: Array<{ speaker: string }>): { userSpeaker: string; role: Map<string, 'user' | 'assistant'> } {
  const speakers = [...new Set(allTurns.map(t => t.speaker))];
  if (speakers.length < 2) throw new Error(`LoCoMo sample 说话人不足两人：${speakers.join(', ') || '（空）'}`);
  const userSpeaker = allTurns[0]?.speaker;
  if (!userSpeaker) throw new Error('LoCoMo sample 首轮缺失，无法定 user 角色');
  const role = new Map<string, 'user' | 'assistant'>();
  for (const s of speakers) {
    if (s === userSpeaker) role.set(s, 'user');
    else if (!role.has(s) && ![...role.values()].includes('assistant')) role.set(s, 'assistant');
    else throw new Error(`LoCoMo sample 出现第三人：${s}（replay 只消费 user/assistant 双角色）`);
  }
  return { userSpeaker, role };
}

function build(raw: unknown, ids: string[]): Pack {
  const samples = raw as LocomoSample[];
  if (!Array.isArray(samples) || samples.length === 0) throw new Error('LoCoMo 原始数据为空或格式不对');
  const sessions: DialogueSession[] = [];
  const conversations: PackConversation[] = [];
  const questions: PackQuestion[] = [];
  for (const conv of samples) {
    const sampleId = sanitizeId(String(conv.sample_id));
    const keyToSid = new Map<string, string>();
    const convSessions: DialogueSession[] = [];
    const c = conv.conversation;
    // 会话键按数字序取（Object 键序不保证），首轮说话人定 user 角色
    const sessionKeys = Object.keys(c).map(k => [/^session_(\d+)$/.exec(k), k] as const)
      .filter(([m]) => m !== null)
      .sort((a, b) => Number(a[0]![1]) - Number(b[0]![1]));
    const allTurns = sessionKeys.flatMap(([, k]) => c[k] as LocomoTurn[]);
    const { role } = locomoRoleMap(allTurns);
    // blip_caption 灌录：行带机器图片说明时正文尾拼 ` and shared <caption>`（参照系
    // 形态——图片内容当对话事实，无特殊标注）；records / replay 两面同形态
    const textOf = (t: LocomoTurn) => (t.blip_caption ? `${t.text} and shared ${t.blip_caption}` : t.text);
    for (const [m, key] of sessionKeys) {
      const rawTurns = c[key] as LocomoTurn[];
      const sid = `${sampleId}-s${m![1]}`;
      keyToSid.set(key, sid);
      convSessions.push({ sid, date: parseLocomoDate(String(c[`session_${m![1]}_date_time`] ?? '')), turns: rawTurns.map(t => ({ speaker: t.speaker, text: textOf(t) })) });
      // replay 面（conversations）用 user/assistant 角色；records 面保留原始说话人（题面探针/检索靠原名）
      conversations.push({ key: sid, date: parseLocomoDate(String(c[`session_${m![1]}_date_time`] ?? '')), turns: rawTurns.map(t => ({ speaker: role.get(t.speaker)!, text: textOf(t) })) });
    }
    sessions.push(...convSessions);

    conv.qa.forEach((qa, i) => {
      const id = `${sampleId}-qa${i}`;
      if (ids.length > 0 && !ids.includes(id)) return;
      const isAdv = qa.category === 5;
      questions.push({
        id,
        dataset: 'locomo',
        question: qa.question,
        goldAnswer: isAdv ? null : String(qa.answer ?? ''),
        goldKeys: [...new Set(qa.evidence.map(e => keyToSid.get(`session_${e.split(':')[0].slice(1)}`)).filter(Boolean))] as string[],
        scopeKeys: convSessions.map(s => s.sid),
        categoryLabel: LOCOMO_CATEGORY_LABELS[qa.category] ?? `cat-${qa.category}`,
        hint: qa.category === 2 ? 'Use DATE of CONVERSATION to answer with an approximate date.' : undefined,
        ...(isAdv && typeof qa.adversarial_answer === 'string' ? { adversarialAnswer: qa.adversarial_answer } : {}),
        meta: { group: sampleId }, // 对话组分组键（readout 按组读数消费；harness 不猜 qid 形状）
      });
    });
  }
  const missing = ids.filter(id => !questions.some(q => q.id === id));
  if (missing.length > 0) throw new Error(`清单里 ${missing.length} 题不在数据集（前 3：${missing.slice(0, 3).join(', ')}）`);
  return {
    source: 'locomo10.json (LoCoMo, CC BY-NC 4.0) conversations',
    count: questions.length,
    questions,
    records: sessionsToRecords(sessions),
    conversations,
  };
}

export const locomoAdapter: DatasetAdapter = {
  dataset: 'locomo',
  rawFile: 'locomo10.json',
  official: locomoOfficial, // 官方轨 = LoCoMo 官方脚本 token-F1 口径（程序化，不走判分模型）
  bench: { mcUrl: 'http://127.0.0.1:8082', lmgUrl: 'http://127.0.0.1:8085', chainDb: 'lmg_mem_bench_locomo_chain' },
  buildPack: build,
  questionRecords(q, records) {
    const scope = new Set(q.scopeKeys);
    return records.filter(r => scope.has(String(r.meta?.conversation ?? '')));
  },
  hitKey(hit) {
    return String(hit.meta?.sid ?? '');
  },
};
