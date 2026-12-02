import { dailyLlmLimit, hashIp, RATE_LIMITS, type RateLimitKind } from '@/lib/cost-guard';
import { toPgVector } from '@/lib/embed';
import { createAdminClient } from '@/lib/supabase';

/**
 * 成本保護連資料庫的部分（server 端專用，PLAN.md §5.4）。
 * 資料庫出錯時一律放行（fail open）並寫 log：限流壞掉不該讓整個網站不能用，最後還有 Gemini 的每月花費上限擋著。
 */

export type RateLimitResult = 'ok' | 'minute' | 'day';

export async function checkRateLimit(ip: string | null, kind: RateLimitKind): Promise<RateLimitResult> {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!ip || !secret) return 'ok';
  const { perMinute, perDay } = RATE_LIMITS[kind];
  const { data, error } = await createAdminClient().rpc('check_rate_limit', { p_ip_hash: hashIp(ip, secret), p_kind: kind, p_per_minute: perMinute, p_per_day: perDay });
  if (error) {
    console.error('限流檢查失敗：', error.message);
    return 'ok';
  }
  return data === 'minute' || data === 'day' ? data : 'ok';
}

/** 全站當天還有 LLM 額度就記一次並回 true。 */
export async function reserveLlmCall(): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc('reserve_llm_call', { p_per_day: dailyLlmLimit(process.env.DAILY_LLM_LIMIT) });
  if (error) {
    console.error('LLM 每日額度檢查失敗：', error.message);
    return true;
  }
  return data;
}

export async function findCachedAnswer(embedding: readonly number[], sourcesKey: string, minSimilarity: number): Promise<{ answer: string; similarity: number } | null> {
  const { data, error } = await createAdminClient().rpc('use_answer_cache', { query_embedding: toPgVector(embedding), p_sources_key: sourcesKey, p_min_similarity: minSimilarity });
  if (error) {
    console.error('讀取回答快取失敗：', error.message);
    return null;
  }
  return data[0] ?? null;
}

export async function saveCachedAnswer(embedding: readonly number[], sourcesKey: string, answer: string, model: string): Promise<void> {
  const { error } = await createAdminClient()
    .from('answer_cache')
    .insert({ embedding: toPgVector(embedding), sources_key: sourcesKey, answer, model });
  if (error) console.error('寫入回答快取失敗：', error.message);
}
