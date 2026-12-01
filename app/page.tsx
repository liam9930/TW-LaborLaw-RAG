import { LAWS } from '@/lib/laws';
import { POPULAR_QUESTIONS } from '@/lib/popular';
import { Chat } from './components/Chat';
import { Magpie } from './components/Magpie';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 pt-8 sm:pt-12">
      <header className="flex items-center gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <h1 className="text-[28px] leading-snug font-black sm:text-4xl sm:leading-snug">
            有勞動法規的問題，
            <br />
            小鵲幫你找條文。
          </h1>
          <p className="leading-7 text-muted">
            員工、主管、人資都能用。用日常用語提問，系統會從 {LAWS.length} 部台灣勞動法規（勞基法、勞工請假規則、性別平等工作法、勞保、就保、勞退、職災保險等）找出相關條文，回答的每一句都附上條號。
          </p>
        </div>
        <Magpie pose="idle" animated className="hidden w-44 shrink-0 sm:block md:w-52" />
      </header>
      <TailDivider />
      <Chat popularQuestions={POPULAR_QUESTIONS} />
    </main>
  );
}

/** 分隔線：藍、黑、白，同藍鵲尾羽末端 */
function TailDivider() {
  return (
    <div aria-hidden="true" className="flex items-center">
      <div className="h-1.5 flex-1 rounded-l-full bg-primary" />
      <div className="h-1.5 w-2.5 bg-foreground" />
      <div className="h-1.5 w-5 rounded-r-full bg-surface ring-1 ring-line ring-inset" />
    </div>
  );
}
