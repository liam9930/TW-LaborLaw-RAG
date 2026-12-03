import { describe, expect, it } from 'vitest';
import { buildEnrichedSearchText, faqCitedKeys } from '@/lib/article-enrichment';

describe('faqCitedKeys', () => {
  it('抓出有法規名稱的條號，沿用前一個法規，不重複', () => {
    expect(faqCitedKeys('依勞動基準法第38條第4項、第39條規定；勞工退休金條例第14條；勞動基準法第38條')).toEqual(['勞動基準法:38', '勞動基準法:39', '勞工退休金條例:14']);
  });

  it('沒寫法規的條號不算', () => {
    expect(faqCitedKeys('依本法第38條規定辦理')).toEqual([]);
  });
});

describe('buildEnrichedSearchText', () => {
  const limits = { maxFaqs: 2, maxInterps: 1, maxItemLength: 6 };

  it('補上相關問答與函釋，去重、截斷、限制則數', () => {
    expect(buildEnrichedSearchText('勞動基準法 第 56 條', ['藍領移工 退休金制度', '藍領移工 退休金制度', '外國專業人才', '第三則'], ['舊制退休準備金', '第二則'], limits)).toBe(
      '勞動基準法 第 56 條\n相關問答：藍領移工 退；外國專業人才\n相關函釋：舊制退休準備',
    );
  });

  it('沒有可補的就原樣回傳', () => {
    expect(buildEnrichedSearchText('勞動基準法 第 1 條', [], ['  '], limits)).toBe('勞動基準法 第 1 條');
  });
});
