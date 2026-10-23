# U27：Claude web 主入口既有接線盤點

結論：**可沿用 generic inbox；目前不能宣稱 web primary 已接通。** Normal inbox 不綁 EP65，但 production tick 的 inbox 預設 `DISABLED`、現行 Cowork actor 被 `AUTHOR_ROLE_BLOCKED` 擋住，且缺 normal raw3 收件轉換、每稿 0→1 額度與真 web transport。Drive、App 與 P2 adapter 有可借元件，現成契約仍屬 EP65 pilot。

依本人 U27，主要操作入口是 Claude web；這不自動變更 canonical 主筆授權。普通製作不強制 A/B；有 comparison intent 才走原兩臂、本人採用與額度。拒收的 C08-R1 v2 proof 不啟用。本票只交盤點與一張有上限、受原權威限制的工單，未改程式、Skill、P2、排程或正式環境。

## 主筆權威與 trusted actor

原權威鏈可精確追到 `podcast/cowork-workflow.md:3–16`：2026-09-17～18 架構修復後，週五自 9/18、週三自 9/23 的**研究、整稿、標題敘述、自審**由本機 Claude Code CLI 主筆；Cowork 雲端排程只讀，不取 guard、不寫 staged/review/inbox。第14行指定 `podcast-author-policy.mjs` 為程式路由，第16行明寫舊免 VM inbox「未驗收、未啟用」。`EPISODE-PLAYBOOK.md:15` 再指回該權威；9/18 根因報告第104行記錄 inbox 兩個取鎖點明示 Cowork，目的正是避免預設 code 繞過角色 gate（S23–S25）。本票據此追已存檔裁示，不假裝持有當時本人訊息的逐字原文。

三種 actor 不可混同：

- guard 的 `actor` 是同帳號協作責任／鎖路由，程式本身接受 `code` 不構成 web 認證或主筆核可。普通 web 原件不能因 adapter 是程式就改用 `actor:'code'` 繞過 `AUTHOR_ROLE_BLOCKED`。
- 既有 EP65 `trustedActor` 確實可以合法**收 web/App 來源候選 B**：`handleRequest:825–866` 要可信 bridge actor 與 request 相同，再驗原件、CAS、0→1、註冊候選。這只給候選收件，不直接 canonical 採用。
- 其後 `confirm_selection:936–965` 要兩臂 eligibility、真 gate、nonce 本人確認與明示 autoAdopt consumer 授權；`adoptCandidateTransaction:96–118` 才由程式以 `actor:'code'` 取鎖、再驗 authorize/preflight、採用並跑真 recording gate。這是原契約允許的程式 consumer，**不是 web 被升格 canonical 主筆**；也不能泛化 EP66 normal。

因此，若 Claude web 只是操作／查詢入口、實際研究與寫稿仍由現有 launcher 完成，**原主筆權威保留**：不必打開 Cowork writer，也不能把 web 三原件冒充 launcher 原件。這種 UI 操作能力仍須真可信 route 證據，本票沒有另開第二平台。

若預期由 Claude web 實際研究並交最後三原件，則下面工單的 **D0 是啟用前依賴**：root 必須從既有本人明示授權指出足以變更上述主筆權威的裁示，記錄生效集／日期與兩 slot 範圍。U27 單獨「主要操作入口」尚不能代替。最小可 review 變更就是前向 role/routing 與同一 guard 的合法 writer，加對應 canonical workflow/裁示記錄；不回溯改歷史 cutoffs、不豁免安全 gate。本票不要求本人重複授權，也不自行認定權威已變更。

## 已有路徑與缺口

| 路徑 | 真正已有的 producer / consumer | 仍缺什麼 |
|---|---|---|
| Normal 調度 | `productionTick` 已有 inbox callback、同一 production lock、先收件再獨立 consumer 的順序。 | 預設 callback 回 `DISABLED`；`runLockedTick` 未注入 `runInboxJob`。檔頭舊註解不能證明已啟用。S01 |
| Normal 收件與採用 | `runInboxJob` 是 generic episode：brief SHA、prior-adopted CAS、request 原件、防重、內容 preflight、writer guard、durable marker、before/after、副本 postcheck、精確 rollback。 | writing envelope 收兩份文字，加 `self_review` 物件與 `review_append`，不是直接收 web 三原件。request-ID 防重與每 tick 三包上限都不是每稿修訂額度。S02 |
| 主筆權限 | guard 明示 `actor: 'cowork'`；政策按日期把週三／五主筆交給 `claude-code`，author job 只在該 role 啟動。 | web 真主筆須先滿足 D0 權威依賴，才可前向 route。不能把 U27 入口偏好、預設 `code`、`replay` 當豁免。S03、S04、S08、S23–S25 |
| 真 brief / 來源凍結 | handoff prepare 有原產業／原料／研究 prepare；真 brief checker 重建 expected、writing 消費既有 method snapshots。`freezeBoundMethods` 逐原件驗 SHA / bytes 後封存。 | research source-freeze 寫入仍是 author job 內部、model 消費前的閉包；沒有獨立 generic web packet exporter。需抽同一邏輯供 web 首次讀來源前使用。S05、S08–S11 |
| 研究與寫稿階段 | 原 inbox：週三 research 一件；週五 research-pack 與兩事件 JSON 共三件，採用後原 writing prepare 接續。 | 最後三份稿件不能替代前置 research。只有 research brief 時，須同一 web session 先交研究階段、程式採用與 prepare，再補讀 writing packet；不得偷啟 local author 模型補件。S02、S05 |
| 自審原件 | `cowork-self-review/1` 要 research/script/title 全文 SHA、四問 answer/anchor、lessons、reviewed_at、blocking_findings；merge 留既有 Code delivery 段與唯一 fence。 | adapter 可算 SHA、嵌合法自審，不能代造判斷、anchor 或時間。`candidate-review.md` 需保留真 raw bytes，另產 envelope。S02、S07 |
| 錄完與交易保護 | handoff 以 `lstat` 查本人 recording-completed、recording-binding、inbox marker；錄完聲明沒有 audio binding 也受保護。inbox marker 精確 bypass 只供自己 postcheck。 | generic inbox / staged checker 本身沒有直接查 comparison intent 或 author-transaction。新 mutating 入口必須先分流與查保護，不能因已有 inbox 就宣稱這些已齊。S05、S06 |
| 私人 Drive | `ep65-distribution.py` 有固定 binary/config/folder、bounded provider、immutable copy、remote 全檔 `cat` 算 SHA 與 bytes、再查 metadata。 | config、plan、proof 與 writable scope 都綁 EP65 pilot；只上傳 zip。無 generic 展開來源 packet 或 raw3 inbound。回執明寫 `live_verified:false`、identity/credentials unattested；完整 hash 不是帳號或 ACL 證明。S12 |
| Drive bootstrap | URL、binary/config 檔存在性與 schema 檢查。 | `provider_executed:false`、`app_read_verified:false`，不證明 web 看得到來源。本輪已知 data 路徑沒有配置，僅能列實際 config/metadata 位置待接，不能宣稱全機沒有。S13 |
| App 三原件 | `ep65-app-receive.mjs` 收 base64 raw3、程式算 SHA、r0/1 parent CAS、immutable submission；Python intake 再驗 lineage。 | identity 硬綁 `ep65` / `B`。session URL／visible model 是申報；不能證明原生 web 身分或模型，不能直接拿來接 EP66 normal。S14、S15 |
| P2 / trusted actor | P3 `ep65-flow-adapter.mjs` 只有可信 bridge 才承接 actor；selection 成功後仍由既有 P3 writer 寫 Notion。 | request 限 version1 / episode65。未取得 generic native route、SSO/Origin/CSRF middleware 或掛載 readback；body actor、session URL 不可取代。S16、S17 |
| 比較與正常 delivery | delivery 先檢 EP65 comparison intent；flow 保留兩臂／同包／歷史／0→1／本人採用。普通 delivery 原 two-round cap 仍在。 | intent consumer 只認 EP65 / 2026-10-21 / 指定 root / hostname。不能外推 EP66 comparison，更不能強迫普通製作走 pilot。S18–S20 |

`podcast-friday-author-trigger.sh` 仍是 local author→delivery，沒有 inbox tick（S21）。因此只接既有 production tick，不新增 daemon 或另一條調度。

## 本輪兩個局部 probe

1. **U27-P1：EP66 role gate。** 真 `acquireGuard` 對 `/tmp` 的 EP66／2026-10-23 fixture、`actor:'cowork'` 回 `SessionGuardError`，message 為 `AUTHOR_ROLE_BLOCKED ep66 週五主筆是本機 Claude Code；Cowork 本輪只讀回報，不取得寫入鎖`。程式斷言命中故 CLI exit 0；guard 的錯誤 exitCode 是 1。前後 fixture inventory／全文 SHA 完全相同，沒有 session lock。這是政策阻擋證據。
2. **U27-P2：normal inbox 沒有每稿 0→1 上限。** 舊政策允許的 EP55／2026-09-16 fixture 以三個新 ID、正確 prior CAS、各版真自審 SHA，連續採用 r0、r1、r2，三次 `ACCEPTED`；真 journal 含 `PREFLIGHT_PASS`、`POSTCHECK_PASS`，guard 釋放。CLI exit 0。這裡借既有 test fixture 注入 `okBrief`，並關閉 reconcile；其他 inbox、內容／自審 checker、guard、marker、CAS、postcheck 走真程式。**不算真 brief producer、EP66 或 native E2E。**

沒有第三個 probe，沒有模型、network、外部 write 或全套測試。全文 argv/stdout/stderr、harness、兩份原始 receipt 與 SHA 已嵌入同名 JSON；scratch 為 `/tmp/p3-web-primary-u27-s1ej36cf/`。CLI receipts：

| 原件 | SHA256 |
|---|---|
| `guard-cli.json` | `9893c0a60037a62c2f88d90b0b648e63159aa3cfbedcb4d160c3c9b76e081b8b` |
| `inbox-cli.json` | `e6ad23907f8d7aa17860144d25fc9c661360a4cb8662e6982a457ec793a661b5` |
| `probe.mjs` | `9058b5e866c8e32e17ab9ce9ecbacc86985a2dc712ab4f1a3afe71e34e8ac68c` |

## 可 dispatch 最小工單：C08-U27-WEB-NORMAL-1

Owner：由 root 指派一位 P3 producer/inbox owner；與 Skill 0.4／原 native 導覽 owner 分開。這是「web 實際主筆」的**條件式接線工單**，D0 未成立不改角色、不開 canonical 採用。上限 **9 個 production 檔、7 個直接測試檔**，另僅 canonical `cowork-workflow.md` 與同輪原裁示記錄兩份權威文件；一次實作與一次定點修正。超出就封具體 missing evidence，不另建 service。

| 精確檔案 | 唯一責任 |
|---|---|
| `podcast/tools/lib/podcast-author-policy.mjs` | D0 成立後才加明示裁示的前向 web-author routing；保留歷史 cutoffs 與已錄事實。 |
| `podcast/tools/cowork-session-guard.mjs` | D0 成立後，同一 route 下合法 web author 用原 guard，不冒用 code/replay。 |
| `podcast/tools/run-podcast-production-tick.mjs` | 同一 lock 內注入既有 inbox 與 web helper；blocked/error 擋下游。 |
| `podcast/tools/run-podcast-inbox-job.mjs` | 唯一 staged 採用交易，維持原檢查；在交易邊界落 normal durable 0→1 budget。 |
| `podcast/tools/run-podcast-author-job.mjs` | 抽出既有 source-freeze，保留 CLI 語意；web route 不啟 local author。 |
| 新 `podcast/tools/lib/podcast-source-freeze.mjs` | 共用真 brief／required inputs／method snapshot 凍結，不造另一個 proof。 |
| `podcast/tools/ep65-distribution.py` | 僅抽既有 Rclone provider 以共用，原 EP65 schema／proof／writable scope 不放寬。 |
| 新 `podcast/tools/lib/podcast-drive-provider.py` | 固定 config/binary/folder、bounded full readback 的小 helper；沒有新 credential manager。 |
| 新 `podcast/tools/lib/podcast-web-session.mjs` | 同一 helper 管 packet、raw 原件／adapter 與 normal subject 狀態；只接一個已 native 證明的 transport，再送原 inbox。 |

直接測試檔上限：既有 `cowork-session-guard.test.mjs`、`run-podcast-production-tick.test.mjs`、`run-podcast-inbox-job.test.mjs`、`run-podcast-author-job.test.mjs`、`ep65-distribution.test.py`；新增 `lib/podcast-source-freeze.test.mjs`、`lib/podcast-web-session.test.mjs`（均在 `podcast/tools/` 下）。不改 package、workflow、Skill、P2 checkout 或 formal 設定；不啟用排程。

依賴與啟用門檻：

- **D0 主筆權威**：root 引用既有明示本人裁示與生效範圍，確認是否真的授權 web 研究／寫稿／自審。若僅入口偏好，維持 launcher 主筆，這張 web-author 工單不啟用。不得默認 U27 推翻 S23–S25，也不把原 EP65 trusted candidate consumer 當泛用豁免。
- 指定 private Drive 實際 config/metadata 位置、同帳號 identity 與 ACL readback。本輪只讀已知 schema 與檔案 metadata；沒有讀或搬憑證。帳號／private 狀態未知便不啟用。
- 真 Claude web session 能讀**展開的來源原件**與指定 packet，不能只看到 zip 名稱或 Artifact。一次 Skill/connector 設定後，實際工具能把 raw3 交回同一私人授權路徑；不能假定 GitHub sync 回寫。若 web 不能由目前 connector 寫回，須證明既有可信 P2 route 可以承接，否則保留 `WAITING_TRANSPORT`，不把每集搬檔／算 SHA 長期交給主持人。
- 若用 P2，先補明示 workspace 能追的 native route／middleware 檔與真 auth readback。本輪主 repo `.podcast-local.json` 明示 workspace `/home/chenkuichen/app/test`；只讀該處三個既有 launcher／URL wrapper，未執行、未開 `.env.local`。整合樹沒有該 config。這些不能證明 generic server route 已掛載。
- 真 research 已採用且 writing brief/source-freeze 完整，才發 writing packet；若仍是 research 階段，沿同一 session、同一 transport、同一原 inbox 先交 Wed1／Fri3 研究原件，自動 prepare 後補讀更新 packet。

交付契約：

1. 程式由真 producer／brief／source-freeze 建 packet，保存 episode、airdate、slot、root、registry 與全部來源版本；native transport readback 與包內自述分開。source freeze 在 web 首次讀來源前，不等交稿後補造。
2. 最後 raw3 為 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`，exact UTF8 bytes 不變並存證。Code 只計算 SHA、填來源欄與嵌唯一合法 `cowork-self-review`，四問／anchor／lessons／reviewed_at／blocking findings／review prose 必須由主筆真交付。
3. normal subject 穩定綁 episode／author 工作，原稿 r0→一次修訂 r1。新 ID、session、packet、content SHA 或 source revision 不能重設額度；same bytes retry 不耗額，r1 exact parent/CAS，r2 拒絕。額度與原交易 marker／receipt 一起恢復，不只靠可重寫 status。
4. adapter 在任何 mutation 前查錄完／binding、author 與 inbox transaction、guard、comparison intent；懸空或不可讀 marker fail closed。沒有 intent 的普通製作走原 delivery/gates，不強制 A/B；EP65 有 intent 只走原兩臂／本人採用。其他集 comparison 仍回 GAP，不能冒用 EP65 或重啟拒收 v2。
5. 斷線重讀同 remote object／raw SHA／原 request receipt；部分上傳、額度滿、guard BUSY、交易未完成各自保留回執。不自動加模型輪次、重設 delivery attempts 或刪鎖。本人保留交易事實、採用、錄音與發布決定；Notion 只由既有 program writer 寫。

正測：

- isolated Wed/Fri 真 producer brief→freeze→packet→必要的 research inbox→writing prepare→raw3 adapter→真內容 checker／guard／CAS／postcheck；不得把 `okBrief` fixture 當完工。
- 同版重送／斷線只一筆 r0，合法 r1 一次；原 review prose 保留，逐筆 result/journal/before/after 可讀，guard 釋放。
- 無 intent 的 normal delivery；有 EP65 intent 的 generic adoption 停止，兩臂／gates／本人 confirm 仍必要；非 EP65 comparison 明確 GAP。
- **真 native web**：private 同帳號／ACL→program 上傳展開原件→Claude web 同 session 讀真內容→真工具交 raw3→program 下載全檔重算 SHA/bytes→原 inbox 採用→原 gate 回讀。主持人不搬檔、不抄 SHA、不進 VM。保存 native session／工具動作、remote IDs、來源 manifest、raw3 與 program receipt，敏感 token 不入證據。

負測：

- 跨集／日期／slot／root、stale packet、缺 freeze、改來源／method、raw byte tamper、缺任一原件或 selfreview/anchor/hash 不符均拒絕；包內自述互算 SHA 不能當 native proof。
- 新 ID/session/packet/content SHA 嘗試 r2、錯 parent、兩 process 競收、上傳／採用中斷後重試均不得多耗額、覆稿或重設 delivery 額度。
- recording-completed 即使未綁音檔、recording-binding、dangling/unreadable author/inbox marker、foreign guard／mutation 均保留現場，核真 business 檔案前後 hash，不只看狀態字串。
- 錯帳號／private 未知／錯 folder／shortcut／metadata drift／partial remote、假 body actor、只有 Artifact/GitHub read sync 或缺 connector write 實證，都只能 BLOCK/WAITING。

Done：D0 可追、兩個 slot 真 consumer 全鏈與上述 native web 閉環可驗，原 comparison 不變，收斂一次修正後封原件；D0–D3 未具便不宣稱 web 主筆或正式切換。Reject：U27 入口偏好自行升格主筆授權、冒用 actor/code 或 trusted candidate 權限、放寬來源／guard／gate、偽造自審／native、r2 或 retry reset 額度、普通製作強制 A/B、第二 queue/timer/writer、跨帳號憑證、復活拒收 v2、長期要求主持人搬檔/hash。

Rollback：關閉前向 web route 與現有 tick adapter injection，保留所有 raw／receipt／budget／marker／source-freeze；按明示 routing 恢復原 local role，不自動翻舊集或已錄稿。未完成採用僅按原 `--resolve-transaction` 的精確 before/after 規則處理，不刪鎖或清 state 重買額度。

## 證據範圍

同名 JSON 含 S01–S22 精確來源行／SHA、26 個 source 前後 SHA/bytes/inode/mtime、兩份真 CLI 全文與 harness、private metadata 已查路徑及工單完整欄位；26 檔未變。任務開始 HEAD `a39a8dca5592ffdce754f7662ac97a8fda86f8f8`；封存時 HEAD 已由其他 owner 推進為 `c7f988c26f8fa74f236c4b48afe6b7ffe1a45df2`，本票按檔案 hash 定版，不將不同 HEAD 當 source 混測。

Graph `jcv-podcast-temp-review` generation `2026-10-07T03:37:38Z` 對相關 tools 為 excluded/not_tracked、新檔 missing，symbol search 無結果；已 source fallback，不以 graph 缺節點宣稱功能不存在。開工 shared context revision84/check PASS。本票是開發機 source/fixture 盤點，不是 Cloud、native web、詞庫、錄前或 formal 核可。既有 [Artifact 示範](https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC) 沒有 runtime capabilities 證據；本票也不由 CLI 缺能力推斷 Claude web 全產品不支援。
