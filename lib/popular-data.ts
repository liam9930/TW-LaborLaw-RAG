import answers from '@/data/popular-answers.json';
import { parsePopularAnswers } from '@/lib/popular';

/** 預先產生的熱門問題回答（server 端載入時驗證格式）。 */
export const POPULAR_ANSWERS = parsePopularAnswers(answers);
