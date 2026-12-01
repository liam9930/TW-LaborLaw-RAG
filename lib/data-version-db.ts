import { cacheLife } from 'next/cache';
import { buildLawVersions, toTaipeiDate, type DataVersion } from '@/lib/data-version';
import { LAWS } from '@/lib/laws';
import { createAdminClient } from '@/lib/supabase';

/**
 * 讀取資料版本（各法規最後修正日期、最近一次同步日期），給說明頁與頁尾用。
 * 快取一小時：同步完不用重新部署，頁面最晚一小時內更新。
 * 讀取失敗時回傳 null（頁面不顯示資料版本，但不影響其他內容）。
 */
export async function getDataVersion(): Promise<DataVersion | null> {
  'use cache';
  cacheLife('hours');
  try {
    const supabase = createAdminClient();
    const [versions, lastRun] = await Promise.all([
      supabase.rpc('law_versions'),
      supabase.from('sync_runs').select('finished_at').eq('source', 'laws').order('finished_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (versions.error) throw new Error(versions.error.message);
    if (lastRun.error) throw new Error(lastRun.error.message);
    return { laws: buildLawVersions(versions.data, LAWS), lawsCheckedAt: toTaipeiDate(lastRun.data?.finished_at) };
  } catch (error) {
    console.error('讀取資料版本失敗：', error instanceof Error ? error.message : error);
    return null;
  }
}
