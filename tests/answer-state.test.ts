import { describe, expect, it } from 'vitest';
import { answerOutcome, isNotFoundAnswer } from '@/lib/answer-state';
import { NOT_FOUND_REPLY } from '@/lib/prompt';

describe('isNotFoundAnswer', () => {
  it('檢索不到時的固定回覆算整題查不到', () => {
    expect(isNotFoundAnswer(NOT_FOUND_REPLY, 0)).toBe(true);
  });

  it('LLM 整題回答查不到（前面有空白）也算', () => {
    expect(isNotFoundAnswer('\n依現有條文查不到外籍移工轉換雇主的規定。', 0)).toBe(true);
  });

  it('先回答一部分、後面才說查不到的不算', () => {
    expect(isNotFoundAnswer('特休依年資計算（勞基法第 38 條）。依現有條文查不到未休特休的折算方式。', 1)).toBe(false);
  });

  it('開頭說查不到、但有引用通過檢查的條文時不算', () => {
    expect(isNotFoundAnswer('依現有條文查不到具體金額，但工資應全額給付（勞基法第 22 條）。', 1)).toBe(false);
  });

  it('一般回答不算', () => {
    expect(isNotFoundAnswer('延長工時須經工會或勞資會議同意（勞基法第 32 條）。', 1)).toBe(false);
    expect(isNotFoundAnswer('', 0)).toBe(false);
  });
});

describe('answerOutcome', () => {
  it('有通過檢查的出處就是送來條文，即使開頭說查不到', () => {
    expect(answerOutcome('特休依年資計算（勞基法第 38 條）。', 2)).toBe('delivered');
    expect(answerOutcome('依現有條文查不到具體金額，但工資應全額給付（勞基法第 22 條）。', 1)).toBe('delivered');
  });

  it('整題查不到', () => {
    expect(answerOutcome(NOT_FOUND_REPLY, 0)).toBe('notFound');
  });

  it('沒有引用、也不是查不到的回答直接回到待機', () => {
    expect(answerOutcome('請補上法規名稱，例如「勞基法第 42 條」。', 0)).toBe('plain');
  });
});
