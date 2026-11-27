import { POPULAR_QUESTIONS } from '@/lib/popular';
import { Chat } from './components/Chat';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">台灣勞動法規問答</h1>
        <p className="text-zinc-600 dark:text-zinc-400">用日常用語提問，系統會找出相關的勞基法、勞工請假規則與最低工資法條文，回答的每一句都附上條號。</p>
      </header>
      <Chat popularQuestions={POPULAR_QUESTIONS} />
    </main>
  );
}
