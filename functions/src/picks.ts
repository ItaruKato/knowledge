import { createHash } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { MODEL } from './analyze';
import { jstDate, jstDayStart } from './reports';
import { addUsage, usageOf } from './usage';

/**
 * 今日の出会い（v0.20。本人の決定 2026-12-07）：読んだ記事とは少し違う角度の記事に出会うためのタブ。
 * - 1日5件：「となり」3件（読んだ記事に近いが同じ話題ではない）＋「遠く」2件（読んだことのない業界・話題）
 * - AI（Opus）が候補から選び、1件ずつ「なぜ読むとよいか」と「あなたの知識とのつながり」を書く
 * - 「おもしろい」「いまいち」を押すと、次から近い記事を増やす／減らす（kbMeta/picks の feedback）
 * - 毎朝 8:40（kbPicks）と、画面の「別の5件を選ぶ」（kbJobs の picks）。一度出した記事は出さない（kbMeta/picks の shown）
 * 書く：kbReports/picks_YYYYMMDD（その日の5件）、kbMeta/picks（出した記事・評価）。読むだけ：kbIndex・kbArticles
 */

export const NEAR_N = 3;
export const FAR_N = 2;
/** AI に渡す候補の数 */
const NEAR_SHORT = 12;
const FAR_SHORT = 8;
/** 候補にする期間（日） */
const WINDOW_DAYS = 2;
const DAY = 86400e3;
/** 出した記事を覚えておく日数・評価を覚えておく件数 */
const SHOWN_KEEP_DAYS = 45;
const FEEDBACK_KEEP = 300;

export type PickKind = 'near' | 'far';
export type Feedback = 'like' | 'meh';

export interface PickCand {
  id: string;
  title: string;
  company: string;
  companyId: string;
  url: string;
  publishedAt: string;
  lead: string;
  industry?: string;
  type?: string;
  isCase?: boolean;
  /** 読んだ記事との近さ（いちばん近い読んだ記事とのコサイン類似度）と、その記事 */
  sim: number;
  nearestId?: string;
  /** 好み：「おもしろい」に近いほど＋、「いまいち」に近いほど− */
  prefer: number;
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** いちばん近いもの（なければ類似度 0） */
export function nearest(v: ArrayLike<number>, set: { id: string; v: ArrayLike<number> }[]): { sim: number; id?: string } {
  let best = { sim: 0, id: undefined as string | undefined };
  for (const s of set) {
    const c = cosine(v, s.v);
    if (c > best.sim) best = { sim: c, id: s.id };
  }
  return best;
}

/** 並びのぶれ（同じ日・同じ回なら同じ。0〜1） */
export function jitter(key: string): number {
  return parseInt(createHash('sha256').update(key).digest('hex').slice(0, 8), 16) / 0xffffffff;
}

const quantile = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);

/**
 * 候補を「となり」と「遠く」に分け、AI に渡す数まで絞る。
 * となり：近さが上位 5〜25%（いちばん近い 5% は、もう知っている話題とみなして外す）。好みの順（ぶれを少し足す）
 * 遠く：近さが下位 35%。読んだことのない業界を先に、事例らしい・事業の動きの記事を少し優先
 * どちらも同じ会社は1件、同じ業界は2件まで
 */
export function shortlist(cands: PickCand[], readIndustries: Set<string>, seed: string): { near: PickCand[]; far: PickCand[] } {
  const sims = cands.map((c) => c.sim).sort((a, b) => a - b);
  const hiCut = quantile(sims, 0.95);
  const nearCut = quantile(sims, 0.75);
  const farCut = quantile(sims, 0.35);
  const j = (c: PickCand) => jitter(`${seed}:${c.id}`) * 0.06;
  const bonus = (c: PickCand) => (c.isCase ? 0.04 : 0) - (c.type === 'その他' ? 0.04 : 0);
  const take = (list: PickCand[], n: number, used: Set<string>) => {
    const out: PickCand[] = [];
    const ind = new Map<string, number>();
    for (const c of list) {
      if (out.length >= n) break;
      if (used.has(c.id) || used.has(`co:${c.companyId}`)) continue;
      const k = c.industry || '不明';
      if ((ind.get(k) ?? 0) >= 2) continue;
      out.push(c);
      used.add(c.id);
      used.add(`co:${c.companyId}`);
      ind.set(k, (ind.get(k) ?? 0) + 1);
    }
    return out;
  };
  const used = new Set<string>();
  const nearPool = cands
    .filter((c) => c.sim >= nearCut && (c.sim < hiCut || hiCut === nearCut))
    .sort((a, b) => b.prefer + bonus(b) + j(b) - (a.prefer + bonus(a) + j(a)));
  let near = take(nearPool, NEAR_SHORT, used);
  // 遠いほど少し上に（遠さ × 0.5）、読んだことのない業界は＋0.1
  const farScore = (c: PickCand) => (farCut - c.sim) * 0.5 + (c.industry && !readIndustries.has(c.industry) ? 0.1 : 0) + c.prefer + bonus(c) + j(c);
  const farPool = cands.filter((c) => c.sim <= farCut).sort((a, b) => farScore(b) - farScore(a));
  let far = take(farPool, FAR_SHORT, used);
  // 読んだ記事が少ないなどで足りないときは、残りから近さの順（となり）・遠さの順（遠く）に足す
  if (near.length < NEAR_N) near = near.concat(take([...cands].sort((a, b) => b.sim - a.sim), NEAR_N - near.length, used));
  if (far.length < FAR_N) far = far.concat(take([...cands].sort((a, b) => a.sim - b.sim), FAR_N - far.length, used));
  return { near, far };
}

export const PicksOut = z.object({
  picks: z.array(z.object({ n: z.number(), reason: z.string(), bridge: z.string() })),
});

export const PICKS_SYSTEM = `あなたは、経営・事業支援／資金調達・M&A支援／マーケ・営業支援／人材・組織支援を提供する会社の営業担当者に、「今日読むとよい記事」をすすめる係です。狙いはセレンディピティ（思いがけない良い出会い）です。いつもの関心のど真ん中ではなく、少し外側にある記事から、読むと視野や引き出しが広がるものを選びます。
渡されるのは、担当者がこれまで読んだ記事の一覧（関心の地図）、「おもしろい」「いまいち」と評価した記事の例、そして候補の記事です。候補には「となり」（読んだ記事と近いが別の角度）と「遠く」（読んだことの少ない業界・話題）の印があり、いちばん近い読んだ記事も付いています。

picks: 「となり」から${NEAR_N}件、「遠く」から${FAR_N}件、合わせて${NEAR_N + FAR_N}件を選ぶ。業界・話題が重ならないようにする。宣伝だけの記事、中身の薄い記事は選ばない。「いまいち」の例に似た記事は避け、「おもしろい」の例に通じる記事を優先する。
  n は候補の番号。
  reason は、なぜ今日これを読むとよいかを1文（40〜70字。何が起きたか＋読むと得られる視点）。
  bridge は、担当者の知識とのつながりを1文（40〜80字）。「となり」は、いちばん近い読んだ記事やテーマと何が同じで何が違うか。「遠く」は、一見関係なさそうでも担当者のサービスや読んだ記事とどこでつながるか（例：別の業界で同じ課題を解いている、営業の話題に使える）。
記事に書かれていないことは書かない。番号は渡されたものだけを使う。`;

type PicksDeps = { db: Firestore; client: () => Anthropic; log?: (msg: string, data?: Record<string, unknown>) => void };

const vecOf = (d: DocumentSnapshot): number[] | null => {
  const e = d.get('emb') as { toArray?: () => number[] } | number[] | undefined;
  if (!e) return null;
  const v = Array.isArray(e) ? e : e.toArray?.();
  return v && v.length ? v : null;
};

async function getAllChunked(db: Firestore, col: string, ids: string[]): Promise<DocumentSnapshot[]> {
  const out: DocumentSnapshot[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const refs = ids.slice(i, i + 300).map((id) => db.collection(col).doc(id));
    if (refs.length) out.push(...(await db.getAll(...refs)));
  }
  return out;
}

interface PicksMeta {
  shown?: Record<string, string>;
  feedback?: Record<string, { v: Feedback; at: string; title?: string }>;
}

/** 今日の5件を選んで kbReports/picks_YYYYMMDD に書く。redo なら同じ日にもう一度（前の回に出した記事は除く） */
export async function makePicks(deps: PicksDeps, by: 'daily' | 'button', now = Date.now()) {
  const { db } = deps;
  const date = jstDate(now);
  const ref = db.collection('kbReports').doc(`picks_${date.replace(/-/g, '')}`);
  const prev = await ref.get();
  // 毎朝の自動は、今日の分がもうあれば作らない（ボタンで選び直した分を上書きしない）
  if (by === 'daily' && prev.exists && Array.isArray(prev.get('items')) && (prev.get('items') as unknown[]).length) return { skipped: true };
  const round = (Number(prev.get('round') ?? 0) || 0) + 1;
  const metaRef = db.collection('kbMeta').doc('picks');
  const meta = ((await metaRef.get()).data() ?? {}) as PicksMeta;
  const shown = meta.shown ?? {};
  const feedback = meta.feedback ?? {};

  // 関心の地図：読んだ記事（知識に入れない記事は除く）
  const arts = (await db.collection('kbArticles').get()).docs.filter((d) => d.get('state') !== 'excluded');
  const readIds = new Set(arts.map((d) => d.id));
  const readIndustries = new Set(arts.map((d) => String(d.get('kb.industry') ?? '')).filter((x) => x && x !== '不明'));
  const readVecs = (await getAllChunked(db, 'kbIndex', [...readIds])).flatMap((d) => {
    const v = vecOf(d);
    return v ? [{ id: d.id, v }] : [];
  });
  const fbIds = Object.keys(feedback);
  const fbVecs = new Map(
    (await getAllChunked(db, 'kbIndex', fbIds)).flatMap((d) => {
      const v = vecOf(d);
      return v ? [[d.id, v] as const] : [];
    }),
  );
  const liked = fbIds.filter((id) => feedback[id].v === 'like' && fbVecs.has(id)).map((id) => ({ id, v: fbVecs.get(id)! }));
  const meh = fbIds.filter((id) => feedback[id].v === 'meh' && fbVecs.has(id)).map((id) => ({ id, v: fbVecs.get(id)! }));

  // 候補：直近2日の全記事（知識に入れない記事・読んだ記事・出したことのある記事・評価した記事は除く）
  const from = `${jstDate(jstDayStart(now) - (WINDOW_DAYS - 1) * DAY)}T00:00:00+09:00`;
  const snap = await db.collection('kbIndex').where('publishedAt', '>=', from).get();
  const cands: PickCand[] = [];
  for (const d of snap.docs) {
    if (d.get('state') === 'excluded' || readIds.has(d.id) || shown[d.id] || feedback[d.id]) continue;
    const v = vecOf(d);
    if (!v) continue;
    const near = nearest(v, readVecs);
    const like = liked.length ? nearest(v, liked).sim : 0;
    const dislike = meh.length ? nearest(v, meh).sim : 0;
    cands.push({
      id: d.id,
      title: String(d.get('title') ?? ''),
      company: String(d.get('company') ?? ''),
      companyId: String(d.get('companyId') ?? ''),
      url: String(d.get('url') ?? ''),
      publishedAt: String(d.get('publishedAt') ?? ''),
      lead: String(d.get('lead') ?? ''),
      industry: (d.get('industry') as string | undefined) || undefined,
      type: (d.get('type') as string | undefined) || undefined,
      isCase: d.get('isCase') === true,
      sim: near.sim,
      nearestId: near.id,
      prefer: (like - dislike) * 0.5,
    });
  }
  if (cands.length < NEAR_N + FAR_N) {
    await ref.set({ kind: 'picks', date, round, items: [], counts: { candidates: cands.length }, note: '候補の記事がまだ目録に足りません', at: new Date().toISOString() });
    return { picks: 0, candidates: cands.length };
  }

  const { near, far } = shortlist(cands, readIndustries, `${date}:${round}`);
  const list = [...near.map((c) => ({ c, kind: 'near' as const })), ...far.map((c) => ({ c, kind: 'far' as const }))];
  const readById = new Map(arts.map((d) => [d.id, d]));
  const readTitle = (id?: string) => {
    const d = id ? readById.get(id) : undefined;
    return d ? String(d.get('kb.caseTitle') || d.get('title') || '').slice(0, 60) : '';
  };
  const map = arts
    .slice(0, 80)
    .map((d) => `- ${String(d.get('kb.caseTitle') || d.get('title') || '').slice(0, 60)}｜${d.get('kb.industry') ?? ''}｜${((d.get('themes') as string[] | undefined) ?? []).join('・')}`);
  const fbLine = (v: Feedback) =>
    fbIds
      .filter((id) => feedback[id].v === v && feedback[id].title)
      .slice(-15)
      .map((id) => `- ${feedback[id].title}`)
      .join('\n') || '（まだありません）';
  const content = [
    `担当者がこれまで読んだ記事（関心の地図。${arts.length} 件のうち最大80件）:\n${map.join('\n') || '（まだありません）'}`,
    `「おもしろい」と評価した記事:\n${fbLine('like')}`,
    `「いまいち」と評価した記事:\n${fbLine('meh')}`,
    `候補の記事（[番号] 印｜会社｜タイトル｜業界｜種類｜冒頭｜いちばん近い読んだ記事）:\n${list
      .map(
        ({ c, kind }, i) =>
          `[${i + 1}] ${kind === 'near' ? 'となり' : '遠く'}｜${c.company}｜${c.title.slice(0, 100)}｜${c.industry ?? '業界不明'}｜${c.type ?? ''}｜${c.lead.replace(/\s+/g, ' ').slice(0, 80)}｜${readTitle(c.nearestId) || 'なし'}`,
      )
      .join('\n')}`,
  ].join('\n\n');

  const r = await deps.client().beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: betaZodOutputFormat(PicksOut) },
    system: [{ type: 'text', text: PICKS_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  });
  const model = r.model ?? MODEL;
  await addUsage(db, usageOf(model, r.usage), 'picks');
  const o = r.parsed_output;
  if (r.stop_reason === 'refusal' || !o) throw new Error(`今日の出会いを選べませんでした（${r.stop_reason}）`);

  const items = choose(list, o.picks).map(({ c, kind, reason, bridge }) => ({
    id: c.id,
    kind,
    title: c.title,
    company: c.company,
    companyId: c.companyId,
    url: c.url,
    publishedAt: c.publishedAt,
    ...(c.industry ? { industry: c.industry } : {}),
    ...(c.type ? { type: c.type } : {}),
    reason,
    bridge,
    ...(c.nearestId && readTitle(c.nearestId) ? { nearestId: c.nearestId, nearestTitle: readTitle(c.nearestId) } : {}),
  }));
  await ref.set({ kind: 'picks', date, round, items, counts: { candidates: cands.length, near: near.length, far: far.length }, model, by, at: new Date().toISOString() });

  // 出した記事を覚える（古いものは忘れる）
  const keepFrom = jstDate(now - SHOWN_KEEP_DAYS * DAY);
  const nextShown = Object.fromEntries(Object.entries(shown).filter(([, d]) => d >= keepFrom));
  for (const it of items) nextShown[it.id] = date;
  // mergeFields：shown をまるごと置き換える（merge だと中身が足し合わされ、忘れたい記事が残る）。feedback はそのまま
  await metaRef.set({ shown: nextShown }, { mergeFields: ['shown'] });
  return { picks: items.length, candidates: cands.length, round };
}

/** AI の選んだ番号を、となり3件・遠く2件にそろえる（足りなければ候補の上から理由なしで足す） */
export function choose<T extends { kind: PickKind }>(list: T[], picks: { n: number; reason: string; bridge: string }[]): (T & { reason: string; bridge: string })[] {
  const want = { near: NEAR_N, far: FAR_N };
  const got = { near: 0, far: 0 };
  const seen = new Set<number>();
  const out: (T & { reason: string; bridge: string })[] = [];
  for (const p of picks) {
    const x = list[p.n - 1];
    if (!x || seen.has(p.n) || got[x.kind] >= want[x.kind]) continue;
    seen.add(p.n);
    got[x.kind]++;
    out.push({ ...x, reason: p.reason.trim().slice(0, 160), bridge: p.bridge.trim().slice(0, 200) });
  }
  list.forEach((x, i) => {
    if (got[x.kind] < want[x.kind] && !seen.has(i + 1)) {
      seen.add(i + 1);
      got[x.kind]++;
      out.push({ ...x, reason: '', bridge: '' });
    }
  });
  // となり → 遠く の順に並べる
  return out.sort((a, b) => Number(a.kind === 'far') - Number(b.kind === 'far'));
}

/** 「おもしろい」「いまいち」（none で取り消し）を覚える */
export async function setFeedback(db: Firestore, id: string, v: Feedback | 'none') {
  const ref = db.collection('kbMeta').doc('picks');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const fb = { ...((s.get('feedback') ?? {}) as NonNullable<PicksMeta['feedback']>) };
    if (v === 'none') delete fb[id];
    else {
      const t = await tx.get(db.collection('kbIndex').doc(id));
      fb[id] = { v, at: new Date().toISOString(), title: String(t.get('title') ?? '').slice(0, 80) };
    }
    // 多すぎたら古い評価から忘れる
    const keep = Object.entries(fb)
      .sort((a, b) => b[1].at.localeCompare(a[1].at))
      .slice(0, FEEDBACK_KEEP);
    // mergeFields：feedback をまるごと置き換える（取り消し・忘れた評価が残らないように）。shown はそのまま
    tx.set(ref, { feedback: Object.fromEntries(keep) }, { mergeFields: ['feedback'] });
  });
}
