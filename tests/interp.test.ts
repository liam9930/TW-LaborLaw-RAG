import { describe, expect, it } from 'vitest';
import { segmentAnswer } from '@/lib/citations';
import { findInterpCitations, formatInterp, INTERP_SETTINGS, relatedArticleCitations, selectInterps, truncateBody, type InterpRow } from '@/lib/interp';

const row = (id: string, similarity: number): InterpRow => ({
  id,
  docNo: `勞動條 2字第 ${id} 號函`,
  issuer: '勞動部',
  issuedOn: '2026-01-09',
  subject: `要旨 ${id}`,
  body: `主旨：主旨 ${id}`,
  relatedKeys: ['勞動基準法:24'],
  sourceUrl: `https://laws.mol.gov.tw/FLAW/FLAWDOC03.aspx?datatype=etype&N2=${id}&cnt=1&now=1&lnabndn=1&recordno=1`,
  similarity,
});

describe('selectInterps', () => {
  it('條文帶出的函釋優先，不足再補整體檢索的結果；去重後依序編代號', () => {
    const selected = selectInterps([row('1', 0.72)], [row('2', 0.9), row('1', 0.72)], INTERP_SETTINGS);
    expect(selected.map((interp) => [interp.id, interp.label])).toEqual([
      ['1', 'A'],
      ['2', 'B'],
    ]);
  });

  it('兩種來源的門檻不同：整體檢索要比較高的相似度', () => {
    expect(selectInterps([row('1', 0.71)], [row('2', 0.74)], INTERP_SETTINGS).map((interp) => interp.id)).toEqual(['1']);
    expect(selectInterps([row('1', 0.69)], [], INTERP_SETTINGS)).toEqual([]);
  });

  it('最多 count 筆；count 為 0 時不送', () => {
    expect(selectInterps([row('1', 0.9), row('2', 0.8), row('3', 0.8)], [], INTERP_SETTINGS)).toHaveLength(2);
    expect(selectInterps([row('1', 0.9)], [], { ...INTERP_SETTINGS, count: 0 })).toEqual([]);
  });
});

describe('formatInterp / truncateBody', () => {
  it('prompt 格式包含代號、字號、日期、要旨與截斷後的說明', () => {
    const [interp] = selectInterps([{ ...row('1140149454', 0.8), body: '一二三四五' }], [], INTERP_SETTINGS);
    expect(formatInterp(interp, 3)).toBe('[勞動部函釋 A]勞動條 2字第 1140149454 號函（2026-01-09）\n相關條文：「條文」區塊裡沒有\n要旨：要旨 1140149454\n一二三…（以下省略）');
    expect(truncateBody('一二三', 3)).toBe('一二三');
  });

  it('列出這一輪條文區塊也有的相關條文，用回答引用的簡稱', () => {
    const interp = { relatedKeys: ['勞動基準法:38', '勞工請假規則:4', '勞動基準法:39'] };
    expect(relatedArticleCitations(interp, new Set(['勞動基準法:39', '勞動基準法:38', '勞動基準法:24']))).toEqual(['勞基法第 38 條', '勞基法第 39 條']);
    expect(relatedArticleCitations(interp, new Set(['勞工請假規則:4']))).toEqual(['勞工請假規則第 4 條']);
    const [selected] = selectInterps([{ ...row('1', 0.8), relatedKeys: ['勞動基準法:24'] }], [], INTERP_SETTINGS);
    expect(formatInterp(selected, 400, new Set(['勞動基準法:24']))).toContain('\n相關條文：勞基法第 24 條\n');
  });
});

describe('findInterpCitations / segmentAnswer', () => {
  it('檢查函釋代號，和問答、條號分開切段', () => {
    const answer = '要加給（勞基法第 24 條）。勞動部函釋認為可以（勞動部函釋 A）。另見（勞動部函釋 C）。';
    const citations = findInterpCitations(answer, new Set(['A', 'B']));
    expect(citations.map((citation) => [citation.label, citation.verified])).toEqual([
      ['A', true],
      ['C', false],
    ]);
    expect(segmentAnswer(answer, [], [], citations).filter((segment) => segment.type === 'interp')).toHaveLength(2);
  });
});
