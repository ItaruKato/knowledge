import { describe, expect, it } from 'vitest';
import { isListed, tabsOf } from './companies';

describe('会社タブの分け方', () => {
  it('上場の欄があれば欄で決める', () => {
    expect(isListed('東証プライム', undefined)).toBe(true);
    expect(isListed('東証グロース', '中小企業')).toBe(true);
    expect(isListed('未上場', '上場企業')).toBe(false);
    expect(isListed(' 非上場 ', undefined)).toBe(false);
  });
  it('欄がなければ AI の規模・段階で決め、それもなければ非上場', () => {
    expect(isListed(undefined, '上場企業')).toBe(true);
    expect(isListed('', 'スタートアップ（シード〜シリーズA）')).toBe(false);
    expect(isListed(undefined, undefined)).toBe(false);
  });
  it('投資家は上場・非上場のどちらかにも入る', () => {
    expect(tabsOf({ listed: false, investor: true })).toEqual(['unlisted', 'investor']);
    expect(tabsOf({ listed: true, investor: false })).toEqual(['listed']);
  });
});
