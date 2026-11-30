import { normalizeLawName, type LawRecord } from '@/lib/law-record';

/** 從 `LawArticles` 解析出的一條條文（尚未加上法規資訊）。 */
export interface ParsedArticle {
  /** 條號，例如 "32"、"32-1" */
  articleNo: string;
  /** 在原文中的順序（從 1 開始，刪除的條文也佔一個位置） */
  articleOrder: number;
  /** 所屬章（與節、款），例如「第 四 章 工作時間、休息、休假」；沒有分章的法規為 null */
  chapter: string | null;
  /** 條文本文（不含「第 X 條」開頭），項與項之間用 \n 分隔 */
  content: string;
  /** 是否為「（刪除）」的條文 */
  deleted: boolean;
}

/** 寫進資料庫的一個 chunk，對應 PLAN.md §4.2 的 `law_articles`。原則上一條一個；列在 SPLIT_BY_CLAUSE 的條文一款一個。 */
export interface ArticleChunk {
  lawCode: string;
  lawName: string;
  articleNo: string;
  /** 0 表示整條一個 chunk；依款切分時為款次（從 1 開始） */
  partNo: number;
  articleOrder: number;
  chapter: string | null;
  /** 整條條文本文（依款切分時，每一款的 chunk 都存整條，引用卡片與 prompt 用整條） */
  content: string;
  /** 法規名稱 + 條號 + 章節 + 本文（依款切分時只有前言與這一款），用於 embedding 與關鍵字檢索 */
  searchText: string;
  /** 法務部單條原文連結 */
  sourceUrl: string;
  /** 法規最後異動日期，格式 "YYYY-MM-DD"；原始資料無效時為 null */
  lawModifiedAt: string | null;
}

/**
 * 依款切分的條文（PLAN.md §5.1）：一條裡列了很多彼此無關的定義，整條一個向量會被稀釋。
 * 2026-11-27 檢索評測：勞基法第 2 條（用詞定義）是勞動部題目最常漏掉的條文。新增項目要用評測數字佐證。
 */
export const SPLIT_BY_CLAUSE: ReadonlySet<string> = new Set(['N0030001:2']);

const CLAUSE_PATTERN = /^[一二三四五六七八九十]+、/;

export interface SplitClauses {
  /** 第一款之前的文字，例如「本法用詞，定義如下：」 */
  preamble: string;
  clauses: string[];
}

/** 把條文本文依款（「一、」「二、」…）切開；款之後沒有款號的行併入前一款。沒有任何款時丟出錯誤。 */
export function splitClauses(content: string): SplitClauses {
  const preamble: string[] = [];
  const clauses: string[] = [];
  for (const line of content.split('\n')) {
    if (CLAUSE_PATTERN.test(line)) clauses.push(line);
    else if (clauses.length === 0) preamble.push(line);
    else clauses[clauses.length - 1] += `\n${line}`;
  }
  if (clauses.length === 0) throw new Error(`條文沒有「一、」這類款號，無法依款切分：${content.slice(0, 40)}`);
  return { preamble: preamble.join('\n'), clauses };
}

const ARTICLE_PATTERN = /^第 (\d+(?:-\d+)?) 條 ([\s\S]*)$/;
/** 章節標題：編、章、節，以及節底下的「款」（例如勞工職業災害保險及保護法 第 二 章 → 第 四 節 → 第 一 款）。條文裡的「一、」款號沒有開頭空白，不會被當成標題。 */
const HEADING_PATTERN = /^\s+(第\s*\S+\s*(編|章|節|款)\s*.*)$/;
const DELETED_CONTENT = '（刪除）';

/**
 * 把 `LawArticles` 切成一行一個區塊（條文或章節標題）。
 * 條與條之間用 \n，同一條裡的項與項之間用 \r\n，所以只在「前面不是 \r 的 \n」切開。
 */
function splitBlocks(lawArticles: string): string[] {
  const blocks: string[] = [];
  let current = '';
  for (const piece of lawArticles.split('\n')) {
    if (current.endsWith('\r')) {
      current += `\n${piece}`;
    } else {
      if (current !== '') blocks.push(current);
      current = piece;
    }
  }
  if (current !== '') blocks.push(current);
  return blocks;
}

function normalizeContent(raw: string): string {
  return raw
    .split('\r\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
}

/** 把章節標題的多餘空白壓成單一空白，例如「第 四 章  工作時間」→「第 四 章 工作時間」。 */
function normalizeHeading(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * 解析 `LawArticles` 全文。遇到無法辨識的區塊會丟出錯誤，
 * 讓資料格式變動時在同步階段就失敗，而不是寫進錯誤的條文。
 */
export function parseArticles(lawArticles: string): ParsedArticle[] {
  const articles: ParsedArticle[] = [];
  let chapter: string | null = null;
  let section: string | null = null;
  let subsection: string | null = null;
  let order = 0;

  for (const block of splitBlocks(lawArticles)) {
    if (block.trim() === '') continue;

    const heading = HEADING_PATTERN.exec(block);
    if (heading) {
      const title = normalizeHeading(heading[1]);
      const level = heading[2];
      if (level === '款') {
        subsection = title;
      } else if (level === '節') {
        section = title;
        subsection = null;
      } else {
        chapter = title;
        section = null;
        subsection = null;
      }
      continue;
    }

    const article = ARTICLE_PATTERN.exec(block);
    if (!article) {
      throw new Error(`無法辨識的條文區塊：${block.slice(0, 40)}`);
    }

    order += 1;
    const content = normalizeContent(article[2]);
    articles.push({
      articleNo: article[1],
      articleOrder: order,
      chapter: [chapter, section, subsection].filter((part): part is string => part !== null).join(' ') || null,
      content,
      deleted: content === DELETED_CONTENT,
    });
  }

  return articles;
}

/** "20240731" → "2024-07-31"；格式不符時回傳 null。 */
export function formatLawDate(raw: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function buildSourceUrl(lawCode: string, articleNo: string): string {
  const params = new URLSearchParams({ pcode: lawCode, flno: articleNo });
  return `https://law.moj.gov.tw/LawClass/LawSingle.aspx?${params.toString()}`;
}

export function buildSearchText(lawName: string, articleNo: string, chapter: string | null, content: string): string {
  const header = [lawName, `第 ${articleNo} 條`, chapter].filter((part): part is string => part !== null).join(' ');
  return `${header}\n${content}`;
}

/** 把一筆法規切成 chunk：一條一個（SPLIT_BY_CLAUSE 的條文一款一個），排除「（刪除）」的條文。法規名稱去掉日期註記（normalizeLawName）。 */
export function chunkLaw(record: LawRecord): ArticleChunk[] {
  const lawModifiedAt = formatLawDate(record.LawModifiedDate);
  const lawName = normalizeLawName(record.LawName);
  return parseArticles(record.LawArticles)
    .filter((article) => !article.deleted)
    .flatMap((article) => {
      const base = {
        lawCode: record.LawID,
        lawName,
        articleNo: article.articleNo,
        articleOrder: article.articleOrder,
        chapter: article.chapter,
        content: article.content,
        sourceUrl: buildSourceUrl(record.LawID, article.articleNo),
        lawModifiedAt,
      };
      if (!SPLIT_BY_CLAUSE.has(`${record.LawID}:${article.articleNo}`)) {
        return [{ ...base, partNo: 0, searchText: buildSearchText(lawName, article.articleNo, article.chapter, article.content) }];
      }
      const { preamble, clauses } = splitClauses(article.content);
      return clauses.map((clause, index) => ({
        ...base,
        partNo: index + 1,
        searchText: buildSearchText(lawName, article.articleNo, article.chapter, [preamble, clause].filter((text) => text !== '').join('\n')),
      }));
    });
}
