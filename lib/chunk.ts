import type { LawRecord } from '@/lib/law-record';

/** 從 `LawArticles` 解析出的一條條文（尚未加上法規資訊）。 */
export interface ParsedArticle {
  /** 條號，例如 "32"、"32-1" */
  articleNo: string;
  /** 在原文中的順序（從 1 開始，刪除的條文也佔一個位置） */
  articleOrder: number;
  /** 所屬章（與節），例如「第 四 章 工作時間、休息、休假」；沒有分章的法規為 null */
  chapter: string | null;
  /** 條文本文（不含「第 X 條」開頭），項與項之間用 \n 分隔 */
  content: string;
  /** 是否為「（刪除）」的條文 */
  deleted: boolean;
}

/** 寫進資料庫的一個 chunk（一條一個），對應 PLAN.md §4.2 的 `law_articles`。 */
export interface ArticleChunk {
  lawCode: string;
  lawName: string;
  articleNo: string;
  articleOrder: number;
  chapter: string | null;
  content: string;
  /** 法規名稱 + 條號 + 章節 + 本文，用於 embedding 與關鍵字檢索 */
  searchText: string;
  /** 法務部單條原文連結 */
  sourceUrl: string;
  /** 法規最後異動日期，格式 "YYYY-MM-DD"；原始資料無效時為 null */
  lawModifiedAt: string | null;
}

const ARTICLE_PATTERN = /^第 (\d+(?:-\d+)?) 條 ([\s\S]*)$/;
const HEADING_PATTERN = /^\s+(第\s*\S+\s*(編|章|節)\s*.*)$/;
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
  let order = 0;

  for (const block of splitBlocks(lawArticles)) {
    if (block.trim() === '') continue;

    const heading = HEADING_PATTERN.exec(block);
    if (heading) {
      const title = normalizeHeading(heading[1]);
      const level = heading[2];
      if (level === '節') {
        section = title;
      } else {
        chapter = title;
        section = null;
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
      chapter: [chapter, section].filter((part): part is string => part !== null).join(' ') || null,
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

/** 把一筆法規切成 chunk：一條一個，排除「（刪除）」的條文。 */
export function chunkLaw(record: LawRecord): ArticleChunk[] {
  const lawModifiedAt = formatLawDate(record.LawModifiedDate);
  return parseArticles(record.LawArticles)
    .filter((article) => !article.deleted)
    .map((article) => ({
      lawCode: record.LawID,
      lawName: record.LawName,
      articleNo: article.articleNo,
      articleOrder: article.articleOrder,
      chapter: article.chapter,
      content: article.content,
      searchText: buildSearchText(record.LawName, article.articleNo, article.chapter, article.content),
      sourceUrl: buildSourceUrl(record.LawID, article.articleNo),
      lawModifiedAt,
    }));
}
