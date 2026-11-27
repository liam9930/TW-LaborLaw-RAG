import table from '@/data/official-links.json';
import { parseOfficialLinks } from '@/lib/official-links';

/** 人工整理的勞動部說明連結（server 端載入時驗證格式）。 */
export const OFFICIAL_LINKS = parseOfficialLinks(table);
