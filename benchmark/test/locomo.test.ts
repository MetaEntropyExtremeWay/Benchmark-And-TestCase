/** LoCoMo adapter 纯函数面：日期归一、角色映射、pack 装配（对抗题金标 null）。 */
import { describe, expect, it } from 'vitest';
import { locomoAdapter, parseLocomoDate, locomoRoleMap } from '../datasets/locomo.ts';
import type { Pack } from '../shared/pack.ts';

function sample(): unknown {
  return {
    sample_id: 'conv-x',
    conversation: {
      session_2_date_time: '9:55 am on 22 October, 2023',
      session_1_date_time: '1:56 pm on 8 May, 2023',
      session_1: [
        { speaker: 'Ann', dia_id: 'D1:1', text: 'hi' },
        { speaker: 'Bob', dia_id: 'D1:2', text: 'hello' },
      ],
      session_2: [
        { speaker: 'Bob', dia_id: 'D2:1', text: 'later' },
      ],
    },
    qa: [
      { question: 'q1?', answer: 'a1', evidence: ['D1:1'], category: 4 },
      { question: 'q2?', answer: 'x', evidence: ['D2:1'], category: 5, adversarial_answer: 'no' },
      { question: 'q3?', answer: 'd', evidence: ['D1:2'], category: 2 },
    ],
  };
}

describe('parseLocomoDate', () => {
  it('am/pm 原文 → ISO（排序可用）', () => {
    expect(parseLocomoDate('1:56 pm on 8 May, 2023')).toBe('2023-05-08 13:56');
    expect(parseLocomoDate('12:09 am on 13 September, 2023')).toBe('2023-09-13 00:09');
    expect(parseLocomoDate('10:31 am on 13 October, 2023')).toBe('2023-10-13 10:31');
  });
  it('坏日期抛错（不静默漏）', () => {
    expect(() => parseLocomoDate('')).toThrow(/不可解析/);
    expect(() => parseLocomoDate('sometime')).toThrow(/不可解析/);
  });
});

describe('locomoRoleMap', () => {
  it('首轮说话人 = user，另一人 = assistant', () => {
    const { role } = locomoRoleMap([{ speaker: 'Ann' }, { speaker: 'Bob' }, { speaker: 'Ann' }]);
    expect(role.get('Ann')).toBe('user');
    expect(role.get('Bob')).toBe('assistant');
  });
  it('第三人抛错', () => {
    expect(() => locomoRoleMap([{ speaker: 'Ann' }, { speaker: 'Bob' }, { speaker: 'Cid' }])).toThrow(/第三人/);
  });
});

describe('locomoAdapter.buildPack', () => {
  const pack = locomoAdapter.buildPack([sample()], []) as Pack;

  it('records 保留原始说话人，conversations 用 user/assistant 且日期归一', () => {
    const rec = pack.records.find(r => r.key === 'conv-x-s1#0')!;
    expect(rec.text).toBe('Ann: hi');
    expect(rec.date).toBe('2023-05-08 13:56');
    const conv = pack.conversations!.find(c => c.key === 'conv-x-s1')!;
    expect(conv.turns.map(t => t.speaker)).toEqual(['user', 'assistant']);
  });

  it('会话按数字序、时序与 qa 金标/对抗口径正确', () => {
    const q1 = pack.questions.find(q => q.id === 'conv-x-qa0')!;
    expect(q1.goldAnswer).toBe('a1');
    expect(q1.goldKeys).toEqual(['conv-x-s1']);
    expect(q1.scopeKeys).toEqual(['conv-x-s1', 'conv-x-s2']);
    expect(q1.categoryLabel).toBe('single-hop');
    const adv = pack.questions.find(q => q.id === 'conv-x-qa1')!;
    expect(adv.goldAnswer).toBeNull();
    expect(adv.categoryLabel).toBe('adversarial');
    const temporal = pack.questions.find(q => q.id === 'conv-x-qa2')!;
    expect(temporal.categoryLabel).toBe('temporal');
    expect(temporal.hint).toContain('DATE');
    expect(q1.meta?.group).toBe('conv-x');
  });
});
