import type Anthropic from '@anthropic-ai/sdk';
import { FieldValue, Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { summarizeCompany } from './company';
import { analyzeIndexed, searchIndex, type SearchFilters } from './search';
import { askQuestion } from './ask';
import { dailyReport, weeklyReport } from './reports';
import { approve, cleanupExpired, revokeAll } from './mcp/oauth';
import { applyThemeMerge, dismissThemeMerge, proposeThemeMerge } from './themes';
import { makePicks, setFeedback } from './picks';
import type { Embed } from './vertex';
import type { SendMail } from './mail';

/**
 * 画面からの依頼（kbJobs/{自動ID}）。画面から関数を直接呼ばない（外から呼べる入口を作らない）ため、依頼は Firestore に書いてもらう。
 * 依頼が書かれた瞬間に動く関数（Firestore のトリガー）が処理し、届かなかった分は10分ごとの取り込みのついでに拾う。1日たった依頼は消す。
 * - company: 会社ページの AI のまとめ（id: 会社ID、redo: 材料が同じでも作り直す）
 * - search: 全記事を意味で探す（q: 言葉、filters: 期間・種類・事例だけ）。結果は result.hits
 * - analyze: 全記事の検索結果の記事を詳しく整理する（id: 記事ID）。本人がボタンを押したときだけ
 * - report: レポートを今すぐ作る（kind: daily / weekly）。画面の「今すぐ作る」
 * - mcp_approve: Claude のチャットの窓口（MCP）のログインを本人が許可した（rid: 依頼の ID）。ルールで本人しか書けないので、これが本人の確認になる
 * - mcp_revoke: 窓口の全部の接続を切る
 * - ask: アプリ内の質問（q: 質問）。答えは result（answer・sources）。履歴として残す（1日たっても消さない）
 * - theme_propose: ネタ帳のテーマのまとめ直し案を作る（案は kbMeta/themeMerge。記事には反映しない）
 * - theme_apply: 本人が確かめた案を記事とテーマに反映する
 * - theme_dismiss: 案を見送る
 * - picks: 今日の出会いの5件を選び直す（前の回に出した記事は除く）
 * - pick_feedback: 今日の出会いの記事への評価（id: 記事ID、value: like / meh / none）
 */
export interface KbJob {
  type: 'company' | 'search' | 'analyze' | 'ask' | 'report' | 'mcp_approve' | 'mcp_revoke' | 'theme_propose' | 'theme_apply' | 'theme_dismiss' | 'picks' | 'pick_feedback';
  value?: 'like' | 'meh' | 'none';
  rid?: string;
  kind?: 'daily' | 'weekly';
  id?: string;
  redo?: boolean;
  q?: string;
  filters?: SearchFilters;
  state: 'ready' | 'working' | 'done' | 'failed';
  at?: Timestamp;
}

const CID_RE = /^\d{1,12}$/;
const AID_RE = /^\d+\.\d+$/;
type JobDeps = { db: Firestore; client: () => Anthropic; embed?: Embed; send?: SendMail; log?: (msg: string, data?: Record<string, unknown>) => void };
const KEEP_MS = 24 * 3600e3;

/** 依頼を引き受ける（同じ依頼が2回届いても1回だけ処理する） */
async function claim(db: Firestore, ref: DocumentReference): Promise<KbJob | null> {
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const j = s.data() as KbJob | undefined;
    if (!j || j.state !== 'ready') return null;
    tx.update(ref, { state: 'working', startedAt: FieldValue.serverTimestamp() });
    return j;
  });
}

export async function runJob(deps: JobDeps, ref: DocumentReference): Promise<string> {
  const job = await claim(deps.db, ref);
  if (!job) return 'skipped';
  try {
    if (job.type === 'company') {
      if (!CID_RE.test(job.id ?? '')) throw new Error('会社IDが正しくありません');
      const r = await summarizeCompany(deps.db, deps.client, job.id!, Boolean(job.redo));
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return r;
    }
    if (job.type === 'search') {
      if (!deps.embed) throw new Error('検索の準備ができていません');
      const hits = await searchIndex(deps.db, deps.embed, String(job.q ?? ''), job.filters ?? {});
      await ref.update({ state: 'done', result: { hits }, doneAt: FieldValue.serverTimestamp() });
      return 'searched';
    }
    if (job.type === 'mcp_approve') {
      if (!/^[0-9a-f]{32}$/.test(job.rid ?? '')) throw new Error('ログインの依頼が正しくありません');
      const r = await approve(deps.db, job.rid!);
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return r;
    }
    if (job.type === 'mcp_revoke') {
      const n = await revokeAll(deps.db);
      await ref.update({ state: 'done', result: { revoked: n }, doneAt: FieldValue.serverTimestamp() });
      return 'revoked';
    }
    if (job.type === 'report') {
      const r = job.kind === 'weekly' ? await weeklyReport(deps) : await dailyReport(deps);
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return 'reported';
    }
    if (job.type === 'ask') {
      if (!deps.embed) throw new Error('質問の準備ができていません');
      const r = await askQuestion({ db: deps.db, client: deps.client, embed: deps.embed }, String(job.q ?? ''));
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return 'answered';
    }
    if (job.type === 'theme_propose') {
      const r = await proposeThemeMerge(deps, 'button');
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return r;
    }
    if (job.type === 'theme_apply') {
      const r = await applyThemeMerge(deps.db);
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return 'applied';
    }
    if (job.type === 'theme_dismiss') {
      await dismissThemeMerge(deps.db);
      await ref.update({ state: 'done', doneAt: FieldValue.serverTimestamp() });
      return 'dismissed';
    }
    if (job.type === 'picks') {
      const r = await makePicks(deps, 'button');
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return 'picked';
    }
    if (job.type === 'pick_feedback') {
      if (!AID_RE.test(job.id ?? '')) throw new Error('記事IDが正しくありません');
      if (!['like', 'meh', 'none'].includes(String(job.value))) throw new Error('評価が正しくありません');
      await setFeedback(deps.db, job.id!, job.value!);
      await ref.update({ state: 'done', doneAt: FieldValue.serverTimestamp() });
      return 'noted';
    }
    if (job.type === 'analyze') {
      if (!AID_RE.test(job.id ?? '')) throw new Error('記事IDが正しくありません');
      const r = await analyzeIndexed(deps, job.id!);
      await ref.update({ state: 'done', result: r, doneAt: FieldValue.serverTimestamp() });
      return r;
    }
    throw new Error(`知らない依頼です: ${String(job.type)}`);
  } catch (e) {
    deps.log?.('kb job failed', { type: job.type, error: String(e).slice(0, 200) });
    await ref.update({ state: 'failed', error: String(e).slice(0, 300) });
    return 'failed';
  }
}

/** 予備：届かなかった依頼（2分以上 ready のまま）を処理し、1日たった依頼を消す */
export async function jobSweep(deps: JobDeps, until: number) {
  const { db } = deps;
  const ready = await db.collection('kbJobs').where('state', '==', 'ready').limit(20).get();
  let ran = 0;
  for (const d of ready.docs) {
    if (Date.now() >= until) break;
    const at = d.get('at') as Timestamp | undefined;
    if (at && Date.now() - at.toMillis() < 120_000) continue;
    await runJob(deps, d.ref);
    ran++;
  }
  const old = await db.collection('kbJobs').where('at', '<', Timestamp.fromMillis(Date.now() - KEEP_MS)).limit(200).get();
  if (!old.empty) {
    const b = db.batch();
    // 質問（ask）は履歴として残す
    for (const o of old.docs) if (o.get('type') !== 'ask') b.delete(o.ref);
    await b.commit();
  }
  // 窓口（MCP）の期限切れの鍵・コード・依頼も片づける
  await cleanupExpired(db).catch(() => 0);
  return { ran, cleaned: old.size };
}

/** 関数から依頼を足す（取り込みで記事を整理したら、その会社のまとめを作り直す） */
export async function addJob(db: Firestore, job: Omit<KbJob, 'state' | 'at'> & { by?: string }) {
  await db.collection('kbJobs').add({ ...job, state: 'ready', at: FieldValue.serverTimestamp() });
}
