import { describe, expect, it } from 'vitest';
import { POPULAR_ANSWERS } from '@/lib/popular-data';
import { findPopularAnswer } from '@/lib/popular';
import { isDemoQuestionFree, TOUR_DEMO_QUESTION, TOUR_FLOW_STEPS, TOUR_STEPS, tourPosition, tourProgress } from '@/lib/tour';

describe('導覽示範題', () => {
  it('是熱門問題，送出時不呼叫 LLM', () => {
    expect(isDemoQuestionFree()).toBe(true);
  });

  it('有預先產生的回答，而且回答引用了條文（才有卡片與複製回答可以介紹）', () => {
    const answer = findPopularAnswer(POPULAR_ANSWERS, TOUR_DEMO_QUESTION);
    expect(answer).toBeDefined();
    expect(answer?.articles.length).toBeGreaterThan(0);
  });
});

describe('導覽流程', () => {
  it('已經有對話時不經過送出（不會多送一題）', () => {
    expect(TOUR_FLOW_STEPS.existing).not.toContain('send');
    expect(TOUR_FLOW_STEPS.none).not.toContain('send');
  });

  it('每個流程最後都是點傳截圖 → 看截圖示範（點了不開選檔視窗，直接看示範）', () => {
    for (const steps of Object.values(TOUR_FLOW_STEPS)) expect(steps.slice(-2)).toEqual(['screenshot', 'screenshotDemo']);
  });

  it('要點的步驟都有指示，看的步驟沒有', () => {
    expect(TOUR_STEPS.ask.instruction).toBeTruthy();
    expect(TOUR_STEPS.send.instruction).toBeTruthy();
    expect(TOUR_STEPS.share.instruction).toBeTruthy();
    expect(TOUR_STEPS.screenshot.instruction).toBeTruthy();
    expect('instruction' in TOUR_STEPS.answer).toBe(false);
    expect('instruction' in TOUR_STEPS.screenshotDemo).toBe(false);
  });

  it('算出第幾步、共幾步', () => {
    expect(tourPosition('demo', 'answer')).toEqual({ current: 3, total: 6 });
    expect(tourPosition('existing', 'answer')).toEqual({ current: 1, total: 4 });
    expect(tourPosition('none', 'screenshotDemo')).toEqual({ current: 3, total: 3 });
  });

  it('進度顯示成「目前 / 總數」', () => {
    expect(tourProgress(3, 5)).toBe('3 / 5');
  });
});
