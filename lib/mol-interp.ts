import { articleKey } from '@/lib/article-ref';

/**
 * 勞動部函釋（PLAN.md §8 第 10 步）的解析（純函式）：勞動法令查詢系統每條的相關函釋清單、函釋詳細頁，
 * 以及放進資料庫的資料。抓取在 scripts/mol-interp-source.ts。
 */

export const MOL_LAW_ORIGIN = 'https://laws.mol.gov.tw';

/** 勞動法令查詢系統的法規代碼（收錄的 9 部法規；用來把「相關法條」對到條號） */
export const MOL_LAW_IDS: Readonly<Record<string, string>> = {
  勞動基準法: 'FL014930',
  勞動基準法施行細則: 'FL014931',
  勞工請假規則: 'FL014935',
  最低工資法: 'FL102659',
  性別平等工作法: 'FL015149',
  勞工職業災害保險及保護法: 'FL096423',
  勞工保險條例: 'FL014980',
  就業保險法: 'FL023221',
  勞工退休金條例: 'FL030634',
};

/** 要抓相關函釋的法規（2026-12-01 使用者決定：先收這 4 部，評測有效再擴充） */
export const INTERP_SOURCE_LAWS: readonly string[] = ['勞動基準法', '勞動基準法施行細則', '勞工請假規則', '最低工資法'];

const LAW_NAME_BY_MOL_ID: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(MOL_LAW_IDS).map(([name, id]) => [id, name]));

/** 解碼 HTML 實體（這個網站的中文多半寫成 &#21214; 這種數字實體）。 */
export function decodeHtml(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[豈-﫿]/g, (char) => char.normalize('NFKC'));
}

const stripTags = (html: string) => decodeHtml(html.replace(/<[^>]+>/g, ''));
/** 一般欄位：去掉標籤、所有空白縮成一個 */
const cellText = (html: string) => stripTags(html).replace(/\s+/g, ' ').trim();

/** 「民國 115 年 01 月 09 日」→「2026-01-09」 */
export function rocDateToIso(text: string): string | null {
  const match = /民國\s*(\d+)\s*年\s*(\d+)\s*月\s*(\d+)\s*日/.exec(text);
  if (!match) return null;
  const [, year, month, day] = match;
  return `${Number(year) + 1911}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** 公文段落的開頭：主旨、說明、一、（一）、1. 等 */
const PARAGRAPH_START = /^(主\s*旨|說\s*明|正\s*本|副\s*本|附\s*件|[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\(?\d+[.)、])/;

/**
 * <pre> 裡固定寬度換行的公文 → 段落文字：同一段的換行接起來（中文不加空格），段落開頭另起一行；
 * 標籤「主    旨：」縮成「主旨：」，「第 4  條」的連續空白縮成一個。
 */
export function joinWrappedText(text: string): string {
  const paragraphs: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') continue;
    if (paragraphs.length === 0 || PARAGRAPH_START.test(line)) paragraphs.push(line);
    else paragraphs[paragraphs.length - 1] += line;
  }
  return paragraphs
    .map((paragraph) =>
      paragraph
        .replace(/^(主|說|正|副|附)\s+(旨|明|本|件)\s*：/, '$1$2：')
        .replace(/ {2,}/g, ' ')
        .trim(),
    )
    .join('\n');
}

export interface InterpListItem {
  /** 發文字號全文，例如「勞動條 2字第 1140149454 號函」 */
  docNo: string;
  /** 文號（數字部分），用來組固定連結 */
  number: string;
  /** 字別，例如「勞動條 2」「（89）台勞動二」；同一個文號可能對到不同字別的函釋，固定連結要一起帶 */
  designation: string;
  issuedOn: string | null;
  abolished: boolean;
  subject: string;
}

export interface InterpListPage {
  total: number;
  pageCount: number;
  items: InterpListItem[];
}

/** 每條的相關函釋清單（FLAWDOC02），一頁 20 筆。 */
export function parseInterpList(html: string): InterpListPage {
  const info = /共\s*(\d+)\s*筆\s*第\s*\d+\s*\/\s*(\d+)\s*頁/.exec(stripTags(html).replace(/\s+/g, ' '));
  const items: InterpListItem[] = [];
  for (const [block] of html.matchAll(/<div class="col-serial">[\s\S]*?(?=<div class="col-serial">|<div id="cph_content_rptE_pagerBottom|$)/g)) {
    const title = /hlkTitle_\d+"[^>]*>([\s\S]*?)<\/a>/.exec(block);
    if (!title) continue;
    const docNo = cellText(title[1]);
    const subject = /要　　旨：<\/div>\s*<div class="col-td">\s*<pre>([\s\S]*?)<\/pre>/.exec(block);
    const date = /發文日期：<\/div>\s*<div class="col-td">([\s\S]*?)<\/div>/.exec(block);
    items.push({
      docNo,
      number: /第\s*([0-9A-Za-z]+)\s*號/.exec(docNo)?.[1] ?? '',
      designation: designationOf(docNo),
      issuedOn: date ? rocDateToIso(cellText(date[1])) : null,
      abolished: /class="fei">廢</.test(block),
      subject: subject ? joinWrappedText(decodeHtml(subject[1])) : '',
    });
  }
  return { total: info ? Number(info[1]) : items.length, pageCount: info ? Number(info[2]) : 1, items };
}

export interface RelatedLaw {
  /** 勞動法令查詢系統的法規代碼 */
  molLawId: string;
  lawName: string;
  articleNos: string[];
}

export interface InterpDetail {
  /** 唯一識別：發文日期 + 文號，例如「2026-01-09:1140149454」 */
  id: string;
  number: string;
  designation: string;
  issuer: string;
  docNo: string;
  issuedOn: string | null;
  abolished: boolean;
  dataSource: string;
  related: RelatedLaw[];
  subject: string;
  /** 主旨、說明（不含正本、副本） */
  body: string;
  /** 同一個文號查到幾筆（大於 1 時要用 recordNo 區分） */
  recordCount: number;
}

const field = (html: string, label: string): string | null => {
  const match = new RegExp(`<td class=['"]th['"]>${label}：</td>\\s*<td>([\\s\\S]*?)</td>`).exec(html);
  return match ? match[1] : null;
};

/** 函釋詳細頁（FLAWDOC03）。 */
export function parseInterpDetail(html: string): InterpDetail {
  const link = /name="ctl00\$cph_content\$FDLink" id="cph_content_FDLink" value="([^"]*)"/.exec(html);
  if (!link) throw new Error('頁面格式不符：找不到 FDLink');
  // FDLink：類別,機關代碼,字別,文號,發文日期（西元 yyyymmdd）
  const [, , designation = '', number, ymd] = decodeHtml(link[1]).split(',');
  if (!number || !/^\d{8}$/.test(ymd)) throw new Error(`頁面格式不符：FDLink ${link[1]}`);
  const issuedOn = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

  const docNoHtml = field(html, '發文字號') ?? '';
  const related: RelatedLaw[] = [];
  for (const [, molLawId, text] of html.matchAll(/<a rel="TIL" href="[^"]*[?&]id=(FL\d+)[^"]*">([\s\S]*?)<\/a>/g)) {
    const label = cellText(text);
    const articles = /第\s*([0-9、\s-]+?)\s*條/.exec(label)?.[1] ?? '';
    related.push({
      molLawId,
      lawName: label.replace(/\s*第[\s\S]*$/, ''),
      articleNos: articles
        .split('、')
        .map((no) => no.trim())
        .filter((no) => no !== ''),
    });
  }
  const subject = /要　　旨：<\/td>\s*<td><pre>([\s\S]*?)<\/pre>/.exec(html);
  const body = /class='fint-pre'><pre>([\s\S]*?)<\/pre>/.exec(html);
  const count = /共\s*(\d+)\s*筆\s*\/\s*現在第/.exec(stripTags(html).replace(/\s+/g, ' '));
  const bodyText = body ? joinWrappedText(decodeHtml(body[1])) : '';
  return {
    id: `${issuedOn}:${number}`,
    number,
    designation: designation.trim(),
    issuer: cellText(field(html, '發文單位') ?? ''),
    docNo: cellText(docNoHtml.replace(/<span[^>]*class="fei"[^>]*>[\s\S]*?<\/span>/, '')),
    issuedOn,
    abolished: /class="fei">廢</.test(docNoHtml),
    dataSource: cellText(field(html, '資料來源') ?? ''),
    related,
    subject: subject ? joinWrappedText(decodeHtml(subject[1])) : '',
    body: bodyText
      .split('\n')
      .filter((line) => !/^(正本|副本)：/.test(line))
      .join('\n'),
    recordCount: count ? Number(count[1]) : 1,
  };
}

/** 條文的相關函釋清單網址。 */
export const interpListPath = (molLawId: string, articleNo: string, page: number) => `/FLAW/FLAWDOC02.aspx?rtype=${encodeURIComponent('E/0/行政函釋')}&id=${molLawId}&flno=${articleNo}&page=${page}`;

/**
 * 用文號查函釋的類別：行政函釋不用加參數；「令」屬於解釋令（mode=007），少數屬於實質法規命令（mode=002）。
 * 用錯類別時頁面是空的（isEmptyDetail）。
 */
export const INTERP_MODES = [null, '007', '002'] as const;
export type InterpMode = (typeof INTERP_MODES)[number];

/** 用字別與文號查函釋（固定連結；同一字別文號還有多筆時用 recordNo 區分）。只用文號會查到別的字別的函釋。 */
export const interpDetailPath = (designation: string, number: string, recordNo = 1, mode: InterpMode = null) =>
  `/FLAW/FLAWDOC03.aspx?datatype=etype${designation ? `&N1=${encodeURIComponent(designation)}` : ''}&N2=${number}&cnt=1${mode ? `&mode=${mode}` : ''}&now=1&lnabndn=1&recordno=${recordNo}`;

/** 發文字號 → 字別：「（89）台勞動二字第 0021799 號」→「（89）台勞動二」，「勞動條 2字第 1140149454 號函」→「勞動條 2」 */
export function designationOf(docNo: string): string {
  return /^(.*?)字第/.exec(docNo.replace(/^廢\s*/, ''))?.[1].trim() ?? '';
}

/** 用文號查不到（類別不對）時，詳細頁的 FDLink 沒有值。 */
export const isEmptyDetail = (html: string) => !/id="cph_content_FDLink" value="[^"]+"/.test(html);

/** 對方網站的錯誤頁（HTTP 200，內容是錯誤訊息），不能存進快取。 */
export const isErrorPage = (html: string) => html.includes('系統發生非預期錯誤');

/** 放進資料庫的一筆函釋（對應 mol_interpretations 表）。 */
export interface MolInterpRecord {
  id: string;
  docNo: string;
  issuer: string;
  issuedOn: string | null;
  subject: string;
  body: string;
  /** 相關法條中收錄的條文，articleKey 格式（「勞動基準法:24」） */
  relatedKeys: string[];
  searchText: string;
  sourceUrl: string;
}

/** embedding 只取說明前面這麼多字（公文的重點多在要旨與主旨） */
export const INTERP_EMBED_BODY_CHARS = 600;

export function buildInterpSearchText(subject: string, body: string, relatedKeys: readonly string[]): string {
  const laws = relatedKeys.map((key) => key.replace(':', '第') + '條').join('、');
  return [`勞動部函釋${laws ? `｜${laws}` : ''}`, `要旨：${subject}`, body.slice(0, INTERP_EMBED_BODY_CHARS)].join('\n');
}

/** 相關法條 → 收錄法規的 articleKey（不在收錄法規裡的略過）。 */
export function relatedArticleKeys(related: readonly RelatedLaw[]): string[] {
  const keys: string[] = [];
  for (const law of related) {
    const lawName = LAW_NAME_BY_MOL_ID[law.molLawId];
    if (!lawName) continue;
    for (const no of law.articleNos) {
      const key = articleKey(lawName, no);
      if (!keys.includes(key)) keys.push(key);
    }
  }
  return keys;
}

export type InterpExcludeReason = 'abolished' | 'empty';

/** 要放進資料庫的函釋：排除廢止的、沒有要旨與內文的。detail 與它在同一文號查詢結果中的序號、類別一起傳入。 */
export function buildInterpRecords(details: readonly { detail: InterpDetail; recordNo: number; mode: InterpMode }[]): {
  records: MolInterpRecord[];
  excluded: { id: string; reason: InterpExcludeReason }[];
} {
  const records: MolInterpRecord[] = [];
  const excluded: { id: string; reason: InterpExcludeReason }[] = [];
  for (const { detail, recordNo, mode } of details) {
    if (detail.abolished) excluded.push({ id: detail.id, reason: 'abolished' });
    else if (detail.subject === '' && detail.body === '') excluded.push({ id: detail.id, reason: 'empty' });
    else {
      const relatedKeys = relatedArticleKeys(detail.related);
      records.push({
        id: detail.id,
        docNo: detail.docNo,
        issuer: detail.issuer,
        issuedOn: detail.issuedOn,
        subject: detail.subject,
        body: detail.body,
        relatedKeys,
        searchText: buildInterpSearchText(detail.subject, detail.body, relatedKeys),
        sourceUrl: `${MOL_LAW_ORIGIN}${interpDetailPath(detail.designation, detail.number, recordNo, mode)}`,
      });
    }
  }
  return { records, excluded };
}
