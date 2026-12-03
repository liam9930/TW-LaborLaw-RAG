/**
 * 回答內容正確性評測（PLAN.md §6.1）：held-out 的勞動部題目，網站照線上流程回答，再由評審模型對照勞動部官方答案評分。
 *
 *   pnpm eval judge
 *   EVAL_LABEL=<名稱> pnpm eval judge   結果檔名加上這次改動的名稱
 *
 * 每題各呼叫一次回答模型（CHAT_MODEL）與評審模型（JUDGE_MODEL），會花額度，執行前先跟使用者確認。
 * 官方答案讀 eval/.cache/mol-faq/ 的快取（pnpm eval:questions 下載），不連勞動部網站。
 * 結果寫入 eval/results/<日期>-judge[-<EVAL_LABEL>].json，每題附回答與評審理由，供人工抽查。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { generateText } from 'ai';
import { expect, it } from 'vitest';
import { buildJudgePrompt, buildJudgeSystemPrompt, parseJudgment, summarizeJudgments, type Judgment } from '@/lib/judge';
import { CHAT_MODEL, chatModelSettings, JUDGE_MODEL, judgeModelSettings } from '@/lib/llm';
import { isHeldOut } from '@/lib/mol-faq';
import { planAnswer } from '@/lib/rag';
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

interface Row {
  q: string;
  type: string;
  molId: string;
  answer: string;
  answerKind: 'llm' | 'direct';
  judgment: Judgment | null;
  judgeRaw: string;
  answerTokens?: { input?: number; output?: number };
  judgeTokens?: { input?: number; output?: number; reasoning?: number };
}

it(
  '回答內容正確性（評審對照勞動部官方答案）',
  async () => {
    const questions = (JSON.parse(await readFile('eval/questions.json', 'utf8')) as EvalQuestion[]).filter(
      (question) => question.source === 'mol' && question.expected.length > 0 && isHeldOut(question.molId ?? ''),
    );
    const entries = await loadFaqEntries(createPageLoader('eval/.cache/mol-faq', 'offline'));
    const reference = new Map(entries.map((entry) => [entry.id, entry.answer]));
    const missing = questions.filter((question) => !reference.has(question.molId ?? ''));
    if (missing.length > 0) throw new Error(`缺少官方答案：${missing.map((question) => question.molId).join(', ')}（先跑 pnpm eval:questions）`);

    const date = new Date().toISOString().slice(0, 10);
    const label = process.env.EVAL_LABEL ? `-${process.env.EVAL_LABEL.replace(/[^\w-]/g, '')}` : '';
    const file = `eval/results/${date}-judge${label}.json`;
    await mkdir('eval/results', { recursive: true });

    const rows: Row[] = [];
    const write = async () => {
      const groups = {
        全部: summarizeJudgments(rows.map((row) => row.judgment)),
        原問法: summarizeJudgments(rows.filter((row) => row.type !== 'colloquial').map((row) => row.judgment)),
        口語版: summarizeJudgments(rows.filter((row) => row.type === 'colloquial').map((row) => row.judgment)),
      };
      await writeFile(file, `${JSON.stringify({ date, answerModel: CHAT_MODEL, judgeModel: JUDGE_MODEL, questionCount: questions.length, completed: rows.length, groups, rows }, null, 2)}\n`, 'utf8');
      return groups;
    };

    for (const question of questions) {
      const molId = question.molId ?? '';
      // 1. 照線上流程回答（檢索、直接回覆或呼叫回答模型）
      const plan = await planAnswer(question.q);
      let answer: string;
      let answerTokens: Row['answerTokens'];
      if (plan.kind === 'direct') {
        answer = plan.reply;
      } else {
        await sleep(CALL_DELAY_MS);
        const result = await generateText({ ...chatModelSettings(), system: plan.system, prompt: plan.prompt });
        answer = result.text;
        answerTokens = { input: result.totalUsage.inputTokens, output: result.totalUsage.outputTokens };
      }

      // 2. 評審
      await sleep(CALL_DELAY_MS);
      const judged = await generateText({
        ...judgeModelSettings(),
        system: buildJudgeSystemPrompt(),
        prompt: buildJudgePrompt({ question: question.q, reference: reference.get(molId) ?? '', answer }),
      });
      rows.push({
        q: question.q,
        type: question.type,
        molId,
        answer,
        answerKind: plan.kind,
        judgment: parseJudgment(judged.text),
        judgeRaw: judged.text,
        answerTokens,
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
