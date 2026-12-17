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

export type JudgeTrack = 'official' | 'semantic';

export interface DatasetAdapter {
  dataset: string;
  /** 原始数据文件名（download.ps1 落 data/；extract.ts 读） */
  rawFile: string;
  /** 判分轨支持面：'official' = 官方模板口径（LongMemEval 模板，仅题型对齐该口径的
   *  数据集声明）；'semantic' = 通用语义 rubric 判（任意数据集可用）。 */
  judgeTracks: JudgeTrack[];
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
