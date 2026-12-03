import { describe, expect, it } from 'vitest';
import { referencedArticleKeys } from '@/lib/article-links';

describe('referencedArticleKeys', () => {
  it('同一部法規的中文條號，「或」「、」後面沿用', () => {
    expect(referencedArticleKeys('勞動基準法', '55', '勞工退休金之給與標準如下：…依第五十三條或第五十四條規定退休者，及第三十二條、第三十四條')).toEqual([
      '勞動基準法:53',
      '勞動基準法:54',
      '勞動基準法:32',
      '勞動基準法:34',
    ]);
  });

  it('「第 X 條之 1」與「本法」', () => {
    expect(referencedArticleKeys('勞動基準法', '84-1', '不受本法第三十條、第三十二條、第三十六條、第三十七條、第四十九條規定之限制。違反第九條之一者')).toEqual([
      '勞動基準法:30',
      '勞動基準法:32',
      '勞動基準法:36',
      '勞動基準法:37',
      '勞動基準法:49',
      '勞動基準法:9-1',
    ]);
  });

  it('施行細則的「本法」指母法，「本細則」與沒寫的指自己', () => {
    expect(referencedArticleKeys('勞動基準法施行細則', '24', '依本法第三十八條規定；本細則第五條；前項及第二十四條之一')).toEqual(['勞動基準法:38', '勞動基準法施行細則:5', '勞動基準法施行細則:24-1']);
  });

  it('寫了收錄法規全名或簡稱的用那部法規', () => {
    expect(referencedArticleKeys('勞工退休金條例', '11', '依勞動基準法第五十五條及第八十四條之二規定；勞基法第 56 條')).toEqual(['勞動基準法:55', '勞動基準法:84-2', '勞動基準法:56']);
  });

  it('沒收錄的法規不算，連帶的條號也不算', () => {
    expect(referencedArticleKeys('勞動基準法', '1', '依民法第一百八十四條及第一百八十五條；依就業服務法第四十六條')).toEqual([]);
  });

  it('不含自己、不重複', () => {
    expect(referencedArticleKeys('勞動基準法', '38', '第三十八條、第三十九條、第三十九條')).toEqual(['勞動基準法:39']);
  });
});
