import Link from 'next/link';
import { getDataVersion } from '@/lib/data-version-db';

/** 說明頁「資料版本」區塊（Server Component）：各法規的最後修正日期與最近一次核對日期。 */
export async function DataVersionSection() {
  const version = await getDataVersion();
  return (
    <section id="data-version" className="flex scroll-mt-6 flex-col gap-2">
      <h2 className="text-lg font-medium">資料版本</h2>
      {version === null ? (
        <p>暫時無法讀取資料版本。</p>
      ) : (
        <>
          <p>
            法規條文最後核對：{version.lawsCheckedAt ?? '尚無紀錄'}
            。核對時會重新抓取全部法規，有修正的條文會一併更新。修正日期以歐噴資料庫轉載的法務部資料為準，法務部公布新修正後，可能要過幾天這裡才會更新。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">法規</th>
                  <th className="py-2 pr-4 font-medium">最後修正日期</th>
                  <th className="py-2 font-medium">收錄條數</th>
                </tr>
              </thead>
              <tbody>
                {version.laws.map((law) => (
                  <tr key={law.code} className="border-b border-zinc-100 dark:border-zinc-900">
                    <td className="py-2 pr-4">
                      <a href={`https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=${law.code}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                        {law.name}
                      </a>
                    </td>
                    <td className="py-2 pr-4 tabular-nums">{law.modifiedAt ?? '—'}</td>
                    <td className="py-2 tabular-nums">{law.articleCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** 頁尾的「最後核對」一行（Server Component）；讀不到或還沒有紀錄時不顯示。 */
export async function LastCheckedNote() {
  const version = await getDataVersion();
  if (!version?.lawsCheckedAt) return null;
  return (
    <p>
      法規條文最後核對：{version.lawsCheckedAt}（
      <Link href="/about#data-version" className="underline underline-offset-2">
        各法規修正日期
      </Link>
      ）
    </p>
  );
}
