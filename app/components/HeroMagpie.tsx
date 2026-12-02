'use client';

import { useEffect, useRef, useState } from 'react';
import { Feather, Magpie } from './Magpie';
import { onTyping, registerHero } from './magpie-bus';
import type { HeroScene } from './hero-scene';

type Mode = 'svg' | '3d' | 'gone';

/** 這台裝置適合跑 3D：沒有開減少動態效果、沒有開省流量，而且支援 WebGL */
function canUse3d(): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return false;
  try {
    const canvas = document.createElement('canvas');
    return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
  } catch {
    return false;
  }
}

/** 羽毛飄落的時間（毫秒），和 globals.css 的 .hero-feather 一致 */
const FEATHER_MS = 1100;

/**
 * 小鵲飛走後留在原地的樹枝。folded 時加上 data-hero-gone，讓首頁首屏收成一行標語
 * （globals.css 的 .home-main:has([data-hero-gone])）。
 */
function EmptyBranch({ folded }: { folded: boolean }) {
  return (
    <svg data-hero-gone={folded ? '' : undefined} viewBox="0 0 260 240" aria-hidden="true" className="w-full">
      <path d="M80 202 L230 202" stroke="#D5DBE5" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** 小鵲飛走時掉下的羽毛：從小鵲站的位置往樹枝飄，畫在首屏裡，跟著版面移動；飄完才收起首屏 */
function FallingFeather({ onDone }: { onDone: () => void }) {
  return (
    <div aria-hidden="true" className="hero-feather pointer-events-none absolute top-[42%] left-[48%] w-8" onAnimationEnd={onDone}>
      <Feather className="w-full" />
    </div>
  );
}

/**
 * 首頁標題旁的小鵲（PLAN.md §8 第 11 步分鏡 2）：
 * - 先顯示會動的 SVG 小鵲；裝置適合時在背景載入 Three.js（hero-scene.ts），換成 3D 小鵲，頭跟著游標轉、打字時看輸入框
 * - 送出第一題時飛到輸入框，原地掉下一根羽毛；落地後交給輸入框上的平面小鵲（magpie-bus.ts），這裡只留下樹枝；
 *   羽毛飄完（3D 小鵲起飛時就掉，落地時通常已經飄完）才讓首屏收成一行標語
 * - 手機寬度（小於 640px）只用 SVG 小鵲、不載入 3D（省電、省流量）；送出第一題時一樣把位置交給輸入框上的小鵲
 * 載入失敗、沒有 WebGL、減少動態效果或省流量時，維持 SVG 小鵲。
 */
export function HeroMagpie({ className }: { className?: string }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('svg');
  const [falling, setFalling] = useState(false);

  // 羽毛的 animationend 沒有觸發時（例如樣式沒載入），最晚這時候也收起首屏
  useEffect(() => {
    if (!falling) return;
    const timer = window.setTimeout(() => setFalling(false), FEATHER_MS + 400);
    return () => window.clearTimeout(timer);
  }, [falling]);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    /** 在小鵲站的位置掉一根羽毛；減少動態效果時不掉，首屏直接收起 */
    const dropFeather = () => {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setFalling(true);
    };

    let disposed = false;
    let scene: HeroScene | null = null;
    // SVG 小鵲被召喚時沒有飛行動畫：直接離開，輸入框上的小鵲接著出發
    let unregister = registerHero((_target, onLanded) => {
      unregister();
      dropFeather();
      setMode('gone');
      onLanded();
    });
    const offTyping = onTyping((typing) => scene?.setTyping(typing));

    if (window.matchMedia('(min-width: 640px)').matches && canUse3d()) {
      import('./hero-scene')
        .then(({ createHeroScene }) => {
          if (disposed) return;
          const created = createHeroScene(anchor);
          scene = created;
          setMode('3d');
          unregister();
          unregister = registerHero((target, onLanded) => {
            unregister();
            dropFeather();
            created.fly(target, () => {
              setMode('gone');
              created.dispose();
              scene = null;
              onLanded();
            });
          });
        })
        .catch(() => {
          // 載入失敗就維持 SVG 小鵲
        });
    }

    return () => {
      disposed = true;
      unregister();
      offTyping();
      scene?.dispose();
    };
  }, []);

  return (
    <div ref={anchorRef} className={className}>
      {mode === 'svg' && <Magpie pose="idle" animated className="w-full" />}
      {/* 3D 小鵲畫在固定的透明畫布上，這裡只保留同樣大小的佔位框 */}
      {mode === '3d' && <div className="aspect-[260/240] w-full" />}
      {mode === 'gone' && <EmptyBranch folded={!falling} />}
      {falling && <FallingFeather onDone={() => setFalling(false)} />}
    </div>
  );
}
