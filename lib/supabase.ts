import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

let cachedClient: SupabaseClient<Database> | null = null;

/**
 * 使用 secret key 的 Supabase client，會繞過 RLS。
 * 只能在 server 端（Route Handler、scripts）使用，絕對不可被打包到瀏覽器。
 * 同一個 process 共用一個 client（一次提問會呼叫 6–8 次，不必每次重建）；client 不存使用者狀態（persistSession: false），共用是安全的。
 */
export function createAdminClient(): SupabaseClient<Database> {
  if (cachedClient) return cachedClient;
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error('缺少環境變數 SUPABASE_URL 或 SUPABASE_SECRET_KEY（請設定在 .env.local）');
  }
  cachedClient = createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}
