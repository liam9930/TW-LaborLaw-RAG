/**
 * 回答內容正確性評測（PLAN.md §6.1）：held-out 的勞動部題目，網站照線上流程回答，再由評審模型對照勞動部官方答案評分。
 * 2026-12-31 起這組問答也放進資料庫，結果代表「問到勞動部問答時答得完不完整」；之前的結果檔代表「沒看過的問題」，兩者不能直接比較。
 *
 *   pnpm eval judge
 *   EVAL_LABEL=<名稱> pnpm eval judge   結果檔名加上這次改動的名稱
 *   EVAL_JUDGE_ANSWERS=eval/results/<結果檔>.json pnpm eval judge   沿用結果檔裡的回答，只重新評審（改評審時用，每題只呼叫一次評審模型）
 *   EVAL_THINKING=medium EVAL_MAX_OUTPUT_TOKENS=4096 pnpm eval judge   回答用指定的思考檔位（minimal、low、medium、high）與輸出上限；
 *     思考 token 也算在輸出上限內，調高檔位時要一起調高上限，否則回答會被截斷（沒設定用線上的預設值）
 *
 * 每題各呼叫一次回答模型（CHAT_MODEL）與評審模型（JUDGE_MODEL），會花額度，執行前先跟使用者確認。
 * 評審會拿到回答引用、通過引用檢查的現行條文（2026-12-03 起，避免用修法前的條文判錯）。
 * 官方答案讀 eval/.cache/mol-faq/ 的快取（pnpm eval:questions 下載），不連勞動部網站。
 * 結果寫入 eval/results/<日期>-judge[-<EVAL_LABEL>].json，每題附回答與評審理由，供人工抽查。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { generateText } from 'ai';
import { expect, it } from 'vitest';
import { articleKey } from '@/lib/article-ref';
import type { RetrievedArticle } from '@/lib/chat-types';
import { findCitations } from '@/lib/citations';
import { buildJudgePrompt, buildJudgeSystemPrompt, parseJudgment, summarizeJudgments, type JudgeArticle, type Judgment } from '@/lib/judge';
import { citationName, findLaw } from '@/lib/laws';
import { CHAT_MODEL, chatModelSettings, JUDGE_MODEL, judgeModelSettings, parseMaxOutputTokens, parseThinkingLevel } from '@/lib/llm';
import { isHeldOut } from '@/lib/mol-faq';
import { fetchArticlesByKey, planAnswer } from '@/lib/rag';
import { createPageLoader, loadFaqEntries } from '../scripts/mol-faq-source';

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  source: 'self' | 'mol';
  molId?: string;
}

/** 免費額度有每分鐘請求數上限，每次呼叫 LLM 之間稍等 */
const CALL_DELAY_MS = 4_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 回答引用、而且在這些條文裡的條號，依回答中的順序、不重複 */
function citedArticles(answer: string, articles: readonly RetrievedArticle[]): RetrievedArticle[] {
  const byKey = new Map(articles.map((article) => [articleKey(article.lawName, article.articleNo), article]));
  const keys = [...new Set(findCitations(answer, new Set(byKey.keys())).flatMap((citation) => (citation.verified && citation.key !== null ? [citation.key] : [])))];
  return keys.map((key) => byKey.get(key) as RetrievedArticle);
}

const toJudgeArticle = (article: RetrievedArticle): JudgeArticle => {
  const law = findLaw(article.lawName);
  return { name: `${law ? citationName(law) : article.lawName}第 ${article.articleNo} 條`, content: article.content };
};

interface Row {
  q: string;
  type: string;
  molId: string;
  answer: string;
  answerKind: 'llm' | 'direct';
  /** 送給評審的現行條文（回答引用、通過引用檢查的條號） */
  articleKeys: string[];
  judgment: Judgment | null;
  judgeRaw: string;
  answerTokens?: { input?: number; output?: number; reasoning?: number };
  /** 回答模型的停止原因；length 表示輸出（含思考）超過上限被截斷 */
  answerFinishReason?: string;
  /** 呼叫回答模型到拿到完整回答的時間（毫秒） */
  answerLatencyMs?: number;
  judgeTokens?: { input?: number; output?: number; reasoning?: number };
}

it(
  '回答內容正確性（評審對照勞動部官方答案）',
  async () => {
    const questions = (JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[]).filter(
      (question) => question.source === 'mol' && question.expected.length > 0 && isHeldOut(question.molId ?? ''),
    );
    const entries = await loadFaqEntries(createPageLoader('eval/.cache/mol-faq', 'offline'), { complete: false });
    const reference = new Map(entries.map((entry) => [entry.id, entry.answer]));
    const missing = questions.filter((question) => !reference.has(question.molId ?? ''));
    if (missing.length > 0) throw new Error(`缺少官方答案：${missing.map((question) => question.molId).join(', ')}（先跑 pnpm eval:questions）`);

    const date = new Date().toISOString().slice(0, 10);
    const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
    const file = `eval/results/${date}-judge${label}.json`;
    const thinkingLevel = parseThinkingLevel(process.env.EVAL_THINKING);
    const maxOutputTokens = parseMaxOutputTokens(process.env.EVAL_MAX_OUTPUT_TOKENS);
    await mkdir('eval/results', { recursive: true });

    // 沿用之前的回答時，條文依回答裡解析得到法規的條號從資料庫取（之前的結果檔沒有存檢索結果；線上引用正確率 100%）
    const reuseFile = process.env.EVAL_JUDGE_ANSWERS;
    const previous = reuseFile ? new Map((JSON.parse(await readFile(reuseFile, 'utf8')) as { rows: Row[] }).rows.map((row) => [`${row.molId}|${row.q}`, row])) : null;

    const rows: Row[] = [];
    const write = async () => {
      const groups = {
        全部: summarizeJudgments(rows.map((row) => row.judgment)),
        原問法: summarizeJudgments(rows.filter((row) => row.type !== 'colloquial').map((row) => row.judgment)),
        口語版: summarizeJudgments(rows.filter((row) => row.type === 'colloquial').map((row) => row.judgment)),
      };
      await writeFile(
        file,
        `${JSON.stringify({ date, answerModel: CHAT_MODEL, answerThinking: thinkingLevel ?? 'default', answerMaxOutputTokens: maxOutputTokens ?? 'default', judgeModel: JUDGE_MODEL, answersFrom: reuseFile ?? null, questionCount: questions.length, completed: rows.length, groups, rows }, null, 2)}\n`,
        'utf8',
      );
      return groups;
    };

    for (const question of questions) {
      const molId = question.molId ?? '';
      // 1. 照線上流程回答（檢索、直接回覆或呼叫回答模型），或沿用之前的回答
      let answer: string;
      let answerKind: Row['answerKind'];
      let answerTokens: Row['answerTokens'];
      let answerFinishReason: Row['answerFinishReason'];
      let answerLatencyMs: Row['answerLatencyMs'];
      let articles: RetrievedArticle[];
      const reused = previous?.get(`${molId}|${question.q}`);
      if (previous !== null) {
        if (reused === undefined) throw new Error(`${reuseFile} 沒有這題的回答：${question.q}`);
        ({ answer, answerKind, answerTokens, answerFinishReason, answerLatencyMs } = reused);
        const keys = [...new Set(findCitations(answer, new Set()).flatMap((citation) => (citation.key === null ? [] : [citation.key])))];
        articles = await fetchArticlesByKey(keys);
      } else {
        const plan = await planAnswer(question.q);
        answerKind = plan.kind;
        articles = plan.articles;
        if (plan.kind === 'direct') {
          answer = plan.reply;
        } else {
          await sleep(CALL_DELAY_MS);
          const startedAt = performance.now();
          const result = await generateText({ ...chatModelSettings(CHAT_MODEL, { thinkingLevel, maxOutputTokens }), system: plan.system, prompt: plan.prompt });
          answerLatencyMs = Math.round(performance.now() - startedAt);
          answer = result.text;
          answerFinishReason = result.finishReason;
          answerTokens = { input: result.totalUsage.inputTokens, output: result.totalUsage.outputTokens, reasoning: result.totalUsage.outputTokenDetails.reasoningTokens };
        }
      }
      const cited = citedArticles(answer, articles);

      // 2. 評審
      await sleep(CALL_DELAY_MS);
      const judged = await generateText({
        ...judgeModelSettings(),
        system: buildJudgeSystemPrompt(),
        prompt: buildJudgePrompt({ question: question.q, reference: reference.get(molId) ?? '', answer, articles: cited.map(toJudgeArticle) }),
      });
      rows.push({
        q: question.q,
        type: question.type,
        molId,
        answer,
        answerKind,
        articleKeys: cited.map((article) => articleKey(article.lawName, article.articleNo)),
        judgment: parseJudgment(judged.text),
        judgeRaw: judged.text,
        answerTokens,
        answerFinishReason,
        answerLatencyMs,
        judgeTokens: { input: judged.totalUsage.inputTokens, output: judged.totalUsage.outputTokens, reasoning: judged.totalUsage.outputTokenDetails.reasoningTokens },
      });
      await write();
    }

    const groups = await write();
    const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(0)}%`);
    console.table(
      Object.entries(groups).map(([name, summary]) => ({
        題組: name,
        題數: summary.count,
        正確: percent(summary.rates.correct),
        部分正確: percent(summary.rates.partial),
        錯誤: percent(summary.rates.incorrect),
        整題拒答: percent(summary.rates.refused),
        有錯誤陳述: percent(summary.withErrorsRate),
        無法解析: summary.unparsed,
      })),
    );
    console.log(`結果已寫入 ${file}`);

    expect(rows).toHaveLength(questions.length);
    // 84 題各兩次 LLM 呼叫（評審思考檔位 high），可能超過預設的 30 分鐘
  },
  90 * 60 * 1000,
);
