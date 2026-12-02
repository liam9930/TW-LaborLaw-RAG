import { describe, expect, it } from 'vitest';
import { LAWS } from '@/lib/laws';
import { SITE_DESCRIPTION, SITE_URL, webApplicationJsonLd } from '@/lib/site';

describe('site', () => {
  it('正式網址是 https、結尾沒有斜線', () => {
    expect(SITE_URL).toMatch(/^https:\/\/[^/]+$/);
  });

  it('說明裡的法規數量跟 LAWS 一致', () => {
    expect(SITE_DESCRIPTION).toContain(`${LAWS.length} 部`);
  });

  it('JSON-LD 是 WebApplication，免費、繁體中文', () => {
    const data = JSON.parse(webApplicationJsonLd());
    expect(data).toMatchObject({ '@type': 'WebApplication', url: SITE_URL, inLanguage: 'zh-Hant-TW', isAccessibleForFree: true, offers: { price: 0 } });
  });

  it('JSON-LD 不含 <，不會提早關掉 script 標籤', () => {
    expect(webApplicationJsonLd()).not.toContain('<');
  });
});
