import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';

/**
 * 使用 secret key 的 Supabase client，會繞過 RLS。
 * 只能在 server 端（Route Handler、scripts）使用，絕對不可被打包到瀏覽器。
 */
export function createAdminClient(): SupabaseClient<Database> {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error('缺少環境變數 SUPABASE_URL 或 SUPABASE_SECRET_KEY（請設定在 .env.local）');
  }
  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
