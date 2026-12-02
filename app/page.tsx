import type { Metadata } from 'next';
import { LAWS } from '@/lib/laws';
import { POPULAR_QUESTIONS } from '@/lib/popular';
import { SHARED_OPEN_GRAPH, SITE_DESCRIPTION, SITE_TITLE, webApplicationJsonLd } from '@/lib/site';
import { Chat } from './components/Chat';
import { HeroMagpie } from './components/HeroMagpie';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
  openGraph: { ...SHARED_OPEN_GRAPH, url: '/', title: SITE_TITLE, description: SITE_DESCRIPTION },
};

export default function Home() {
  return (
    <main className="home-main mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 sm:pt-12">
      {/* 手機寬度：淡藍底首屏貼著頁首、小鵲站在尾羽色帶上；640px 以上維持原本的白底與右側小鵲。
          送出第一題、小鵲飛走後，首屏（.hero-fold）收起，換成一行標語（.hero-tagline），見 globals.css */}
      <div className="flex flex-col">
        {/* 手機寬度的滿版淡藍底：負邊距放在外層，收起時 overflow: hidden 才不會把底色裁成內縮的方塊 */}
        <div className="hero-fold -mx-4 sm:mx-0">
          <div>
            <header className="flex flex-col gap-3 bg-primary-tint px-4 pt-4 sm:mb-8 sm:flex-row sm:items-center sm:gap-6 sm:bg-transparent sm:px-0 sm:pt-0">
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <h1 className="text-[28px] leading-snug font-black text-primary-strong sm:text-4xl sm:leading-snug sm:text-foreground">
                  有勞動法規的問題，
                  <br />
                  小鵲幫你找條文。
                </h1>
                <p className="leading-7 text-muted sm:hidden">員工、主管、人資都能用，用日常用語問就好。</p>
                <p className="hidden leading-7 text-muted sm:block">
                  員工、主管、人資都能用。用日常用語提問，系統會從 {LAWS.length}{' '}
                  部台灣勞動法規（勞基法、勞工請假規則、性別平等工作法、勞保、就保、勞退、職災保險等）找出相關條文，回答的每一句都附上條號。
                </p>
              </div>
              <div className="flex items-end justify-between sm:contents">
                {/* 打勾清單而不是膠囊：白底圓角膠囊留給可以點的熱門問題，避免看起來像按鈕 */}
                <ul className="flex flex-col items-start gap-1.5 pb-7 text-sm font-bold text-primary-strong sm:hidden">
                  <li className="flex items-center gap-1.5">
                    <CheckIcon />
                    {LAWS.length} 部台灣勞動法規
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckIcon />
                    每一句都附條號
                  </li>
                </ul>
                <HeroMagpie className="relative z-10 -mr-2 -mb-4 w-40 shrink-0 sm:mr-0 sm:mb-0 sm:w-44 md:w-52" />
              </div>
            </header>
          </div>
        </div>
        {/* 標語跟上面的 h1 同一句，只給看得到的人看；螢幕閱讀器仍讀 h1 */}
        <div className="hero-tagline -mx-4 sm:mx-0" aria-hidden="true">
          <div>
            <p className="bg-primary-tint px-4 pt-0.5 pb-3 text-[15px] leading-normal font-black text-primary-strong sm:bg-transparent sm:px-0 sm:pt-0 sm:pb-4 sm:text-xl sm:text-foreground">
              有勞動法規的問題，小鵲幫你找條文。
            </p>
          </div>
        </div>
        <TailDivider />
      </div>
      <Chat popularQuestions={POPULAR_QUESTIONS} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: webApplicationJsonLd() }} />
    </main>
  );
}

/** 首屏清單的勾勾，純裝飾 */
function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 text-primary">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 分隔線：藍、黑、白，同藍鵲尾羽末端；手機寬度滿版、加粗，當首屏的底邊 */
function TailDivider() {
  return (
    <div aria-hidden="true" className="-mx-4 flex items-center sm:mx-0">
      <div className="h-2 flex-1 bg-primary sm:h-1.5 sm:rounded-l-full" />
      <div className="h-2 w-3.5 bg-foreground sm:h-1.5 sm:w-2.5" />
      <div className="h-2 w-7 bg-surface sm:h-1.5 sm:w-5 sm:rounded-r-full sm:ring-1 sm:ring-line sm:ring-inset" />
    </div>
  );
}
