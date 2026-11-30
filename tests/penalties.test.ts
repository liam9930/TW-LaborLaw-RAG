import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chunkLaw } from '@/lib/chunk';
import { parseLawRecords } from '@/lib/law-record';
import { LAWS } from '@/lib/laws';
import { buildPenaltyIndex, isPenaltyArticle, referencedArticles, selectPenalties, wantsPenalties } from '@/lib/penalties';

const allArticles = LAWS.flatMap((law) => {
  const [record] = parseLawRecords(JSON.parse(readFileSync(`fixtures/openfun-moj-law-${law.code}.json`, 'utf8')));
  return chunkLaw(record).filter((chunk) => chunk.partNo === 0);
});
const index = buildPenaltyIndex(allArticles);

describe('referencedArticles', () => {
  const existing = ['7', '8', '9', '9-1', '10', '10-1', '11', '13', '32-2'];

  it('解析單一條號與「之 N」', () => {
    expect(referencedArticles('雇主違反第十三條第二項規定或依第三十二條之二第三項', existing)).toEqual(['13', '32-2']);
  });

  it('「第七條至第十條」展開成範圍內的條文，不含終點的「之 N」', () => {
    expect(referencedArticles('雇主違反第七條至第十條、第十一條第一項規定者', existing)).toEqual(['7', '8', '9', '9-1', '10', '11']);
  });

  it('前面是別的法規名稱時不算，「本法」算', () => {
    expect(referencedArticles('違反勞動基準法第九條規定，或本法第十一條', existing)).toEqual(['11']);
  });

  it('不存在的條號略過', () => {
    expect(referencedArticles('違反第九十九條規定', existing)).toEqual([]);
  });
});

describe('isPenaltyArticle', () => {
  it('依章節或本文判斷', () => {
    expect(isPenaltyArticle({ lawName: 'x', articleNo: '79', chapter: '第 十一 章 罰則', content: '' })).toBe(true);
    expect(isPenaltyArticle({ lawName: 'x', articleNo: '17', chapter: null, content: '由主管機關處雇主新臺幣二萬元以上一百萬元以下罰鍰。' })).toBe(true);
    expect(isPenaltyArticle({ lawName: 'x', articleNo: '5', chapter: '第 一 章 總則', content: '處新臺幣二萬元以上罰鍰' })).toBe(false);
  });
});

describe('buildPenaltyIndex（用 fixtures 的真實條文）', () => {
  it('勞基法：工資、工時、休假的條文對到第 79 條', () => {
    for (const articleNo of ['22', '24', '32', '36', '38', '39']) expect(index[`勞動基準法:${articleNo}`]).toContain('勞動基準法:79');
  });

  it('勞基法第 43 條（請假）對到第 79 條（違反依第四十三條所定標準）', () => {
    expect(index['勞動基準法:43']).toContain('勞動基準法:79');
  });

  it('勞工請假規則整部對到勞基法第 79 條，最低工資法對到第 17 條', () => {
    expect(index['勞工請假規則:9-1']).toEqual(['勞動基準法:79']);
    expect(index['勞工請假規則:10']).toEqual(['勞動基準法:79']);
    expect(index['最低工資法:5']).toEqual(['最低工資法:17']);
  });

  it('性別平等工作法：第 11 條（懷孕解僱）對到第 38-1 條，第 21 條對到第 38 條', () => {
    expect(index['性別平等工作法:11']).toContain('性別平等工作法:38-1');
    expect(index['性別平等工作法:21']).toContain('性別平等工作法:38');
  });

  it('勞退條例：第 14 條（提繳）對到第 53 條', () => {
    expect(index['勞工退休金條例:14']).toContain('勞工退休金條例:53');
  });

  it('罰則條文本身不在對照表的鍵裡；施行細則沒有罰則', () => {
    expect(index['勞動基準法:79']).toBeUndefined();
    expect(Object.keys(index).some((key) => key.startsWith('勞動基準法施行細則:'))).toBe(false);
  });
});

describe('selectPenalties', () => {
  const sample = { 'A:1': ['A:90'], 'A:2': ['A:90', 'A:91'], 'A:3': ['A:92'], 'A:9': ['A:93'] };

  it('依檢索排名挑罰則、不重複，最多 2 條', () => {
    expect(selectPenalties(['A:1', 'A:2', 'A:3'], sample)).toEqual(['A:90', 'A:91']);
  });

  it('已經在檢索結果裡的罰則不再補', () => {
    expect(selectPenalties(['A:1', 'A:90', 'A:3'], sample)).toEqual(['A:92']);
  });

  it('只看前幾條檢索結果', () => {
    expect(selectPenalties(['B:1', 'B:2', 'B:3', 'B:4', 'B:5', 'A:9'], sample)).toEqual([]);
  });
});

describe('wantsPenalties', () => {
  it('長問題或提到合法、罰則時才補', () => {
    expect(wantsPenalties('特休有幾天', false)).toBe(false);
    expect(wantsPenalties('公司不給加班費合法嗎', false)).toBe(true);
    expect(wantsPenalties('不給特休會被罰嗎', false)).toBe(true);
    expect(wantsPenalties('特休有幾天', true)).toBe(true);
  });
});
