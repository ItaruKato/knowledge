/**
 * Firestore エミュレーターでの結合テスト（エミュレーターがないときは飛ばす）。
 * 実行: functions で npm run test:emulator
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import type Anthropic from '@anthropic-ai/sdk';
import { ingestSweep } from '../src/ingest';
import { runJob } from '../src/jobs';
import { COMPANY_V, type CompanyAi } from '../src/company';
import type { AnalysisOut } from '../src/analyze';

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = 'prtimes-inbox';
let db: Firestore;

const ID = '000000001.000012345';
const URL = `https://prtimes.jp/main/html/rd/p/${ID}.html`;
const PAGE = '<div id="press-release-body"><p>本文です。シリーズAで5億円を調達。</p></div>';

function out(themes: string[], articleType: AnalysisOut['articleType'] = '資金調達'): AnalysisOut {
  return {
    articleType,
    industry: 'SaaS',
    themes: themes.map((name) => ({ name, service: '資金調達・M&A支援', description: '説明' })),
    stage: 'スタートアップ（シード〜シリーズA）',
    stageReason: 'シリーズA',
    challenges: ['資金確保'],
    challengeNote: '採用と開発',
    isCase: true,
    caseTitle: '見出し',
    caseSummary: '要約',
    facts: [{ label: '調達額', value: '5億円' }],
    talk: ['トーク'],
  };
}

/** 決まった答えを返す Claude の代わり。受け取った内容を記録する */
function fakeClient(answers: (AnalysisOut | Error)[], seen: string[] = []) {
  return () =>
    ({
      beta: {
        messages: {
          parse: async (req: { messages: { content: string }[] }) => {
            seen.push(req.messages[0].content);
            const a = answers.shift();
            if (!a) throw new Error('no more answers');
            if (a instanceof Error) throw a;
            return { parsed_output: a, stop_reason: 'end_turn', model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 200 } };
          },
        },
      },
    }) as unknown as Anthropic;
}

async function putHandoff(patch: Record<string, unknown> = {}, status = 'done') {
  await db.doc(`saved/${ID}`).set({ decision: { status, at: '2026-11-12T00:00:00Z' } });
  await db.doc(`handoff/${ID}`).set({
    v: 1,
    id: ID,
    article: { id: ID, url: URL, title: 'テスト社がシリーズAで調達', company: 'テスト株式会社', publishedAt: '2026-11-10T10:00:00+09:00', lead: '冒頭' },
    readAt: Timestamp.fromMillis(Date.UTC(2026, 10, 12)),
    memo: 'メモ',
    myTags: [],
    stars: 1,
    draft: null,
    updatedAt: new Date().toISOString(),
    ...patch,
  });
}

describe.skipIf(!HOST)('Firestore エミュレーター', () => {
  beforeAll(() => {
    if (!getApps().length) initializeApp({ projectId: PROJECT });
    db = getFirestore();
  });
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  });

  it('読了の記事を取り込み、本文・台帳の情報・テーマを使って整理する', async () => {
    await db.doc('companies/12345').set({ name: 'テスト株式会社', profile: { listed: '未上場' }, gbiz: { employees: 30 } });
    await putHandoff();
    const seen: string[] = [];
    const r = await ingestSweep({ db, client: fakeClient([out(['シリーズAの大型調達'])], seen), get: async () => PAGE });
    expect(r).toMatchObject({ analyzed: 1, total: 1 });
    expect(seen[0]).toContain('本文です。');
    expect(seen[0]).toContain('従業員数: 30人');
    const a = (await db.doc(`kbArticles/${ID}`).get()).data()!;
    expect(a).toMatchObject({ state: 'done', bodyFrom: 'page', themes: ['シリーズAの大型調達'], companyId: '12345', memo: 'メモ' });
    expect(a.body).toBeUndefined();
    expect(a.readAt).toBe('2026-11-12T00:00:00.000Z');
    expect((await db.doc(`kbBodies/${ID}`).get()).data()).toMatchObject({ body: '本文です。シリーズAで5億円を調達。', from: 'page' });
    expect((await db.doc('kbThemes/シリーズAの大型調達').get()).data()).toMatchObject({ count: 1, by: 'ai' });
    // HP の読み込みは本人が指示したときだけ（自動では依頼しない）
    expect((await db.collection('webQueue').get()).size).toBe(0);
    expect((await db.collection('kbMeta').get()).docs.map((d) => d.id).some((k) => k.startsWith('usage_'))).toBe(true);

    // ★だけ変えた → 整理し直さずに写すだけ
    await putHandoff({ stars: 3 });
    const r2 = await ingestSweep({ db, client: fakeClient([]), get: async () => PAGE });
    expect(r2).toMatchObject({ synced: 1, analyzed: 0 });
    expect((await db.doc(`kbArticles/${ID}`).get()).get('stars')).toBe(3);

    // メモを変えた → 整理し直す。テーマが変わったら件数を直す
    await putHandoff({ memo: '別のメモ' });
    const r3 = await ingestSweep({ db, client: fakeClient([out(['地方企業のDX投資'])]), get: async () => PAGE });
    expect(r3).toMatchObject({ analyzed: 1 });
    expect((await db.doc('kbThemes/シリーズAの大型調達').get()).get('count')).toBe(0);
    expect((await db.doc('kbThemes/地方企業のDX投資').get()).get('count')).toBe(1);
  });

  it('読了を取り消した記事は外す', async () => {
    await putHandoff();
    await ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: async () => PAGE });
    await putHandoff({}, 'keep');
    const r = await ingestSweep({ db, client: fakeClient([]), get: async () => PAGE });
    expect(r).toMatchObject({ removed: 1, total: 0 });
    expect((await db.doc('kbThemes/テーマ').get()).get('count')).toBe(0);
  });

  it('AI が失敗したら、次の回にやり直す（3回まで）', async () => {
    await putHandoff();
    const r = await ingestSweep({ db, client: fakeClient([new Error('overloaded')]), get: async () => { throw new Error('down'); } });
    expect(r).toMatchObject({ failed: 1 });
    expect((await db.doc(`kbArticles/${ID}`).get()).data()).toMatchObject({ state: 'failed', tries: 1, bodyFrom: 'lead' });
    const r2 = await ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: async () => PAGE });
    expect(r2).toMatchObject({ analyzed: 1 });
    expect((await db.doc(`kbArticles/${ID}`).get()).data()).toMatchObject({ state: 'done', bodyFrom: 'page' });
  });

  it('本文を kbArticles に入れていた記事は、kbBodies へ移す', async () => {
    await putHandoff();
    await db.doc(`kbArticles/${ID}`).set({ id: ID, body: '古い本文', bodyFrom: 'page', state: 'done', inputHash: 'x' });
    await ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: async () => PAGE });
    expect((await db.doc(`kbArticles/${ID}`).get()).get('body')).toBeUndefined();
    expect((await db.doc(`kbBodies/${ID}`).get()).get('body')).toBe('古い本文');
  });

  it('記事を整理したら会社のまとめの依頼を足し、依頼を1回だけ処理する。材料が同じならまとめ直さない', async () => {
    await db.doc('companies/12345').set({ name: 'テスト株式会社' });
    await db.doc('companyArticles/12345').set({ name: 'テスト株式会社', a: { [ID]: { t: 'シリーズAで調達', p: '2026-11-10T10:00:00+09:00' } } });
    await putHandoff();
    await ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: async () => PAGE });
    const jobs = await db.collection('kbJobs').get();
    expect(jobs.docs.map((d) => d.data())).toMatchObject([{ type: 'company', id: '12345', state: 'ready' }]);

    const ai: CompanyAi = {
      summary: '要約',
      recent: ['2026-11 調達'],
      events: [{ date: '2026-11-10', type: '資金調達', title: 'シリーズA', amount: '5億円', counterpart: '', articleId: ID }],
      angles: ['切り口'],
      fits: [],
      businesses: ['会計SaaS'],
      capital: [{ counterpart: 'テストVC', relation: '出資を受けた', date: '2026-11-10', articleId: ID }],
      investor: false,
      investorNote: '',
    };
    const seen: string[] = [];
    const client = fakeClient([ai as unknown as AnalysisOut], seen);
    const ref = jobs.docs[0].ref;
    const [r1, r2] = await Promise.all([runJob({ db, client }, ref), runJob({ db, client }, ref)]);
    expect([r1, r2].sort()).toEqual(['made', 'skipped']);
    expect(seen[0]).toContain(`${ID}｜2026-11-10｜シリーズAで調達`);
    expect((await db.doc('kbCompanies/12345').get()).data()).toMatchObject({
      state: 'done',
      v: COMPANY_V,
      name: 'テスト株式会社',
      ai: { events: [{ articleId: ID }], businesses: ['会計SaaS'], capital: [{ counterpart: 'テストVC' }], investor: false, investorNote: '' },
    });
    expect((await ref.get()).get('state')).toBe('done');

    const again = await db.collection('kbJobs').add({ type: 'company', id: '12345', state: 'ready' });
    expect(await runJob({ db, client: fakeClient([]) }, again)).toBe('same');
    const bad = await db.collection('kbJobs').add({ type: 'company', id: '../x', state: 'ready' });
    expect(await runJob({ db, client: fakeClient([]) }, bad)).toBe('failed');
  });

  it('まとめ方を変えたら（COMPANY_V）、古いまとめの会社を一度ずつまとめ直す依頼を足す', async () => {
    await db.doc('kbCompanies/1').set({ v: 1, state: 'done' });
    await db.doc('kbCompanies/2').set({ v: COMPANY_V, state: 'done' });
    await ingestSweep({ db, client: fakeClient([]), get: async () => PAGE });
    await ingestSweep({ db, client: fakeClient([]), get: async () => PAGE });
    const jobs = (await db.collection('kbJobs').get()).docs.map((d) => d.data());
    expect(jobs).toMatchObject([{ type: 'company', id: '1', by: 'upgrade' }]);
  });

  it('タイトルでセミナーと分かる記事は AI を使わずに外し、画面に出さない（同じ内容ならもう判定しない）', async () => {
    await putHandoff({ article: { id: ID, url: URL, title: '【無料ウェビナー】営業DXの始め方', company: 'テスト株式会社', publishedAt: '2026-11-10T10:00:00+09:00' } });
    const seen: string[] = [];
    const r = await ingestSweep({ db, client: fakeClient([], seen), get: async () => PAGE });
    expect(r).toMatchObject({ excluded: 1, analyzed: 0 });
    expect(seen).toHaveLength(0);
    expect((await db.doc(`kbArticles/${ID}`).get()).data()).toMatchObject({ state: 'excluded', excludedBy: 'rule', excludedType: 'セミナー・勉強会・学習コンテンツ' });
    expect((await db.doc(`kbArticles/${ID}`).get()).get('kb')).toBeUndefined();
    expect((await db.collection('kbJobs').get()).size).toBe(0);
  });

  it('AI がイベントの告知と判定した記事は外し、テーマの件数にも入れない', async () => {
    await putHandoff();
    const r = await ingestSweep({ db, client: fakeClient([out(['イベント'], '展示会・イベントの告知')]), get: async () => PAGE });
    expect(r).toMatchObject({ excluded: 1 });
    expect((await db.doc(`kbArticles/${ID}`).get()).get('excludedBy')).toBe('ai');
    expect((await db.doc('kbThemes/イベント').get()).exists).toBe(false);
    expect((await db.doc(`kbBodies/${ID}`).get()).exists).toBe(false);
  });

  it('整理のしかたを変えたら（ANALYSIS_V）、前の版で整理した記事を整理し直し、知識に入れない種類なら外す', async () => {
    await putHandoff();
    await db.doc(`kbArticles/${ID}`).set({ id: ID, companyId: '12345', state: 'done', analysisV: 1, inputHash: 'old', themes: ['テーマ'], kb: {} });
    await db.doc('kbThemes/テーマ').set({ name: 'テーマ', count: 1 });
    // 前回の続きから読む位置を、この記事より後ろにしておく（handoff が変わっていなくても整理し直すことを確かめる）
    await db.doc('kbMeta/ingest').set({ cursor: { at: '9999', id: 'z' }, webAskedPast: true });
    const r = await ingestSweep({ db, client: fakeClient([out(['テーマ'], 'キャンペーン・プレゼント')]), get: async () => PAGE });
    expect(r).toMatchObject({ excluded: 1 });
    expect((await db.doc('kbThemes/テーマ').get()).get('count')).toBe(0);
    expect((await db.collection('kbJobs').get()).docs.map((d) => d.get('by'))).toContain('exclude');
  });

  it('同時に2回動いても1回分だけ', async () => {
    await putHandoff();
    const slow = async () => {
      await new Promise((res) => setTimeout(res, 3000));
      return PAGE;
    };
    const [a, b] = await Promise.all([
      ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: slow }),
      ingestSweep({ db, client: fakeClient([out(['テーマ'])]), get: slow }),
    ]);
    expect([a, b].filter((x) => 'skipped' in x && x.skipped)).toHaveLength(1);
  }, 20_000);
});

import { applyThemeMerge, proposeThemeMerge } from '../src/themes';

describe.skipIf(!HOST)('テーマのまとめ直し（エミュレーター）', () => {
  beforeAll(() => {
    if (!getApps().length) initializeApp({ projectId: PROJECT });
    db = getFirestore();
  });
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  });

  async function seed() {
    const svc = '資金調達・M&A支援';
    for (const [name, count] of [['A調達', 1], ['B調達', 1], ['C融資', 1], ['空', 0]] as const)
      await db.doc(`kbThemes/${name}`).set({ name, count, service: svc, description: name });
    await db.doc('kbArticles/1.1').set({ state: 'done', title: 't1', themes: ['A調達', 'C融資'], kb: { themes: [{ name: 'A調達' }, { name: 'C融資' }] } });
    await db.doc('kbArticles/1.2').set({ state: 'done', title: 't2', themes: ['B調達'], kb: { themes: [{ name: 'B調達' }] } });
  }
  const proposal = {
    groups: [
      { name: 'シード期の資金調達', service: '資金調達・M&A支援', description: 'まとめ', from: ['A調達', 'B調達'] },
      { name: 'C融資', service: '資金調達・M&A支援', description: 'C融資', from: ['C融資'] },
    ],
  };

  it('案を作るだけでは記事は変わらず、反映すると記事とテーマが置き換わる', async () => {
    await seed();
    const seen: string[] = [];
    expect(await proposeThemeMerge({ db, client: fakeClient([proposal as unknown as AnalysisOut], seen) }, 'button')).toBe('proposed');
    expect(seen[0]).toContain('A調達');
    expect(seen[0]).not.toContain('- 空');
    expect((await db.doc('kbArticles/1.1').get()).get('themes')).toEqual(['A調達', 'C融資']);
    const m = (await db.doc('kbMeta/themeMerge').get()).data()!;
    expect(m.state).toBe('proposed');
    expect(m.before).toBe(3);
    expect(m.after).toBe(2);

    expect(await applyThemeMerge(db)).toEqual({ articles: 2, themes: 2 });
    expect((await db.doc('kbArticles/1.1').get()).get('themes')).toEqual(['シード期の資金調達', 'C融資']);
    expect((await db.doc('kbArticles/1.2').get()).get('kb.themes')).toEqual([{ name: 'シード期の資金調達' }]);
    const t = await db.collection('kbThemes').get();
    expect(Object.fromEntries(t.docs.map((d) => [d.id, d.get('count')]))).toEqual({ シード期の資金調達: 2, C融資: 1 });
    expect((await db.doc('kbMeta/themeMerge').get()).get('state')).toBe('applied');
    // 同じ案は2回反映できない。毎週の自動は、テーマが変わっていなければ何もしない
    await expect(applyThemeMerge(db)).rejects.toThrow('反映できる案がありません');
    expect(await proposeThemeMerge({ db, client: fakeClient([]) }, 'weekly')).toBe('skipped');
  });

  it('案のあとにテーマが変わったら反映しない', async () => {
    await seed();
    await proposeThemeMerge({ db, client: fakeClient([proposal as unknown as AnalysisOut]) }, 'button');
    await db.doc('kbThemes/D新').set({ name: 'D新', count: 1, service: 'その他', description: '' });
    await expect(applyThemeMerge(db)).rejects.toThrow('増えたり減ったり');
    expect((await db.doc('kbArticles/1.1').get()).get('themes')).toEqual(['A調達', 'C融資']);
  });
});

import { FieldValue } from 'firebase-admin/firestore';
import { makePicks } from '../src/picks';

describe.skipIf(!HOST)('今日の出会い（エミュレーター）', () => {
  beforeAll(() => {
    if (!getApps().length) initializeApp({ projectId: PROJECT });
    db = getFirestore();
  });
  beforeEach(async () => {
    await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  });

  const NOW = Date.parse('2026-12-07T08:40:00+09:00');
  /** 768 次元の向き：軸 i に寄ったベクトル（w で隣の軸に少し混ぜる） */
  const vec = (i: number, w = 0) => Array.from({ length: 768 }, (_, k) => (k === i ? 1 : k === i + 1 ? w : 0));
  async function seed() {
    // 読んだ記事（軸 0）
    await db.doc('kbArticles/9.1').set({ state: 'done', title: '読んだ', kb: { industry: 'SaaS', caseTitle: '読んだ見出し' }, themes: ['テーマ'] });
    await db.doc('kbIndex/9.1').set({ state: 'done', title: '読んだ', publishedAt: '2026-11-01T10:00:00+09:00', emb: FieldValue.vector(vec(0)) });
    // 候補：軸 0 に近いもの（となり）から、別の軸（遠く）まで 12 件。会社はみな別
    for (let n = 1; n <= 12; n++) {
      const near = n <= 6;
      await db.doc(`kbIndex/1.${n}`).set({
        state: 'done',
        title: `記事${n}`,
        company: `会社${n}`,
        companyId: String(100 + n),
        url: `https://prtimes.jp/main/html/rd/p/1.${n}.html`,
        publishedAt: '2026-12-06T10:00:00+09:00',
        lead: '冒頭',
        industry: near ? `近い業界${n}` : `遠い業界${n}`,
        type: '資金調達',
        emb: FieldValue.vector(near ? vec(0, n / 10) : vec(10 + n)),
      });
    }
    // 知識に入れない記事・古い記事は候補にしない
    await db.doc('kbIndex/1.99').set({ state: 'excluded', title: 'セミナー', publishedAt: '2026-12-06T10:00:00+09:00', emb: FieldValue.vector(vec(0, 0.1)) });
    await db.doc('kbIndex/1.98').set({ state: 'done', title: '古い', publishedAt: '2026-11-20T10:00:00+09:00', emb: FieldValue.vector(vec(0, 0.1)) });
  }
  const answer = (ns: number[]) => ({ picks: ns.map((n) => ({ n, reason: `理由${n}`, bridge: `つながり${n}` })) }) as unknown as AnalysisOut;

  it('となり3件・遠く2件を選んで書き、出した記事は次の回に出さない。毎朝の自動は今日の分があれば作らない', async () => {
    await seed();
    const seen: string[] = [];
    // AI は となり を4件・遠く を2件・知らない番号を返す → となり3件・遠く2件にそろう
    const r = await makePicks({ db, client: fakeClient([answer([1, 2, 3, 4, 99, 13, 14])], seen) }, 'daily', NOW);
    expect(r).toMatchObject({ picks: 5 });
    expect(seen[0]).toContain('読んだ見出し');
    expect(seen[0]).not.toContain('セミナー');
    expect(seen[0]).not.toContain('古い');
    const doc = (await db.doc('kbReports/picks_20261207').get()).data()!;
    expect(doc.kind).toBe('picks');
    expect(doc.items.map((x: { kind: string }) => x.kind)).toEqual(['near', 'near', 'near', 'far', 'far']);
    expect(doc.items[0]).toMatchObject({ reason: '理由1', bridge: 'つながり1', nearestTitle: '読んだ見出し' });
    const first = doc.items.map((x: { id: string }) => x.id);
    expect(Object.keys((await db.doc('kbMeta/picks').get()).get('shown'))).toEqual(expect.arrayContaining(first));

    // 毎朝の自動：今日の分があるので作らない
    expect(await makePicks({ db, client: fakeClient([]) }, 'daily', NOW)).toEqual({ skipped: true });

    // 「別の5件を選ぶ」：前の回の記事は候補に出ない
    const seen2: string[] = [];
    const r2 = await makePicks({ db, client: fakeClient([answer([1, 2, 3, 10, 11])], seen2) }, 'button', NOW);
    expect(r2).toMatchObject({ round: 2 });
    for (const id of first) expect(seen2[0]).not.toContain(`記事${id.split('.')[1]}｜`);
  });

  it('評価を覚え、取り消すと消える。評価した記事は候補に出さない', async () => {
    await seed();
    const ref = await db.collection('kbJobs').add({ type: 'pick_feedback', id: '1.5', value: 'like', state: 'ready' });
    expect(await runJob({ db, client: fakeClient([]) }, ref)).toBe('noted');
    const meh = await db.collection('kbJobs').add({ type: 'pick_feedback', id: '1.12', value: 'meh', state: 'ready' });
    await runJob({ db, client: fakeClient([]) }, meh);
    let fb = (await db.doc('kbMeta/picks').get()).get('feedback');
    expect(fb['1.5']).toMatchObject({ v: 'like', title: '記事5' });
    expect(fb['1.12'].v).toBe('meh');

    const seen: string[] = [];
    await makePicks({ db, client: fakeClient([answer([1, 2, 3, 7, 8])], seen) }, 'button', NOW);
    expect(seen[0]).toContain('「おもしろい」と評価した記事:\n- 記事5');
    expect(seen[0]).not.toContain('｜会社5｜');

    const undo = await db.collection('kbJobs').add({ type: 'pick_feedback', id: '1.5', value: 'none', state: 'ready' });
    await runJob({ db, client: fakeClient([]) }, undo);
    fb = (await db.doc('kbMeta/picks').get()).get('feedback');
    expect(fb['1.5']).toBeUndefined();
    expect(fb['1.12'].v).toBe('meh');
    // 正しくない評価は断る
    const bad = await db.collection('kbJobs').add({ type: 'pick_feedback', id: '1.5', value: 'love', state: 'ready' });
    expect(await runJob({ db, client: fakeClient([]) }, bad)).toBe('failed');
  });
});