import { NOT_FOUND_PHRASE } from '@/lib/prompt';

/**
 * 整題查不到：回答以「依現有條文查不到」開頭，而且沒有任何通過引用檢查的條文、問答或函釋。
 * 前端用來顯示小鵲「查不到」的樣子（PLAN.md §8 第 11 步）；先回答一部分、再說某部分查不到的回答不算。
 * 判斷方式和回答評測的「整題拒答」相同（lib/answer-metrics.ts）。
 */
export function isNotFoundAnswer(text: string, verifiedSourceCount: number): boolean {
  return verifiedSourceCount === 0 && text.trim().startsWith(NOT_FOUND_PHRASE);
}

/**
 * 回答完成後，輸入框上的小鵲怎麼飛回來（PLAN.md §8 第 11 步分鏡 1）：
 * - delivered：有通過引用檢查的條文、問答或函釋，叼著卡片回來，提示「送來 N 張條文卡」
 * - notFound：整題查不到，空著嘴回來、低頭
 * - plain：其他（例如沒有引用任何條號的回答），直接回到待機
 */
export type AnswerOutcome = 'delivered' | 'notFound' | 'plain';

export function answerOutcome(text: string, verifiedSourceCount: number): AnswerOutcome {
  if (verifiedSourceCount > 0) return 'delivered';
  if (isNotFoundAnswer(text, verifiedSourceCount)) return 'notFound';
  return 'plain';
}
