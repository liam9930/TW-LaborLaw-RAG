import { describe, expect, it } from 'vitest';
import { createStageTimer } from '@/lib/stage-timer';

/** 依序回傳給定的時間點 */
const clock = (...times: number[]) => {
  let index = 0;
  return () => times[Math.min(index++, times.length - 1)];
};

describe('createStageTimer', () => {
  it('每個階段記錄從上一次 mark 到現在的時間', () => {
    const timer = createStageTimer(clock(100, 130, 380.4));
    timer.mark('rateLimit');
    timer.mark('retrieve');
    expect(timer.stages()).toEqual({ rateLimit: 30, retrieve: 250 });
  });

  it('同一個階段 mark 兩次會累加', () => {
    const timer = createStageTimer(clock(0, 200, 210, 500));
    timer.mark('retrieve');
    timer.mark('penalties');
    timer.mark('retrieve');
    expect(timer.stages()).toEqual({ retrieve: 490, penalties: 10 });
  });

  it('elapsed 是從開始到現在的總時間', () => {
    const timer = createStageTimer(clock(1000, 1200, 1999.6));
    timer.mark('a');
    expect(timer.elapsed()).toBe(1000);
  });

  it('還沒 mark 時沒有任何階段', () => {
    expect(createStageTimer(clock(0)).stages()).toEqual({});
  });
});
