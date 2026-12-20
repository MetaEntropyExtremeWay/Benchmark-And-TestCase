/**
 * 题面契约（跨对象单源）：中性措辞 + 提问时刻基准 + FINAL_ANSWER 末行；官方 hint 原样透传。
 * mc 侧四臂作为题面骨架；lmg 侧 E 臂把它折单行喂 pipe——两线同一契约，判分抽答案同锚。
 * preContract：插在问题与契约段之间的附加行（deep 臂显式深检索意图行）——保证契约
 * 示例行是题面最后一件事，不与后续指令粘连。
 */
import type { PackQuestion } from './pack.ts';

export function basePrompt(q: PackQuestion, preContract = ''): string {
  const lines: string[] = [];
  if (q.questionDate) lines.push(`Question date: ${q.questionDate}`);
  if (q.hint) lines.push(q.hint);
  // 对抗题二选一选项（干扰项在场时拼题尾——对抗性必须呈现给模型；形态照参照系逐字）
  const question = q.adversarialAnswer
    ? `${q.question} Select the correct answer: (a) ${q.adversarialAnswer} (b) Not mentioned in the conversation.`
    : q.question;
  lines.push('', question);
  if (preContract) lines.push('', preContract);
  lines.push('', 'End your reply with a final line in exactly this format:', 'FINAL_ANSWER: <your answer>');
  return lines.join('\n') + '\n';
}
