'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 預覽浮窗的內容：只來自這一輪的檢索結果，不由 LLM 產生 */
export interface TagPreview {
  /** 例如「法條原文」「勞動部問答 A」 */
  badge: string;
  title: string;
  /** 函釋的發文字號與日期 */
  meta?: string;
  body: string;
}

/** 有滑鼠的裝置：滑過預覽、點了直接捲到卡片；觸控裝置：第一下預覽、再點一下（或按浮窗的按鈕）才捲過去 */
const FINE_HOVER = '(hover: hover) and (pointer: fine)';

function subscribeFineHover(onChange: () => void) {
  const query = window.matchMedia(FINE_HOVER);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const useFineHover = () =>
  useSyncExternalStore(
    subscribeFineHover,
    () => window.matchMedia(FINE_HOVER).matches,
    () => true,
  );

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 滑過多久才顯示，避免滑鼠路過就跳出來 */
const SHOW_DELAY_MS = 200;
/** 離開多久才收起，讓滑鼠來得及移到浮窗上 */
const HIDE_DELAY_MS = 150;
/** 等不到 scrollend（不支援、或卡片已在原位不必捲）時，最多等這麼久就閃外框 */
const SCROLL_FALLBACK_MS = 700;

/** 卡片閃一下外框（顏色取自卡片的 --flash），提示跳到了哪一張 */
function flashCard(card: HTMLElement) {
  const color = getComputedStyle(card).getPropertyValue('--flash').trim() || 'currentColor';
  card.animate(
    [
      { boxShadow: `0 0 0 3px ${color}`, offset: 0 },
      { boxShadow: `0 0 0 3px ${color}`, offset: 0.4 },
      { boxShadow: '0 0 0 3px transparent', offset: 1 },
    ],
    { duration: 1200, easing: 'ease-out' },
  );
}

/**
 * 平滑捲到卡片，停下來後閃外框。卡片已經在畫面上半部時不捲，直接閃。
 * 減少動態效果時改用一般的錨點跳轉（瞬間跳過去，卡片用 :target 外框標示）。
 */
export function goToCard(cardId: string): boolean {
  const card = document.getElementById(cardId);
  if (!card) return false;
  if (prefersReducedMotion()) {
    window.location.hash = cardId;
    return true;
  }

  const { top } = card.getBoundingClientRect();
  if (top >= 0 && top < window.innerHeight * 0.5) {
    flashCard(card);
    return true;
  }

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    document.removeEventListener('scrollend', finish);
    window.clearTimeout(timer);
    flashCard(card);
  };
  document.addEventListener('scrollend', finish);
  const timer = window.setTimeout(finish, 'onscrollend' in document ? SCROLL_FALLBACK_MS * 2 : SCROLL_FALLBACK_MS);
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return true;
}

interface Placement {
  left: number;
  width: number;
  /** 放在標籤下方時的 top，或放在上方時距離視窗底部的 bottom */
  top?: number;
  bottom?: number;
}

/** 浮窗放在標籤下方；下方空間不夠（底部有固定的輸入框）就放上方。左右不超出視窗。 */
function placeNear(rect: DOMRect): Placement {
  const margin = 8;
  const width = Math.min(320, window.innerWidth - margin * 2);
  const left = Math.min(Math.max(rect.left, margin), window.innerWidth - width - margin);
  return window.innerHeight - rect.bottom > 260 ? { left, width, top: rect.bottom + 6 } : { left, width, bottom: window.innerHeight - rect.top + 6 };
}

/**
 * 回答裡通過引用檢查的標籤（條文、勞動部問答、函釋）：
 * 1. 滑過（觸控裝置點一下）顯示來源的預覽浮窗
 * 2. 點了平滑捲到下方卡片，卡片閃一下外框
 * 3. 串流中剛出現時用 .cite-stamp 蓋章動畫
 * 卡片在回答完成後才出現；串流中只能預覽，不能跳轉。
 */
export function CitationTag({
  cardId,
  className,
  preview,
  stamp,
  cardsReady,
  label,
  children,
}: {
  cardId: string;
  className: string;
  preview: TagPreview;
  /** 串流中剛出現的標籤，播蓋章動畫 */
  stamp: boolean;
  /** 回答完成、下方卡片已經出現 */
  cardsReady: boolean;
  /** 畫面上的字不是完整來源時（例如「同上」），給螢幕閱讀器的完整說法 */
  label?: string;
  children: ReactNode;
}) {
  const fineHover = useFineHover();
  const [placement, setPlacement] = useState<Placement | null>(null);
  const open = placement !== null;
  const tagRef = useRef<HTMLAnchorElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const popoverId = useId();

  const schedule = (action: () => void, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(action, delay);
  };
  const openNow = () => {
    window.clearTimeout(timer.current);
    const rect = tagRef.current?.getBoundingClientRect();
    if (rect) setPlacement(placeNear(rect));
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setPlacement(null);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // 開著的時候：捲動、改變視窗大小、按 Esc、點到別處都收起
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setPlacement(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!tagRef.current?.contains(target) && !popoverRef.current?.contains(target)) dismiss();
    };
    window.addEventListener('scroll', dismiss, { passive: true, capture: true });
    window.addEventListener('resize', dismiss);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('scroll', dismiss, { capture: true });
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!fineHover && !open) {
      event.preventDefault();
      openNow();
      return;
    }
    close();
    // 減少動態效果時交給瀏覽器的錨點跳轉；卡片還沒出現（串流中）時不跳
    if (cardsReady && prefersReducedMotion()) return;
    event.preventDefault();
    if (cardsReady) goToCard(cardId);
  }

  const hoverHandlers = fineHover
    ? {
        onMouseEnter: () => schedule(openNow, SHOW_DELAY_MS),
        onMouseLeave: () => schedule(close, HIDE_DELAY_MS),
      }
    : {};

  return (
    <>
      <a
        ref={tagRef}
        href={`#${cardId}`}
        // 用陣列組 class：寫成字串時 prettier-plugin-tailwindcss 會刪掉「' cite-stamp'」開頭的空格，黏成 inline-blockcite-stamp
        className={[className, 'inline-block', stamp && 'cite-stamp'].filter(Boolean).join(' ')}
        aria-label={label}
        aria-describedby={open ? popoverId : undefined}
        onClick={handleClick}
        onFocus={fineHover ? openNow : undefined}
        onBlur={fineHover ? close : undefined}
        {...hoverHandlers}
      >
        {children}
      </a>
      {placement &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role={fineHover ? 'tooltip' : 'dialog'}
            aria-label={fineHover ? undefined : `${preview.badge}預覽`}
            className="cite-popover fixed z-50 flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-3 text-sm shadow-lg"
            style={{ left: placement.left, width: placement.width, top: placement.top, bottom: placement.bottom }}
            {...hoverHandlers}
          >
            <p className="text-xs font-bold text-muted">{preview.badge}</p>
            <p className="leading-6 font-bold">{preview.title}</p>
            {preview.meta && <p className="text-xs text-muted">{preview.meta}</p>}
            <p className="leading-6 text-foreground/85">{preview.body}</p>
            {!fineHover && (
              <button
                type="button"
                onClick={() => {
                  close();
                  goToCard(cardId);
                }}
                disabled={!cardsReady}
                className="mt-1 min-h-10 self-start rounded-lg px-2 font-bold text-primary-strong disabled:text-muted"
              >
                {cardsReady ? '看完整卡片 ↓' : '回答完成後可看完整卡片'}
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
