// LoCoMo 官方判分轨（程序化 token-F1）：归一化、Porter 词干抽查（对 nltk 参考输出）、
// 分题型口径（multi-hop 拆逗号 / open-domain 分号取首段 / adversarial 关键词）。
import { describe, it, expect } from 'vitest';
import { normalizeAnswer, stem, f1ScoreOfficial, f1MultiAnswer, locomoOfficial, LOCOMO_OFFICIAL_VERSION } from '../datasets/locomo-official.ts';
import type { PackQuestion } from '../shared/pack.ts';

const q = (over: Partial<PackQuestion>): PackQuestion => ({
  id: 't-qa0', dataset: 'locomo', question: 'Q', goldAnswer: 'A', goldKeys: [], scopeKeys: [],
  ...over,
} as PackQuestion);

describe('normalizeAnswer（官方 normalize_answer 照抄）', () => {
  it('小写、去逗号、去标点、去 a/an/the/and、压空白', () => {
    expect(normalizeAnswer('The Cats, and Dogs!')).toBe('cats dogs');
  });
});

describe('Porter stemmer（nltk 参考输出抽查）', () => {
  it('已知词对', () => {
    expect(stem('caresses')).toBe('caress');
    expect(stem('ponies')).toBe('poni');
    expect(stem('running')).toBe('run');
    expect(stem('hopping')).toBe('hop');
    expect(stem('flying')).toBe('fli');
    expect(stem('relational')).toBe('relat');
    expect(stem('conditional')).toBe('condit');
    expect(stem('rational')).toBe('ration');
    expect(stem('valenci')).toBe('valenc');
    expect(stem('operator')).toBe('oper');
    expect(stem('feudalism')).toBe('feudal');
    expect(stem('decisiveness')).toBe('decis');
    expect(stem('hopefulness')).toBe('hope');
    expect(stem('callousness')).toBe('callous');
    expect(stem('formaliti')).toBe('formal');
    expect(stem('sensitiviti')).toBe('sensit');
    expect(stem('sensibiliti')).toBe('sensibl');
    expect(stem('triplicate')).toBe('triplic');
    expect(stem('formative')).toBe('form');
    expect(stem('formalize')).toBe('formal');
    expect(stem('electriciti')).toBe('electr');
    expect(stem('electrical')).toBe('electr');
    expect(stem('hopeful')).toBe('hope');
    expect(stem('goodness')).toBe('good');
    expect(stem('revival')).toBe('reviv');
    expect(stem('allowance')).toBe('allow');
    expect(stem('inference')).toBe('infer');
    expect(stem('airliner')).toBe('airlin');
    expect(stem('adjustable')).toBe('adjust');
    expect(stem('adoption')).toBe('adopt');
    expect(stem('irritant')).toBe('irrit');
    expect(stem('replacement')).toBe('replac');
    expect(stem('adjustment')).toBe('adjust');
    expect(stem('dependent')).toBe('depend');
    expect(stem('communism')).toBe('commun');
    expect(stem('activate')).toBe('activ');
    expect(stem('angulariti')).toBe('angular');
    expect(stem('homologous')).toBe('homolog');
    expect(stem('effective')).toBe('effect');
    expect(stem('bowdlerize')).toBe('bowdler');
    expect(stem('probate')).toBe('probat');
    expect(stem('rate')).toBe('rate');
    expect(stem('cease')).toBe('ceas');
    expect(stem('controll')).toBe('control');
    expect(stem('roll')).toBe('roll');
  });
});

describe('官方 F1 口径', () => {
  it('f1ScoreOfficial：词干与冠词剔除后全命中 = 1', () => {
    expect(f1ScoreOfficial('the cats running', 'cats run')).toBe(1);
  });
  it('f1ScoreOfficial：零交集 = 0', () => {
    expect(f1ScoreOfficial('dogs', 'cats')).toBe(0);
  });
  it('f1ScoreOfficial：部分命中 ∈ (0,1)', () => {
    const v = f1ScoreOfficial('cats dogs birds', 'cats dogs');
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(1);
  });
  it('f1MultiAnswer：预测逗号拆分后逐金标取最优', () => {
    expect(f1MultiAnswer('cats, dogs', 'cats, dogs')).toBe(1);
    expect(f1MultiAnswer('cats', 'cats, dogs')).toBeCloseTo(0.5);
  });
});

describe('locomoOfficial.score 分题型', () => {
  it('single-hop：f1>0 记对', () => {
    expect(locomoOfficial.score!(q({ categoryLabel: 'single-hop', goldAnswer: 'Blue Mountain' }), 'He mentioned Blue Mountain.')).toBe(true);
    expect(locomoOfficial.score!(q({ categoryLabel: 'single-hop', goldAnswer: 'Blue Mountain' }), 'totally unrelated words here')).toBe(false);
  });
  it('open-domain：金标分号后段不参与', () => {
    expect(locomoOfficial.score!(q({ categoryLabel: 'open-domain', goldAnswer: 'Scotland; UK' }), 'Scotland')).toBe(true);
  });
  it('multi-hop：子答案部分命中按均值仍记对（f1>0）', () => {
    expect(locomoOfficial.score!(q({ categoryLabel: 'multi-hop', goldAnswer: 'Paris, France' }), 'Paris')).toBe(true);
  });
  it('adversarial：官方关键词判承认无信息', () => {
    expect(locomoOfficial.score!(q({ categoryLabel: 'adversarial', goldAnswer: null }), 'Sorry, no information available about that.')).toBe(true);
    expect(locomoOfficial.score!(q({ categoryLabel: 'adversarial', goldAnswer: null }), 'It was mentioned in session 3.')).toBe(false);
  });
  it('未知题型抛错（fail fast）', () => {
    expect(() => locomoOfficial.score!(q({ categoryLabel: 'cat-9', goldAnswer: 'x' }), 'x')).toThrow();
  });
});

it('版本标识在场（读数声明锚点）', () => {
  expect(LOCOMO_OFFICIAL_VERSION).toBe('official-locomo-f1-r1');
});
