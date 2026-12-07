import { useMemo, useState } from 'react';
import { ArticleCard } from '../components/ArticleCard';
import { applyFilters, byStarsThenDate, emptyFilters, facetCounts, FACETS, matrix, type Facet, type Filters } from '../lib/kb';
import { n } from '../lib/format';
import type { KbData } from '../data/useKb';

/** 絞り込みの一覧で最初に出す数 */
const SHOW = 6;

/** 先行事例：カード＋4つの切り口の絞り込み と 業界×テーマの件数表 */
export function CasesPage({ data, q }: { data: KbData; q: string }) {
  const [f0, setF] = useState<Filters>(emptyFilters);
  // 言葉は上の検索窓（全部のタブで共通）から
  const f = useMemo(() => ({ ...f0, q }), [f0, q]);
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState<Partial<Record<Facet, boolean>>>({});
  const items = useMemo(() => applyFilters(data.articles, f, undefined, data.names).sort(byStarsThenDate), [data.articles, f, data.names]);
  const toggle = (key: Facet, v: string) =>
    setF((p) => ({ ...p, [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] }));
  const active = FACETS.reduce((s, { key }) => s + f[key].length, 0);
  const m = useMemo(() => matrix(applyFilters(data.articles, { ...emptyFilters(), casesOnly: f.casesOnly, q }, undefined, data.names)), [data.articles, f.casesOnly, q, data.names]);

  return (
    <div className="cases">
      <aside className={`filters ${open ? 'open' : ''}`}>
        <label className="check">
          <input type="checkbox" checked={!f.casesOnly} onChange={(e) => setF({ ...f, casesOnly: !e.target.checked })} />
          事例以外の記事も含める
        </label>
        {FACETS.map(({ key, label }) => {
          const counts = facetCounts(data.articles, f, key, data.names);
          // 長い一覧は最初の数件だけ（選んだものはいつも出す）
          const shown = more[key] ? counts : counts.filter((c, i) => i < SHOW || f[key].includes(c.value));
          const hidden = counts.length - shown.length;
          return (
            <div key={key} className="facet" data-facet={key}>
              <b>
                {label}
                {f[key].length > 0 && <span className="fsel">{f[key].length}</span>}
              </b>
              {counts.length === 0 && <small className="sub">なし</small>}
              {shown.map(({ value, count }) => (
                <button key={value} type="button" className="fopt" aria-pressed={f[key].includes(value)} onClick={() => toggle(key, value)}>
                  <span>{value}</span>
                  <span className="n">{count}</span>
                </button>
              ))}
              {(hidden > 0 || (more[key] && counts.length > SHOW)) && (
                <button type="button" className="fmore" onClick={() => setMore((p) => ({ ...p, [key]: !p[key] }))}>
                  {more[key] ? '少なく表示 ▴' : `ほか ${hidden} 件を表示 ▾`}
                </button>
              )}
            </div>
          );
        })}
        {active > 0 && (
          <button type="button" className="ghost" onClick={() => setF({ ...emptyFilters(), casesOnly: f.casesOnly })}>
            絞り込みを消す
          </button>
        )}
      </aside>
      <section className="results">
        <div className="toolbar">
          <span className="meta count">
            <b>{n(items.length)}</b> 件
          </span>
          <button type="button" className="ghost onlysp" onClick={() => setOpen(!open)}>
            絞り込み{active ? `（${active}）` : ''}
          </button>
          <div className="seg">
            <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')}>
              カード
            </button>
            <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>
              業界×テーマ
            </button>
          </div>
        </div>
        {active > 0 && (
          <div className="selchips">
            {FACETS.flatMap(({ key, label }) =>
              f[key].map((v) => (
                <button key={`${key}:${v}`} type="button" className="selchip" data-facet={key} title={`${label}の絞り込みを外す`} onClick={() => toggle(key, v)}>
                  <small>{label}</small>
                  {v}
                  <span aria-hidden="true">×</span>
                </button>
              )),
            )}
            <button type="button" className="selclear" onClick={() => setF({ ...emptyFilters(), casesOnly: f.casesOnly })}>
              すべて外す
            </button>
          </div>
        )}
        {view === 'cards' ? (
          items.length ? (
            items.map((a) => <ArticleCard key={a.id} a={a} name={data.names[a.companyId]} />)
          ) : (
            <p className="note">当てはまる事例はありません。</p>
          )
        ) : (
          <div className="tablewrap">
            <table className="matrix">
              <thead>
                <tr>
                  <th>業界</th>
                  {m.cols.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                  <th>合計</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r) => (
                  <tr key={r.industry}>
                    <th>{r.industry}</th>
                    {m.cols.map((c) => {
                      const v = r.cells.get(c) ?? 0;
                      return (
                        <td key={c}>
                          {v > 0 && c !== m.other ? (
                            <button
                              type="button"
                              onClick={() => {
                                setF({ ...emptyFilters(), casesOnly: f.casesOnly, industry: r.industry === '不明' ? [] : [r.industry], theme: [c] });
                                setView('cards');
                              }}
                            >
                              {v}
                            </button>
                          ) : v > 0 ? (
                            v
                          ) : (
                            ''
                          )}
                        </td>
                      );
                    })}
                    <td>
                      <button
                        type="button"
                        onClick={() => {
                          setF({ ...emptyFilters(), casesOnly: f.casesOnly, industry: r.industry === '不明' ? [] : [r.industry] });
                          setView('cards');
                        }}
                      >
                        {r.total}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">数字を押すと、その事例のカードを出します。列は件数の多いテーマから10個まで。</p>
          </div>
        )}
      </section>
    </div>
  );
}
