import { describe, expect, it } from 'vitest';
import { buildMolQuestions, extractCitedArticles, htmlToText, parseFaqLinks, parseFaqPage, type MolEntry } from '@/eval/tools/mol-faq';

describe('htmlToText', () => {
  it('去掉標籤、還原實體，段落換行', () => {
    expect(htmlToText('<p>甲&amp;乙</p><p>丙<br/>丁</p>')).toBe('甲&乙\n丙\n丁');
  });

  it('CJK 相容字元轉回一般字，全形標點不變', () => {
    expect(htmlToText('依勞動基準法？，')).toBe('依勞動基準法？，');
  });
});

describe('parseFaqLinks / parseFaqPage', () => {
  it('從列表頁取出單題連結', () => {
    const html = '<a href="/1607/28690/2282/2284/2292/7234/post" title="下班後的教育訓練算工時嗎？">x</a><a href="/other/1/post" title="不是">y</a>';
    expect(parseFaqLinks(html, '/1607/28690/2282/2284/')).toEqual([{ id: '7234', subcategoryId: '2292', path: '/1607/28690/2282/2284/2292/7234/post', title: '下班後的教育訓練算工時嗎？' }]);
  });

  it('解析問題、答案與日期，問題去掉空白', () => {
    const html =
      '<th width="10%">問題</th>\n<td>\n 例假與 休息日之差別？ </td>\n</tr><tr><th>答案</th><td><p>依勞動基準法第36條。</p></td>\n</tr><li>更新日期:2021-10-20</li><li>發布日期:2014-11-27</li>';
    expect(parseFaqPage(html)).toEqual({ question: '例假與休息日之差別？', answer: '依勞動基準法第36條。', updated: '2021-10-20', published: '2014-11-27' });
  });

  it('找不到問題欄位時丟出錯誤', () => {
    expect(() => parseFaqPage('<html></html>')).toThrow('找不到「問題」');
  });
});

describe('extractCitedArticles', () => {
  it('條號歸給前面最近提到的法規，「同法」沿用', () => {
    expect(extractCitedArticles('', '依勞動基準法第38條規定…另依同法第39條，工資照給。')).toEqual(['勞動基準法:38', '勞動基準法:39']);
  });

  it('中文數字與「之一」', () => {
    expect(extractCitedArticles('', '勞動基準法第三十二條之一及勞工請假規則第九條')).toEqual(['勞動基準法:32-1', '勞工請假規則:9']);
  });

  it('第 6 步加入的法規：施行細則、性別平等工作法的條號都收，「同法」沿用', () => {
    expect(extractCitedArticles('', '依勞動基準法施行細則第5條、性別平等工作法第15條，同法第16條')).toEqual(['勞動基準法施行細則:5', '性別平等工作法:15', '性別平等工作法:16']);
  });

  it('單獨的「施行細則」「同法施行細則」指前面那部法規的施行細則；沒有收錄的施行細則不收', () => {
    expect(extractCitedArticles('', '勞動基準法第38條及同法施行細則第24條之1')).toEqual(['勞動基準法:38', '勞動基準法施行細則:24-1']);
    expect(extractCitedArticles('', '依勞工保險條例第58條及其施行細則第5條')).toEqual(['勞工保險條例:58']);
  });

  it('「同辦法」指前面的辦法（沒有收錄），不會接回勞基法', () => {
    expect(extractCitedArticles('', '「勞工退休準備金提撥及管理辦法」第2條（現為勞動基準法第56條第1項）；同辦法第6條規定，另依勞動基準法第57條')).toEqual(['勞動基準法:56', '勞動基準法:57']);
  });

  it('沒有收錄的法規會切斷「同法」', () => {
    expect(extractCitedArticles('', '依勞基法第24條；另依民法第487條，同法第488條')).toEqual(['勞動基準法:24']);
  });

  it('問題裡提到的法規當作上下文', () => {
    expect(extractCitedArticles('休息日出勤是否需符合勞動基準法第32條？', '雇主仍應遵守同法第32條第1項所定程序。')).toEqual(['勞動基準法:32']);
  });

  it('沒有法規上下文的條號不收；重複的只留一次', () => {
    expect(extractCitedArticles('', '依公司法第216條')).toEqual([]);
    expect(extractCitedArticles('', '勞基法第24條…勞基法第24條')).toEqual(['勞動基準法:24']);
  });
});

describe('buildMolQuestions', () => {
  const entry = (id: string, subcategoryId: string, answer: string): MolEntry => ({
    id,
    subcategoryId,
    path: `/1607/28690/2282/2284/${subcategoryId}/${id}/post`,
    title: `題目${id}`,
    question: `題目${id}？`,
    answer,
    updated: '2021-10-20',
    published: null,
  });
  const validKeys = new Set(['勞動基準法:24', '勞動基準法:38']);

  it('依規則分類：應答題（原問法 + 口語版）、刻意查不到、不列入', () => {
    const result = buildMolQuestions(
      [
        entry('1', '2290', '依勞動基準法第24條加給。'),
        entry('2', '2290', '依就業服務法第5條。'),
        entry('3', '2324', '請向主管機關申訴。'),
        entry('4', '2290', '依函釋辦理。'),
        // 性別平等工作法已收錄：沒寫條號時和其他類一樣不列入，不當作刻意查不到
        entry('5', '2320', '雇主應給予陪產檢及陪產假七日。'),
        entry('7086', '2286', '勞動基準法第24條、第38條。'),
      ],
      { '1': '加班費怎麼算？' },
      validKeys,
    );
    expect(result.questions.map((q) => [q.molId, q.type, q.q, q.expected])).toEqual([
      ['1', 'official', '題目1？', ['勞動基準法:24']],
      ['1', 'colloquial', '加班費怎麼算？', ['勞動基準法:24']],
      ['2', 'unanswerable', '題目2？', []],
      ['3', 'unanswerable', '題目3？', []],
    ]);
    expect(result.questions[0]).toMatchObject({ source: 'mol', molCategory: '工資', sourceUrl: 'https://www.mol.gov.tw/1607/28690/2282/2284/2290/1/post', molUpdated: '2021-10-20' });
    expect(result.excluded).toEqual([
      { id: '4', reason: 'uncited' },
      { id: '5', reason: 'uncited' },
      { id: '7086', reason: 'omnibus' },
    ]);
  });

  it('應答題缺少口語版、口語版對不到題目、引用不存在的條文時丟出錯誤', () => {
    expect(() => buildMolQuestions([entry('1', '2290', '勞動基準法第24條')], {}, validKeys)).toThrow('缺少口語版');
    expect(() => buildMolQuestions([], { '9': '多的' }, validKeys)).toThrow('對不到應答題');
    expect(() => buildMolQuestions([entry('1', '2290', '勞動基準法第99條')], { '1': 'x' }, validKeys)).toThrow('不存在的條文');
  });
});
