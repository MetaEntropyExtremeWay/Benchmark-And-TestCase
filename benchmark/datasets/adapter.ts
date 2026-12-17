/**
 * 数据集 adapter 接口：build（extract）与 read（灌库过滤 / 命中计分）两侧的桥。
 * 核心层（shared/pack.ts）只见通用 records 与 gold 单元键；数据集的具体形态
 * （对话 / 文档 / 轨迹…）全部收在 adapter 实现里。
 *
 * **加一个数据集**：①在本目录建 `<name>.ts` 实现 DatasetAdapter；②registry.ts 注册一行。
 * shared/ 零改动。
 */
import type { Pack, PackQuestion, PackRecord } from '../shared/pack.ts';
import type { SearchHit } from '../shared/types.ts';

/** 官方轨判分能力（adapter 可选声明）：各数据集自己的官方口径，住在 adapter 侧。
 *  两种形态二选一（或并存）：LLM 模板轨（如 LongMemEval 分题型 contains-yes 模板）
 *  给 buildPrompt + readVerdict；程序化轨（如 LoCoMo 的 token-F1 官方脚本）给
 *  score——不走判分模型，离线零成本重判。 */
export interface OfficialJudge {
  /** 判分口径版本（进 judge-official.json 与报告读数） */
  version: string;
  /** LLM 轨：构造判分调用；返回 null = 该题不走 LLM 轨 */
  buildPrompt?(q: PackQuestion, gold: string, pred: string): { system: string; user: string } | null;
  /** LLM 轨：判读响应 → 对/错 */
  readVerdict?(resp: string): boolean;
  /** 程序化轨：直接判分（true/false）；未覆盖题型抛错（fail fast，照官方脚本） */
  score?(q: PackQuestion, pred: string): boolean;
}

export interface DatasetAdapter {
  dataset: string;
  /** 原始数据文件名（download.ps1 落 data/；extract.ts 读） */
  rawFile: string;
  /** 官方轨实现（该数据集的官方判分口径）；未声明 = 只出语义轨（通用 rubric，
   *  任意数据集可用）。 */
  official?: OfficialJudge;
  /** 该数据集 bench 实例的规范坐标（mc 直测线 / lmg 链线 URL 与链线库名）——
   *  config.ts 的缺省坐标与跨域硬门从这里派生，加数据集不再改 shared/；
   *  与 mem-bench-app.ps1 的端口表保持一致（ps1 无法 import TS，靠注释互指）。 */
  bench: { mcUrl: string; lmgUrl: string; chainDb: string };
  /** 原始数据 → pack。ids 白名单语义由各 adapter 自定（lme = 冻结清单必填、
   *  locomo = 可选全量）；ids 为空数组时按 adapter 自己的缺省语义处理。 */
  buildPack(raw: unknown, ids: string[]): Pack;
  /** 该题 scope 内的 records（灌库面：prepare 只灌这些） */
  questionRecords(q: PackQuestion, records: PackRecord[]): PackRecord[];
  /** 命中 → gold 单元键（recall / 串台验收的计分键；对话集 = 会话键） */
  hitKey(hit: SearchHit): string;
  /** extract CLI 的 ids 白名单缺省文件（frozen/ 下；null = 全量） */
  defaultIdsFile?: string;
}
