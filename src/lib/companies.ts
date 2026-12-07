/**
 * 会社タブの分け方（v0.19）。
 * 上場かどうか：台帳の上場の欄（companies.profile.listed。「未上場」か市場の名前）で決める。
 * 欄がないときは、読んだ記事の AI の整理の規模・段階が「上場企業」なら上場とみなす。それもなければ非上場。
 */
export function isListed(listed: string | undefined, stage: string | undefined): boolean {
  const l = (listed ?? '').normalize('NFKC').trim();
  if (l) return !/^(未上場|非上場|なし|-)$/.test(l);
  return stage === '上場企業';
}

export type CompanyTab = 'unlisted' | 'listed' | 'investor';

export const COMPANY_TABS: { key: CompanyTab; label: string }[] = [
  { key: 'unlisted', label: '非上場' },
  { key: 'listed', label: '上場' },
  { key: 'investor', label: '投資家' },
];

/** 会社がどのタブに入るか（投資家は、上場・非上場のどちらかにも入る） */
export function tabsOf(c: { listed: boolean; investor: boolean }): CompanyTab[] {
  return [c.listed ? 'listed' : 'unlisted', ...(c.investor ? (['investor'] as const) : [])];
}
