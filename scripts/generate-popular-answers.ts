/**
 * 預先產生熱門問題的回答（PLAN.md §5.4），寫入 data/popular-answers.json。
 *
 *   pnpm popular                                                   全部重新產生
 *   pnpm popular --only=老闆要我加班可以拒絕嗎？ --model=gemini-3.8-flash   只重新產生一題，可指定候選模型，其他題保留
 *
 * 每題走和線上相同的流程（檢索 → LLM），會呼叫 Gemini、花額度，執行前先跟使用者確認。
 * 產生後要人工看過每一題的回答再上線；法規同步有變動時也要重新產生。
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { generateText } from 'ai';
import { CANDIDATE_MODELS, CHAT_MODEL, chatModelSettings, type ChatModelId } from '@/lib/llm';
import { parsePopularAnswers, POPULAR_QUESTIONS, type PopularAnswer } from '@/lib/popular';
import { planAnswer } from '@/lib/rag';

const OUTPUT_FILE = 'data/popular-answers.json';
/** 免費額度有每分鐘請求數上限，每題之間稍等 */
const CALL_DELAY_MS = 4_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const argValue = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

async function main(): Promise<void> {
  process.loadEnvFile('.env.local');
  const only = argValue('only');
  const modelArg = argValue('model') ?? CHAT_MODEL;
  if (!(CANDIDATE_MODELS as readonly string[]).includes(modelArg)) throw new Error(`--model 只能是 ${CANDIDATE_MODELS.join(', ')}，收到 ${modelArg}`);
  const model = modelArg as ChatModelId;
  if (only !== undefined && !POPULAR_QUESTIONS.includes(only)) throw new Error(`--only 不在熱門問題清單裡：${only}`);

  const previous = existsSync(OUTPUT_FILE) ? parsePopularAnswers(JSON.parse(await readFile(OUTPUT_FILE, 'utf8'))) : [];
  const targets = only === undefined ? POPULAR_QUESTIONS : [only];
  const generated = new Map<string, PopularAnswer>();
  for (const [index, question] of targets.entries()) {
    if (index > 0) await sleep(CALL_DELAY_MS);
    const plan = await planAnswer(question);
    if (plan.kind === 'direct') {
      generated.set(question, { question, answer: plan.reply, articles: plan.articles, model: null, generatedAt: new Date().toISOString() });
    } else {
      const { text, totalUsage } = await generateText({ ...chatModelSettings(model), system: plan.system, prompt: plan.prompt });
      generated.set(question, { question, answer: text, articles: plan.articles, model, generatedAt: new Date().toISOString() });
      console.log(`  輸入 ${totalUsage.inputTokens ?? '?'}、輸出 ${totalUsage.outputTokens ?? '?'} tokens`);
    }
    console.log(`${index + 1}/${targets.length} ${question}`);
  }

  // 依熱門問題清單的順序寫回；沒有重新產生的題目保留原本的回答
  const answers = POPULAR_QUESTIONS.map((question) => generated.get(question) ?? previous.find((item) => item.question === question)).filter((item): item is PopularAnswer => item !== undefined);
  await writeFile(OUTPUT_FILE, `${JSON.stringify(answers, null, 2)}\n`, 'utf8');
  console.log(`已寫入 ${OUTPUT_FILE}，請逐題看過回答再上線。`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
