'use client';

import { useEffect, useRef, useState } from 'react';
import { Magpie } from './Magpie';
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

/** 小鵲飛走後留在原地的樹枝 */
function EmptyBranch() {
  return (
    <svg viewBox="0 0 260 240" aria-hidden="true" className="w-full">
      <path d="M80 202 L230 202" stroke="#D5DBE5" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 首頁標題旁的小鵲（PLAN.md §8 第 11 步分鏡 2）：
 * - 先顯示會動的 SVG 小鵲；裝置適合時在背景載入 Three.js（hero-scene.ts），換成 3D 小鵲，頭跟著游標轉、打字時看輸入框
 * - 送出第一題時飛到輸入框，落地後交給輸入框上的平面小鵲（magpie-bus.ts），這裡只留下樹枝
 * - 手機寬度（小於 640px）只用 SVG 小鵲、不載入 3D（省電、省流量）；送出第一題時一樣把位置交給輸入框上的小鵲
 * 載入失敗、沒有 WebGL、減少動態效果或省流量時，維持 SVG 小鵲。
 */
export function HeroMagpie({ className }: { className?: string }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('svg');

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    let disposed = false;
    let scene: HeroScene | null = null;
    // SVG 小鵲被召喚時沒有飛行動畫：直接離開，輸入框上的小鵲接著出發
    let unregister = registerHero((_target, onLanded) => {
      unregister();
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
      {mode === 'gone' && <EmptyBranch />}
    </div>
  );
}
