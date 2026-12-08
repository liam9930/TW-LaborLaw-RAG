import table from '@/data/minimum-wage.json';
import { parseMinimumWageData } from '@/lib/minimum-wage';

/** 人工整理的勞動部最低工資公告（載入時驗證格式、依生效日排序）。 */
export const MINIMUM_WAGES = parseMinimumWageData(table);
