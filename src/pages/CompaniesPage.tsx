import { useMemo, useState } from 'react';
import { linkProps } from '../lib/router';
import { fmtDate } from '../lib/format';
import { COMPANY_TABS, isListed, tabsOf, type CompanyTab } from '../lib/companies';
import type { KbData } from '../data/useKb';

/** 会社ページから戻ったときに同じタブを出すため、選んだタブを覚えておく */
const TAB_KEY = 'kb.companyTab';
const savedTab = (): CompanyTab => {
  const v = sessionStorage.getItem(TAB_KEY);
  return COMPANY_TABS.some((t) => t.key === v) ? (v as CompanyTab) : 'unlisted';
};

/** 読んだ記事のある会社を、非上場・上場・投資家のタブに分けて出す（全社の一覧と絞り込みは Long List で） */
export function CompaniesPage({ data, q }: { data: KbData; q: string }) {
  const [tab, setTabState] = useState<CompanyTab>(savedTab);
  const setTab = (t: CompanyTab) => {
    sessionStorage.setItem(TAB_KEY, t);
    setTabState(t);
  };
  const list = useMemo(() => {
    const m = new Map<string, { cid: string; name: string; pr: string; count: number; last: string; industry?: string; stage?: string; stars: number }>();
    for (const a of data.articles) {
      const c = m.get(a.companyId) ?? { cid: a.companyId, name: data.names[a.companyId] ?? a.company, pr: a.company, count: 0, last: '', industry: a.kb?.industry, stars: 0 };
      c.count++;
      c.stars = Math.max(c.stars, a.stars ?? 0);
      if ((a.publishedAt ?? '') > c.last) c.last = a.publishedAt;
      c.industry ??= a.kb?.industry;
      if (a.kb?.stage && a.kb.stage !== '不明') c.stage ??= a.kb.stage;
      m.set(a.companyId, c);
    }
    const w = q.normalize('NFKC').toLowerCase().trim();
    return [...m.values()]
      .map((c) => {
        const info = data.companies[c.cid];
        const listedText = data.listed[c.cid];
        const listed = isListed(listedText, c.stage);
        const investor = info?.investor === true;
        return { ...c, listedText, listed, investor, investorNote: info?.investorNote ?? '', tabs: tabsOf({ listed, investor }) };
      })
      .filter((c) => !w || `${c.name} ${c.pr} ${c.industry ?? ''}`.normalize('NFKC').toLowerCase().includes(w))
      .sort((x, y) => y.last.localeCompare(x.last));
  }, [data.articles, data.names, data.companies, data.listed, q]);

  const counts = Object.fromEntries(COMPANY_TABS.map(({ key }) => [key, list.filter((c) => c.tabs.includes(key)).length])) as Record<CompanyTab, number>;
  const shown = list.filter((c) => c.tabs.includes(tab));

  return (
    <div className="results">
      <div className="toolbar">
        <div className="seg ctabs" role="tablist">
          {COMPANY_TABS.map(({ key, label }) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
              <span className="n">{counts[key]}</span>
            </button>
          ))}
        </div>
      </div>
      <p className="note">
        {tab === 'investor'
          ? 'ほかの会社への投資を事業にしている会社（VC・CVC・ファンドなど）です。AI が会社のまとめを作るときに判断します。上場・非上場のタブにも出ます。'
          : tab === 'listed'
            ? '上場している会社です（PR TIMES の会社情報の上場の欄で分けています）。'
            : '上場していない会社です（上場の欄が分からない会社もここに入ります）。'}
        読んだ記事のある会社だけです（全社の一覧は Long List で）。
        {q.trim() ? `「${q.trim()}」に当てはまる会社：${shown.length} 社` : ''}
      </p>
      {shown.length === 0 && <p className="note">{tab === 'investor' ? '投資家と判断された会社はまだありません。' : '当てはまる会社はありません。'}</p>}
      {shown.map((c) => (
        <a key={c.cid} className="card crow" {...linkProps(`/c/${c.cid}`)}>
          <span className="crowhead">
            <b>{c.name}</b>
            {c.listed && <span className="badge ind">{c.listedText && c.listedText !== '未上場' ? c.listedText : '上場'}</span>}
            {c.investor && <span className="badge inv">投資家</span>}
          </span>
          {tab === 'investor' && c.investorNote && <small className="crownote">{c.investorNote}</small>}
          <small className="sub">
            {c.industry ?? ''} · 読んだ記事 {c.count}件 · 最新 {fmtDate(c.last)}
            {c.stars ? ` · ${'★'.repeat(c.stars)}` : ''}
          </small>
        </a>
      ))}
    </div>
  );
}
