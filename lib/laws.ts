/** 收錄的法規（PLAN.md §1、§9）。新增法規前要先跟使用者確認。 */
export interface LawSource {
  /** 法規代碼（法務部 pcode） */
  code: string;
  /** 法規全名，必須與歐噴資料的 LawName 一致 */
  name: string;
  /** 回答中可能出現的簡稱，例如「勞基法」 */
  aliases: readonly string[];
}

export const LAWS: readonly LawSource[] = [
  { code: 'N0030001', name: '勞動基準法', aliases: ['勞基法'] },
  { code: 'N0030006', name: '勞工請假規則', aliases: [] },
];
