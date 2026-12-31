/**
 * 回答品質評測（PLAN.md §6.1）：會呼叫 LLM、花 token，不在每次改動時都跑。
 *
 *   pnpm eval answers                                   比較全部候選模型
 *   EVAL_MODELS=gemini-3.5-flash-lite pnpm eval answers 只跑指定模型
 *   EVAL_LABEL=min-wage-act pnpm eval answers           結果檔名加上這次改動的名稱，避免蓋掉前一次結果
 *   EVAL_FAQ=off pnpm eval answers                      不送勞動部問答（第 9 步「加入問答前」的對照組）
 *   EVAL_INTERP=off pnpm eval answers                   不送勞動部函釋（第 10 步「加入函釋前」的對照組）
 *   EVAL_WAGE=off pnpm eval answers                     不送勞動部最低工資公告（第 14 步「加入公告前」的對照組）
 *   EVAL_PERSPECTIVE=employer,hr pnpm eval answers      只跑老闆、人事單位角度的題目
 *   EVAL_THINKING=medium EVAL_MAX_OUTPUT_TOKENS=4096 pnpm eval answers   回答用指定的思考檔位與輸出上限（思考 token 也算在上限內，要一起調高）
 *
 * 勞動部問答放進資料庫後（第 9 步），只用自擬題與 held-out 的勞動部題目；其餘勞動部題目的答案就在資料庫裡，會直接找到自己的答案。
 * 2026-12-31 起 held-out 也放進資料庫，這組題目同樣會找到自己的答案；之前的結果檔不能直接比較（PLAN.md §6.1）。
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
import { CANDIDATE_MODELS, chatModelSettings, parseMaxOutputTokens, parseThinkingLevel, type ChatModelId } from '@/lib/llm';
import { FAQ_SETTINGS, NO_FAQ } from '@/lib/faq';
import { INTERP_SETTINGS, NO_INTERP } from '@/lib/interp';
import { formatAmount } from '@/lib/minimum-wage';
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
  /** 提問者的角度：employer（老闆）、hr（人事單位）；沒寫的是勞工 */
  perspective?: 'employer' | 'hr';
  /** 最低工資題（第 14 步）：amount 要帶出公告、回答寫出現在生效的金額；upcoming 寫出已公告、還沒生效的金額（問明年的）；none 不該帶出公告 */
  minimumWage?: 'amount' | 'upcoming' | 'none';
}

/** 免費額度有每分鐘請求數上限，每次呼叫 LLM 之間稍等。 */
const CALL_DELAY_MS = 4_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type EvalModel = ChatModelId;
const EVAL_MODEL_CHOICES: readonly string[] = CANDIDATE_MODELS;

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
  /** 呼叫 LLM 到拿到完整回答的時間（毫秒） */
  latencyMs?: number;
  /** 停止原因；length 表示輸出（含思考）超過上限被截斷 */
  finishReason?: string;
}

/** EVAL_THINKING=medium 讓回答用指定的思考檔位（比較思考強度用） */
const thinkingLevel = parseThinkingLevel(process.env.EVAL_THINKING);
const maxOutputTokens = parseMaxOutputTokens(process.env.EVAL_MAX_OUTPUT_TOKENS);

async function answerWith(evalModel: EvalModel, question: string, plan: AnswerPlan): Promise<ModelRun> {
  if (plan.kind === 'direct') return { answer: plan.reply };
  const model = evalModel;
  const startedAt = performance.now();
  const { text, totalUsage, finishReason } = await generateText({ ...chatModelSettings(model, { thinkingLevel, maxOutputTokens }), system: plan.system, prompt: plan.prompt });
  const latencyMs = Math.round(performance.now() - startedAt);
  return { answer: text, model, inputTokens: totalUsage.inputTokens, outputTokens: totalUsage.outputTokens, reasoningTokens: totalUsage.outputTokenDetails.reasoningTokens, latencyMs, finishReason };
}

const average = (values: readonly (number | undefined)[]) => {
  const numbers = values.filter((value): value is number => value !== undefined);
  return numbers.length === 0 ? null : Math.round(numbers.reduce((sum, value) => sum + value, 0) / numbers.length);
};

/**
 * 最低工資題的檢查（PLAN.md §8 第 14 步）：amount 題要送出公告，回答要寫出「現在生效」那一筆的月薪或時薪；
 * upcoming 題（問明年的）要寫出「已公告、還沒生效」那一筆；none 題不該送出公告。回傳 null 表示這題不是最低工資題。
 */
function checkMinimumWage(question: EvalQuestion, plan: AnswerPlan, answer: string): boolean | null {
  if (question.minimumWage === undefined) return null;
  const wages = plan.kind === 'llm' ? plan.wages : [];
  if (question.minimumWage === 'none') return wages.length === 0;
  const target = wages.find((wage) => wage.status === (question.minimumWage === 'upcoming' ? 'upcoming' : 'current'));
  return (
    target !== undefined &&
    (answer.includes(formatAmount(target.monthly)) || answer.includes(String(target.monthly)) || answer.includes(`${target.hourly} 元`) || answer.includes(`${target.hourly}元`))
  );
}

const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(0)}%`);

/** EVAL_PERSPECTIVE=employer,hr 只跑這些角度的題目（勞工角度寫 worker）；沒設定就全部跑。 */
const perspectives = process.env.EVAL_PERSPECTIVE ? process.env.EVAL_PERSPECTIVE.split(',').map((value) => value.trim()) : null;

it('回答品質：引用正確率、拒答正確率', async () => {
  const questions = (JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[]).filter(
    (question) => question.answerEval && (question.molId === undefined || isHeldOut(question.molId)) && (perspectives === null || perspectives.includes(question.perspective ?? 'worker')),
  );
  const faqSettings = process.env.EVAL_FAQ === 'off' ? NO_FAQ : FAQ_SETTINGS;
  const interpSettings = process.env.EVAL_INTERP === 'off' ? NO_INTERP : INTERP_SETTINGS;
  const minimumWage = process.env.EVAL_WAGE !== 'off';
  const models = selectedModels();

  // 1. 每題檢索一次
  const plans: AnswerPlan[] = [];
  for (const question of questions) plans.push(await planAnswer(question.q, { faqSettings, interpSettings, minimumWage }));

  // 2. 每個模型回答每一題；某個模型失敗（額度用完等）時保留已完成的題目並記錄錯誤，每跑完一個模型就寫一次結果檔
  const date = new Date().toISOString().slice(0, 10);
  const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
  const file = `eval/results/${date}-answers${label}.json`;
  await mkdir('eval/results', { recursive: true });
  const report = [];
  for (const model of models) {
    const runs: (ModelRun & AnswerSample & { type: string; kind: AnswerPlan['kind']; penaltyKeys: string[]; faqIds: string[]; interpIds: string[]; minimumWageOk: boolean | null })[] = [];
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
        interpLabels: plan.kind === 'llm' ? plan.interps.map((interp) => interp.label) : [],
        interpIds: plan.kind === 'llm' ? plan.interps.map((interp) => interp.id) : [],
        wageLabels: plan.kind === 'llm' ? plan.wages.map((wage) => wage.label) : [],
        penaltyKeys: plan.articles.filter(isPenaltyArticle).map((article) => articleKey(article.lawName, article.articleNo)),
        minimumWageOk: checkMinimumWage(question, plan, run.answer),
      });
    }
    const llmRuns = runs.filter((run) => run.kind === 'llm');
    const wageRuns = runs.filter((run) => run.minimumWageOk !== null);
    report.push({
      model,
      error,
      completed: `${runs.length}/${questions.length}`,
      summary: summarizeAnswers(runs),
      // 長問題的回答格式：分段、要確認的事、罰則（PLAN.md §8 第 8 步）
      longFormat: summarizeFormat(runs.filter((run) => run.kind === 'llm' && isLongQuestion(run.question)).map((run) => scoreFormat(run.answer, run.retrievedKeys, run.penaltyKeys))),
      // 最低工資題：amount 題送出公告且回答寫出現在生效的金額、none 題沒有送出公告的題數（第 14 步）
      minimumWage: { ok: wageRuns.filter((run) => run.minimumWageOk).length, total: wageRuns.length },
      llmCalls: llmRuns.length,
      avgInputTokens: average(llmRuns.map((run) => run.inputTokens)),
      avgOutputTokens: average(llmRuns.map((run) => run.outputTokens)),
      avgReasoningTokens: average(llmRuns.map((run) => run.reasoningTokens)),
      avgLatencyMs: average(llmRuns.map((run) => run.latencyMs)),
      answers: runs.map((run) => ({ ...run, score: scoreAnswer(run), format: scoreFormat(run.answer, run.retrievedKeys, run.penaltyKeys) })),
    });
    await writeFile(
      file,
      `${JSON.stringify({ date, thinking: thinkingLevel ?? 'default', maxOutputTokens: maxOutputTokens ?? 'default', retrieval: { ...RETRIEVAL_SETTINGS }, faq: faqSettings, interp: interpSettings, minimumWage, models: report }, null, 2)}\n`,
      'utf8',
    );
    if (error) console.error(`${model}：${error}`);
  }

  // 3. 輸出表格並寫入結果檔
  console.table(
    report.map(({ model, completed, summary, longFormat, minimumWage: wageCheck, avgInputTokens, avgOutputTokens, avgReasoningTokens, avgLatencyMs }) => ({
      模型: model,
      完成題數: completed,
      引用正確率: percent(summary.citationAccuracy),
      拒答正確率: percent(summary.refusalAccuracy),
      誤拒率: percent(summary.falseRefusalRate),
      部分查不到: percent(summary.partialRefusalRate),
      引用到預期條號: percent(summary.expectedCitationRate),
      問答標註正確率: percent(summary.faqCitationAccuracy),
      引用問答: percent(summary.faqCitedRate),
      函釋標註正確率: percent(summary.interpCitationAccuracy),
      引用函釋: percent(summary.interpCitedRate),
      公告標註正確率: percent(summary.wageCitationAccuracy),
      引用公告: percent(summary.wageCitedRate),
      最低工資題: `${wageCheck.ok}/${wageCheck.total}`,
      長問題分段: percent(longFormat.sectionedRate),
      要確認的事: percent(longFormat.confirmSectionRate),
      引用罰則: `${percent(longFormat.penaltyCitedRate)}（${longFormat.penaltyProvidedCount} 題有補）`,
      平均輸入: avgInputTokens,
      平均輸出: avgOutputTokens,
      平均思考: avgReasoningTokens,
      平均回答秒數: avgLatencyMs === null ? null : avgLatencyMs / 1000,
    })),
  );
  console.log(`結果已寫入 ${file}`);

  expect(report.filter((entry) => entry.error !== null).map((entry) => `${entry.model}：${entry.error}`)).toEqual([]);
});
