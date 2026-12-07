import { useEffect, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { fmtDate } from '../lib/format';

/** functions/src/themes.ts の ThemeMerge（kbMeta/themeMerge） */
interface ThemeGroup {
  name: string;
  service: string;
  description: string;
  from: string[];
}
interface ThemeMerge {
  state?: 'working' | 'proposed' | 'nochange' | 'applied' | 'dismissed' | 'failed';
  groups?: ThemeGroup[];
  before?: number;
  after?: number;
  by?: string;
  at?: string;
  appliedAt?: string;
  error?: string;
}
type JobType = 'theme_propose' | 'theme_apply' | 'theme_dismiss';

/**
 * ネタ帳のテーマのまとめ直し（v0.18）。「まとめ直し案を作る」で AI が案を作り（毎週日曜にも自動で作る）、
 * 本人が中身を確かめて「反映する」を押したときだけ記事とテーマに反映する
 */
export function ThemeMergeBox({ counts, onChanged }: { counts: Record<string, number>; onChanged: () => void }) {
  const [m, setM] = useState<ThemeMerge>({});
  const [job, setJob] = useState<{ id: string; type: JobType; state?: string; error?: string } | null>(null);

  useEffect(() => onSnapshot(doc(db, 'kbMeta', 'themeMerge'), (s) => setM((s.data() as ThemeMerge | undefined) ?? {}), () => setM({})), []);
  useEffect(() => {
    if (!job?.id) return;
    return onSnapshot(doc(db, 'kbJobs', job.id), (s) => {
      const state = s.get('state') as string | undefined;
      setJob((j) => (j ? { ...j, state, error: s.get('error') } : j));
      if (state === 'done' && job.type === 'theme_apply') onChanged();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id]);

  const ask = async (type: JobType) => {
    const r = await addDoc(collection(db, 'kbJobs'), { type, state: 'ready', at: serverTimestamp() });
    setJob({ id: r.id, type });
  };
  const busy = (job && job.state !== 'done' && job.state !== 'failed') || m.state === 'working';
  const changes = (m.groups ?? []).filter((g) => g.from.length !== 1 || g.from[0] !== g.name);
  const kept = (m.groups ?? []).length - changes.length;
  const services = [...new Set(changes.map((g) => g.service))];

  return (
    <section className="card mergebox">
      <h3>テーマのまとめ直し</h3>
      <p className="note">
        細かすぎるテーマや似たテーマを、AI がサービスごとに5〜8個を目安にまとめ直す案を作ります。案を確かめて「反映する」を押すまで、ネタ帳は変わりません。毎週日曜の夜にも、テーマが増えていれば自動で案を作ります。
      </p>

      {m.state === 'proposed' && (
        <>
          <p className="mergesum">
            <b>{m.before}個 → {m.after}個</b>（{fmtDate(m.at ?? '')} に{m.by === 'weekly' ? '毎週の自動で' : ''}作った案。そのまま残すテーマ {kept}個）
          </p>
          {services.map((s) => (
            <div key={s} className="mergesvc">
              <b className="lbl">{s}</b>
              <ul>
                {changes
                  .filter((g) => g.service === s)
                  .map((g) => (
                    <li key={g.name}>
                      <div className="mergeto">
                        <span className="mergename">{g.name}</span>
                        {!counts[g.name] && <span className="badge">新しいテーマ</span>}
                      </div>
                      {g.description && <small className="sub">{g.description}</small>}
                      <div className="mergefrom">
                        {g.from.map((f) => (
                          <span key={f} className="chip">
                            {f}
                            <span className="n">{counts[f] ?? 0}</span>
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <div className="panelacts">
            <button type="button" className="btn primary" disabled={Boolean(busy)} onClick={() => void ask('theme_apply')}>
              反映する
            </button>
            <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => void ask('theme_dismiss')}>
              見送る
            </button>
          </div>
        </>
      )}

      {m.state !== 'proposed' && (
        <div className="panelacts">
          <button type="button" className="ghost" disabled={Boolean(busy)} onClick={() => void ask('theme_propose')}>
            まとめ直し案を作る
          </button>
        </div>
      )}

      {busy && (
        <p className="note">
          {job?.type === 'theme_apply' ? '反映しています…' : job?.type === 'theme_dismiss' ? '見送っています…' : '案を作っています…（1〜2分。1回 数十円）'}
        </p>
      )}
      {!busy && m.state === 'nochange' && <p className="note">いまのテーマはちょうどよい粗さなので、まとめ直す必要はありません（{fmtDate(m.at ?? '')}）。</p>}
      {!busy && m.state === 'applied' && <p className="note">{fmtDate(m.appliedAt ?? '')} にまとめ直しました（{m.before}個 → {m.after}個）。</p>}
      {!busy && m.state === 'dismissed' && <p className="note">前の案は見送りました。</p>}
      {!busy && m.state === 'failed' && <p className="err">案を作れませんでした：{m.error}</p>}
      {job?.state === 'failed' && <p className="err">できませんでした：{job.error}</p>}
    </section>
  );
}
