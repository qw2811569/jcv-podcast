# EP51 post-fix hostile review — Claude final sign-off

> **現行裁決：PASS**（2026-09-03 symlink recheck）。2026-09-02 的 `BLOCKED` 保留在下方作修正歷史，**不是現行狀態**。PASS 只涵蓋 blocker B0；`ep51/cowork/staged/` 仍不存在、scheduled task 仍未建立，見 RC-6 與 R12。

**這份是 Claude 本人跑出來的，不是 Codex 代寫的評論。** 下面每一條結論都來自我在 `/Users/chenkuichen/app/test/docs/self-media/podcast` 對 **current bytes** 實際執行的指令、實際開檔比對，以及我自己寫的拋棄式 hostile mutation（跑在 `/private/tmp/ep51pf`、`/private/tmp/ep51sh`、`$HOME/ep51fx-*` 的隔離副本）。repo 工作樹除本檔外零改動——`--mode check` 跑完 `ep51/cowork/brief.research.json` 的 mtime 與 SHA 都沒變，`git status` 也沒有多出我造的檔。

- 審查者：Claude（唯讀稽核 · 只寫本檔）
- 日期：2026-09-02(三)（實跑時間跨到 09-03 凌晨）
- node v24.13.1 · ffmpeg/ffprobe 8.1.1（`/opt/homebrew/bin`）

---

## Claude symlink recheck（2026-09-03(四) · current bytes 窄幅重驗）

**裁決：PASS。** §1 的 blocker B0（`isMain` fail-open）已解除。以下每一行都是我在 `/Users/chenkuichen/app/test/docs/self-media/podcast` 對 **current bytes** 實跑的結果，不是讀 diff 推論的。本次除本檔外零 repo 改動；mutation 跑在 `$HOME/ep51rc-mut` 的拋棄式副本，跑完已刪。

- 重驗者：Claude（唯讀稽核 · 只寫本檔）· node v24.13.1
- 重驗範圍：只驗 §1 blocker，A／B 兩組驗收條件沿用 2026-09-02 的結論不重跑

### RC-1 · 12 支 `isMain` 現在全部是 realpath 對 realpath

`grep` current bytes，12 支全中，零殘留：

```
tools/build-cowork-brief.mjs:655        tools/check-cowork-brief.mjs:312
tools/check-cowork-staged.mjs:235       tools/check-post-close-witness.mjs:231
tools/run-cowork-handoff.mjs:165        tools/sync-tracking-universe.mjs:147
tools/check-active-episode-date.mjs:117 tools/check-humanizer.mjs:80
tools/check-insight-spine.mjs:615       tools/check-reveal-daily.mjs:39
tools/collect-tdcc-large-holders.mjs:550 tools/rollover-episode-registry.mjs:294

# 共同形狀（變數名各檔略有不同：isMain / invokedDirectly / isCli / 直接寫在 if）
process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
```

`grep -rn "resolve(process\.argv\[1\])" tools/` 在這 12 支裡**零命中**（其他檔仍有命中，見 R12）。

### RC-2 · symlink hostile witness 重跑：三支全部由「零輸出 exit 0」變成「有輸出 exit 1」

我跑了兩種 symlink 佈局，都貼出來，因為它們的 BLOCK 理由不同而且差異是可歸因的。

**(a) 深度相符的 symlink（`/tmp/docslink -> …/app/test/docs`，podcast-dir 深度與真路徑一致）** — 這組是真正的 apples-to-apples，輸出與真路徑**逐字相同**：

```
L=/tmp/docslink/self-media/podcast
$ realpath $L/tools/run-cowork-handoff.mjs
  /Users/chenkuichen/app/test/docs/self-media/podcast/tools/run-cowork-handoff.mjs   ← 同一份 bytes

$ node $L/tools/run-cowork-handoff.mjs  --episode ep51 --phase research --mode check --podcast-dir $L
  COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md（ENOENT …）
  COWORK_HANDOFF_BLOCKED check-cowork-staged.mjs 失敗（exit 1）
  rc=1  輸出 263 bytes

$ node $L/tools/check-cowork-staged.mjs --episode ep51 --phase research --check --podcast-dir $L
  COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md（ENOENT …）
  rc=1  輸出 197 bytes

$ node $L/tools/build-cowork-brief.mjs  --episode ep51 --phase research --check --podcast-dir $L
  COWORK_BRIEF_PASS ep51 phase=research inputs=14 path=ep51/cowork/brief.research.json
  rc=0  輸出 84 bytes                       ← brief 層本來就綠；重點是「有講話」，不是靜默
$ node $L/tools/build-cowork-brief.mjs  --episode ep49 --phase research --check --podcast-dir $L
  COWORK_BRIEF_BLOCKED brief 缺檔：…/ep49/cowork/brief.research.json（ENOENT …）
  rc=1  輸出 213 bytes                      ← 要 BLOCK 的情境確實非零且非空
$ node $L/tools/build-cowork-brief.mjs  --bogus
  COWORK_BRIEF_BLOCKED 未知參數：--bogus
  rc=1  輸出 43 bytes
```

對照組（真路徑）同一時間跑，`rc=1`、同一句 `COWORK_STAGED_BLOCKED staged output 缺檔`。**修法前這三支全是 rc=0 + 零輸出，現在全部有輸出且該紅的紅。**

**(b) 原始 §5 那條 `/tmp/podlink -> …/podcast`** — 也不再靜默（`rc=1`、274／208 bytes），但 BLOCK 理由換成：

```
COWORK_STAGED_BLOCKED TRACKING_UNIVERSE_SNAPSHOT_BLOCKED
  tracking universe canonical source 缺檔：/podcast/tracking-universe.md
```

這**不是** fail-open 殘留，是我原本那條指令的資料根深度不對造成的：`sync-tracking-universe.mjs:11` 的 `TRACKING_SOURCE_PATH = '../../podcast/tracking-universe.md'` 是相對 podcast-dir，`--podcast-dir /tmp/podlink` 的 `../..` 等於 `/`，所以它去找 `/podcast/tracking-universe.md`。換句話說：`main()` 有跑、gate 有講話、fail closed——只是擋在更前面一關。§5 那條可重現命令因此**在深度上是不精確的**，(a) 才是正確寫法。

### RC-3 · 新增的 symlink regression test：PASS，而且我驗過它有牙

```
$ node --test tools/run-cowork-handoff.test.mjs
  ✔ 經 symlink script path 啟動仍會執行 main，錯誤必須非零且有輸出 (27.13ms)
  tests 6 · pass 6 · fail 0 · skipped 0
```

`tools/run-cowork-handoff.test.mjs:106-115` 三條斷言，我開檔逐條看過，**非零與非空兩件事都有斷**：

```js
assert.notEqual(child.status, 0)
assert.ok(`${child.stdout}${child.stderr}`.trim(), 'symlink invocation 不得靜默 exit')
assert.match(child.stderr, /COWORK_HANDOFF_BLOCKED 未知參數/u)
```

**Mutation（證明它不是恆綠）**：把 `run-cowork-handoff.mjs:165` 還原成 pre-fix 寫法 `path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)`（在 `$HOME/ep51rc-mut` 的副本上，pattern 命中有 assert，不是靜默 no-op replace），只跑這支測試：

```
✖ 經 symlink script path 啟動仍會執行 main，錯誤必須非零且有輸出
  AssertionError: Expected "actual" to be strictly unequal to: 0
  actual: 0                     ← 就是「靜默成功」那個 0
  tests 1 · pass 0 · fail 1
```

紅的理由正是 §1 描述的那個形態，歸因乾淨。

### RC-4 · 受影響的 13 支 suite：87/87 PASS（我自己實跑）

```
node --test tools/{build-cowork-brief,check-cowork-brief,check-cowork-staged,check-post-close-witness,
                   run-cowork-handoff,sync-tracking-universe,check-active-episode-date,check-humanizer,
                   check-insight-spine,collect-tdcc-large-holders,rollover-episode-registry,
                   export-short-assets,check-shorts-copy}.test.mjs

  tests 87 · pass 87 · fail 0 · cancelled 0 · skipped 0 · todo 0 · duration 5.37s
```

數字與 Codex 交付宣稱的 13 suites／87 PASS 相符，但這一行是我自己跑出來的。`skipped 0` 我有特別看——setup 拋錯會把整個 describe 變 skipped 而不是 failed，只看 `fail 0` 是會被騙的。

`check-reveal-daily.mjs` 沒有對應 test 檔（12 支裡唯一一支），它的 `isMain` 我是用 grep 確認的，沒有測試覆蓋。

### RC-5 · 唯讀性

`ep51/cowork/brief.research.json` 跑前跑後 SHA256 與 mtime 完全相同：

```
before  a96d14c0ab7f8f04c29d16aa8902a1db2d70e43d121c726fc0cca634e15054dd  1788364286
after   a96d14c0ab7f8f04c29d16aa8902a1db2d70e43d121c726fc0cca634e15054dd  1788364286
```

`ep51/cowork/` 內仍然只有 `brief.research.json` 一個檔，`ep51/cowork/staged/` 仍然不存在。

### RC-6 · PASS 的邊界（這幾件事**沒有**因為這次 PASS 而變成完成）

寫清楚，因為「blocker 解除」很容易被讀成「這條 lane 交付完成」：

1. **staged research／script 仍未交付。** `ls ep51/cowork/staged` → `No such file or directory`。check lane 現在是紅的（rc=1），而且**紅得對**——它就該紅。
2. **scheduled task 仍未建立。** 這個 repo 與這次 session 都沒碰過 Cowork Scheduled UI／`/schedule`。§2 第 1、2 點原文照舊成立。
3. **R1-R11 全部原封不動**，一條都沒收。這次只動 B0。
4. **新增 R12（見 §4）**：同一個 fail-open 語意類在 `tools/` 底下**還有 22 支沒修**。我 09-02 寫的「受影響的 12 支」把範圍列窄了——那 12 支是 cowork lane 用到的，不是全部。交付方做到了我要求的 12 支，所以 blocker 照約定解除；但**類還沒關**。

---

## 裁決（2026-09-02 原始記錄 · 已由上方 recheck 取代為 PASS · 保留作修正歷史）

**BLOCKED — 只有一個 blocker，其餘 A、B 兩組驗收條件全部通過。**

blocker 是 `run-cowork-handoff.mjs` 與它底下四支 gate 共用的 `isMain` 判斷寫法：**從帶 symlink 的路徑呼叫時，`main()` 整個不執行，指令零輸出、exit 0**。gate 最壞的失敗形態不是誤擋，是「什麼都沒做卻回報成功」，而這條 lane 的全部價值就建立在 fail-closed 上。修法是一行 × 12 支檔案，見 §3。

拆開講兩層，因為狀態差很多：

- **A（Cowork lane）與 B（EP51 短影音素材）宣稱要做到的每一條，我都實測有牙。** 上一輪 review 的 8 條 minimal fix 有 7 條真的關上了（第 8 條「接電」是明文宣告未做，不是假完成）；短影音那 6 條 B 級修正全部落地。
- **但這些牙全部掛在「gate 真的有跑」這個前提上，而那個前提今天可以被一個 symlink 靜默拿掉。**

---

## 0. 我實際跑過的東西（current bytes）

### 測試

| 指令 | 結果 |
|---|---|
| `node --test tools/build-cowork-brief.test.mjs` | pass 9 / fail 0 |
| `node --test tools/check-cowork-brief.test.mjs` | pass 6 / fail 0 |
| `node --test tools/check-cowork-staged.test.mjs` | pass 3 / fail 0 |
| `node --test tools/run-cowork-handoff.test.mjs` | pass 5 / fail 0 |
| `node --test tools/check-post-close-witness.test.mjs` | pass 7 / fail 0 |
| `node --test tools/sync-tracking-universe.test.mjs` | pass 2 / fail 0 |
| `node --test tools/export-short-assets.test.mjs` | pass 5 / fail 0 |
| `node --test tools/check-shorts-copy.test.mjs` | pass 8 / fail 0 |

### Gate

```
node tools/check-cowork-brief.mjs --episode ep51 --phase research --check
  COWORK_BRIEF_PASS ep51 phase=research inputs=14 path=ep51/cowork/brief.research.json   rc=0

node tools/run-cowork-handoff.mjs --episode ep51 --phase research --mode check
  COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md
  COWORK_HANDOFF_BLOCKED check-cowork-staged.mjs 失敗（exit 1）                          rc=1

node tools/sync-tracking-universe.mjs --check                                            rc=0
node tools/check-shorts.mjs ep51                                                         rc=0
node tools/export-short-assets.mjs ep51 --check                                           rc=0
node tools/check-shorts-copy.mjs ep51                                                     rc=0
```

### 實檔量測（不經被測工具的獨立路徑）

```
ffprobe 01-財報只是收據.mp3                  → 89.000249 s
ffprobe 02-同叫伺服器廠，交貨差很大.mp3        → 70.000000 s
transcript-timing cue 660 start=911.07  cue 731 end=1000.07  → 89.00 s
transcript-timing cue 793 start=1075.07 cue 848 end=1145.07  → 70.00 s
tracking snapshot source.sha256 == 外層 canonical 實檔 sha256（e6f37c02…0cc7b），markdown 完整內嵌
```

---

## 1. 這一輪唯一的 blocker

### B0 · `isMain` 用未 realpath 的 `argv[1]` 比對，經 symlink 呼叫時整支 gate 靜默 no-op、exit 0

`tools/run-cowork-handoff.mjs:165`：

```js
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
```

`path.resolve()` 不解 symlink，`import.meta.url` 已經是 realpath。**兩邊不同語意，路徑上只要有一段是 symlink 就對不起來**，`main()` 不跑，程序正常結束回 0。用白話講：這支 gate 在那種情況下不是「檢查完覺得沒問題」，是「連檢查都沒開始，然後回報成功」。

**端到端 witness（同一份 bytes、同一個缺檔狀態，只換呼叫路徑）：**

```
ln -s /Users/chenkuichen/app/test/docs/self-media/podcast /tmp/podlink

# 對照組（真路徑）
node "$P/tools/run-cowork-handoff.mjs" --episode ep51 --phase research --mode check --podcast-dir "$P"
  COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md
  COWORK_HANDOFF_BLOCKED check-cowork-staged.mjs 失敗（exit 1）          rc=1

# 同一份 bytes，經 symlink 呼叫
node /tmp/podlink/tools/run-cowork-handoff.mjs --episode ep51 --phase research --mode check --podcast-dir /tmp/podlink
  （完全沒有輸出）                                                        rc=0
node /tmp/podlink/tools/check-cowork-staged.mjs  --episode ep51 --phase research --check --podcast-dir /tmp/podlink
  （完全沒有輸出）                                                        rc=0
node /tmp/podlink/tools/build-cowork-brief.mjs   --episode ep51 --phase research --daily-analysis … --write --podcast-dir /tmp/podlink
  （完全沒有輸出，也沒有寫出任何 brief）                                    rc=0
```

歸因確認（不是別的原因）：

```
$ node /tmp/ep51pf/sub/probe.mjs
argv1         = /tmp/ep51pf/sub/probe.mjs
resolve argv1 = /tmp/ep51pf/sub/probe.mjs
import.meta   = /private/tmp/ep51pf/sub/probe.mjs
isMain        = false
```

**觸發條件**（誠實講清楚，不誇大）：`process.cwd()` 回的是 physical path，所以在資料夾內下 `node tools/run-cowork-handoff.mjs` 這種相對呼叫**不會**中；會中的是「傳進去的 script 路徑本身穿過 symlink」——例如絕對路徑走 `/tmp`、`/var`（macOS 這兩個都是 symlink）、Cowork／Desktop 以 alias 或 symlink 掛載連接資料夾、或有人把工具做成 bin symlink。今天 `cowork-workflow.md` 寫的那條 canonical 路徑沒有 symlink（`realpath` 與原路徑相同），所以**現行文件寫的用法不會中**。

但這條 lane 的整個賣點是 fail-closed，而它現在有一個會讓所有 gate 同時失效、且**在輸出上完全看不出來**的形態。這正是專案反覆吃過虧的那一類（鐵律 16「動態 claim 要從被測程序外觀察」、memory「mutation 沒跑也會印 passed」）。所以我把它算 blocker。

**受影響的 12 支（都在 `tools/`）：**〔2026-09-03 更正：這 12 支是 cowork lane 用到的，**不是全部**；`tools/` 底下同類還有 22 支，見 R12〕

```
build-cowork-brief.mjs:655        check-cowork-brief.mjs:312       check-cowork-staged.mjs:235
check-post-close-witness.mjs:231  run-cowork-handoff.mjs:165       sync-tracking-universe.mjs:147
check-active-episode-date.mjs:117 check-humanizer.mjs:80           check-insight-spine.mjs:615
check-reveal-daily.mjs:39         collect-tdcc-large-holders.mjs:550  rollover-episode-registry.mjs:294
```

**修法（repo 內已經有正確寫法可抄）** — `tools/check-production-receipt.mjs:199`：

```js
fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))
```

**驗收條件**：修完後把上面那組 symlink 指令重跑，`/tmp/podlink` 那三行必須跟真路徑一樣紅（rc=1、印出 `COWORK_STAGED_BLOCKED`）。並補一支測試從 symlinked 路徑 spawn 至少一支 gate，斷言 **exit code 非 0 且 stdout/stderr 非空**——只斷言 exit code 會被「靜默成功」騙過去，因為那也是 0；要同時抓「有沒有講話」。修之前先確認這支測試在 current bytes 下是紅的（我已經證明它現在是紅的）。

---

## 2. 驗收 A：Cowork lane — 逐條結果

前提照官方機制（Desktop 可讀寫已連接 local folder；cloud 碰 local 必經 Desktop 且 Desktop 要開著；scheduled task 可指定 local folder 且需要 local 檔時只會 local run；scheduled task 只能在 Cowork Scheduled UI 或 `/schedule` 建）。我沒有退回舊假設。

### 2.1 逐條驗收表（全部我自己做 mutation 驗過）

| 委託條件 | 結果 | 決定性證據 |
|---|---|---|
| 只能對 `active_episode` 且 status `planned`／`in_production` 建 brief | **PASS** | `build-cowork-brief.mjs:314-329` `assertActiveEpisode`。HM19 status 改 `published` → `active episode status 必須是 planned 或 in_production：ep51 status=published`；HM20 對 ep49 建 → `只允許 active_episode：requested=ep49 active=ep51` |
| daily analysis 內容日期＝air_date、首行不得 agent 自述 | **PASS（首行層）· 內文層仍空窗** | HM17 `as_of` 改 2026-08-14 → `daily_analysis as_of 漂移`；HM18 首行寫 `I'll start by confirming the date.` → `daily_analysis 首行不得是 agent 操作自述`。**但**內文標題改成「台股盤後分析 2026-08-14（五）」而 `as_of` 維持正確 → **PASS（未偵測）**，見 §4 R1 |
| 週三 brief 綁 podcast folder 內、具 provenance 的 tracking snapshot | **PASS** | `required_inputs` 有 `tracking_universe_snapshot=data/cowork/tracking-universe.snapshot.json`（18983 bytes）；snapshot 內含 `source.path/sha256/bytes` ＋ 完整 markdown，實測 sha 與外層 `docs/podcast/tracking-universe.md` 逐 byte 相同。HM25 動外層 canonical → staged check `tracking universe snapshot 已漂移` |
| 週五同時綁 biaotai scan、frozen calls、verdicts 宣告的真 parent population | **PASS** | fri fixture 實跑 18 筆 input，同時含 `biaotai_scan=ep52/biaotai-scan.json`、`source_frozen_calls=ep50/frozen-calls.json`、`parent_published_calls=ep50/published-calls.json`（**兩個檔各自被綁，不再只用字串替換**）。FRI2 母體指向不存在集數 → BLOCK；FRI3 `parent_population` 寫成 frozen-calls → `必須是 ep<N>/published-calls.json`；FRI4 biaotai 缺檔 → BLOCK |
| canonical baseline 記錄 forbidden path 存在／不存在＋bytes＋SHA；新增／刪除／覆寫都 BLOCK | **PASS** | brief 內 9 筆 baseline 各帶 `state/bytes/sha256`。HM6 用**同 byte 數**覆寫 `ep51/draft.md` → `forbidden path baseline SHA 漂移`（bytes 檢查抓不到、SHA 抓到，這是關鍵，名字型或大小型快照對同名覆寫是全瞎的）。既有 test 另外覆蓋 absent→present、present→absent |
| staged research 缺檔／空檔／缺 required headings 都 BLOCK | **PASS** | 缺檔＝current 實跑就是這個狀態；HM1 只有空白 → `staged output 不得為空`；既有 test 偷換一個 heading → `research required section 缺 heading=` |
| staged writing 缺 current staged research、非三段、或出現舊四段字串都 BLOCK | **PASS** | HM11 刪掉 research-pack → `staged_research_pack 缺檔`；HM12 研究包內容漂移 → 同時報 `bytes 漂移` ＋ `SHA 漂移 role=staged_research_pack`；HM8 只有兩段 → BLOCK；HM9 多一個第四段 → `必須恰有 3 個段落 heading，實際 4`；HM15 兩個第二段 → BLOCK；HM16 三段順序顛倒 → `三段 heading 順序錯誤`；HM13 舊四段字串藏在**內文**（不在 heading）→ `obsolete template 字串仍存在：拔韭甚歡` |
| scheduled prompt 的 post-close witness 用明確 status／exit-code 判準，不靠看到 `READY` 字串 | **PASS** | `cowork-workflow.md` task prompt 明寫「只有 exit 0 才繼續」「`RECORDING_DATA_READY_RELEASE_BLOCKED` 只代表 release 未完成」「**不得用字串包含 READY 自行判斷**」。程式端 `check-post-close-witness.mjs:148-164` 是列舉：status ∈ {READY, RECORDING_DATA_READY_RELEASE_BLOCKED}、`exit_code===0`、`recording_lane_exit_code ∈ {0,3}`、`started_at` 換 Asia/Taipei 必須等於 air_date。文件敘述與程式列舉逐項對得上。HM21 status 改 BLOCKED → BLOCK；HM23 `recording_lane_exit_code=1` → `只能是 0 或 3`；HM24 `started_at` 前一天 → `Asia/Taipei 日期漂移`。另外我回查 `post-close-trigger.sh:196-200`，確認 `3` 是既有的 `REVIEW_REQUIRED`（資料已產、等人審稿），不是把失敗當成功放行 |
| `run-cowork-handoff` 四種 mode 順序 fail closed，child 非零不得往下跑 | **PASS（端到端）** | 我把 5 支 gate 複製進非 symlink 的 fixture root 做端到端見證：C1 research prepare 依序印出 `TRACKING_UNIVERSE_SNAPSHOT_CURRENT → …_PASS → POST_CLOSE_WITNESS_PASS → COWORK_BRIEF_WRITTEN → COWORK_HANDOFF_PREPARE_PASS`；C2 把 witness 改紅 → 停在 `check-post-close-witness.mjs 失敗（exit 1）`，**brief 檔沒有被產生**（實檔斷言 `existsSync===false`，不是只看 exit code）；C7 未知參數 → exit 2。real repo 上 `--mode check` 跑完 brief 的 mtime ＋ SHA 都沒變，證明 check 真的唯讀 |
| 說清 `brief gate PASS` 與 `staged gate 尚未可跑／未交付` 的差別 | **PASS** | 見 §2.2 |

### 2.2 `brief gate PASS` ≠ `staged gate 通過`——這件事現在是機器分得開的

今天在 current bytes 上跑，兩個結果同時成立且互不矛盾：

```
node tools/check-cowork-brief.mjs  --episode ep51 --phase research --check   rc=0  ← brief 這一層綠
node tools/run-cowork-handoff.mjs  --episode ep51 --phase research --mode check
      COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md   rc=1  ← 交付這一層紅
```

白話：**「brief 綠」只證明 14 筆輸入現在還是當初那幾份（path／SHA／bytes 沒漂）**，它對「Cowork 有沒有交東西、交的東西對不對」一個字都沒說。上一輪那個洞（W4：staged 目錄根本不存在，research `--check` 照樣 PASS）已經關掉了——`ep51/cowork/staged/` 現在仍然不存在，而現在的 `--mode check` 會因此變紅。

而且順序是對的：`check-cowork-staged.mjs:144` **先**跑 `checkCoworkBrief`，沒過就直接 return、不去讀 staged。這一點很重要，不然被竄改的 `output_contract.staged_path` 會變成路徑權威。

另外三件用戶特別要求釘住的，我逐條確認**仍然成立**：

1. **brief 已生成 ≠ scheduled task 已建立。** `ep51/cowork/brief.research.json` 存在且 `--check` 綠，但依前提 4，scheduled task 只能在 Cowork Scheduled UI 或 `/schedule` 建，這個 repo 與這次 session 都沒碰過那個介面。`cowork-workflow.md` 自己也明寫「本機 repo 沒有 Cowork scheduled-task API……不把『排程已建立』寫成假完成」與「目前這條仍是 staged lane，尚未接進 `ep-deliverables.check-all` 或 scheduler」。我找不到假完成宣稱。
2. **≠ staged research／script 已交付。** `ls ep51/cowork/staged` → `No such file or directory`。兩份都沒有，且現在會被擋。
3. **EP51 這份 brief 是回溯 fixture。** MP3 21:53、逐字稿 22:26、shorts 23:11、brief 23:51——節目早就錄完做完才有這份 brief。它沒有、也不可能餵給 EP51。**第一次真正的 live lane 只能是後續 active episode**；而那會走週五路徑，也就是我在 fri fixture 上驗過的那條（biaotai scan、frozen calls、真 parent population 三筆現在都綁上了）。

---

## 3. 驗收 B：EP51 逐字稿／短影音素材／貼文 — 逐條結果

| 委託條件 | 結果 | 決定性證據 |
|---|---|---|
| 逐字稿明示 ASR 初稿、未全篇人工聽校 | **PASS** | `ep51-逐字稿.md` 第 4 行原文：「這是帶時間碼的 **ASR 初稿，尚未全篇人工聽校**；已核過的短影音字幕修正另由 `shorts.json` 綁定。」第 5 行另寫「口誤與數字一律保留原樣」。標註版另註明由 `render-shorts.mjs` 生成、不要手改 |
| clip 1 是 89 秒 | **PASS** | ffprobe 89.000249 s；cue 660 start 911.07 → cue 731 end 1000.07 ＝ 89.00；manifest `final_seconds: 89`；`shorts-copy.md:9`（89 秒） |
| clip 2 在 cue 848 自然結尾、70 秒 | **PASS** | `shorts.json` clip2 `to_cue: 848`／`closing_cue: 848`；cue 793 start 1075.07 → cue 848 end 1145.07 ＝ 70.00；ffprobe 70.000000；`end_quote` 是「重複做…」（＝「同一筆終端預算重複做計算」那句），懸空的 849/850 已經切掉 |
| 兩支 SRT 的投資語意與專有名詞修正由 caption overrides／correction receipt 可追溯 | **PASS（機械可追溯）· reason_ref 本身未被解析** | 我把兩份 SRT 逐 cue 對 `transcript-timing.json` 的原始 ASR 比對：**#1 相異 9 cue、#2 相異 6 cue，每一筆都恰好對到一筆已宣告的 `caption_overrides`，零筆未宣告**；且每筆 `source_text` 與 current cue 原文 exact 相符。SRT 全文 == 「原 ASR 套用 overrides 後」的預期字串（逐行相等）。三處危險誤植都修掉了，見下 |
| manifest 拒絕 unknown completion／publication claims | **PASS（8/8 全紅）** | 見 §3.2 |
| shorts copy 與 manifest／shorts.json 精確對齊、47.4% 口徑清楚、保留「同一筆終端預算只能算一次」 | **PASS** | 新增了 `tools/check-shorts-copy.mjs`（上一輪 R2 的空窗），實跑 rc=0。見 §3.3 |
| 公開貼文沒有雙重否定、明牌暗示、流程自述或多重免責 | **PASS（人工逐句 ＋ 機械掃描）** | 見 §3.4 |
| 不得宣稱已交付 9:16 MP4 | **PASS** | manifest `limitation`：「本資料夾只有音訊剪輯素材與校正後字幕；不代表 MP4、9:16、字幕燒錄、音畫合成或發布完成。」exporter 收工訊息同義。全 `ep51/` 掃過沒有任何 MP4／9:16／已發布宣稱（唯一命中是逐字稿裡的時間碼 `[09:16]` 與 market-pack 的 `data_status: published`，都不是交付宣稱）。`title-and-description.md` 內部備查欄寫「發布狀態：尚未發布」 |

### 3.1 三處危險誤植已修，且修的是「意思」不是「美觀」

| cue | 原始 ASR（會被截圖傳播的錯） | 現在 SRT | 為什麼這是投資語意層級 |
|---|---|---|---|
| 684-687 | 「缺貨,／只有利多,／才有辦法漲價,／交得出貨的公司,」 | 「缺貨只利多／有辦法漲價，／而且拿得到料、／交得出貨的公司。」 | 原字面讀成「只有利多才有辦法漲價」，因果反了。現在恢復成 `draft.md:44` 的原句「缺貨只利多有辦法漲價，而且拿得到料、交得出貨的公司」——意思是「缺貨只**利多於**那些漲得動價、拿得到料、交得出貨的公司」 |
| 723-727 | 「同個月份,／全市場的中位數,／幾乎是0,／方向比較好的,／日期只有47.4%,」 | 「相對同月份／全市場中位數的差值，／幾乎是零；／樣本日期中，／只有 47.4% 方向較好。」 | 原字面讀成「全市場報酬中位數幾乎是 0」，那是錯的市場敘述。近零的是**差值**。`research.md:79` 的口徑是「相對同月全體中位數約 -0.18%（1M）／-0.04%（3M），日期層差為正只有 47.4%」，現在字幕兩件事都在 |
| 822-824 | 「從帳上經過,／存貨,／跟應收都會放大,」 | 「從帳上經過，營收、／存貨，／跟應收都會放大。」 | ASR 掉了「營收」，三個財務科目只剩兩個。`draft.md:56` 原句是「營收、存貨跟應收都會放大」 |

`recording-corrections.md` 逐條記了 684-687／723-727／822-824／829-830／848 五組，與 `shorts.json` 的 15 筆 override 完全對得起來。**它明講「只記錄字幕顯示校正；正式音訊維持原樣」——這個誠實邊界寫對了**，音檔沒被動過（`audio-edit-receipt.json` 是 identity keep-map、`source.sha256 == output.sha256`）。

### 3.2 manifest 的 unknown-key 破口已補（上一輪 §3.3 的 H1／H2）

上一輪那個洞是 allowlist 型比對：只比對名單內的 key，**憑空多長出來的完成宣稱完全看不到**。我在隔離副本對 current bytes 注入 8 種、涵蓋每一層巢狀：

| 注入位置 | 結果 |
|---|---|
| 頂層 `publication_status="published"` | rc=1 `manifest keys 不符；未知=publication_status` |
| clip 層 `delivered_format="9:16 MP4 已燒錄字幕"` | rc=1 `短影音 #1 keys 不符；未知=delivered_format` |
| `clip.selection.published_url` | rc=1 `#1 selection 與 current selection 不一致` |
| `clip.selection.caption_overrides[0].note="已發布"` | rc=1 同上 |
| `inputs.mp4_master` | rc=1 `manifest inputs 與 current inputs 不一致` |
| `encoder.burned_in_subtitles` | rc=1 `manifest encoder 與 current inputs 不一致` |
| `inputs.formal_audio.published` | rc=1 `manifest inputs 與 current inputs 不一致` |
| `clip.formal_audio_window.mp4_rendered` | rc=1 `#1 formal_audio_window 與 current selection 不一致` |

8/8 全紅，**每一層都補到了**，不是只補頂層。baseline 前後各跑一次確認是 rc=0，所以這些紅可以歸因到我的注入。

順帶一提，另一道我不是故意觸發但確實有牙的：我第一次把 `manifest.json.bak` 留在 `shorts-assets/` 裡，直接被 `ep51/shorts-assets 含非 exporter 產物，拒絕覆寫：manifest.json.bak` 擋下——這也讓我第一輪 8 條紅全部是**錯的理由**，重跑才拿到可歸因的結果。

其他我另外驗過的：只改 SRT 一行文字（不留額外檔）→ `短影音 #1 SRT 與 current timing／caption overrides 不一致`。

### 3.3 `shorts-copy.md` 現在有 gate 讀它了，而且對齊是 exact 的

上一輪 R2 是「整條鏈上唯一沒有機器檢查的檔案」，現在有 `tools/check-shorts-copy.mjs`（8 支 test 全綠，current bytes rc=0）。我對它做的 mutation：

| 擾動 | 結果 |
|---|---|
| 秒數寫錯（89 → 9，正是上一輪 B1 那個硬錯） | rc=1 `#1 必須恰有一行 exact metadata：- 時間：\`15:11.070–16:40.070\`（89 秒）` |
| 封面標題與 `shorts.json` title 不一致（上一輪 R4） | rc=1 |
| 開場字卡漂移 | rc=1 |
| 拆掉 internal fence 讓「來源：…南電、宏捷科…」裸放（上一輪 R3） | rc=1 `internal source metadata 必須放在 internal fence 內（第 3 行）` |
| 多加一次免責 | rc=1 `整檔必須且只能有一次固定 disclaimer` |

上一輪 6 條 B 級修正逐條核對 current bytes：**B1**（89 秒）✅ `:9`；**B2**（校正後 SRT 的標籤要有對應校正）✅ 走了 (a) 路線，15 筆 override 實際落到 SRT；**B3**（clip2 收尾）✅ `to_cue/closing_cue: 848`、70 秒；**B4**（冷開場）✅ opening_card 改成「蓋房子到交屋｜AI 機櫃三層交付」，用字卡補回被腰斬的交屋比喻，`from_cue` 沒動（動了會撞 `subject_max_offset_seconds: 8`）；**B5**（47.4% 口徑）✅ `:24`「樣本日期裡，只有 47.4% 的日期在 20 個交易日後贏過同月份全市場中位數；差值的中位數本身也接近零」——樣本層、比較基準、近零的是差值，三件事都講清楚了；**B6**（漏掉最重要判準）✅ `:51`「同一筆終端預算只能算一次。把 GPU、HBM、封裝、PCB、伺服器與電網的營收全部相加，會重複計算同一筆錢」。

### 3.4 公開貼文逐句過

機械掃描 `不得不／不能不／無不／沒有不／絕對／保證／穩賺／必漲／一定會／建議買／快買／存股首選／——／明牌` → **零命中**。把 internal fence 內容剔除後掃個股名與四碼代號（南電｜宏捷科｜鴻海｜廣達｜緯穎｜台積｜`\d{4}`）→ 只命中「2025」，那是年份。免責只有一次、在檔尾、在 public 區。

人工讀過兩段貼文：沒有流程自述（「我把股價的推力拆成四個字」「我們拿 2025 年後的資料回測」是內容與證據來源，不是「這次改法是」那類製程敘事）；沒有命令句；clip2 的三層交付（Board／System／Rack）、財務判讀（毛利額／營業利益率／營運現金）、以及「同一筆終端預算只能算一次」都在，跟音檔實際講的收在同一個判準上。

---

## 4. Residual／誠實邊界（不擋這次，但下一手要知道）

**R1 · daily analysis 只驗首行 `as_of`，內文日期沒人驗。** 我把內文標題改成「台股盤後分析 2026-08-14（五）」而 `as_of` 維持 2026-09-02 → **PASS（未偵測）**；把內文整段清空只留一行 → 也 PASS。上一輪的 minimal fix #6 要求的就是首行 metadata，這部分**已照規格交付**；但委託條件寫的是「內容日期要與 air_date 一致」，字面上這個缺口還在。current bytes 沒問題（`data/cowork-daily/2026-09-02.md` 首行與內文都是 09-02），是 gate 證不了而已。

**R2 · `caption_overrides.reason_ref` 是自由字串，沒有任何 gate 去解析它。** `check-shorts.mjs:314` 只驗它是非空字串。實測：把兩支所有 override 的 `reason_ref` 改成 `不存在的檔.md §亂寫` 再重新匯出 → `check-shorts` rc=0、`export --check` rc=0，全綠。而且 `recording-corrections.md` **完全不在 `manifest.inputs` 裡**，所以刪掉它或把內容整份換成「# 沒有任何校正紀錄」，兩道 gate 都還是綠的（我實測過）。也就是說：override 的**內容**是雜湊綁死的（改一個字就紅），但它宣稱的**理由出處**是文件性的，機器不追。

**R3 · `check-shorts.mjs` 的「錯誤數字不得入片」對 EP51 仍是空跑。** 那道 gate 只認 `recording-corrections.md` 裡**表格列**（`| … | …`）且含 ⚠ 的行（`:253-270`）。現在這份 corrections 是條列式、沒有 ⚠、沒有表格，所以 `badNumberCues` 恆空。上一輪 R7 是「檔案不存在所以空跑」，現在變成「檔案存在但格式不符所以空跑」——**檔案出現了容易讓人以為這條關掉了，其實沒有**。窗內的數字我人工核過（47.4%、2025 年、20 個交易日與 `research.md:79`、`draft.md:48` 一致），但那是我核的，不是 gate 核的。

**R4 · `check-shorts-copy.mjs` 不看貼文正文，也不看 `- 類型：` 那一行。** 實測三條全綠：把「類型：判準反差」改成「白話教學」→ PASS；在貼文正文塞「南電 8046 不得不買。」→ PASS；把 47.4% 改成 74.4% → PASS。這支 gate 守的是**結構與 metadata 對齊**，不是**內容安全**。§3.4 那些性質今天是我用眼睛跟 grep 保證的。若要接電，最小做法是把 §3.4 那組 pattern 與「public 區不得出現個股名／四碼代號」寫進同一支，並且先確認新測試在注入樣本上是紅的。

**R5 · `run-cowork-handoff.mjs` 用 `--podcast-dir` 同時決定「資料根」與「程式根」。** `executeCoworkHandoffPlan` 從 `path.join(root, 'tools', step.tool)` 取 child（`:109`），而所有 sibling 工具都是用 `import.meta.dirname` 取自己人（例如 `build-cowork-brief.mjs` spawn checker 那段）。後果有兩個：把入口指到另一棵樹，跑的是**那棵樹的 gate 程式**；以及這支的順序 claim 沒辦法直接對 fixture 做端到端測試——所以 `run-cowork-handoff.test.mjs` 全部用 mock runner，**倉庫裡沒有任何從程序外觀察的排序 witness**。我這輪自己補做了（C1／C2），結論是行為正確；缺的是把它固化成測試。

**R6 · `sync-tracking-universe --write` 在 prepare 裡是 mirror 不是 pin。** wed prepare 的順序是 `--write` 然後 `--check`，所以外層 canonical 漂移時，prepare 會**靜默把 snapshot 更新成新版**再驗過（C3b 實測 `TRACKING_UNIVERSE_SNAPSHOT_WRITTEN`，snapshot 內容確實被改寫，然後整條 prepare rc=0）。這是設計意圖（把 folder 外的權威鏡射進來並留 provenance），不是缺陷；真正的牙在事後——brief 建好之後外層再漂，`--mode check` 會紅（HM25 實測）。但要知道：**同一次 prepare 裡的 `--write` → `--check` 是同義反覆，它證明的是 readback，不是「清單沒變」**。

**R7 · 整條 lane 對總 gate 仍然隱形。** `grep` 過 `ep-deliverables.check-all.mjs`、`gate-inventory.test.mjs`、`package.json` 的 `scripts` —— `run-cowork-handoff` / `check-cowork-staged` / `check-shorts-copy` 一個都不在。唯一的呼叫點是 `cowork-workflow.md` 裡的散文指令。好消息是 `npm test` 的 glob（`node --test podcast/tools/*.test.mjs`）**有**涵蓋這幾支的測試，所以程式回歸抓得到；壞消息是「這一集有沒有真的跑過這些 gate」沒有任何東西在管。`cowork-workflow.md` 對此有明文宣告（「尚未接進 `ep-deliverables.check-all` 或 scheduler」），所以是**誠實的未完成**，不是假完成——但鐵律 15 的那句話還是成立：工具存在不等於工具會跑。

**R8 · staged 內容深度沒有 gate。** research pack 只驗「required section 的字串有出現在某一行 heading」。實測：只放 7 個 heading、正文完全空白 → PASS；把 7 個 heading 全部塞進 ``` code fence 裡、正文亂寫 → 也 PASS（heading 偵測是逐行 regex，不解析 markdown 區塊）。writing 那邊的段落計數只認「第一～五段／第 1～5 段」，我用「第六段」與「## 番外｜今天買什麼」各加一節，兩次都 PASS。這是列舉型判準的典型破口（memory：gate 別列舉，要 normalize）。current 交付物不存在，所以今天沒有實害。

**R9 · hash-bound ≠ 內容為真。** 14 筆 input 裡 13 筆是本機 producer 產物，`daily_analysis` 是 Cowork 自己寫的——收據給的是 provenance，不是正確性。這份 daily 的市場數字我沒有獨立查證（不在委託範圍，也沒有第二來源可比）。

**R10 · 版控。** `cowork-workflow.md`、`data/cowork/`、`ep51/` 幾乎整棵樹在 `jcv-self-media` 裡都還是 `??` untracked。對 Cowork 讀 local folder 沒影響，但任何以 `git show <branch>:<path>` 或乾淨 checkout 為基礎的複驗都看不到它們。

**R11 · 我沒做的事。** 我沒有聽音檔（字幕忠實度來自 SRT vs `transcript-timing.json` 逐 cue 機械比對 ＋ 與 `draft.md` 原稿語意對照；若原稿本身寫錯我抓不到）。我沒有查 Apple Podcasts／Instagram 的實際上架狀態——本檔任何地方都**不是**在斷言「沒發布」，只是說 folder 內沒有任何檔案宣稱已交付 MP4 或已發布。我也沒有渲染或檢視 9:16 成片，因為根本沒有；**本輪只簽到「MP3 ＋ SRT 音訊剪輯素材」這一層**。

**R12 · 同一個 fail-open 語意類在 `tools/` 底下還有 22 支沒修（2026-09-03 新增）。** 我 §1 寫「受影響的 12 支」是**列窄了**——那 12 支只是 cowork lane 會用到的。current bytes 實測：

```
tools/*.mjs（非 test）                       99 支
main-guard 用 realpath 對 realpath（安全）    13 支
main-guard 仍用 path.resolve／字串直比（fail-open） 22 支
```

端到端 witness，真路徑 vs `/tmp/docslink` symlink，同一份 bytes：

```
tools/check-script-focus.mjs           real: rc=2  69 bytes（用法：…）    symlink: rc=0  0 bytes
tools/check-friday-events.mjs          real: rc=1  76 bytes（BLOCK 用法：…） symlink: rc=0  0 bytes
tools/check-node-runtime-callsites.mjs real: rc=0 117 bytes（PASS …）      symlink: rc=0  0 bytes
```

第三行特別值得看：`check-node-runtime-callsites.mjs` 本身就是一支「守 callsite 類別」的 gate，而它自己可以被一條 symlink 靜默關掉。

22 支完整清單：`check-biaotai-public-issuance` `check-editorial-intake` `check-node-runtime-callsites` `check-recording-refresh-scheduler` `check-friday-events` `check-post-close-scheduler` `check-recording-ready` `check-research-mainline-strategy` `collect-editorial-intake` `check-strategy-evaluation` `collect-reveal-scan` `prepare-industry-map-week` `preflight-new-call` `refresh-recording-market-pack` `report-strategy-evaluation` `run-slot` `settle-strategy-evaluation` `check-script-focus` `settle-research-mainline` `strategy-evaluation-loop` `check-strategy-issuance-registration` `check-weekly-market-events`。

**為什麼這不擋 EP51**：這 22 支都不在 EP51 的 A／B 驗收條件裡，B0 這個 blocker 從一開始就是對 cowork lane 開的，交付方做到了我列的每一支。**但按鐵律 11，「關掉一個 semantic class」要留一支 `check:*` gate，而現在沒有**——今天沒有任何東西擋得住下一支新工具再寫一次 `path.resolve(process.argv[1])`。最小做法：在 `check-node-runtime-callsites.mjs` 旁邊（或就加進去）補一條 AST／regex 掃描，要求所有 `tools/*.mjs` 的 main-guard 兩側都是 `realpathSync`，並且**先確認它在現在這 22 支上是紅的**再收。這件事我這輪沒做，因為委託明寫「除更新該 review 檔外，不得修改 repo」。

---

## 5. 解除 BLOCKED 的最小條件

**（2026-09-03 更新：兩項都已滿足，實跑證據見上方 RC-1／RC-2／RC-3。下面保留原文。）**

只有一項：

1. 把 §1 列的 12 支 `isMain` 換成 realpath 對 realpath（抄 `tools/check-production-receipt.mjs:199`）。
2. 補一支從 **symlinked 路徑** spawn gate 的測試，斷言 **exit code 非 0 且輸出非空**（只斷 exit code 會被靜默成功騙過）。先確認它在 current bytes 下是紅的。

可重現命令：

```bash
P=/Users/chenkuichen/app/test/docs/self-media/podcast
ln -sfn "$P" /tmp/podlink

# 修之前：這三行全部 rc=0 且零輸出（＝fail-open）
node /tmp/podlink/tools/run-cowork-handoff.mjs  --episode ep51 --phase research --mode check --podcast-dir /tmp/podlink; echo "rc=$?"
node /tmp/podlink/tools/check-cowork-staged.mjs --episode ep51 --phase research --check      --podcast-dir /tmp/podlink; echo "rc=$?"
node /tmp/podlink/tools/build-cowork-brief.mjs  --episode ep51 --phase research \
     --daily-analysis data/cowork-daily/2026-09-02.md --write --podcast-dir /tmp/podlink;     echo "rc=$?"

# 修之後：必須跟真路徑一樣紅
node "$P/tools/run-cowork-handoff.mjs" --episode ep51 --phase research --mode check --podcast-dir "$P"; echo "rc=$?"
#   期望：COWORK_STAGED_BLOCKED staged output 缺檔：ep51/cowork/staged/research-pack.md   rc=1
```

**（2026-09-03 更正：上面這段 `/tmp/podlink` 的 podcast-dir 深度與真路徑不同，會先撞到 tracking-universe canonical source 而不是 staged 缺檔——理由見 RC-2(b)。要 apples-to-apples 請改用 RC-2(a) 的 `/tmp/docslink -> …/app/test/docs`。）**

R1-R11 不是解除條件，但 R2、R3、R4 我建議跟這次一起收——三個都是「有一份文件看起來在守，實際上沒有機器讀它」的同一類，而這正是這條 lane 上一輪已經吃過一次的虧。

---

## 給下一手的一句話

這一輪把「宣告」變成「閘門」這件事做對了——forbidden baseline 綁 SHA、staged 缺檔會紅、manifest 八層 unknown key 全擋、字幕每一處改動都對得到一筆宣告的 override。**唯一的問題是這些閘門有一個共同的靜默開關**：換一條帶 symlink 的路徑呼叫，它們會一起變成「什麼都沒做，然後回報成功」。先把那一行修掉，這條 lane 就可以簽。

**（2026-09-03 補：那一行已經修掉了，12 支全部換成 realpath 對 realpath，symlink witness 從「零輸出 exit 0」變成「有輸出 exit 1」，新測試我用 mutation 驗過會紅。這條 lane 的 B0 可以簽。但同一個開關在 `tools/` 底下還有 22 支開著（R12），而且沒有任何 gate 在管它——那是下一手要收的，不是這一集的事。另外提醒：blocker 解除只代表閘門真的會跑，`ep51/cowork/staged/` 仍然不存在、scheduled task 仍然沒建，那兩件事現在是紅的，而且該紅。）**
