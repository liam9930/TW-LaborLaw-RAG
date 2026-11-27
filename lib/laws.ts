/** 收錄的法規（PLAN.md §1、§9）。新增法規前要先跟使用者確認。 */
export interface LawSource {
  /** 法規代碼（法務部 pcode） */
  code: string;
  /** 法規全名，必須與歐噴資料的 LawName 一致（去掉日期註記後，見 normalizeLawName） */
  name: string;
  /** 回答中可能出現的簡稱，例如「勞基法」；第一個是回答引用時要用的簡稱 */
  aliases: readonly string[];
}

export const LAWS: readonly LawSource[] = [
  { code: 'N0030001', name: '勞動基準法', aliases: ['勞基法'] },
  { code: 'N0030006', name: '勞工請假規則', aliases: [] },
  { code: 'N0030028', name: '最低工資法', aliases: [] },
];

/** 依全名或簡稱找法規。 */
export function findLaw(nameOrAlias: string): LawSource | undefined {
  return LAWS.find((law) => law.name === nameOrAlias || law.aliases.includes(nameOrAlias));
}

/** 回答引用條號時使用的名稱，例如「勞基法」；沒有簡稱就用全名。 */
export function citationName(law: LawSource): string {
  return law.aliases[0] ?? law.name;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 所有法規全名與簡稱組成的正則片段，長的排前面，避免「勞基法」比對到更長名稱的一部分。 */
export const LAW_NAME_PATTERN = LAWS.flatMap((law) => [law.name, ...law.aliases])
  .sort((a, b) => b.length - a.length)
  .map(escapeRegExp)
  .join('|');
