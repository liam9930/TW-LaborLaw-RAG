/**
 * 一則訊息裡有好幾個問題時拆成小題（2026-12-01 使用者決定）：
 * - 前端偵測到兩題以上時，先讓使用者選一題再問（app/components/QuestionPicker.tsx），每次只檢索一個主題
 * - 勞動部問答檢索也用它分題找（lib/retrieve.ts），直接呼叫 API 送多個問題時，不讓一題佔滿問答名額
 * 只用規則判斷，不呼叫模型；純函式，前後端共用。
 */

/** 最多列出幾題 */
export const MAX_QUESTION_PARTS = 3;
/** 小題去掉標點後少於這個字數就不算一題（例如「為什麼？」） */
const MIN_PART_LENGTH = 4;

/** 開頭的連接詞，拆開後去掉 */
const LEADING_CONNECTOR = /^(或者|或是|或|還有|另外|此外|以及|順便問一下|順便問|那麼|那|請問)[，,、\s]*/;
/** 像問句的片段：問號結尾，或有疑問詞 */
const QUESTION_LIKE = /[？?]$|嗎|呢|如何|怎麼|怎樣|多少|幾|是否|可否|能否|可不可以|會不會|有沒有|要不要|為何|為什麼|什麼|哪/;
const EDGE_PUNCTUATION = /^[，,。、；;：:\s]+|[，,、；;：:\s]+$/g;

const contentLength = (text: string): number => text.replace(/[\p{P}\s]/gu, '').length;

/** 依標點、換行、「嗎／呢」後的空白或逗號、句中的「還有」「另外」切成片段，保留句尾的問號。 */
function segments(text: string): string[] {
  const normalized = text
    .replace(/[「」『』"“”]/g, '')
    .replace(/(嗎|呢)[\s，,]+/g, '$1？')
    .replace(/[\s，,]+(還有|另外|此外|順便問)/g, '\n$1');
  return [...normalized.matchAll(/[^？?！!。；;\n]+[？?！!。；;]*/g)].map((match) => match[0].replace(LEADING_CONNECTOR, '').replace(EDGE_PUNCTUATION, '')).filter((part) => contentLength(part) > 0);
}

/**
 * 拆出訊息裡的問題；拆不出兩題以上時回傳空陣列。
 * 不像問句的片段（例如「我是工讀生。」）當作背景，補在每一題前面，讓每一題單獨看也懂。
 */
export function splitQuestions(text: string): string[] {
  const parts = segments(text);
  const isQuestion = (part: string) => contentLength(part) >= MIN_PART_LENGTH && QUESTION_LIKE.test(part);
  const questions = parts.filter(isQuestion);
  if (questions.length < 2) return [];

  const context = parts
    .filter((part) => !isQuestion(part))
    .map((part) => (/[。！!]$/.test(part) ? part : `${part}。`))
    .join('');
  return questions.slice(0, MAX_QUESTION_PARTS).map((question) => `${context}${/[？?]$/.test(question) ? question : `${question}？`}`);
}
