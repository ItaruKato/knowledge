# Knowledge Base の計画

## 決まっていること（prtimes-inbox の docs/plan.md「Knowledge Base（④）」より）
- 用途：営業でのトーク、先行事例のインプット、会社のインプット
- 範囲：全記事（`buckets`・`companyArticles`）。本人が読んだ記事（`handoff`）とメモを優先
- 取り出し方：テーマ別のネタ帳、アプリ内の質問（記事を根拠に答える）、Claude のチャットから質問（MCP）
- レポート：デイリー（毎朝9時：昨日の注目記事＋今日の営業ネタ）、ウィークリー（日曜21時）。アプリ＋メール
- 先行事例の切り口：業界・テーマ・規模/段階・課題/狙い
- 会社ページ：PR TIMES 記事の時系列、調達・M&A の履歴、会社の基本情報、自分のメモと接点
- サービス：経営・事業支援／資金調達・M&A支援／マーケ・営業支援／人材・組織支援
- 最初は本人だけ。後で社外パートナーを招待し、人ごとに見せる範囲を選ぶ
- AI は Claude（Secret Manager の `ANTHROPIC_API_KEY`）。予算は精度優先

## 本人が決めたこと（2026-11-12）
| 項目 | 決定 |
|---|---|
| 業界タグ | 台帳側（prtimes-inbox）に1つだけ置き、`companies` に書く。作るのは Long List のチャット。KB はそれまで AI の仮の業界を使う |
| 会社ページ | Knowledge Base が持つ。Long List からはリンク。Long List の温度感・進捗を読んで表示 |
| 分担の記録 | prtimes-inbox の docs/plan.md「Long List と Knowledge Base の分担」に書いた |
| 扱う深さ | 読んだ記事（handoff）は本文を取り込み AI で詳しく整理。それ以外はタイトル＋冒頭で軽く分類し、事例らしい記事だけ本文を取り込む |
| さかのぼり | 2026-09-01 以降（Watcher の取り込み範囲に合わせる。2026-11-12 に 10-01 から変更） |
| AI の予算 | 上限なし。使った額は毎週報告（レポートに入れる） |
| ネタ帳のテーマ | AI に任せる（記事から AI がテーマを作り、分ける） |
| 規模・段階 | スタートアップ（シード〜シリーズA）／成長期（シリーズB以降）／中小企業／中堅・大企業／上場企業 |
| 課題・狙い | 決まった選択肢（売上拡大・新規顧客の開拓・採用強化・資金確保・事業承継・海外展開・DX/効率化・ブランド など）＋AI の一言 |
| 事例の画面 | カード＋絞り込み と 業界×テーマの件数表 の両方 |
| 質問への答え | 結論 → 根拠の記事（タイトル・会社・日付・リンク）＋自分のメモの引用。一般知識も使ってよいが、記事の内容とは分けて表示する |
| 答えの速さ | 依頼（`kbJobs`）を書いた瞬間に動く関数（Firestore のトリガー）で処理。外から直接呼べる入口は作らない |
| 検索 | 意味で探す（Vertex AI で数値化し Firestore のベクトル検索）＋絞り込み。ベクトルの索引は prtimes-inbox の firestore.indexes.json に足す |
| MCP | ネット上に窓口を置き、Google ログイン（本人だけ）で守る。読むだけ。使う場所：claude.ai Web・スマホ・デスクトップ・Claude Code。**作る前に本人に設計を見せて確認を取る** |
| 朝の通知 | Watcher の通知はそのまま。KB のデイリーはメール＋アプリ |
| メール | 宛先は本人だけ。Google Workspace で DNS を触れる → 送り方はレポートを作るときに決める（候補：送信サービス＋送信用のサブドメイン） |
| 画面 | パソコンとスマホ半々（どちらでも使いやすく） |
| テーマのまとめ直し | サービスごとに5〜8個を目安（記事が少ないうちはもっと少なくてよい）。ネタ帳のボタン＋毎週日曜の自動で AI が案を作り、本人が案を見て「反映する」を押したときだけ反映。これから整理する記事も、なるべく今あるテーマに入れ、新しいテーマは広めの名前にする（2026-12-07 本人の決定） |
| HP・Web 検索 | 費用対効果のため、本人が指示したときだけ（会社ページの「HP から肉付け」ボタン。依頼に manual: true）。自動では依頼しない（2026-11-12 本人の決定） |
| 知識のつながり | 会社と会社を直接結ぶのは資本関係だけ。ビジネスが似ている会社は 会社─ビジネス─会社 で結ぶ（2026-11-12 本人の決定）。テーマ・業界の丸も出せる。⑤で意味の近さも足す。3D と 2D を切り替え。押した丸：周りを光らせる・横に要点・会社ページ/ネタ帳へ・中心に広げる（2026-11-12 本人の決定） |
| 知識に入れない記事 | セミナー・勉強会・学習コンテンツ、展示会・イベントの告知、調査レポート・アンケート、キャンペーン・プレゼント、受賞・認定・人事は取り込まない。新規事業・資金調達・M&A・提携・上場などは会社を中心に知識のつながりを作る（2026-11-12 本人の決定） |
| 全記事（⑤） | 2026-09-01 以降の全記事を Opus で軽く分類（種類・業界・事例らしさ。まとめて処理する仕組みで半額）。詳しい整理（本文＋Opus）は検索結果の「詳しく整理」ボタンを押した記事だけ。検索は新しい「全記事」タブ（2026-11-12 本人の決定） |
| 質問の履歴 | 残す（2026-11-13、案どおり） |
| レポート（⑦） | デイリー：昨日の注目記事（5〜10件）と今日の営業ネタ3つ。ウィークリー：今週のふりかえり・事例ベスト・来週動くとよい会社・AI の費用。追っている会社＝Long List の温度感 A・B と、進捗がアプローチ中・商談の会社（注目記事と来週動くとよい会社で優先）。メールは Resend＋送信用サブドメイン（2026-11-13 本人の決定） |
| Claude のチャットから（⑧） | 窓口（MCP）をネットに置き、OAuth で本人だけ・読むだけ。メモと Long List の温度感・進捗も渡す。根拠つきで答える道具（ask、Opus）も入れる。Claude Code からもつなげる（2026-11-13 本人が設計を見て決定。「画面から関数を直接呼ばない」の唯一の例外） |
| 今日の出会い（v0.20） | セレンディピティのタブ。1日5件（となり3件＝読んだ記事に近いが別の角度、遠く2件＝読んだことの少ない業界・話題）。AI が1件ずつ「なぜ今日読むとよいか」と「知識とのつながり」を書く。「おもしろい」「いまいち」で次からの選び方を変える。毎朝＋ボタンで選び直し（2026-12-07 本人の決定） |
| まだ決めていない | ネタ1件の形（案：トーク例＋根拠の記事＋数字のカード）、質問の履歴（案：残す）、デイリー・ウィークリーの中身の細部 |

## 構成
- 画面：React + Vite + TypeScript（Watcher とそろえる）。Hosting のサイト `prtimes-knowledge`（target `knowledge`）
  - 住所：`/`（読んだ記事）、`/cases`（先行事例）、`/themes`・`/themes/{テーマ名}`（ネタ帳）、`/companies`（読んだ記事のある会社）、`/c/{会社ID}`（会社ページ。Long List からのリンク先。会社IDは PR TIMES の会社ID）、`/graph`（知識のつながり）
  - いまは kbArticles を一度に読み、絞り込みは画面の中で行う（src/lib/kb.ts）。全記事に広げるときは Firestore の問い合わせに移す
  - 本文は kbBodies に分けてある（一覧では読まない）
  - 会社名の表示（src/lib/names.ts）：正式名（法人格を含む）が分かれば PR TIMES の会社名の代わりに出す。1. 会社 HP の正式名（companies.web.officialName。法人格を含み、PR TIMES の名前と同じ会社と分かるとき）→ 2. gBizINFO の正式名（companies.gbiz.name）→ 3. PR TIMES の会社名。台帳の name は書き換えない。会社ページでは PR TIMES での名前も小さく添える
  - 知識のつながり（v0.9〜0.10、src/lib/graph.ts・src/pages/GraphPage.tsx）：3D（3d-force-graph／three.js）と 2D（force-graph）を切り替え（どちらにしたかは端末に覚える）。3D の部品は大きいので、このタブを開いたときだけ読み込む
    - **会社と会社を直接結ぶ線は資本関係だけ**（本人の決定）。会社の AI のまとめの capital（出資・買収・子会社化・親会社/子会社・資本業務提携・合併・事業譲渡）。向きは「出資・買収する側 → される側」にそろえ、両方の会社のまとめに出てきた同じ関係は1本にする。相手先が読んだ会社ならその丸、いなければ相手先の丸（灰色）を足す
    - **ビジネスが似ている会社は 会社 ─ ビジネス ─ 会社**（本人の決定）。会社の AI のまとめの businesses（1社1〜3個。いまあるビジネス名に合えば同じ名前を使う）
    - テーマ（ネタ帳）・業界の丸も出せる（表示の切り替えあり。業界は最初は出さない）
    - 「似ている会社」は線にせず、押した会社の横に点数と理由で出す（同じビジネス3・同じテーマ3・同じ業界2・同じ課題/狙い1・同じ規模/段階1、3点以上）。追加の AI は使わない。⑤で意味の近さも足す
    - 丸を押す：つながる丸だけ光らせ、横に要点（読んだ記事・トーク例・ビジネス・資本関係と根拠の記事・似ている会社）、会社ページ・ネタ帳へ、「ここを中心に広げる」（2歩先まで）。検索窓の言葉に当てはまる丸も光らせる
    - 3D の球は 32 分割でなめらかに・不透明に。名前は自分の球に重ならないよう、球の半径（∛大きさ × 3）＋文字の高さの分だけ真下に置く（2D も丸の半径の下）（v0.10.2）
    - 名前の出し方（v0.11〜0.11.1、本人の決定）：**会社の名前はいつも出す**（3D で遠いときも画面上 11px より小さくしない）。ビジネス・テーマ・業界の名前は近づいたときだけ（3D は画面に映る文字の高さが 7px で出はじめ 10px ではっきり、2D は拡大率 1.2 で出はじめ 2 ではっきり）。押した丸とつながる丸・検索で当たった丸は遠くても出す。マウスを乗せた丸は小さく名前を出す
    - 図の右上の「全体を表示」：拡大・回転・移動を元に戻し、全体が収まる表示にする（押した丸の光りも消す。3D は正面の向きに戻す）（v0.10.1）
  - 全記事（v0.13、functions/src/allindex.ts・search.ts・vertex.ts、src/pages/AllPage.tsx）
    - `kbIndexSweep`（10分ごと）：buckets（2026-09-01 以降。読むだけ）を前回の続きから読み、最近3時間分は毎回読み直す。タイトルでセミナー・告知などと分かる記事は印だけ（excluded）。残りは kbIndex に入れ、Vertex AI（text-multilingual-embedding-002、768 次元）で数値（emb）にし、Claude（Opus）で種類・業界・事例らしさを分類する（Message Batches：1つの頼みに50件、1回に40頼みまで、出しっぱなしは3回まで）。業界は台帳の業界タグ（companies.industryTags.main、Long List のチャットが作った）があればそれを使う
    - 検索（kbJobs の search）：質問を数値にし、Firestore のベクトル検索（近い順に400件）→ 期間・種類・事例らしさで絞って50件。読んだ記事・整理済みの印つき
    - 詳しく整理（kbJobs の analyze）：押した記事だけ。本文を取り、読んだ記事と同じ整理（Opus）をして kbArticles（source: search）に。知識に入れない種類なら外す。「読んだ記事」には出さず、先行事例・ネタ帳・つながり・会社ページに出す
    - Vertex AI は GitHub Actions のデプロイで API を有効にする。関数を動かすアカウント（既定のコンピュートアカウント）に roles/aiplatform.user が要る（本人が Cloud Shell で付ける）
  - 質問（v0.14、functions/src/ask.ts・src/pages/AskPage.tsx）：画面が kbJobs（type: ask, q）に書く → kbJobRun が答える。質問を数値にして kbIndex から近い順に200件 → 知識に入れない記事を除いて24件を根拠に。整理済みの記事は要約・数字・トーク例・メモも、上位6件は本文（kbBodies、なければ記事ページ）も渡す。Opus（effort high）が 結論・根拠の番号つきの要点・メモの引用・記事に基づかない一般的な知識（分けて）・記事だけでは足りないか・次に聞くとよいこと を返す。根拠の番号が渡した記事にない要点は捨てる。ask の依頼は1日たっても消さない（履歴）。読んだ記事は整理したときに kbIndex にも入れる（9月より前の記事も質問で見つかるように）
  - 今日の出会い（v0.20、functions/src/picks.ts・src/pages/PicksPage.tsx）：`kbPicks`（毎日 8:40）と kbJobs（type: picks。「別の5件を選ぶ」）が、直近2日の全記事（kbIndex。知識に入れない記事・読んだ記事・出したことのある記事・評価した記事を除く）を、読んだ記事の数値（kbIndex の emb）との近さで分ける。となり＝近さの上位5〜25%（いちばん近い5%は知っている話題として外す）、遠く＝下位35%（読んだことのない業界を先に）。どちらも同じ会社は1件・同じ業界は2件まで、「おもしろい」に近いほど上げ「いまいち」に近いほど下げる。となり12件・遠く8件を Opus に渡し、となり3件・遠く2件と理由（reason）・つながり（bridge）を選ばせる。毎朝の自動は今日の分があれば作らない。評価は kbJobs（type: pick_feedback、value: like / meh / none）→ kbMeta/picks。kbJobRun は 1GiB に
  - レポート（v0.15、functions/src/reports.ts・src/pages/ReportsPage.tsx）：`kbDailyReport`（毎日 8:55）が昨日の全記事（kbIndex。知識に入れない記事を除く。多いときは追っている会社・事例らしい記事を先に900件まで）と★の例を Opus に渡し、注目記事と営業ネタを選ぶ。`kbWeeklyReport`（日曜 20:55）が月曜からの件数（種類別・読んだ記事・増えたテーマ）、事業の動きの記事（最大700件）と今週のメモから事例ベスト5・来週動くとよい会社5を選び、AI の費用（kbMeta/usage_日＋Watcher・台帳の aiUsage/日、1ドル=150円）を出す。kbReports/{daily_YYYYMMDD・weekly_YYYYMMDD} に書く。画面の「今すぐ作る」は kbJobs（type: report, kind）
  - メール（v0.16、functions/src/mail.ts）：Resend で report@kb.spark-partners.jp から本人あてだけに。キーは Secret Manager の RESEND_API_KEY（送信だけの権限・kb.spark-partners.jp だけ）。DNS（Cloudflare）に resend._domainkey.kb（TXT）・rsend.kb・send.kb（CNAME、DNS only）を本人が足した（2026-11-13）。リンクは PR TIMES の記事と自分のアプリだけ。送れなくてもレポートは残し、emailError に理由を書く
  - Claude のチャットの窓口（v0.17、functions/src/mcp/・src/pages/McpLoginPage.tsx・src/components/McpBox.tsx）
    - 関数 `kbMcp`（onRequest、timeout 300 秒）。住所は Cloud Run の住所 https://kbmcp-fzjfxl5xca-an.a.run.app/mcp（src/lib/mcp.ts の MCP_URL）。Hosting を通すと60秒で切れるので直接
    - 組織のポリシー（Domain restricted sharing）で allUsers に呼び出しを許せないため、コードは invoker: private にし、このサービスだけ本人が `gcloud run services update kbmcp --region=asia-northeast1 --no-invoker-iam-check` で Cloud Run の呼び出し権限の確認を止める（ネットから届くようにする）。中身は OAuth で本人だけ
    - Streamable HTTP（状態なし・JSON で返す）。initialize・ping・tools/list・tools/call。道具：search_articles・get_article・find_companies・get_company・list_themes・get_theme・list_cases・get_report・ask（すべて読むだけ。ask は窓口の中で Opus）
    - OAuth 2.1：/.well-known/oauth-protected-resource・/.well-known/oauth-authorization-server、/register（DCR。受け取り先は https://claude.ai/api/mcp/auth_callback と localhost・127.0.0.1 の /callback だけ）、/authorize → 画面の /mcp-login（本人が Google でログインして「許可する」→ kbJobs の mcp_approve。ルールで本人しか書けない）→ /oauth/continue でコード → /token（PKCE S256、合鍵1時間、更新の鍵30日・使うたびに作り直し、使い回されたら系統ごと消す）
    - 鍵・コードはハッシュだけを kbMcpTokens・kbMcpCodes に（画面から読めないルール）。期限切れは kbIngest のついでに消す。回数の上限は1分120回。記録は道具の名前と回数だけ（kbMeta/mcp）。「全部の接続を切る」は kbJobs の mcp_revoke
  - テーマのまとめ直し（v0.18、functions/src/themes.ts・src/components/ThemeMergeBox.tsx）：ネタ帳の「まとめ直し案を作る」（kbJobs の theme_propose）と `kbThemeReview`（毎週日曜 20:30。前の案からテーマが変わっていなければ何もしない）が、件数のあるテーマと各テーマの記事の見出し3件を Opus に渡し、新しいテーマと、そこにまとめる今のテーマ（from）の案を kbMeta/themeMerge に置く。今のテーマはどれか1つに必ず入る（入らなかったものはそのまま残す）。本人が「反映する」（theme_apply）を押すと、取り込みと同じ印（lock_ingest）を取ってから kbArticles の themes・kb.themes を置き換え、kbThemes を数え直して作り直す（なくなったテーマ・件数0のテーマは消す）。案のあとにテーマが増減していたら反映しない（指紋 basis で確かめる）。「見送る」は theme_dismiss
    - 記事の整理の指示（analyze.ts の SYSTEM）も、なるべく今あるテーマに入れ、新しいテーマは広めの名前にするよう変えた。ANALYSIS_V は上げていない（整理済みの記事は整理し直さない。まとめ直しで整える）
  - 検索窓（v0.8）：タブの下に1つ。言葉はタブを切り替えても残り、× ボタン（または Esc）で一度に消せる。読んだ記事・先行事例・ネタ帳（テーマとネタ）・会社の一覧・会社ページの PR TIMES の記事を絞る。正式な会社名でも探せる
  - 見た目（v0.7）：色の名前は Watcher とそろえ、文字と背景の差を大きくした（補足の文字も 4.5:1 以上）。カードは「課題・狙い」「トーク例」「自分のメモ」に見出しを付け、業界（青）・規模/段階（緑）・課題（黄）で色を分ける
    - v0.18.1（2026-12-07 本人の決定）：ダークの背景とカードの差・線・補足の文字を明るく（どれも 7:1 以上）、記事カードの上に色の線、数字の項目名を青に。記事カード（読んだ記事・先行事例）は最初 見出し・要約（2行まで）・自分のメモ だけを出し、元のタイトル・数字・課題・トーク例は「詳しく見る」で開く
    - v0.18.2：先行事例の絞り込みを切り口ごとに色分け（業界＝青・テーマ＝藍・規模・段階＝緑・課題・狙い＝黄）。各一覧は最初6件（選んだものはいつも出す）、残りは「ほか N 件を表示」。選んだ絞り込みは結果の上に色付きの札で出し、× で外せる。件数を大きく
- 関数：`functions/`（codebase `knowledge`、関数名は `kb` で始める）。デプロイは GitHub Actions が `--only hosting:knowledge,functions:knowledge` で出す
  - `kbIngest`（10分ごと）：`handoff` を `updatedAt` の順に読み、読了の記事を `kbArticles` に取り込む。PR TIMES の記事ページから本文（最大2万字）を取り、台帳の会社の情報・本人のメモと一緒に AI（`claude-opus-5-5`、effort high）で整理する。テーマは AI が `kbThemes` から選び、なければ作る
  - 知識に入れない記事（v0.12、ANALYSIS_V=2）：1. タイトルで明らかなもの（セミナー・ウェビナー・勉強会・お役立ち資料、出展・開催の告知、調査・アンケート、キャンペーン・プレゼント、受賞・認定・就任）は AI を使わずに外す。ただし資金調達・M&A・提携・新サービスなど事業の動きの言葉があれば AI に任せる（functions/src/analyze.ts の ruleExcluded）。2. それ以外は AI が記事の種類（articleType）を判定し、EXCLUDED_TYPES なら外す。外した記事は整理・本文・テーマの件数を残さず、`state: excluded` の印だけ残す（同じ内容なら再判定しない。画面には件数だけ）
  - ANALYSIS_V を上げると、整理済みの記事を kbIngest が1回5件ずつ整理し直す
  - 整理し直すのはタイトル・メモ・自分用タグが変わったときだけ（★・読んだ日時・Watcher の下書きだけなら写すだけ）。整理のしかたを変えたら `functions/src/analyze.ts` の `ANALYSIS_V` を上げる
  - 読了を取り消した記事は外す。AI が失敗した記事は次の回にやり直す（3回まで）
  - 使った量と費用の見積もりは `kbMeta/usage_{YYYYMMDD}`（ウィークリーで報告する）
  - 記事を整理したら、その会社のまとめの依頼（`kbJobs`、type company）を足す。HP の読み込みは自動では依頼しない（本人がボタンで指示したときだけ、画面が `webQueue/{会社ID}` に manual: true で依頼する。処理は prtimes-inbox の companyWebSweep）
  - `kbJobRun`（Firestore の kbJobs に依頼が書かれた瞬間に動く。外から呼べる入口ではない）：会社ページの AI のまとめ（`kbCompanies`）。材料が同じならまとめ直さない（画面の「まとめ直す」は作り直す）。届かなかった依頼は kbIngest が拾い、1日たった依頼は消す
  - 会社のまとめ v2（COMPANY_V=2）：ビジネス（businesses）と資本関係（capital：相手・関係・日付・根拠の記事ID）を足した。COMPANY_V を上げると、kbIngest が古いまとめの会社を1回に5社ずつまとめ直す依頼を足す（upgradeAskedV で二重に頼まない）
  - 会社のまとめ v3（COMPANY_V=3、v0.19）：投資を事業にしている会社か（investor：VC・CVC・ファンド運営など。出資を受けただけ・1回出資しただけは false）と理由（investorNote）を足した。会社タブは 非上場・上場・投資家 に分ける。上場かどうかは台帳の companies.profile.listed（「未上場」か市場の名前）、欄がなければ AI の規模・段階が「上場企業」なら上場、それもなければ非上場。投資家は上場・非上場のどちらかにも出る。見出しの「Knowledge Base」を押すと最初のページ（読んだ記事）へ戻る
  - つながりの図（v0.19.1）：つながっていない小さなかたまりが遠くへ散り、2D も 3D も点と文字だけに見えていた。押し合う力を近くだけに（distanceMax 3D 140・2D 160）して図をまとめ、丸を大きく。3D は最初ゆっくり回し（触ると止まる）立体と分かるように。いつも名前を出すのは読んだ会社だけ（資本関係の相手は近づいたときだけ）
  - 3D を大きく（v0.19.2）：ライブラリの zoomToFit は四角い箱で測るため遠くなりすぎていた。丸の重心から9割の丸が入る球が画面に収まる距離までカメラを寄せる（fit3d。回しても収まる）。配置の計算は描く前に120回済ませ（warmupTicks）、落ち着くのは最長2.5秒まで待つ（cooldownTime）
  - 会社のまとめの材料：台帳（companies・companyArticles のタイトルと日付、300件まで）、読んだ記事の整理とメモ、Long List（longlist/{会社ID} があれば）。出来事（調達・M&A など）は根拠の記事IDつき。一覧にないIDは捨てる
- バージョン：画面の上と下に `v{package.json の version} · 最終更新 {ビルドした日時}`（GitHub Actions のビルドではコミット番号も）。機能を足したら package.json の version を上げる（0.x の2つ目の数字）。各カードには AI の整理の版（`ANALYSIS_V`）と整理した日時
- 権限（本人が 2026-11-12 に Cloud Shell で付けた。Firestore のトリガー kbJobRun に必要）：Pub/Sub のサービスエージェントに `roles/iam.serviceAccountTokenCreator`、既定のコンピュートアカウントに `roles/run.invoker`・`roles/eventarc.eventReceiver`。どれも Google の内部アカウントで、外から呼べるようにはしていない
- テスト：`npm test`（画面）、`cd functions && npm test`（関数）、`cd functions && npm run test:emulator`（Firestore エミュレーター。Java が必要）
- 自分のデータ：`kbArticles`・`kbCompanies`・`kbThemes`・`kbReports`・`kbMeta`（関数だけが書く）、`kbJobs`（画面からの依頼）、`kbConfig`（画面の設定）。ルールは prtimes-inbox の `firestore.rules` にある。新しいコレクションが要るときは、prtimes-inbox に足してから使う

## 受け取るデータの注意（コードを読んで分かったこと）
- `handoff` の `article.lead` は本文の冒頭 150 字まで。本文は入っていない（根拠に使うには本文を取り込む必要がある）
- `handoff` は読了にした記事だけ。読了を取り消しても消えない（`saved/{記事ID}.decision.status` が `done` かを確かめる）
- `drafts.industry` は仮の自由記述。業界タグ（30〜50種）はまだない
- `buckets` は 2026-10-01 以降（タイトル・冒頭150字・キーワード）。`companyArticles` は 2025-11-01 以降（タイトル・配信日時だけ）
- Watcher の AI 判定は止まっている（全記事に AI のタグはない）

## 進み具合
- [x] リポジトリのひな形（ログイン、受け取った記事の件数）
- [x] 自動デプロイの許可（Workload Identity）・承認済みドメイン（本人が設定済み）
- [x] 足りないことの決定（上の表）
- [x] prtimes-inbox に `kb` のルールを足す
- [x] 読んだ記事の取り込み・整理（`kbIngest`）と、整理した記事の一覧
- [x] 先行事例（カード＋4つの切り口の絞り込み・言葉で探す・業界×テーマの件数表）とネタ帳（サービスごとのテーマ → トーク例＋根拠の記事＋数字）（v0.4）
- [x] 会社ページ（基本情報と出典、AI のまとめ・営業の切り口・相性のよいサービス・最近の動き、調達・M&A などの履歴、自分のメモと接点・Long List の温度感と進捗、PR TIMES の記事の時系列）と会社の一覧（v0.5）
- [x] 会社 HP の情報（台帳側の共通の HP 読み込み companyWebSweep を prtimes-inbox に作った。読んだ会社は自動で webQueue に依頼、会社ページに「HP から肉付け」ボタン。正式な会社名・所在地・従業員数・資本金・売上高を出どころ付きで表示。会社の AI のまとめの材料にも入れる）（v0.6）
- [x] 見やすさの調整（配色・文字の大きさ・カードの見出し）と、正式な会社名での表示（v0.7）
- [x] HP・Web 検索は指示したときだけに。全部の画面で使える検索窓（× で一度に消す・Esc でも消す）（v0.8）
- [x] 知識のつながり（3D / 2D、似ている会社と理由、押した丸の周りを光らせる・中心に広げる）（v0.9）
- [x] つながりの決まりを変更：直接の線は資本関係だけ、似たビジネスは ビジネスの丸を間にはさむ（会社のまとめ v2 にビジネスと資本関係）（v0.10）
- [x] セミナー・勉強コンテンツ・告知・調査・キャンペーン・受賞/人事の記事は知識に入れない（タイトルの決まり＋AI の記事の種類）。整理済みの記事も一度見直す（v0.12）
- [x] 全記事と検索（2026-09-01 以降の目録・Opus の軽い分類・意味で探す・ボタンで詳しく整理）（v0.13）
- [x] アプリ内の質問（根拠の記事つき・メモの引用・一般知識は分けて・履歴）（v0.14）
- [x] レポート（デイリー・ウィークリー）をアプリで（v0.15）
- [x] レポートのメール（Resend）（v0.16）
- [x] Claude のチャットから質問（MCP）（v0.17）
- [x] テーマのまとめ直し（AI の案 → 本人が反映。ボタン＋毎週の自動）と、新しいテーマを作りすぎない指示（v0.18）
- [x] 今日の出会い（となり3件・遠く2件、理由とつながりつき、評価で選び方が変わる）（v0.20）
- [ ] 社外パートナーの招待

## データの形（自分のコレクション）
- `kbArticles/{記事ID}`：v、id、companyId、source（handoff）、title・company・url・publishedAt、readAt、memo・myTags・stars（Watcher から写す）、draft（Watcher の AI の下書き）、bodyFrom（page / lead）、kb（articleType・industry・stage・stageReason・challenges・challengeNote・isCase・caseTitle・caseSummary・facts・talk）、themes（テーマ名の配列）、model、analyzedAt、analysisV、inputHash、state（done / failed）、tries、error
- `kbBodies/{記事ID}`：body（記事ページの本文、最大2万字。取れなければ冒頭）、from（page / lead）、at
- `kbThemes/{テーマ名}`：name、count（入っている記事の数）、service、description、by（ai）、createdAt・updatedAt
- `kbCompanies/{会社ID}`：v、id、name、ai（summary・recent・events[date・type・title・amount・counterpart・articleId]・angles・fits・businesses・capital[counterpart・relation・date・articleId]・investor・investorNote）、upgradeAskedV、model、at、inputHash、articleCount・readCount、state（working / done / failed）、error
- `kbJobs/{自動ID}`：type（company）、id、redo、state（ready / working / done / failed）、at、result、error、by（ingest なら関数から）
- `kbIndex/{記事ID}`：id・title・company・companyId・url・publishedAt・lead・keywords、state（new / done / excluded）、emb（768 次元）、type・industry・industryFrom（ledger / ai）・isCase、needsEmb・needsCls・clsBatch（処理待ちの印）、excludedBy（rule / ai）
- `kbMeta/index`：bucketCursor、lastRunAt、last、stats（total・done・excluded・waitingEmb）、lastError。`kbMeta/indexBatches`：出しっぱなしの頼みの ID。`kbMeta/batch_{ID}`：頼みの中の記事の対応
- `kbMeta/ingest`：cursor（handoff の updatedAt と記事ID）、lastRunAt、last（回ごとの件数）、total
- `kbMeta/usage_{YYYYMMDD}`：モデルごとのトークン数・requests、usd（見積もり）、by（用途ごとの回数）
- `kbMeta/themeMerge`：state（working / proposed / nochange / applied / dismissed / failed）、groups（name・service・description・from）、basis（テーマの指紋）、before・after（テーマの数）、by（button / weekly）、model、at、appliedAt、error
- `kbMeta/lock_{name}`：重なって動かないための印
- `kbReports/picks_{YYYYMMDD}`：kind（picks）、date、round（その日の何回目）、items（id・kind（near / far）・title・company・companyId・url・publishedAt・industry・type・reason・bridge・nearestId・nearestTitle）、counts（candidates・near・far）、model、by（daily / button）、at、note。レポートのタブには出さない
- `kbMeta/picks`：shown（出した記事ID → 日付。45日で忘れる）、feedback（記事ID → v（like / meh）・at・title。新しい300件まで）
