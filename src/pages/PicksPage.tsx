import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore';
import { db } from '../firebase';
import { fmtDate, fmtTime } from '../lib/format';
import { linkProps } from '../lib/router';
import type { KbData } from '../data/useKb';

/**
 * 今日の出会い（v0.20。functions/src/picks.ts が選ぶ）。読んだ記事とは少し違う角度の記事に出会うためのタブ。
 * となり3件（読んだ記事に近いが別の角度）＋遠く2件（読んだことの少ない業界・話題）。毎朝 8:40 に選び、「別の5件を選ぶ」で選び直せる。
 * 「おもしろい」「いまいち」は次からの選び方に生かす（依頼は kbJobs に書き、関数が kbMeta/picks に覚える）
 */

interface PickItem {
  id: string;
  kind: 'near' | 'far';
  title: string;
  company: string;
  companyId: string;
  url: string;
  publishedAt: string;
  industry?: string;
  type?: string;
  reason: string;
  bridge: string;
  nearestId?: string;
  nearestTitle?: string;
}
interface PicksDoc {
  id: string;
  date: string;
  round?: number;
  items: PickItem[];
  note?: string;
  at?: string;
}
type Fb = 'like' | 'meh';

export function PicksPage({ data }: { data: KbData }) {
  const [docs, setDocs] = useState<PicksDoc[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [fb, setFb] = useState<Record<string, Fb>>({});
  const [job, setJob] = useState<{ id: string; state?: string; error?: string } | null>(null);

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'kbReports'), where('kind', '==', 'picks')),
        (s) => setDocs(s.docs.map((d) => ({ ...(d.data() as Omit<PicksDoc, 'id'>), id: d.id })).sort((a, b) => b.date.localeCompare(a.date))),
        () => setDocs([]),
      ),
    [],
  );
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'kbMeta', 'picks'),
        (s) => setFb(Object.fromEntries(Object.entries((s.get('feedback') ?? {}) as Record<string, { v: Fb }>).map(([k, v]) => [k, v.v]))),
        () => setFb({}),
      ),
    [],
  );
  useEffect(() => {
    if (!job?.id) return;
    return onSnapshot(doc(db, 'kbJobs', job.id), (s) => setJob((j) => (j ? { ...j, state: s.get('state'), error: s.get('error') } : j)));
  }, [job?.id]);

  const shown = useMemo(() => docs?.find((d) => d.id === sel) ?? docs?.[0], [docs, sel]);
  const readIds = useMemo(() => new Set(data.articles.map((a) => a.id)), [data.articles]);
  const busy = Boolean(job) && job?.state !== 'done' && job?.state !== 'failed';
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const isToday = shown?.date === today;

  const repick = async () => {
    const r = await addDoc(collection(db, 'kbJobs'), { type: 'picks', state: 'ready', at: serverTimestamp() });
    setJob({ id: r.id });
  };
  /** 評価（同じボタンをもう一度押すと取り消し）。画面はすぐ変え、関数が kbMeta/picks に覚える */
  const rate = async (id: string, v: Fb) => {
    const next = fb[id] === v ? 'none' : v;
    setFb((p) => {
      const o = { ...p };
      if (next === 'none') delete o[id];
      else o[id] = next;
      return o;
    });
    await addDoc(collection(db, 'kbJobs'), { type: 'pick_feedback', id, value: next, state: 'ready', at: serverTimestamp() });
  };

  return (
    <div className="results picks">
      <header className="pickshead">
        <h2>今日の出会い</h2>
        <p className="line">
          いつもの関心のど真ん中ではなく、<b className="pk near">となり</b>（読んだ記事に近いけれど別の角度）と
          <b className="pk far">遠く</b>（読んだことの少ない業界・話題）から、読むと視野が広がりそうな記事を毎朝5件選びます。
        </p>
        <div className="panelacts">
          <button type="button" className="btn primary" disabled={busy} onClick={repick}>
            {busy ? '選んでいます…（1分ほど）' : shown && isToday ? '別の5件を選ぶ' : '今すぐ選ぶ'}
          </button>
          {docs && docs.length > 1 && (
            <div className="chips" aria-label="前の日の出会い">
              {docs.slice(0, 7).map((d) => (
                <button key={d.id} type="button" className="chip" aria-pressed={shown?.id === d.id} onClick={() => setSel(d.id)}>
                  {d.date === today ? '今日' : fmtDate(d.date)}
                </button>
              ))}
            </div>
          )}
        </div>
        {job?.state === 'failed' && <p className="err">選べませんでした：{job.error}</p>}
      </header>

      {!docs && <p className="note">読み込み中…</p>}
      {docs && !shown && <p className="note">まだ選んだ記事がありません。毎朝 8:40 に選びます。「今すぐ選ぶ」でも選べます。</p>}
      {shown && (
        <p className="note">
          {shown.date === today ? '今日' : fmtDate(shown.date)}の出会い{shown.round && shown.round > 1 ? `（${shown.round}回目）` : ''}
          {shown.at ? ` · ${fmtTime(shown.at)} に選びました` : ''}
          {shown.note ? ` · ${shown.note}` : ''}
        </p>
      )}
      {shown?.items.map((it) => (
        <article key={it.id} className={`card kbcard pick ${it.kind}`}>
          <div className="badges">
            <span className={`badge pk ${it.kind}`}>{it.kind === 'near' ? 'となり' : '遠く'}</span>
            {it.industry && <span className="badge ind">{it.industry}</span>}
            {it.type && it.type !== 'その他' && <span className="badge">{it.type}</span>}
            {readIds.has(it.id) && <span className="badge stage">読んだ記事</span>}
          </div>
          <a className="ttl" href={it.url} target="_blank" rel="noreferrer">
            {it.title}
          </a>
          <div className="byline">
            <a className="co" {...linkProps(`/c/${it.companyId}`)}>
              {data.names[it.companyId] ?? it.company}
            </a>
            <span className="date">{fmtDate(it.publishedAt)}</span>
          </div>
          {it.reason && (
            <p className="sum">
              <b className="lbl">なぜ今日</b> {it.reason}
            </p>
          )}
          {it.bridge && (
            <div className="bridge">
              <b className="lbl">あなたの知識とのつながり</b>
              <p>{it.bridge}</p>
              {it.nearestTitle && <small className="sub">いちばん近い読んだ記事：{it.nearestTitle}</small>}
            </div>
          )}
          <div className="pickacts">
            <button type="button" className="rate" aria-pressed={fb[it.id] === 'like'} onClick={() => rate(it.id, 'like')}>
              おもしろい
            </button>
            <button type="button" className="rate meh" aria-pressed={fb[it.id] === 'meh'} onClick={() => rate(it.id, 'meh')}>
              いまいち
            </button>
            <small className="sub">押すと、次から近い記事が増えます／減ります（もう一度押すと取り消し）</small>
          </div>
        </article>
      ))}
    </div>
  );
}
