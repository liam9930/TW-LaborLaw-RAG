'use client';

import { useChat } from '@ai-sdk/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { formatAnswerForCopy } from '@/lib/answer-copy';
import { answerOutcome, isNotFoundAnswer, type AnswerOutcome } from '@/lib/answer-state';
import { articleKey } from '@/lib/article-ref';
import { analyzeAnswer } from '@/lib/answer-sources';
import { cardId, faqCardId, interpCardId, wageCardId } from '@/lib/cards';
import type { ArticlesData, ChatUIMessage, RetrievedArticle } from '@/lib/chat-types';
import { MAX_QUESTION_LENGTH } from '@/lib/chat-request';
import { citationName, findLaw } from '@/lib/laws';
import { splitQuestions } from '@/lib/question-split';
import { AnswerText } from './AnswerText';
import { CitationCard } from './CitationCard';
import { FaqCard } from './FaqCard';
import { InterpCard } from './InterpCard';
import { WageCard } from './WageCard';
import { PERCH_DEPART_MS, PERCH_RETURN_MS, PerchedMagpie, SourcesToast, type PerchPhase } from './InputMagpie';
import { MagpieMark } from './Magpie';
import { getHeroPresent, setTyping, subscribeHeroPresence, summonHero } from './magpie-bus';
import { NextSteps } from './NextSteps';
import { QuestionPicker } from './QuestionPicker';
import { ScreenshotUpload } from './ScreenshotUpload';

function messageText(message: ChatUIMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

function messageArticles(message: ChatUIMessage): ArticlesData {
  return message.parts.find((part) => part.type === 'data-articles')?.data ?? { articles: [], officialLinks: {} };
}

/** 引用檢查後的一則回答：本文、這一輪的來源，以及引用整理（lib/answer-sources.ts，和熱門問題靜態頁共用）。 */
function analyzeMessage(message: ChatUIMessage) {
  const text = messageText(message);
  const { articles, officialLinks, showNextSteps, faqs = [], interps = [], wages = [] } = messageArticles(message);
  return { text, articles, faqs, interps, wages, officialLinks, showNextSteps, ...analyzeAnswer(text, articles, faqs, interps, wages) };
}

/** 一則回答的卡片區 id，小鵲的提示「送來 N 張條文卡」點了會捲到這裡 */
const sourcesId = (messageId: string) => `sources-${messageId}`;

/** 動畫用的時間點（和 document.timeline 同一個時間軸）；只在事件處理裡呼叫 */
const now = () => performance.now();

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * 卡片區捲進畫面（上緣進到畫面上方四分之三）時才回傳 true，只觸發一次（PLAN.md §8 第 11 步分鏡 3）。
 * 不支援 IntersectionObserver 的瀏覽器直接顯示。
 */
function useRevealOnce() {
  const [revealed, setRevealed] = useState(false);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || revealed) return;
      if (typeof IntersectionObserver === 'undefined') {
        setRevealed(true);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setRevealed(true);
            observer.disconnect();
          }
        },
        { rootMargin: '0px 0px -25% 0px' },
      );
      observer.observe(node);
      return () => observer.disconnect();
    },
    [revealed],
  );
  return [ref, revealed] as const;
}

/**
 * 送卡片動畫的一張卡片：卡片區捲進畫面後依序落下（globals.css 的 .deliver-card），減少動態效果時直接顯示。
 * 滑鼠移上去（或鍵盤聚焦在卡片內）時通知回答本文，標出引用這張卡片的句子。
 */
function Delivered({ index, revealed, cardId, onHighlight, children }: { index: number; revealed: boolean; cardId: string; onHighlight: (cardId: string | null) => void; children: ReactNode }) {
  return (
    <div
      className={revealed ? 'deliver-card' : 'deliver-wait'}
      style={{ '--deliver-index': index } as CSSProperties}
      onPointerEnter={(event) => event.pointerType === 'mouse' && onHighlight(cardId)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onHighlight(null)}
      onFocus={() => onHighlight(cardId)}
      onBlur={() => onHighlight(null)}
    >
      {children}
    </div>
  );
}

/** 回答旁的小鵲頭像（手機寬度也顯示，縮小一點） */
function AnswerAvatar() {
  return (
    <span className="mt-1 shrink-0 rounded-full bg-surface p-1 ring-1 ring-line">
      <MagpieMark size={28} detailed={false} className="size-6 sm:size-7" />
    </span>
  );
}

const articleLabel = (article: RetrievedArticle) => {
  const law = findLaw(article.lawName);
  return `${law ? citationName(law) : article.lawName} 第 ${article.articleNo} 條`;
};

/** 回答泡泡在送出後多久開始進場（和 globals.css 的 .answer-enter 一致），讓使用者的問題先出現 */
const ANSWER_ENTER_DELAY_MS = 120;

/** 整理回答時最多列出幾條找到的條文，其餘用「等 N 條」 */
const PENDING_ARTICLE_CHIPS = 4;

/**
 * 回答還沒有文字時的等待畫面（PLAN.md §8 第 11 步）：
 * - 找條文：送出後、還沒收到檢索結果
 * - 整理回答：已收到檢索結果（條號標籤只來自檢索結果，不是 LLM 產生的），等 LLM 開始出字
 */
function PendingAnswer({
  articles = [],
  faqCount = 0,
  interpCount = 0,
  enterAt,
}: {
  articles?: readonly RetrievedArticle[];
  faqCount?: number;
  interpCount?: number;
  /** 送出問題的時間點（performance.now()）；有給才播進場動畫 */
  enterAt?: number;
}) {
  const found = articles.length > 0;
  const extras = [faqCount > 0 && `勞動部問答 ${faqCount} 則`, interpCount > 0 && `函釋 ${interpCount} 則`].filter(Boolean).join('、');
  const ref = useRef<HTMLLIElement>(null);
  // 等待畫面會從獨立的一則換成回答訊息裡的一則（重新掛載），依送出後經過的時間設定 delay，讓進場動畫接續播、不重播
  useLayoutEffect(() => {
    if (enterAt === undefined || ref.current === null) return;
    ref.current.style.animationDelay = `${ANSWER_ENTER_DELAY_MS - (performance.now() - enterAt)}ms`;
  }, [enterAt]);
  return (
    <li ref={ref} className={enterAt === undefined ? 'flex items-start gap-2 sm:gap-3' : 'answer-enter flex items-start gap-2 sm:gap-3'}>
      <AnswerAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5">
        <p className="flex items-center gap-2 text-sm font-bold text-primary-strong">
          <span aria-hidden="true" className="status-pulse size-2 rounded-full bg-primary" />
          {found ? `找到 ${articles.length} 條相關條文${extras ? `，另有${extras}` : ''}，正在整理回答` : '正在找相關條文'}
        </p>
        {found && (
          <ul aria-label="找到的條文" className="flex flex-wrap gap-1.5">
            {articles.slice(0, PENDING_ARTICLE_CHIPS).map((article) => (
              <li key={articleKey(article.lawName, article.articleNo)} className="pending-chip rounded-md bg-background px-2 py-0.5 text-xs text-muted ring-1 ring-line">
                {articleLabel(article)}
              </li>
            ))}
            {articles.length > PENDING_ARTICLE_CHIPS && <li className="px-1 py-0.5 text-xs text-muted">等 {articles.length} 條</li>}
          </ul>
        )}
        <div aria-hidden="true" className="flex flex-col gap-2.5">
          <div className="skeleton h-3 w-[92%] rounded-full" />
          <div className="skeleton h-3 w-[84%] rounded-full" />
          <div className="skeleton h-3 w-[58%] rounded-full" />
        </div>
      </div>
    </li>
  );
}

/** 還沒出字就停止的回答：一行說明，最後一則旁邊加「重新回答」（DESIGN_SYSTEM 8.3.1） */
function StoppedNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-muted">已停止回答</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 rounded-xl border border-line px-3 text-sm text-primary-strong">
          重新回答
        </button>
      )}
    </div>
  );
}

/** 「已複製」顯示多久 */
const COPIED_MS = 2000;

/**
 * 回答下方的操作列（2026-12-03）：複製回答（含依據清單，lib/answer-copy.ts）；停止的回答另外顯示「已停止」與重新回答。
 */
function AnswerActions({ copyText, stopped, onRetry }: { copyText: string; stopped: boolean; onRetry?: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopyState('idle'), COPIED_MS);
  }

  return (
    <div className="-mx-2.5 flex flex-wrap items-center gap-1">
      {stopped && <p className="px-2.5 text-sm text-muted">已停止回答</p>}
      {stopped && onRetry && (
        <button type="button" onClick={onRetry} className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background">
          <RetryIcon />
          重新回答
        </button>
      )}
      <button type="button" onClick={() => void copy()} className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm text-primary-strong hover:bg-background">
        {copyState === 'copied' ? <CheckIcon /> : <CopyIcon />}
        <span aria-live="polite">{copyState === 'copied' ? '已複製' : copyState === 'failed' ? '無法複製' : '複製回答'}</span>
      </button>
    </div>
  );
}

const iconProps = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

function CopyIcon() {
  return (
    <svg {...iconProps}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function RetryIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg {...iconProps}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  );
}

/**
 * 一則回答：本文（條號標籤經過引用檢查）+ 引用卡片。
 * 串流期間只顯示本文；完成後卡片區捲進畫面時，卡片依序落下（PLAN.md §8 第 11 步）。整題查不到時用虛線框。
 */
function AssistantMessage({
  message,
  question,
  streaming,
  stopped,
  onRetry,
  enterAt,
}: {
  message: ChatUIMessage;
  question: string;
  streaming: boolean;
  stopped: boolean;
  onRetry?: () => void;
  enterAt?: number;
}) {
  const {
    text,
    articles,
    faqs,
    interps,
    wages,
    officialLinks,
    showNextSteps,
    faqCitations,
    citedFaqs,
    interpCitations,
    citedInterps,
    wageCitations,
    citedWages,
    citations,
    cited,
    others,
    verifiedCount,
  } = analyzeMessage(message);
  const [sourcesRef, revealed] = useRevealOnce();
  /** 滑鼠所在的卡片，回答本文標出引用它的句子 */
  const [highlightedCardId, setHighlightedCardId] = useState<string | null>(null);
  const card = (article: (typeof articles)[number]) => (
    <CitationCard key={articleKey(article.lawName, article.articleNo)} messageId={message.id} article={article} officialLinks={officialLinks[articleKey(article.lawName, article.articleNo)] ?? []} />
  );
  const answer = (
    <AnswerText
      messageId={message.id}
      text={text}
      citations={citations}
      faqCitations={faqCitations}
      interpCitations={interpCitations}
      wageCitations={wageCitations}
      articles={articles}
      faqs={faqs}
      interps={interps}
      wages={wages}
      streaming={streaming}
      highlightedCardId={highlightedCardId}
    />
  );
  const actions = !streaming && text.trim() !== '' && (
    <AnswerActions copyText={formatAnswerForCopy({ question, text, articles: cited, faqs: citedFaqs, interps: citedInterps, wages: citedWages })} stopped={stopped} onRetry={onRetry} />
  );
  const otherCards = others.length > 0 && (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">其他檢索到、但回答沒有引用的條文（{others.length} 條）</summary>
      <div className="mt-2 flex flex-col gap-2">{others.map(card)}</div>
    </details>
  );

  // 串流剛開始：已收到檢索結果、文字還沒出來
  if (streaming && text.trim() === '') {
    return <PendingAnswer articles={articles} faqCount={faqs.length} interpCount={interps.length} enterAt={enterAt} />;
  }

  // 還沒出字就結束：AI SDK 已建立空的回答訊息，不留空白泡泡。按了停止的改成一行說明；出錯的不顯示（下方有錯誤訊息與重試）
  if (!streaming && text.trim() === '') {
    return stopped ? (
      <li>
        <StoppedNotice onRetry={onRetry} />
      </li>
    ) : null;
  }

  if (!streaming && !stopped && isNotFoundAnswer(text, verifiedCount)) {
    return (
      <li className="flex flex-col gap-3 rounded-2xl border border-dashed border-line bg-surface px-5 py-4">
        {answer}
        {actions}
        {otherCards}
      </li>
    );
  }

  let deliverIndex = 0;

  return (
    <li className="flex items-start gap-2 sm:gap-3">
      <AnswerAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl rounded-tl-sm border border-line bg-surface px-4 py-4 sm:px-5">
        {answer}
        {actions}
        {!streaming && (
          <div ref={sourcesRef} id={sourcesId(message.id)} className="flex scroll-mt-6 flex-col gap-4">
            {cited.length > 0 && (
              <section aria-label="引用條文" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">引用條文</h2>
                {cited.map((article) => (
                  <Delivered
                    key={articleKey(article.lawName, article.articleNo)}
                    index={deliverIndex++}
                    revealed={revealed}
                    cardId={cardId(message.id, article.lawCode, article.articleNo)}
                    onHighlight={setHighlightedCardId}
                  >
                    {card(article)}
                  </Delivered>
                ))}
              </section>
            )}
            {citedFaqs.length > 0 && (
              <section aria-label="勞動部問答" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部問答（勞動部說明，不是法律條文）</h2>
                {citedFaqs.map((faq) => (
                  <Delivered key={faq.label} index={deliverIndex++} revealed={revealed} cardId={faqCardId(message.id, faq.label)} onHighlight={setHighlightedCardId}>
                    <FaqCard messageId={message.id} faq={faq} />
                  </Delivered>
                ))}
              </section>
            )}
            {citedInterps.length > 0 && (
              <section aria-label="勞動部函釋" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部函釋（行政解釋，不是法律條文）</h2>
                {citedInterps.map((interp) => (
                  <Delivered key={interp.label} index={deliverIndex++} revealed={revealed} cardId={interpCardId(message.id, interp.label)} onHighlight={setHighlightedCardId}>
                    <InterpCard messageId={message.id} interp={interp} />
                  </Delivered>
                ))}
              </section>
            )}
            {citedWages.length > 0 && (
              <section aria-label="勞動部最低工資公告" className="flex flex-col gap-2">
                <h2 className="text-sm font-bold text-muted">勞動部最低工資公告（公告金額，不是法律條文）</h2>
                {citedWages.map((wage) => (
                  <Delivered key={wage.label} index={deliverIndex++} revealed={revealed} cardId={wageCardId(message.id, wage.label)} onHighlight={setHighlightedCardId}>
                    <WageCard messageId={message.id} wage={wage} />
                  </Delivered>
                ))}
              </section>
            )}
            {showNextSteps && <NextSteps />}
            {otherCards}
          </div>
        )}
      </div>
    </li>
  );
}

interface ToastState {
  count: number;
  onlyArticles: boolean;
  targetId: string;
}

/** 提示顯示多久後收起，小鵲同時放下卡片回到待機 */
const TOAST_MS = 6000;
/** 回答太快時（熱門問題、條號直查），小鵲至少離開這麼久才飛回來，看得出「去找了一趟」 */
const MIN_AWAY_MS = 300;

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
  const { messages, sendMessage, regenerate, stop, status, error, clearError } = useChat<ChatUIMessage>({
    onFinish: ({ message, isError, isAbort }) => {
      if (isError || isAbort || message.role !== 'assistant') {
        comeBack('plain', null);
        return;
      }
      const { text, verifiedCount, citedFaqs, citedInterps, citedWages } = analyzeMessage(message);
      comeBack(answerOutcome(text, verifiedCount), { count: verifiedCount, onlyArticles: citedFaqs.length + citedInterps.length + citedWages.length === 0, targetId: sourcesId(message.id) });
    },
    onError: () => comeBack('plain', null),
  });
  const busy = status === 'submitted' || status === 'streaming';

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
            <button type="submit" disabled={input.trim() === ''} className="min-h-11 shrink-0 rounded-xl bg-primary px-5 font-bold text-on-primary disabled:opacity-40">
              送出
            </button>
          )}
        </div>
        {messages.length === 0 && (
          <p className="text-xs leading-5 text-muted">
            也可以直接輸入條號，例如「勞基法第 38 條」；或按左邊的圖片按鈕上傳對話或公告的截圖，輸入框的文字會當作補充說明；上傳前請先遮住姓名、電話等個人資料。
          </p>
        )}
      </form>
    </section>
  );
}
