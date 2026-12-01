import { describe, expect, it } from 'vitest';
import { splitQuestions } from '@/lib/question-split';

describe('splitQuestions', () => {
  it('依問號拆題，去掉引號與開頭的「或」', () => {
    expect(splitQuestions('颱風天政府宣布停班，我沒去上班，公司可以扣薪水嗎？」或「工讀生被資遣也有資遣費嗎？」')).toEqual([
      '颱風天政府宣布停班，我沒去上班，公司可以扣薪水嗎？',
      '工讀生被資遣也有資遣費嗎？',
    ]);
  });

  it('沒有問號時，用「嗎」後面的空白、換行、「還有」拆', () => {
    expect(splitQuestions('颱風天停班沒去上班會被扣薪嗎 還有工讀生被資遣有資遣費嗎')).toEqual(['颱風天停班沒去上班會被扣薪嗎？', '工讀生被資遣有資遣費嗎？']);
    expect(splitQuestions('特休有幾天\n產假有幾天')).toEqual(['特休有幾天？', '產假有幾天？']);
    expect(splitQuestions('加班費怎麼算，另外國定假日上班薪水要加倍嗎')).toEqual(['加班費怎麼算？', '國定假日上班薪水要加倍嗎？']);
  });

  it('背景描述補在每一題前面', () => {
    expect(splitQuestions('我是工讀生。颱風停班會扣薪嗎？被資遣有資遣費嗎？')).toEqual(['我是工讀生。颱風停班會扣薪嗎？', '我是工讀生。被資遣有資遣費嗎？']);
  });

  it('只有一題時不拆：背景加一個問題、條號查詢、太短的追問', () => {
    expect(splitQuestions('公司可以扣薪水嗎？')).toEqual([]);
    expect(splitQuestions('我在公司做了三年。公司要資遣我，資遣費怎麼算？')).toEqual([]);
    expect(splitQuestions('勞基法 第 24 條')).toEqual([]);
    expect(splitQuestions('加班費怎麼算？為什麼？')).toEqual([]);
  });

  it('最多列出三題', () => {
    expect(splitQuestions('特休有幾天？婚假有幾天？喪假有幾天？產假有幾天？')).toHaveLength(3);
  });
});
