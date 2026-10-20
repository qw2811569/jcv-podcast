# EP65 A/B/D 建置候選：Claude 唯讀跨模型工程複審

結論：**REJECT**（2026-10-18(Sun) 01:54 +0800）。

這是建置候選的安全審查，不是正式內容簽字。

安全面大致成立。exact SHA、0／1 次修訂、nonce、鎖、Notion 不先同步、不碰 EP64，都沒有找到「會寫錯東西」的洞，失敗時一律擋下。

但已實作的控制面有兩個 P1：拿真實週三規模的資料去跑，A 的打包程式和 B 的 Skill 本身就走不通。換句話說，就算本人列的未完項全部補齊，A→B→D 這條路在 EP65 當天還是會停住，所以不能當成可部署的流程候選。另有三個 P2。

## 環境與範圍

- physical cwd：`/home/chenkuichen/app/jcv-podcast.worktrees/ep65-flow`；host：jcv-code-dev；`shared-context.py check` PASS，revision 68，state SHA `bfb83cd14c4bc8d7a6db2107561cb65c018c0bb68e83a16a26873e6322234e06`。
- 審查期間主責已把同樣 bytes commit 成 `8e3f91ace4d8850056800b6050cf9d1248bdc314`（feat(podcast): add EP65 frozen package and dual candidate controls）。下列 SHA 審查前後重算都相同。
- 已讀：AI_CONTEXT、P3 `AGENTS.md`、`OWNER-DECISIONS.md`、A/B/D report、D contract、C contract 的 actor 段。
- 沒做的事：不改 code、不部署、不連正式機／Notion／Drive，也不派工。負例只在 scratchpad 或 `os.tmpdir()` 小測，真實檔案只讀。
- 小測試重跑：A export 13、A operator 6、B intake 23、D flow 17、B→D integration 1，**60/60 OK**。全部是合成 fixture，沒有涵蓋下列真實規模合約。

### 審查 bytes（SHA256）

| 檔案 | SHA256 |
|---|---|
| podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py | 73a01aec682ab8f52bb717a201028b1a275e92b91a2e21826d3650090c56e8c5 |
| podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-operator.py | 0b76768d5e7362a1b843ea4af4138f87b5be0d1dfa7790193d703060e5b0e9f7 |
| podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-export.test.py | f348fd572ea9b205d29b2bf0202b2bdd98e1f4b22ddcb9c5caf824edf7f45510 |
| podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-operator.test.py | be8a8b05299cbb8d9b2d2b91b1fd30c348cc317501b326a0458b5c2dcb01e4cf |
| podcast/tools/ep65-app-intake.py | e43b45354152254eabf999c64511d7702b2262cfbec49625551f7149dbc43e76 |
| podcast/tools/ep65-app-intake.test.py | 7d4889b0615e8a3072b6865ad707d418355ee53d359124325c02870a8cf8b010 |
| podcast/tools/ep65-flow.mjs | 7564f67636512ec9b0c3f8e6ce2b8909a2f35da865d38c7dcb5974aab54b4375 |
| podcast/tools/ep65-flow-adapter.mjs | 6b5919229547b4900fc7dd97e851f3b6e1828d00a1c9d6fd4ac92692c0e61d4b |
| podcast/tools/ep65-flow.test.mjs | e5c5466ca1930667e64731f35a7c0ac997ca7cfd09f702ada8c9d3797773d312 |
| podcast/tools/ep65-flow-integration.test.py | 9306c260aaa2abf0d7ebbe2c9531b50a4c050f1065307b1998976b82f7af6a08 |
| podcast/tools/ep65-flow-README.md | 5ca46f72ff0e29043def635d05219374f1112ab5d8f430854950b72409f5ccb9 |
| app-trial-ep65/jcv-ep65-app-writer.zip | ded61da8a2141334af052b5f0334c01f3489c4ab46a8f5889b6c6da21810c217 |
| ZIP 內 SKILL.md（= skill-source） | d44f95542d68aa921f76960e0c3a757af8a6ac52310e5288815b5de2b466f319 |

canonical pilot 與 worktree 兩邊的上述檔案逐檔 `cmp` 相同。

## Skill ZIP 與 PR9 真 bytes 核對（通過）

- `verify-skill` 結果：13 個 members、11 份 references，CRC、bytes、SHA 都相符。
- 10 份 reference 等於 canonical checkout（`/home/chenkuichen/app/jcv-podcast`，HEAD d10ae99 的工作樹，含本人未 commit 修改）的現行 bytes。
- `editorial-method.md` 是 canonical 現行 bytes，只把舊段落換成 PR9 的〈同集論點重複〉。這一節 3,379 bytes，SHA `7db05e1578e2f18bfd848045701683f6afc62ccf2573f16896598a5022bccd3b`，在 reference 裡 exact 出現 1 次。
- PR9 head `dde2e82` 的 editorial 整檔 SHA 是 `1b38dc…`，等於 worktree HEAD 的版本。
- 這一項真 bytes 沒問題。對應 P1-2(c) 的版本對齊問題見下。

## Findings

### P1-1　A exporter 對真實週三 brief 一定失敗，不可能產出 FROZEN

`ep65-data-export.py`：

- L35：路徑段以 `.` 開頭一律 `FORBIDDEN_SOURCE`。
- L37：副檔名只收 `.json/.md/.txt/.csv/.bin/.jsonl`。
- L69-74：`end_date`、`session_dates` 等鍵只要日期晚於今天就 `FUTURE_SOURCE_DATE`。
- L22／L143：全包上限 40 MiB，超過就 `PACKET_TOO_LARGE`。

重現方式：以同型週三集 EP63（2026-10-14(Wed)）在 canonical checkout 的真 brief 與 method snapshot 為輸入，逐行複製 L108-147 的 bind 與 provenance 邏輯（registry 漂移放行），只讀。

- `.tmp/post-close/latest.json` 是 research 與 writing 兩個 phase 的 **required** `post_close_witness`，被判 `FORBIDDEN_SOURCE`。EP61、EP62 也一樣。
- `data/raw/bfe8dab4….pdf` 被判 `UNSUPPORTED_SOURCE`。EP62 有 21 份 pdf。
- `ep63/editorial-intake-sources/late-start/mops-conferences-{otc,sii}-202610.json` 的 `events[].end_date`，和 `ep63/editorial-intake.late-start.json` 的 `investor_conferences[16].end_date`，被判 `FUTURE_SOURCE_DATE`。法說會行事曆本來就會有未來日期，即使 now 設在 10-18 也照樣擋。
- 綁定檔 143 個，合計 73,176,335 bytes，超過 40 MiB。

影響：每一條都會讓遠端 exporter raise，native exit 不是 0，operator L85／L20 擋下。A report 寫「到日沿 README 單一 operator 重取」，按現行 code 在 10-21 一定拿不到包。安全上是擋住，但 A 線功能不成立，B 和 D 也永遠拿不到輸入。

修正方向：brief 已經 pin 了 path／bytes／SHA，應以 brief 綁定為準。秘密名過濾只擋 brief 沒列的路徑。pdf 當 binary 收下。未來日期檢查只套 as_of 這類鍵，不套行事曆的 `end_date`。容量另外設計（不經 base64 stdout，或分批搬）。

### P1-2　Skill v0.2.0 的輸入／輸出合約和真 producer／consumer 對不上

(a) 輸入：SKILL.md L12 要 app 核對 manifest 的 `status=FROZEN、consumable=true、gaps=[]、air_date=2026-10-21`。A 真輸出（operator L27-31）是 `status:"FROZEN_EXACT_EXPORT"`、`frozen:true`、`air_date:"2026-10-21(Wed)"`，而且沒有 `consumable` 和 `gaps` 欄位。app 照 Skill 字面做就會判缺件、拒絕開寫；不拒絕就是自己放寬。

(b) 輸出：SKILL.md L38 規定 `# EP65 <主題>` 加 `# 第一段`／`# 第二段`／`# 第三段`，L24 把第二段命名為「每週對帳單＋本週主題」。共同 gate 用 `episode-types.json` 週三型的 `heading_lint_any_of`：第一段要「大盤週報」，第二段要「追蹤名單／追蹤清單」，第三段要「持倉」。用真 `lib/recording-draft-segments.mjs` 小測：

- Skill 字面格式：`draft.md 第1段缺 canonical heading token：大盤週報`。
- Skill 命名格式：`draft.md 第2段缺 canonical heading token：追蹤名單／追蹤清單`。
- 慣用格式（EP63 的 `# EP.63｜…`、`## 第一段｜大盤週報…`）gate 是 `[]`（PASS），但 B intake L219 的 regex `^# 第一段(?:\s|$)` 會拒收。真 EP63 staged 稿丟進 B 也一樣被拒。

所以照 Skill 寫，B 臂一定在 gate 擋下；照慣用格式寫，一定在收件擋下。唯一窄縫是 h1 加半形空格加關鍵字，Skill 沒教，B 臂會白白用掉唯一一次修訂。

(c) 方法版本：SKILL.md L20 寫「methods 不一致就停」，但 B intake 和 D register 都沒有用程式比對。11 份 reference 裡有 2 份（`editorial-method.md`、`ep-planning-checklist.md`）和正式機 HEAD `4b143ce` 的 committed bytes 不同。EP63 的 method snapshot 正好包含這兩份。依 commit 版推估，A 包綁的方法會和 Skill 不同；正式機工作樹是否另有 dirty 修改，本次沒有連正式機，未驗。結果是兩臂可能不是同一套方法，只能靠 app 自己發現後停下。

修正方向：Skill 改讀 A 真 schema；三段 heading 改沿用週三型慣用格式，B regex 同步放寬；收件或註冊時用程式比對 package method snapshot 與 Skill references 的 SHA，不一致就拒。修完要重產 ZIP、重 pin。

### P2-3　A 修好後，B／D 的容量上限仍會擋下真實規模的包

以上述 EP63 的真實數字對照：

- 檔數 143。B `ep65-app-intake.py` L92 限 `<=100`，D `ep65-flow.mjs` L75 限 `<=100`，都會拒。
- 8 個 raw JSON 超過 4 MiB（最大 5,063,857 bytes）。D L32 `regular()` 限 4 MiB。A 自己 L21 允許 10 MiB，B 也允許 10 MiB。
- gate sandbox 必須放進全部綁定來源（D L241），共 73 MB。D L212 `treeDigest` 限總量 64 MiB，所以 gate 永遠到不了 PASS。
- B L110 限 package manifest 128 KiB。光 files metadata（含 provenance 日期）就有 104,426 bytes，還沒算 `checks` 的 stdout／stderr。

這些都是 fail-closed，但 producer 和 consumer 的上限沒有對齊。

### P2-4　Notion「先候選區、再正式頁」的順序走不通

- D L356 把候選頁標題寫成 `EP.65 [候選B r0 草稿] EP.65｜…`。
- 正式同步（D L360 不 scope、L365、`FORMAL_DB`、prior=null）會走 `lib/notion-recording-delivery.mjs` L80-84：全 workspace 搜 `EP.65`，用 regex `^EP[.\s]*65(?:[^0-9]|$)` 過濾，結果候選頁也被命中，就丟 `NOTION_EXISTING_PAGE_REVIEW_REQUIRED`。

重現：真 D `initializeFlow`（writer enabled、candidateDatabaseId=cand-db）→ `registerCandidate` B → 真 `syncNotion({target:'candidates'})` 寫出候選頁 → 同一個 mock workspace 照 L365 跑正式同步 → 斷言 reject。測試 PASS，代表 bug 存在。

影響：本人決定③（先進候選區，檢查後搬正式頁）一旦寫了候選頁，正式頁就永遠同步不了。行為是擋下，沒有損壞資料；EP64 不受影響，因為 regex 不會命中 EP64。

修正方向：正式同步排除候選 DB 的 parent；或候選標題不以 `EP.65` 開頭。

### P2-5　資料包的「native 收據」全是同一份檔案自己說的

B L118-129 和 D L77-78 檢查的 `sourceIdentity`、`shared`、`native_transport`、`exporter_sha256`、`checks.*.exit_code`，全部來自同一份 `manifest.json`。

- 不比對 A run 目錄裡的 `native.json`、`native-transport.json`、`source-manifest.json`。
- 不驗 `exporter_sha256` 等於審過的 template，加上兩個 pin 替換。
- 不要求 CORE 六個檔（registry、兩份 brief、source-freeze、method manifest、research-pack）必須在包裡。

重現：手寫一份 manifest，`exporter_sha256` 和 `sourceSha256` 都填 `"0"*64`，只放一個非 JSON 的 `sources/ep65/cowork/brief.research.json`，沒有 native.json。結果 B `verify-package` 回 `INTEGRITY_VERIFIED_DECLARED_FROZEN`（manifest SHA f34a9d7a…），D `init` 回 `ok:true`。

影響：「凍結」與「native 證明」實際上只靠主責手給的 SHA，沒辦法排除手改過的包。D 的 gate 會在 sandbox 自己重跑真 checker，所以 gate 本身沒有被偽造；但「同一份真包」這個前提可以被偽造。

修正方向：收件時一起驗 run 目錄 siblings 的 SHA 鏈與 template SHA，並要求 CORE 檔齊全。

## 已驗、未列為缺陷的控制面

- exact SHA：B L111 和 D L72 都用原 bytes 的 SHA，沒有 normalize；`sources/` 檔案清單必須完全相符（B L104，D L84-92）；A、B 兩臂同一個 package 與 Skill（D L139）。
- 0／1 次修訂：D 的 history 對整個 flow 有效（L154-157），r2、錯 parent、重新初始化都會被拒（L115）。B 只在同一個 output_root 內限制（L248-261），換一個 root 就重算；真正把關的是 D。
- gate 不能從外面匯入：D 由自己 spawn 真 style 與 recording-ready（L251-257），sandbox、checker 樹、log 的 SHA 全部釘住；跑前跑後不一致就失敗（L259）；`gateCurrent` 每次重算（L217-226）。
- 選稿：nonce 24 bytes、5 分鐘有效、只能用一次，綁 actor、版本、內容、package 與 gate receipt（L277-281）；兩臂都要有當版真 gate（L273-276）；新註冊或重跑 gate 會清掉選稿（L166、L264）。
- Notion 正式同步：要兩臂 gate 有效、本人選稿、正式 canonical 稿 exact 採用，並且在 production lock 內重跑正式 root 錄前檢查（L338-347）；writer 預設 null；候選 DB 不能是正式 DB（L331）；`protectedEpisode` 會擋已錄、已綁定或作者鎖（L60-67）。
- 鎖與失敗保全：D `.writer` 不搶鎖（L54-59）；B 用 fcntl，中斷留下的 pending 會保留並阻擋後續（L240-246）；A 每輪新目錄，`xb`／`x` 不覆寫。

## 小注意（不在 5 個名額內）

- D `regular()` 先 lstat 再讀檔，中間有空檔（L24-37），只限本機有寫權的人能利用。
- 本人的選稿只存在可變動的 `state.json`（加 replay 副本）。後續任何 gate 或註冊都會默默清空，建議另存 append-only 的本人回執。
- adapter L13 在設了 env 的情況下直接信 body 裡的 `actor`。這依賴 P2 用 server 端身分覆寫 actor（C contract 第 21 行）；D 沒有 pin 本人身分。
- `captureAuthor` 驗證失敗前已經先覆寫 `author-capture/r{n}`（L193）。候選快照另有獨立副本，不影響已註冊版本。

## 明列未完項（照實列為缺件，不算本輪缺陷，也不能稱 READY）

- metadata、選股、render 回 503（D L290、L307）；card、release profile 回 503（L231、L309）。
- 正式採用 B 的 consumer 還沒接：正式同步會擋在 `FORMAL_CANONICAL_ADOPTION_REQUIRED`（L343）。
- sandbox 支援檔與語意審查需由主責準備：gateRoots 是 operator 提供，D 不幫忙補件。
- Notion writer、候選 DB、維護窗都沒設；Drive 沒接。
- 真 EP65 凍結包、A／B 真稿、本人手機 nonce 選稿都還沒有。

## 交主責

先修 P1-1、P1-2，重產 Skill ZIP 並重新 pin；再對齊 P2-3 的上限；P2-4、P2-5 要在啟用 writer 之前修好。修完用 EP63 規模的真資料，跑一次只讀的打包、收件、註冊、gate 演練，再送複審。這次 REJECT 不影響 C 線和正式機的現狀。
