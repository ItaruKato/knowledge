import { createHash } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { Firestore } from 'firebase-admin/firestore';
import { MODEL, SERVICES, themeName } from './analyze';
import { addUsage, usageOf } from './usage';
import { withLease } from './lease';

/**
 * ネタ帳のテーマのまとめ直し（v0.18。本人の決定 2026-12-07）。
 * - 粗さ：サービスごとに5〜8個を目安（記事が少ないうちはもっと少なくてよい）
 * - いつ：ネタ帳の「まとめ直し案を作る」ボタン（kbJobs の theme_propose）と、毎週日曜 20:30 の自動（kbThemeReview）
 * - 反映：AI の案を kbMeta/themeMerge に置き、本人が画面で「反映する」（theme_apply）を押したときだけ記事に反映する。「見送る」は theme_dismiss
 * 反映は取り込み（kbIngest）と重ならないよう、取り込みと同じ印（lock_ingest）を取ってから行う。
 */

export interface ThemeGroup {
  name: string;
  service: string;
  description: string;
  /** まとめる前のテーマ名（そのまま残すテーマは [name]） */
  from: string[];
}

export interface ThemeMerge {
  state: 'working' | 'proposed' | 'nochange' | 'applied' | 'dismissed' | 'failed';
  groups?: ThemeGroup[];
  /** 案を作ったときのテーマの指紋（反映までにテーマが増減したら作り直してもらう） */
  basis?: string;
  before?: number;
  after?: number;
  by?: string;
  model?: string;
  at?: string;
  appliedAt?: string;
  error?: string;
}

const MERGE_REF = (db: Firestore) => db.collection('kbMeta').doc('themeMerge');

const Proposal = z.object({
  groups: z.array(
    z.object({
      name: z.string(),
      service: z.enum([...SERVICES, 'その他']),
      description: z.string(),
      from: z.array(z.string()),
    }),
  ),
});

export const MERGE_SYSTEM = `あなたは、経営・事業支援／資金調達・M&A支援／マーケ・営業支援／人材・組織支援を提供する会社の営業担当者の「ネタ帳」を整える係です。
ネタ帳のテーマは記事ごとに AI が作ってきたため、細かすぎるテーマや似たテーマが増えています。営業で使いやすい粗さにまとめ直す案を作ってください。

- サービスごとにテーマを5〜8個にする。記事が少ないサービスは、もっと少なくてよい（無理に分けない）。
- いまあるテーマは、どれか1つの新しいテーマに必ず入れる（from に、いまあるテーマ名を一字一句そのまま書く。1つのテーマを2つの from に入れない）。
- すでにちょうどよい粗さのテーマは、そのままの名前で残してよい（name と from が同じ）。
- 新しいテーマの名前は、営業で話題にできる切り口の短い名詞句（6〜16字。例: 「シード期の資金調達」「事業承継型のM&A」「地方企業のDX投資」）。会社名・商品名は入れない。「ニュース」「その他」のような広すぎる名前は避ける。
- service はそのテーマがいちばん関係するサービス。いまのテーマのサービスと違ってもよい。description はテーマの説明を1文。
- 例の記事の見出しは、テーマの中身を知るための参考。日本語で答える。`;

/** テーマの指紋（名前と件数）。案を作ったあとにテーマが変わったかを見る */
export function themeBasis(themes: { name: string; count: number }[]): string {
  const s = [...themes].sort((a, b) => a.name.localeCompare(b.name)).map((t) => `${t.name}:${t.count}`);
  return createHash('sha256').update(s.join('\n')).digest('hex').slice(0, 16);
}

/**
 * AI の案を整える：知らないテーマ名は捨て、2つに入ったテーマは先の方だけに、どこにも入らなかったテーマはそのまま残す。
 * 同じ新しい名前のグループは1つにまとめる
 */
export function tidyGroups(raw: ThemeGroup[], current: { name: string; service: string; description: string }[]): ThemeGroup[] {
  const byName = new Map(current.map((t) => [t.name, t]));
  const byNorm = new Map(current.map((t) => [themeName(t.name), t.name]));
  const used = new Set<string>();
  const out = new Map<string, ThemeGroup>();
  for (const g of raw) {
    const name = themeName(g.name);
    if (!name) continue;
    const from = g.from.map((f) => byNorm.get(themeName(f))).filter((f): f is string => Boolean(f) && !used.has(f!));
    if (!from.length) continue;
    from.forEach((f) => used.add(f));
    const cur = out.get(name);
    if (cur) cur.from.push(...from);
    else out.set(name, { name, service: g.service, description: g.description.trim().slice(0, 120), from });
  }
  for (const t of current) {
    if (used.has(t.name)) continue;
    const cur = out.get(t.name);
    if (cur) cur.from.push(t.name);
    else out.set(t.name, { name: t.name, service: t.service, description: t.description, from: [t.name] });
  }
  // 新しい名前が、まとめに入らなかった別のいまあるテーマと同じなら、上で1つにまとめてある
  return [...out.values()].map((g) => ({ ...g, service: g.service || byName.get(g.from[0])?.service || 'その他' }));
}

/** 名前が変わる・まとまるグループがあるか */
export const hasChange = (groups: ThemeGroup[]) => groups.some((g) => g.from.length !== 1 || g.from[0] !== g.name);

/** まとめ直しの案を作る（記事には反映しない）。by: button / weekly */
export async function proposeThemeMerge(deps: { db: Firestore; client: () => Anthropic }, by: string): Promise<ThemeMerge['state'] | 'skipped'> {
  const { db } = deps;
  const ref = MERGE_REF(db);
  const snap = await db.collection('kbThemes').get();
  const themes = snap.docs
    .map((d) => ({ name: String(d.get('name') ?? d.id), count: Number(d.get('count') ?? 0), service: String(d.get('service') ?? 'その他'), description: String(d.get('description') ?? '') }))
    .filter((t) => t.count > 0);
  const basis = themeBasis(themes);
  const prev = ((await ref.get()).data() ?? {}) as ThemeMerge;
  // 毎週の自動：前の案からテーマが変わっていなければ作り直さない（費用をかけない）
  if (by === 'weekly' && prev.basis === basis && prev.state !== 'failed') return 'skipped';
  // 作っている最中（5分以内）なら、二重に作らない
  if (prev.state === 'working' && prev.at && Date.now() - Date.parse(prev.at) < 300_000) return 'skipped';
  if (themes.length < 2) {
    await ref.set({ state: 'nochange', groups: [], basis, before: themes.length, after: themes.length, by, at: new Date().toISOString() });
    return 'nochange';
  }
  await ref.set({ state: 'working', by, at: new Date().toISOString() });
  try {
    // テーマの中身を知るため、各テーマの記事の見出しを3件まで渡す
    const arts = await db.collection('kbArticles').where('state', '==', 'done').select('themes', 'title', 'kb.caseTitle').get();
    const examples = new Map<string, string[]>();
    for (const a of arts.docs) {
      const title = String(a.get('kb.caseTitle') || a.get('title') || '').slice(0, 60);
      for (const t of (a.get('themes') as string[] | undefined) ?? []) {
        const l = examples.get(t) ?? [];
        if (l.length < 3 && title) l.push(title);
        examples.set(t, l);
      }
    }
    const lines = themes
      .sort((a, b) => a.service.localeCompare(b.service) || b.count - a.count)
      .map((t) => `- ${t.name}（${t.service}・${t.count}件）${t.description ? `：${t.description}` : ''}${(examples.get(t.name) ?? []).length ? `\n  例: ${examples.get(t.name)!.join(' / ')}` : ''}`);
    const r = await deps.client().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: betaZodOutputFormat(Proposal) },
      system: [{ type: 'text', text: MERGE_SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `いまあるテーマ ${themes.length} 個:\n${lines.join('\n')}` }],
    });
    const model = r.model ?? MODEL;
    await addUsage(db, usageOf(model, r.usage), 'themes');
    const o = r.parsed_output;
    if (r.stop_reason === 'refusal' || !o) throw new Error(`案を作れませんでした（${r.stop_reason}）`);
    const groups = tidyGroups(o.groups, themes);
    const state: ThemeMerge['state'] = hasChange(groups) ? 'proposed' : 'nochange';
    await ref.set({ state, groups, basis, before: themes.length, after: groups.length, by, model, at: new Date().toISOString() });
    return state;
  } catch (e) {
    await ref.set({ state: 'failed', by, error: String(e).slice(0, 300), at: new Date().toISOString() });
    throw e;
  }
}

/** 記事のテーマ名を、まとめ直しの対応表で置き換える（重なったら1つに） */
export function remapThemes(names: string[], map: Map<string, string>): string[] {
  return [...new Set(names.map((n) => map.get(n) ?? n))];
}

/** 本人が「反映する」を押した案を、記事（kbArticles）とテーマ（kbThemes）に反映する */
export async function applyThemeMerge(db: Firestore): Promise<{ articles: number; themes: number }> {
  const ref = MERGE_REF(db);
  const r = await withLease(db, 'ingest', 300_000, async () => {
    const m = ((await ref.get()).data() ?? {}) as ThemeMerge;
    if (m.state !== 'proposed' || !m.groups?.length) throw new Error('反映できる案がありません');
    const tsnap = await db.collection('kbThemes').get();
    const live = tsnap.docs
      .map((d) => ({ name: String(d.get('name') ?? d.id), count: Number(d.get('count') ?? 0) }))
      .filter((t) => t.count > 0);
    if (themeBasis(live) !== m.basis) throw new Error('案を作ったあとにテーマが増えたり減ったりしました。もう一度「まとめ直し案を作る」を押してください');

    const map = new Map<string, string>();
    for (const g of m.groups) for (const f of g.from) map.set(f, g.name);
    const info = new Map(m.groups.map((g) => [g.name, g]));

    // 1. 記事のテーマ名を置き換え、新しい件数を数える（知識に入れない記事は数えない）
    const arts = await db.collection('kbArticles').select('themes', 'kb.themes', 'state').get();
    const counts = new Map<string, number>();
    let changed = 0;
    let batch = db.batch();
    let n = 0;
    for (const a of arts.docs) {
      const before = (a.get('themes') as string[] | undefined) ?? [];
      if (!before.length) continue;
      const after = remapThemes(before, map);
      if (a.get('state') !== 'excluded') for (const t of after) counts.set(t, (counts.get(t) ?? 0) + 1);
      if (after.length === before.length && after.every((t, i) => t === before[i])) continue;
      const kbThemes = ((a.get('kb.themes') as { name: string }[] | undefined) ?? []).map((t) => ({ ...t, name: map.get(t.name) ?? t.name }));
      const seen = new Set<string>();
      batch.update(a.ref, { themes: after, 'kb.themes': kbThemes.filter((t) => !seen.has(t.name) && seen.add(t.name)), themesMergedAt: new Date().toISOString() });
      changed++;
      if (++n >= 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();

    // 2. テーマを作り直す：新しいテーマは書き、なくなったテーマ（件数0のものも）は消す
    const now = new Date().toISOString();
    batch = db.batch();
    n = 0;
    const keep = new Set(counts.keys());
    for (const name of keep) {
      const g = info.get(name);
      const old = tsnap.docs.find((d) => d.id === name);
      batch.set(
        db.collection('kbThemes').doc(name),
        {
          name,
          count: counts.get(name) ?? 0,
          updatedAt: now,
          ...(g ? { service: g.service, description: g.description } : {}),
          ...(old ? {} : { createdAt: now, by: 'merge' }),
        },
        { merge: true },
      );
      if (++n >= 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    for (const d of tsnap.docs) {
      if (keep.has(d.id)) continue;
      batch.delete(d.ref);
      if (++n >= 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();
    // 指紋を反映後のテーマにしておく（毎週の自動は、そのあとテーマが変わったときだけ案を作る）
    const basis = themeBasis([...counts].map(([name, count]) => ({ name, count })));
    await ref.set({ state: 'applied', appliedAt: now, after: keep.size, basis }, { merge: true });
    return { articles: changed, themes: keep.size };
  });
  if (!r.ran) throw new Error('記事の取り込み中です。数分たってからもう一度押してください');
  return r.value;
}

/** 案を見送る */
export async function dismissThemeMerge(db: Firestore): Promise<void> {
  const ref = MERGE_REF(db);
  const m = ((await ref.get()).data() ?? {}) as ThemeMerge;
  if (m.state === 'proposed') await ref.set({ state: 'dismissed', dismissedAt: new Date().toISOString() }, { merge: true });
}
