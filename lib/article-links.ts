import { articleKey } from '@/lib/article-ref';
import { findCitations } from '@/lib/citations';

/**
 * 條文內文引用的其他條文（例如勞基法第 55 條寫「依第五十三條或第五十四條規定退休」）。
 * 用於離線模擬「沿著引用補檢索」（eval/tools/simulate-article-links.ts）；2026-12-03 評估後線上沒有採用（PLAN.md §6.3）。
 */

/** 「本法」指的法規：施行細則裡的「本法」是母法，其他法規是自己。 */
function selfLawFor(lawName: string, prefix: string | undefined): string {
  if (lawName.endsWith('施行細則') && prefix === '法') return lawName.slice(0, -'施行細則'.length);
  return lawName;
}

/** 條號前面緊接「本法」「本細則」「本條例」「本規則」：指自己這部法規（施行細則的「本法」是母法）。 */
const SELF_PREFIX_PATTERN = /本(法|細則|條例|規則)\s*$/u;
/** 條號前面緊接其他法規名稱（沒收錄的，例如「民法」「就業服務法」）：不算。 */
const OTHER_LAW_PREFIX_PATTERN = /(?:法|條例|規則|細則|辦法|標準|準則)\s*$/u;

/** 兩個條號之間只有「、」「及」「或」或項款時，後面的條號沿用前面的法規，例如「第五十三條或第五十四條」。 */
const CONTINUATION_PATTERN = /^(?:\s*第\s*[0-9０-９零〇一二兩三四五六七八九十百千]+\s*[項款目])*\s*[、,，及與和或]\s*$/u;

/**
 * 找出條文內文引用的條號鍵（例如「勞動基準法:53」），依出現順序、不重複、不含自己。
 * 沒寫法規的條號視為同一部法規；寫了沒收錄的法規（例如「民法第一百八十四條」）的不算。
 */
export function referencedArticleKeys(lawName: string, articleNo: string, content: string): string[] {
  const keys: string[] = [];
  let previous: { end: number; law: string | null } | null = null;

  for (const citation of findCitations(content, new Set())) {
    let law: string | null;
    if (citation.lawName !== null) {
      law = citation.lawName;
    } else if (previous !== null && CONTINUATION_PATTERN.test(content.slice(previous.end, citation.start))) {
      law = previous.law;
    } else {
      const before = content.slice(Math.max(0, citation.start - 16), citation.start);
      const self = SELF_PREFIX_PATTERN.exec(before);
      if (self) law = selfLawFor(lawName, self[1]);
      else if (OTHER_LAW_PREFIX_PATTERN.test(before))
        law = null; // 沒收錄的法規
      else law = lawName;
    }
    previous = { end: citation.end, law };
    if (law === null) continue;

    const key = articleKey(law, citation.articleNo);
    if (key !== articleKey(lawName, articleNo) && !keys.includes(key)) keys.push(key);
  }
  return keys;
}
