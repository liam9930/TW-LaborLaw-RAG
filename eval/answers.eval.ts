/**
 * 回答品質評測（PLAN.md §6.1）：會呼叫 LLM、花 token，不在每次改動時都跑。
 *
 *   pnpm eval answers                                   比較全部候選模型
 *   EVAL_MODELS=gemini-3.5-flash-lite pnpm eval answers 只跑指定模型
 *   EVAL_MODELS=routed pnpm eval answers                跟線上一樣依問題長度選模型（chooseChatModel）
 *   EVAL_LABEL=min-wage-act pnpm eval answers           結果檔名加上這次改動的名稱，避免蓋掉前一次結果
 *   EVAL_FAQ=off pnpm eval answers                      不送勞動部問答（第 9 步「加入問答前」的對照組）
 *
 * 勞動部問答放進資料庫後（第 9 步），只用自擬題與 held-out 的勞動部題目；其餘勞動部題目的答案就在資料庫裡，會直接找到自己的答案。
 *
 * 每題只檢索一次，各模型用同一份條文回答，結果寫入 eval/results/<日期>-answers[-<EVAL_LABEL>].json。
 * 「內容正確性」程式抓不到，結果檔保留完整回答供人工抽查。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { generateText } from 'ai';
import { expect, it } from 'vitest';
import { scoreAnswer, scoreFormat, summarizeAnswers, summarizeFormat, type AnswerSample } from '@/lib/answer-metrics';
import { articleKey } from '@/lib/article-ref';
import { isLongQuestion } from '@/lib/chat-request';
import { CANDIDATE_MODELS, chatModelSettings, chooseChatModel, type ChatModelId } from '@/lib/llm';
import { FAQ_SETTINGS, NO_FAQ } from '@/lib/faq';
import { isHeldOut } from '@/lib/mol-faq';
import { isPenaltyArticle } from '@/lib/penalties';
import { planAnswer, type AnswerPlan } from '@/lib/rag';
import { RETRIEVAL_SETTINGS } from '@/lib/retrieval-settings';

interface EvalQuestion {
  q: string;
  expected: string[];
  type: string;
  /** 列入回答評測（PLAN.md §6.1 的 10–15 題） */
  answerEval?: boolean;
  molId?: string;
}

/** 免費額度有每分鐘請求數上限，每次呼叫 LLM 之間稍等。 */
const CALL_DELAY_MS = 4_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** routed = 跟線上一樣，短問題用 Flash-Lite、長問題用 3.8 Flash。 */
const ROUTED = 'routed';
type EvalModel = ChatModelId | typeof ROUTED;
const EVAL_MODEL_CHOICES: readonly string[] = [...CANDIDATE_MODELS, ROUTED];

function selectedModels(): EvalModel[] {
  const raw = process.env.EVAL_MODELS;
  if (!raw) return [...CANDIDATE_MODELS];
  const models = raw.split(',').map((model) => model.trim());
  for (const model of models) {
    if (!EVAL_MODEL_CHOICES.includes(model)) throw new Error(`EVAL_MODELS 只能是 ${EVAL_MODEL_CHOICES.join(', ')}，收到 ${model}`);
  }
  return models as EvalModel[];
}

interface ModelRun {
  answer: string;
  model?: ChatModelId;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
}

async function answerWith(evalModel: EvalModel, question: string, plan: AnswerPlan): Promise<ModelRun> {
  if (plan.kind === 'direct') return { answer: plan.reply };
  const model = evalModel === ROUTED ? chooseChatModel(question) : evalModel;
  const { text, totalUsage } = await generateText({ ...chatModelSettings(model), system: plan.system, prompt: plan.prompt });
  return { answer: text, model, inputTokens: totalUsage.inputTokens, outputTokens: totalUsage.outputTokens, reasoningTokens: totalUsage.outputTokenDetails.reasoningTokens };
}

const average = (values: readonly (number | undefined)[]) => {
  const numbers = values.filter((value): value is number => value !== undefined);
  return numbers.length === 0 ? null : Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
};

const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(0)}%`);

it('回答品質：引用正確率、拒答正確率', async () => {
  const questions = (JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[]).filter(
    (question) => question.answerEval && (question.molId === undefined || isHeldOut(question.molId)),
  );
  const faqSettings = process.env.EVAL_FAQ === 'off' ? NO_FAQ : FAQ_SETTINGS;
  const models = selectedModels();

  // 1. 每題檢索一次
  const plans: AnswerPlan[] = [];
  for (const question of questions) plans.push(await planAnswer(question.q, { faqSettings }));

  // 2. 每個模型回答每一題；某個模型失敗（額度用完等）時保留已完成的題目並記錄錯誤，每跑完一個模型就寫一次結果檔
  const date = new Date().toISOString().slice(0, 10);
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-answers${label}.json`;
  await mkdir('eval/results', { recursive: true });
  const report = [];
  for (const model of models) {
    const runs: (ModelRun & AnswerSample & { type: string; kind: AnswerPlan['kind']; penaltyKeys: string[]; faqIds: string[] })[] = [];
    let error: string | null = null;
    for (const [index, question] of questions.entries()) {
      const plan = plans[index];
      if (plan.kind === 'llm') await sleep(CALL_DELAY_MS);
      let run: ModelRun;
      try {
        run = await answerWith(model, question.q, plan);
      } catch (caught) {
        error = `第 ${index + 1} 題失敗：${caught instanceof Error ? caught.message : String(caught)}`;
        break;
      }
      runs.push({
        ...run,
        question: question.q,
        type: question.type,
        expected: question.expected,
        kind: plan.kind,
        retrievedKeys: plan.articles.map((article) => articleKey(article.lawName, article.articleNo)),
        faqLabels: plan.kind === 'llm' ? plan.faqs.map((faq) => faq.label) : [],
        faqIds: plan.kind === 'llm' ? plan.faqs.map((faq) => faq.id) : [],
        penaltyKeys: plan.articles.filter(isPenaltyArticle).map((article) => articleKey(article.lawName, article.articleNo)),
      });
    }
    const llmRuns = runs.filter((run) => run.kind === 'llm');
    report.push({
      model,
      error,
      completed: `${runs.length}/${questions.length}`,
      summary: summarizeAnswers(runs),
      // 長問題的回答格式：分段、要確認的事、罰則（PLAN.md §8 第 8 步）
      longFormat: summarizeFormat(runs.filter((run) => run.kind === 'llm' && isLongQuestion(run.question)).map((run) => scoreFormat(run.answer, run.retrievedKeys, run.penaltyKeys))),
      llmCalls: llmRuns.length,
      avgInputTokens: average(llmRuns.map((run) => run.inputTokens)),
      avgOutputTokens: average(llmRuns.map((run) => run.outputTokens)),
      avgReasoningTokens: average(llmRuns.map((run) => run.reasoningTokens)),
      answers: runs.map((run) => ({ ...run, score: scoreAnswer(run), format: scoreFormat(run.answer, run.retrievedKeys, run.penaltyKeys) })),
    });
    await writeFile(file, `${JSON.stringify({ date, retrieval: { ...RETRIEVAL_SETTINGS }, faq: faqSettings, models: report }, null, 2)}\n`, 'utf8');
    if (error) console.error(`${model}：${error}`);
  }

  // 3. 輸出表格並寫入結果檔
  console.table(
    report.map(({ model, completed, summary, longFormat, avgInputTokens, avgOutputTokens, avgReasoningTokens }) => ({
      模型: model,
      完成題數: completed,
      引用正確率: percent(summary.citationAccuracy),
      拒答正確率: percent(summary.refusalAccuracy),
      誤拒率: percent(summary.falseRefusalRate),
      部分查不到: percent(summary.partialRefusalRate),
      引用到預期條號: percent(summary.expectedCitationRate),
      問答標註正確率: percent(summary.faqCitationAccuracy),
      引用問答: percent(summary.faqCitedRate),
      長問題分段: percent(longFormat.sectionedRate),
      要確認的事: percent(longFormat.confirmSectionRate),
      引用罰則: `${percent(longFormat.penaltyCitedRate)}（${longFormat.penaltyProvidedCount} 題有補）`,
      平均輸入: avgInputTokens,
      平均輸出: avgOutputTokens,
      平均思考: avgReasoningTokens,
    })),
  );
  console.log(`結果已寫入 ${file}`);

  expect(report.filter((entry) => entry.error !== null).map((entry) => `${entry.model}：${entry.error}`)).toEqual([]);
});
