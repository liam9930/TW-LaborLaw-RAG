'use client';

import { useChat } from '@ai-sdk/react';
import type { Driver } from 'driver.js';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { answerOutcome, type AnswerOutcome } from '@/lib/answer-state';
import type { ChatUIMessage } from '@/lib/chat-types';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { splitQuestions } from '@/lib/question-split';
import { TOUR_DEMO_QUESTION, type TourFlow } from '@/lib/tour';
import { StoppedNotice } from './AnswerActions';
import { analyzeMessage, AssistantMessage, messageText, sourcesId } from './AssistantMessage';
import { StopIcon } from './icons';
import { PERCH_DEPART_MS, PERCH_RETURN_MS, PerchedMagpie, SourcesToast, type PerchPhase } from './InputMagpie';
import { getHeroPresent, setTyping, subscribeHeroPresence, summonHero } from './magpie-bus';
import { PendingAnswer } from './PendingAnswer';
import { QuestionPicker } from './QuestionPicker';
import { ScreenshotUpload } from './ScreenshotUpload';
import { hasAnswerToShow, startAnswerTour, startInputTour } from './tour';
import { requestTour, TOUR_EVENT, TOUR_PARAM } from './tour-bus';

/** 動畫用的時間點（和 document.timeline 同一個時間軸）；只在事件處理裡呼叫 */
const now = () => performance.now();

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface ToastState {
  count: number;
  onlyArticles: boolean;
  targetId: string;
}

/** 提示顯示多久後收起，小鵲同時放下卡片回到待機 */
const TOAST_MS = 6000;
/** 回答太快時（熱門問題、條號直查），小鵲至少離開這麼久才飛回來，看得出「去找了一趟」 */
const MIN_AWAY_MS = 300;
/** 示範題回答完成後，等小鵲飛回來、卡片落下再開始導覽第二段 */
const TOUR_ANSWER_DELAY_MS = 600;
/** 導覽打出示範題時，每個字間隔多久 */
const TOUR_TYPE_MS = 140;

/** 輸入框 + 對話區。熱門問題清單由 Server Component 傳入，還沒有對話時顯示成按鈕。 */
export function Chat({ popularQuestions }: { popularQuestions: readonly string[] }) {
  const [input, setInput] = useState('');
  /** 更新輸入框，同時告訴首頁小鵲有沒有在打字 */
  function updateInput(value: string) {
    setInput(value);
    setTyping(value.trim() !== '');
  }
  /** 偵測到好幾個問題時，等使用者選題（原本的文字與拆出的問題） */
  const [picker, setPicker] = useState<{ original: string; questions: string[] } | null>(null);
  /** 選題後還沒問的問題，顯示在輸入框上方，可以接著問 */
  const [pending, setPending] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 輸入框上的小鵲（PLAN.md §8 第 11 步分鏡 1） */
  const [phase, setPhase] = useState<PerchPhase>('idle');
  const [carrying, setCarrying] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const timers = useRef<number[]>([]);
  /** 小鵲已經飛出畫面；回答比飛走動畫還快完成時，先記下飛回來的動作，等飛出去再執行 */
  const departed = useRef(true);
  const pendingReturn = useRef<(() => void) | null>(null);
  /** 首頁小鵲（分鏡 2）在畫面上時，輸入框上先不放鳥；送出第一題時首頁小鵲飛下來，落地後才換成這裡的小鵲 */
  const heroPresent = useSyncExternalStore(subscribeHeroPresence, getHeroPresent, () => false);
  const [heroFlying, setHeroFlying] = useState(false);
  const [heroLanded, setHeroLanded] = useState(false);
  const perchVisible = heroLanded || (!heroPresent && !heroFlying);
  const inputBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pendingTimers = timers.current;
    return () => pendingTimers.forEach((id) => window.clearTimeout(id));
  }, []);

  function later(callback: () => void, ms: number) {
    timers.current.push(window.setTimeout(callback, ms));
  }

  function clearTimers() {
    for (const id of timers.current.splice(0)) window.clearTimeout(id);
  }

  /** 小鵲從輸入框飛走，飛出畫面後只剩一根羽毛 */
  function depart() {
    const reduced = prefersReducedMotion();
    setPhase('departing');
    later(
      () => {
        departed.current = true;
        setPhase('away');
        const comeBackNow = pendingReturn.current;
        pendingReturn.current = null;
        // 回答太快時（熱門問題、條號直查），讓小鵲離開一下再回來，看得出「去找了一趟」
        if (comeBackNow) later(comeBackNow, reduced ? 0 : MIN_AWAY_MS);
      },
      reduced ? 0 : PERCH_DEPART_MS,
    );
  }

  /** 回答完成：小鵲飛回來；有卡片就叼著卡片，卡片在畫面外時顯示提示 */
  function comeBack(outcome: AnswerOutcome, sources: ToastState | null) {
    const fly = () => {
      const reduced = prefersReducedMotion();
      setCarrying(outcome === 'delivered');
      setPhase('returning');
      later(
        () => {
          if (outcome === 'plain') {
            setPhase('idle');
            return;
          }
          setPhase(outcome);
          if (outcome === 'delivered' && sources) {
            const target = document.getElementById(sources.targetId);
            const inView = target !== null && target.getBoundingClientRect().top < window.innerHeight * 0.75;
            if (!inView) setToast(sources);
            later(() => {
              setToast(null);
              setPhase((current) => (current === 'delivered' ? 'idle' : current));
            }, TOAST_MS);
          }
        },
        reduced ? 0 : PERCH_RETURN_MS,
      );
    };
    if (departed.current) {
      clearTimers();
      fly();
    } else {
      pendingReturn.current = fly;
    }
  }

  /** 使用者按了停止的回答（顯示「已停止回答」與重新回答） */
  const [stoppedIds, setStoppedIds] = useState<ReadonlySet<string>>(new Set());
  /** 最近一次送出問題的時間點，給回答泡泡的進場動畫接續播放用 */
  const [enterAt, setEnterAt] = useState<number | undefined>(undefined);
  /** 導覽（tour.ts）：進行中的 driver、是否在等示範題回答、第二段的延遲計時器 */
  const tourRef = useRef<Driver | null>(null);
  const tourWaiting = useRef(false);
  const tourTimer = useRef<number | undefined>(undefined);
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat<ChatUIMessage>({
    onFinish: ({ message, isError, isAbort }) => {
      const tourNext = tourWaiting.current;
      tourWaiting.current = false;
      if (isError || isAbort || message.role !== 'assistant') {
        comeBack('plain', null);
        return;
      }
      const { text, verifiedCount, citedFaqs, citedInterps, citedWages } = analyzeMessage(message);
      comeBack(answerOutcome(text, verifiedCount), { count: verifiedCount, onlyArticles: citedFaqs.length + citedInterps.length + citedWages.length === 0, targetId: sourcesId(message.id) });
      if (tourNext) {
        tourTimer.current = window.setTimeout(() => continueTour('demo'), TOUR_ANSWER_DELAY_MS);
      }
    },
    onError: () => {
      tourWaiting.current = false;
      comeBack('plain', null);
    },
  });
  const busy = status === 'submitted' || status === 'streaming';

  /** 每開始一次導覽就加一，等版面停下來期間又重新開始或卸載時，舊的第二段就不開始 */
  const tourRun = useRef(0);

  /** 導覽第二段：看最後一則回答、點「複製回答」、點「傳截圖」 */
  function continueTour(flow: Exclude<TourFlow, 'none'>) {
    const run = tourRun.current;
    void startAnswerTour(flow, () => tourRun.current !== run).then((tour) => {
      if (tour) tourRef.current = tour;
    });
  }

  /** 導覽點了輸入框後，逐字打出示範題（小鵲會轉頭看）；減少動態效果時一次填好。重新開始導覽或卸載時停下來 */
  function typeDemo(): Promise<void> {
    const run = tourRun.current;
    return new Promise((resolve) => {
      if (prefersReducedMotion()) {
        updateInput(TOUR_DEMO_QUESTION);
        resolve();
        return;
      }
      let length = 0;
      updateInput('');
      const typeNext = () => {
        if (tourRun.current !== run) return;
        length += 1;
        updateInput(TOUR_DEMO_QUESTION.slice(0, length));
        if (length < TOUR_DEMO_QUESTION.length) tourTimer.current = window.setTimeout(typeNext, TOUR_TYPE_MS);
        else tourTimer.current = window.setTimeout(resolve, TOUR_TYPE_MS * 2);
      };
      tourTimer.current = window.setTimeout(typeNext, TOUR_TYPE_MS);
    });
  }

  /**
   * 開始導覽：還沒有對話時，點輸入框、看示範題打出來、按送出（熱門問題，不花額度），回答完成再介紹回答、複製與截圖；
   * 已經有對話時不送題目（不是第一題就會呼叫 LLM），從最後一則回答開始，沒有可介紹的回答就只介紹輸入框與截圖。
   */
  function beginTour() {
    if (busy) return;
    tourRef.current?.destroy();
    window.clearTimeout(tourTimer.current);
    tourWaiting.current = false;
    tourRun.current += 1;
    const flow: TourFlow = messages.length === 0 ? 'demo' : hasAnswerToShow() ? 'existing' : 'none';
    if (flow === 'existing') {
      tourRef.current = null;
      continueTour('existing');
      return;
    }
    tourRef.current = startInputTour(flow, {
      typeDemo,
      onDemoSent: () => {
        tourWaiting.current = true;
      },
    });
  }
  const onTourRequest = useEffectEvent(beginTour);

  useEffect(() => {
    const handle = () => onTourRequest();
    window.addEventListener(TOUR_EVENT, handle);
    // 從其他頁按導覽：帶 ?tour=1 回到首頁。拿掉參數、開始導覽都放在計時器裡，開發模式重複執行 effect 時才不會漏掉
    const fromUrl = new URLSearchParams(window.location.search).has(TOUR_PARAM)
      ? window.setTimeout(() => {
          const params = new URLSearchParams(window.location.search);
          params.delete(TOUR_PARAM);
          const query = params.toString();
          window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
          onTourRequest();
        }, 0)
      : undefined;
    return () => {
      window.removeEventListener(TOUR_EVENT, handle);
      window.clearTimeout(fromUrl);
      window.clearTimeout(tourTimer.current);
      tourRun.current += 1;
      tourRef.current?.destroy();
    };
  }, []);

  /** 點提示：捲到這則回答的卡片，提示收起 */
  function showSources() {
    if (!toast) return;
    document.getElementById(toast.targetId)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    setToast(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = input.trim();
    if (question === '' || busy) return;
    const questions = splitQuestions(question);
    if (questions.length > 0) {
      setPicker({ original: question, questions });
      return;
    }
    ask(question);
    updateInput('');
  }

  /** 停止產生回答：已經出來的文字保留，標成「已停止」 */
  function stopAnswer() {
    const last = messages.at(-1);
    if (last?.role === 'assistant') setStoppedIds((ids) => new Set(ids).add(last.id));
    void stop();
  }

  /** 重新回答最後一題（停止或出錯後）：回答訊息會被換掉，小鵲一樣出發去找條文 */
  function retry() {
    if (busy) return;
    clearError();
    startAsking(() => void regenerate());
  }

  /**
   * 送出問題：小鵲出發去找條文。第一題時首頁小鵲先飛到輸入框（分鏡 2），落地後再出發；
   * 回答比飛行還快完成時，飛回來的動作會等出發後才執行（pendingReturn）。
   */
  function ask(question: string) {
    if (busy) return;
    startAsking(() => void sendMessage({ text: question }));
  }

  function startAsking(send: () => void) {
    setEnterAt(now());
    clearTimers();
    setToast(null);
    pendingReturn.current = null;
    departed.current = false;
    const box = inputBoxRef.current?.getBoundingClientRect();
    // 落腳點：送出按鈕上方（和 PerchedMagpie 的 right-3、w-16 一致）
    const summoned =
      box !== undefined &&
      !heroLanded &&
      summonHero({ x: box.right - 44, y: box.top, width: 64 }, () => {
        setHeroFlying(false);
        setHeroLanded(true);
        depart();
      });
    if (summoned) setHeroFlying(true);
    else depart();
    send();
  }

  /** 把選到的問題放進輸入框，讓使用者修改後再送出 */
  function fillInput(question: string) {
    updateInput(question);
    inputRef.current?.focus();
  }

  return (
    <section className="flex flex-1 flex-col gap-6">
      {messages.length === 0 && popularQuestions.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-bold text-muted">熱門問題</h2>
          <ul className="flex flex-wrap gap-2">
            {popularQuestions.map((question) => (
              <li key={question}>
                <button type="button" onClick={() => ask(question)} className="min-h-10 rounded-full border border-line bg-surface px-4 text-sm hover:border-primary hover:text-primary-strong">
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ol className="flex flex-col gap-6" aria-live="polite">
        {messages.map((message, index) => {
          if (message.role === 'user') {
            return (
              <li key={message.id} className="message-enter-user max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary-strong px-4 py-2.5 whitespace-pre-wrap text-on-primary">
                {messageText(message)}
              </li>
            );
          }
          // AI SDK 在「已送出」時就會先建立空的回答訊息，所以送出與串流期間的最後一則回答都算進行中
          const previous = messages[index - 1];
          const last = index === messages.length - 1;
          return (
            <AssistantMessage
              key={message.id}
              message={message}
              question={previous?.role === 'user' ? messageText(previous) : ''}
              streaming={busy && last}
              stopped={stoppedIds.has(message.id)}
              onRetry={last ? retry : undefined}
              // 直接顯示勞動部問答原文的回答：同一個問題再問一次就是追問，照一般流程由小鵲依條文回答（PLAN.md §8 第 16 步）
              onAskWithArticles={last && previous?.role === 'user' ? () => ask(messageText(previous)) : undefined}
              enterAt={last ? enterAt : undefined}
            />
          );
        })}
        {/* 回答訊息還沒建立時才另外顯示等待畫面，避免和空的回答訊息重複 */}
        {status === 'submitted' && messages.at(-1)?.role !== 'assistant' && <PendingAnswer enterAt={enterAt} />}
      </ol>

      {/* 被 Vercel Firewall 的每 IP 請求上限擋下時也會走到這裡（HTTP 429） */}
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-red-600 dark:text-red-400">系統暫時無法回答，可能是短時間內提問太多次，請稍後再試。</p>
          <button type="button" onClick={retry} disabled={busy} className="min-h-11 rounded-xl border border-line px-3 text-sm text-primary-strong disabled:opacity-40">
            重試
          </button>
        </div>
      )}
      {/* 還沒收到回答就按了停止：沒有回答訊息，讓使用者可以重新回答 */}
      {!error && !busy && messages.at(-1)?.role === 'user' && <StoppedNotice onRetry={retry} />}

      <form onSubmit={handleSubmit} className="sticky bottom-0 flex flex-col gap-2 bg-background py-4">
        {pending.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs text-muted">還沒問的問題（按一下放進輸入框）：</p>
            <ul className="flex flex-wrap gap-2">
              {pending.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => {
                      fillInput(question);
                      setPending(pending.filter((item) => item !== question));
                    }}
                    className="min-h-10 rounded-full border border-line bg-surface px-4 text-left text-sm hover:border-primary hover:text-primary-strong"
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div ref={inputBoxRef} className="relative flex gap-1.5 rounded-2xl border border-line bg-surface p-1.5 focus-within:border-primary">
          {perchVisible && <PerchedMagpie phase={phase} typing={input.trim() !== ''} carrying={carrying} />}
          {toast && !picker && <SourcesToast count={toast.count} onlyArticles={toast.onlyArticles} onClick={showSources} />}
          {picker && (
            <QuestionPicker
              questions={picker.questions}
              onPick={(question) => {
                setPending(picker.questions.filter((item) => item !== question));
                setPicker(null);
                fillInput(question);
              }}
              onAskAll={() => {
                if (busy) return;
                ask(picker.original);
                setPicker(null);
                setPending([]);
                updateInput('');
              }}
              onCancel={() => {
                setPicker(null);
                inputRef.current?.focus();
              }}
            />
          )}
          <ScreenshotUpload
            note={input}
            disabled={busy}
            onConfirm={(question) => {
              ask(question);
              updateInput('');
            }}
          />
          <label htmlFor="question" className="sr-only">
            輸入問題
          </label>
          <input
            ref={inputRef}
            id="question"
            value={input}
            onChange={(event) => {
              updateInput(event.currentTarget.value);
              setPicker(null);
              // 開始打新的問題：小鵲放下卡片、抬起頭，回到待機（低頭看文字）
              if (phase === 'delivered' || phase === 'notFound') {
                clearTimers();
                setPhase('idle');
                setToast(null);
              }
            }}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder={busy ? '小鵲正在找條文…' : '問小鵲：特休有幾天？'}
            className="min-w-0 flex-1 bg-transparent px-3 py-2 outline-none placeholder:text-muted/70"
          />
          {busy ? (
            <button type="button" onClick={stopAnswer} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-sm text-primary-strong">
              <StopIcon />
              停止
            </button>
          ) : (
            <button type="submit" data-tour="send" disabled={input.trim() === ''} className="min-h-11 shrink-0 rounded-xl bg-primary px-5 font-bold text-on-primary disabled:opacity-40">
              送出
            </button>
          )}
        </div>
        {messages.length === 0 && (
          <p className="text-xs leading-5 text-muted">
            也可以直接輸入條號，例如「勞基法第 38 條」；或按左邊的圖片按鈕上傳對話或公告的截圖，輸入框的文字會當作補充說明；上傳前請先遮住姓名、電話等個人資料。第一次用？
            <button type="button" onClick={requestTour} className="text-primary-strong underline underline-offset-2">
              看導覽
            </button>
          </p>
        )}
      </form>
    </section>
  );
}
