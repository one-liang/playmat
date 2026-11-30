import { describe, expect, it } from 'vitest';
import { detectPlatform, isStandalone } from './install';

const UA = {
  iPadDesktop:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  macChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.4; rv:125.0) Gecko/20100101 Firefox/125.0',
};

describe('安裝方法', () => {
  it('iPad 用 Mac 的使用者代理字串時，靠觸控點數認出來', () => {
    expect(detectPlatform({ userAgent: UA.iPadDesktop, maxTouchPoints: 5 })).toBe('ios');
    expect(detectPlatform({ userAgent: UA.iPadDesktop, maxTouchPoints: 0 })).toBe('mac-safari');
    expect(detectPlatform({ userAgent: UA.iPhone, maxTouchPoints: 5 })).toBe('ios');
  });

  it('Chrome 和 Edge 用瀏覽器的安裝功能，Firefox 不能安裝', () => {
    expect(detectPlatform({ userAgent: UA.macChrome })).toBe('chromium');
    expect(detectPlatform({ userAgent: UA.windowsEdge })).toBe('chromium');
    expect(detectPlatform({ userAgent: UA.firefox })).toBe('other');
  });

  it('從主畫面或桌面打開時算是安裝好的 App', () => {
    const win = (matches: boolean, standalone?: boolean) =>
      ({ matchMedia: () => ({ matches }), navigator: { standalone } }) as unknown as Window;
    expect(isStandalone(win(true))).toBe(true);
    expect(isStandalone(win(false, true))).toBe(true);
    expect(isStandalone(win(false))).toBe(false);
  });
});
