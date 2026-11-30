/** 收錄的法規（PLAN.md §1、§9）。新增法規前要先跟使用者確認。 */
export interface LawSource {
  /** 法規代碼（法務部 pcode） */
  code: string;
  /** 法規全名，必須與歐噴資料的 LawName 一致（去掉日期註記後，見 normalizeLawName） */
  name: string;
  /** 回答引用條號時使用的名稱；沒有設定就用全名。簡稱可能被誤會時（例如「性平法」也可能指性別平等教育法）就用全名 */
  shortName?: string;
  /** 使用者或回答中可能出現的其他稱呼，用來解析條號（引用檢查、條號直查） */
  aliases: readonly string[];
}

export const LAWS: readonly LawSource[] = [
  { code: 'N0030001', name: '勞動基準法', shortName: '勞基法', aliases: ['勞基法'] },
  { code: 'N0030002', name: '勞動基準法施行細則', shortName: '勞基法施行細則', aliases: ['勞基法施行細則'] },
  { code: 'N0030006', name: '勞工請假規則', aliases: [] },
  { code: 'N0030028', name: '最低工資法', aliases: [] },
  { code: 'N0030014', name: '性別平等工作法', aliases: ['性平法', '性別工作平等法'] },
  { code: 'N0050031', name: '勞工職業災害保險及保護法', shortName: '災保法', aliases: ['災保法', '勞工職業災害保險法'] },
  { code: 'N0050001', name: '勞工保險條例', shortName: '勞保條例', aliases: ['勞保條例'] },
  { code: 'N0050021', name: '就業保險法', aliases: ['就保法'] },
  { code: 'N0030020', name: '勞工退休金條例', shortName: '勞退條例', aliases: ['勞退條例'] },
];

/** 依全名或簡稱找法規。 */
export function findLaw(nameOrAlias: string): LawSource | undefined {
  return LAWS.find((law) => law.name === nameOrAlias || law.aliases.includes(nameOrAlias));
}

/** 回答引用條號時使用的名稱，例如「勞基法」；沒有設定 shortName 就用全名。 */
export function citationName(law: LawSource): string {
  return law.shortName ?? law.name;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 所有法規全名與簡稱組成的正則片段，長的排前面，避免「勞基法」比對到更長名稱的一部分。 */
export const LAW_NAME_PATTERN = LAWS.flatMap((law) => [law.name, ...law.aliases])
  .sort((a, b) => b.length - a.length)
  .map(escapeRegExp)
  .join('|');
