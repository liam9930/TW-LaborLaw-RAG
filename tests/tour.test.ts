import { describe, expect, it } from 'vitest';
import { POPULAR_ANSWERS } from '@/lib/popular-data';
import { findPopularAnswer } from '@/lib/popular';
import { isDemoQuestionFree, TOUR_DEMO_QUESTION, TOUR_FULL_STEP_COUNT, TOUR_INPUT_STEP_COUNT, tourProgress } from '@/lib/tour';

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

describe('tourProgress', () => {
  it('輸入步驟 4 步，加上回答與分享共 6 步', () => {
    expect(TOUR_INPUT_STEP_COUNT).toBe(4);
    expect(TOUR_FULL_STEP_COUNT).toBe(6);
  });

  it('顯示成「目前 / 總數」', () => {
    expect(tourProgress(5, 6)).toBe('5 / 6');
  });
});
