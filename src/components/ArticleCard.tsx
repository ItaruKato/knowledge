import { useState } from 'react';
import type { KbArticle } from '../types';
import { fmtDate, fmtTime } from '../lib/format';
import { linkProps } from '../lib/router';

/**
 * 記事1件のカード（読んだ記事・先行事例で使う）。name は画面に出す会社名（正式名が分かれば正式名）。
 * 文字が多いので、最初は 見出し・要約（2行まで）・自分のメモ だけを出し、元のタイトル・数字・課題・トーク例は「詳しく見る」で開く（2026-12-07 本人の決定）
 */
export function ArticleCard({ a, name }: { a: KbArticle; name?: string }) {
  const k = a.kb;
  const [open, setOpen] = useState(false);
  const parts = k ? [k.facts.length > 0 && '数字', k.challenges.length > 0 && '課題・狙い', k.talk.length > 0 && 'トーク例'].filter(Boolean) : [];
  const more = Boolean(k && (k.caseTitle || parts.length));
  return (
    <article className="card kbcard">
      <div className="badges">
        {k?.isCase && <span className="badge case">事例</span>}
        {a.source === 'search' && <span className="badge">全記事から整理（未読）</span>}
        {k?.industry && <span className="badge ind">{k.industry}</span>}
        {k?.stage && k.stage !== '不明' && <span className="badge stage">{k.stage}</span>}
        {!k && <span className="badge wait">{a.state === 'failed' ? '整理をやり直し中' : '整理待ち'}</span>}
        {a.stars > 0 && (
          <span className="stars" aria-label={`重要度 ${a.stars}`}>
            {'★'.repeat(a.stars)}
          </span>
        )}
      </div>
      <a className="ttl" href={a.url} target="_blank" rel="noreferrer">
        {k?.caseTitle || a.title}
      </a>
      <div className="byline">
        <a className="co" {...linkProps(`/c/${a.companyId}`)}>
          {name || a.company}
        </a>
        <span className="date">{fmtDate(a.publishedAt)}</span>
      </div>
      {open && k?.caseTitle && <p className="orig">{a.title}</p>}
      {(k?.caseSummary || a.draft?.summary) && <p className={`sum ${open ? '' : 'clamp'}`}>{k?.caseSummary || a.draft?.summary}</p>}
      {a.memo && (
        <div className="block memo">
          <b className="lbl">自分のメモ</b>
          <p>{a.memo}</p>
        </div>
      )}
      {more && (
        <button type="button" className="moretoggle" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
          {open ? '閉じる' : `詳しく見る（${parts.join('、') || '元のタイトル'}）`}
        </button>
      )}
      {open && k && k.facts.length > 0 && (
        <div className="facts">
          {k.facts.map((f, i) => (
            <span key={i}>
              <b>{f.label}</b>
              {f.value}
            </span>
          ))}
        </div>
      )}
      {open && k && k.challenges.length > 0 && (
        <div className="block">
          <b className="lbl">課題・狙い</b>
          <div className="pills">
            {k.challenges.map((c) => (
              <span key={c} className="pill">
                {c}
              </span>
            ))}
          </div>
          {k.challengeNote && <p className="line">{k.challengeNote}</p>}
        </div>
      )}
      {open && k && k.talk.length > 0 && (
        <div className="block talkbox">
          <b className="lbl">トーク例</b>
          <ul className="talk">
            {k.talk.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="cardfoot">
        {a.themes && a.themes.length > 0 && (
          <div className="chips">
            {a.themes.map((t) => (
              <a key={t} className="chip" {...linkProps(`/themes/${t}`)}>
                # {t}
              </a>
            ))}
          </div>
        )}
        {a.analyzedAt && (
          <small className="ver">
            AIの整理 v{a.analysisV ?? 1} · {fmtTime(a.analyzedAt)}
          </small>
        )}
      </div>
    </article>
  );
}
