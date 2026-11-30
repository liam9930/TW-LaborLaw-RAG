import table from '@/data/penalties.json';
import type { PenaltyIndex } from '@/lib/penalties';

/** 罰則對照表（pnpm penalties 或 pnpm sync 產生）。 */
export const PENALTY_INDEX: PenaltyIndex = table;
