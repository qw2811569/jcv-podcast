# JP-101 舊八集逐字稿補寫操作卡

給 MacBook Home Assistant。只有本票同一 PR head 的 `fast` 通過、獨立審查 0 blocker／0 major、本人授權仍有效，且正式 **v9 `DEPLOYED_VERIFIED`** 才可進正式步驟。JP-101 不安裝服務、不更動 timer 或正式設定、不用 sudo。沿用 v9 已安裝的 append-only client，透過隔離包的傳輸護欄限制每集最多送出一次 PATCH；回執與輸入也放隔離目錄。JP-102 模型切換不在本卡。

## 1. MacBook 準備輸入

原件留在 `/Volumes/JCV-Projects/tools/prod-requests/out/transcripts-backfill/`。每集出齊、寫檔結束才轉換。MacBook 這批用 `epNN.txt`、`epNN.segments.json`（分段陣列）及 `epNN.meta.json`（集號、官方標題、段數、音檔及轉稿資訊）；三檔須同一集。原生 mlx 格式則用 `epNN.txt` 加 `epNN.json`（含 `segments[]`），可有 `epNN.provenance.json`。不混用兩套檔名。分段都要有秒數 `start`、`end` 及 `text`。UTF-8 TXT 去掉空白後必須與分段全文相同；若 TXT 每段有 `[MM:SS]`，時間碼也要逐段吻合。原生 mlx 沒 `episode` 時，檔名只宣告集號，不能證明音檔屬於該集。舊 `transcribe-mlx.py` 的 JSON 只有段數、沒有時間軸，不能用。

- MacBook 的 `audio_url`／`audio_sha256` 會寫進 `source_audio_url`／`source_audio_sha256`。若走原生格式，建議附 `epNN.provenance.json`，或在 mlx JSON 同層帶 `engine`（`mlx-whisper`）、`model`（實際模型 ID）、`initial_prompt`（原樣）、`source_audio_url`、`source_audio_sha256`。旁檔必填 `episode` 且須吻合。音檔 URL 只接受公開 HTTPS，查詢字串只放行 Firstory CDN 的 `?v=13位數字` 版本碼；不收帳密或 fragment。音檔 SHA 是實際送進 mlx 的音檔 bytes 的 64 位小寫十六進位。拿不到就填 `unknown` 或不提供；別猜 prompt 或用逐字稿的 SHA 代替音檔 SHA。轉換器不抓音檔。
- 實寫前由 Home Assistant 核對 Firstory 同一 RSS item 的集號、音檔來源與轉稿紀錄，有本機原音檔就重算 SHA。若某欄是 `unknown`，保留該字樣並記錄用什麼證據核對集號和音檔，例如比對轉稿工作紀錄、片頭與片尾。無法確認對應時停該集。若產出檔名不同，只能用**確認過集號**的副本在另一目錄標準化檔名，不改原件、不能僅靠文字相似猜集號。
- 轉換拒絕空文、文字不符、集號衝突、非法或重疊時間與簡體比例偏高。繁體檢查均勻抽最多 4,000 個漢字，簡體指標字超過 2% 拒收；這是篩檢，無法取代聽校。至少 30 個漢字、10 段。原始秒數要求 `0 <= start < end <= 6000`，下一段 `start >= 上一段 end`。只略過按時間順序出現的純空白零長佔位段，原段號寫進來源收據；有文字的零長段不接受。顯示碼 `[MM:SS]` 取開始秒數的整秒；同秒內可以顯示同碼，`timeline.json` 保留輸入精度。

在 mac-mini 或 MacBook 共用目錄操作。以下用 EP34 當例子；每集一條，換成具名集號。工具請用同一審查通過的 PR head。

```bash
TOOLS=/Volumes/JCV-Projects/tools
P="$TOOLS/prod-requests/jcv-podcast-transcript-backfill"
RAW="$TOOLS/prod-requests/out/transcripts-backfill"
EP=ep34
umask 077
python3 -I -B "$P/import-external-transcript.py" --episode "$EP" --input-dir "$RAW" --staged-root "$P/staged"
(cd "$P/staged/$EP" && shasum -a 256 -c SHA256SUMS && shasum -a 256 SHA256SUMS)
shasum -a 256 "$RAW/$EP.segments.json" "$RAW/$EP.txt"  # 原生格式才改用 $EP.json
```

預期幾秒內印 `STAGED ep34`、段數與簡體抽樣比例、四筆 `OK`、清單 SHA 和兩筆原件 SHA。轉稿紀錄查到這兩份原件確屬該集，記下 SHA 及查核依據，再交正式端綁定；不能只以檔名認集。清單 SHA 以傳輸端紀錄為準，正式機不能以剛傳上去的清單重算後自證。任一步非零就停，不傳。既有 staged 目錄不覆寫；候選被拒或須修正時，保留原件與舊收據，另在本機候選根產生，重新審查後才可交接，不能借此重置寫入額度。

遇到簡體指標超標時，退給 Home Assistant 另交繁體稿副本和同版分段 JSON，保留來源 SHA、模型、prompt 與處理紀錄。不得覆寫原件或調低門檻來放行。新稿補齊後先重跑本節，不直接進正式步驟。已有 `staged/epNN/` 時先核其中四筆 SHA 及 `provenance.json` 內的原件 SHA；全部相符就沿用，不重跑轉換。

### 現有 writer 的輸入

| 輸入 | 說明 |
| --- | --- |
| `transcript.notion.md` | UTF-8／LF，`# 逐字稿（未校對 · 來源音檔身分未確認 · 含 0 支短影音標記 · ASR 初稿未聽校）`，空一行，接逐行 `[MM:SS] 原文`。不宣稱音檔是錄音母帶，也不加短影音標記。 |
| `source-narration.txt` | 只有逐行 `[MM:SS] 原文`，不帶講者前綴 `奎叔：` 或刪除線。writer 逐行比對，另均勻抽 10 行。 |
| `timeline.json`、`provenance.json`、`SHA256SUMS` | 保留原始時間精度、mlx 模型與 prompt、來源音檔 URL／SHA、原件 SHA 與轉換結果 SHA。這些是交接證據；低階 writer 不讀音檔、SRT 或 provenance。 |
| UUID、`EP.NN｜`、前綴快照 SHA | 先從節目資料庫用精確標題前綴查唯一節目頁，再核 UUID；dry-run 將頁首及全部既有 blocks 固定在快照，`--apply` 只能用同份快照及 SHA。 |

JP-58 路線 A 原本在 sidecar 下載、轉稿、投影再追加。JP-99 的 v9 TARGET sidecar 封包已證明依賴在 manifest。JP-101 直接用同一版低階 `sync-transcript-to-notion.mjs --append-only`，由轉換器產生兩個相容文字檔，不用搬 runtime tarball、不改 writer。錄後 worker 還需 registry／RSS、音檔及模型指紋，並限制 `first_auto_episode >= 70`、`backfill` 只接受 EP66／69；EP34、35、37 缺正式 registry 條目。這些都不改。另一條 `run-postrecord-drive.py` 要 SRT／校對 TXT、成對 metadata、音檔 SHA／長度及正式來源，出口是 Drive，不是本卡。

## 2. 唯讀核對與傳輸

11/27 本人提供的 `/Volumes/JCV-Projects/tools/briefs/podcast-notion-export-20261127/podcast-notion/`，八集均未見逐字稿標題。匯出只定初始狀態，現場還要重新核對頁面底部和既有區塊。以下 UUID 從匯出 front matter 取得；若查到零頁、多頁、其他資料庫或不同 UUID，停，不以標題近似另挑一頁。

| 集數 | UUID | 匯出檔 |
| --- | --- | --- |
| EP34 | `39241c31-5276-80ff-958e-f1732da23fbb` | `EP34-39241c31a23fbb.md` |
| EP35 | `39741c31-5276-81d5-88a8-df589ba869ac` | `EP35-39741c31a869ac.md` |
| EP37 | `39e41c31-5276-81fd-9f5d-d54b0b0f4530` | `EP37-39e41c310f4530.md` |
| EP40 | `3a741c31-5276-81fd-9265-d20456b3ad6b` | `EP40-3a741c31b3ad6b.md` |
| EP46 | `3bc41c31-5276-811d-a2fb-c1c36edbc8b7` | `EP46-3bc41c31dbc8b7.md` |
| EP47 | `3c141c31-5276-8178-9ba7-d1f2fddcff15` | `EP47-3c141c31dcff15.md` |
| EP48 | `3c341c31-5276-81a7-99a8-f90f004c51e3` | `EP48-3c341c314c51e3.md` |
| EP53 | `3d641c31-5276-81cb-bf9d-cc3d1daef7ed` | `EP53-3d641c31aef7ed.md` |

先用已登入的 Notion 介面唯讀開各頁、捲到底，確認 UUID、`EP.NN｜` 前綴，以及頁尾有無全文，含自訂標題、折疊項或無標題的逐字稿。記 `READ_ONLY writes 0`、集號、UUID、查核時間與結果。已經有逐字稿（校對版、未校對版、人工稿均算）記 `SKIP_EXISTING`，不傳該集、不進實寫。只有錯誤行、無法分類的內容或編輯中，先停給頁面 owner 判定。

**時段（台北）**：11/27（五）21:44–21:56 是 v9 部署，22:14–22:26 是 4.2，兩段不操作。建議 22:44 後準備，`apply` 可啟動在 22:45–23:39；週六 00:05–01:35 避開 mainline-deadline，備用 11/28（六）07:00–07:39，須在 07:44 的 4.3 之前收尾。每集重看 NEXT、活動工作與鎖；release 每 5 分鐘喚醒，等它跑完、再確認距下一支 timer **至少 3 分鐘**才開始 apply。其他正式工作排入、postrecord 已啟用、4.2 未收尾或同頁有人編輯時都停，不停 timer 騰時間。錯過窗口另約，不改機器時間或繞過 gate。

僅 Home Assistant 用已核實的共用環境與正式傳輸通道。先從 **PR 同一 head** 核對本機 `RUNBOOK.md`、`run-one.sh`、`notion-guard.mjs` 的 SHA。這三檔及接下來會做的 `staged/epNN/` 只傳到正式帳號的新目錄 `$HOME/.local/share/jcv-podcast-transcript-backfill/`。首次建立用下一段；已有本票目錄時不能整份覆蓋，先確認原卡及腳本 SHA，只能加一個尚不存在的集目錄。以現行正式環境資料填入 gcloud 的目的端，別從歷史文件猜主機。

```bash
# 正式機，由 Home Assistant 跑一次，先確認是核准的正式帳號。
set -euo pipefail
umask 077
P="$HOME/.local/share/jcv-podcast-transcript-backfill"
test ! -e "$P" && test ! -L "$P"
mkdir -m 700 -- "$P"
mkdir -m 700 -- "$P/staged"
```

```bash
# MacBook；FORMAL_SSH、FORMAL_PROJECT、FORMAL_ZONE、FORMAL_ACCOUNT 用核實值。
set -euo pipefail
: "${FORMAL_SSH:?}" "${FORMAL_PROJECT:?}" "${FORMAL_ZONE:?}" "${FORMAL_ACCOUNT:?}"
P=/Volumes/JCV-Projects/tools/prod-requests/jcv-podcast-transcript-backfill
REMOTE=/home/chenkuichen/.local/share/jcv-podcast-transcript-backfill
opts=(--project="$FORMAL_PROJECT" --zone="$FORMAL_ZONE" --account="$FORMAL_ACCOUNT")
# 只在新目錄傳這三檔；分集補傳時不重傳。
gcloud compute scp "${opts[@]}" "$P/RUNBOOK.md" "$P/run-one.sh" "$P/notion-guard.mjs" "$FORMAL_SSH:$REMOTE/"
# 先在正式端確認 $REMOTE/staged/ep34 不存在也不是 symlink；
# 其他集依序各跑一行，勿用 glob 或整批覆蓋。
gcloud compute scp "${opts[@]}" --recurse "$P/staged/ep34" "$FORMAL_SSH:$REMOTE/staged/"
```

預期成功返回。正式端執行 `sha256sum "$P/RUNBOOK.md" "$P/run-one.sh" "$P/notion-guard.mjs"` 對傳輸端記錄；稍後 helper 會先核每集清單 SHA 及四個具名檔案。傳輸超過 2 分鐘、沒有終態或比對不符，停、保留未完成的副本，不執行缺件包。正式機不接收原音檔、原始 mlx 產出或任何憑證。

## 3. 一集一條，check 後才 apply

以下 Bash 在正式機執行。例子是 EP34；之後按 EP35、37、40、46、47、48、53，上一集核完 `JP101_NOTION_READBACK_VERIFIED` 或記錄 `SKIP_EXISTING` 才換集。錯誤不跳往下一集。各命令區塊分開執行、讀完結果再繼續。

```bash
set -euo pipefail
export TZ=Asia/Taipei
P="$HOME/.local/share/jcv-podcast-transcript-backfill"
EP=ep34
MANIFEST_SHA=把傳輸端該集的64位SHA填在此處
systemctl --user list-timers --all --no-pager 'jcv-podcast*'
systemctl --user list-jobs --no-pager
bash "$P/run-one.sh" tail "$EP"
```

預期 `V9_DEPLOYED_VERIFIED`、`READ_ONLY writes 0`、正確 UUID、`notion_writes=0`。`none` 才可繼續。 `existing`／`unproofread` 已有稿、跳過，不重新追加。 `unknown`、錯誤行未由 owner 確認、頁尾不符匯出或 40 秒查詢逾時都停。這個查詢核對資料庫唯一頁和頂層標題（查詢 POST 不改資料）；人工檢查仍必要。

```bash
bash "$P/run-one.sh" check "$EP" "$MANIFEST_SHA"
```

預期 `JP101_STAGED_SHA_OK`、`READ_ONLY writes 0`，再讀一次頁尾和跑 writer dry-run，各上限 40 秒。只接受正確 UUID、`live_state=append`、`archive_blocks=0`、`append_blocks` 為 1–100、`preserved_blocks` 等於實際頁上原有區塊數、`canonical_sha256` 等於當集 SHA 清單上 `transcript.notion.md` 的值。記 `JP101_CHECK_SUMMARY_SHA` 與 `JP101_PREFIX_TREES_SHA`。若 `JP101_SKIP_EXISTING`、`live_state=existing`／`synced` 則跳過；若有漂移、不明頁尾、SHA 或寫手收據不符，停。check 在隔離目錄寫本機收據，不發通知、不改 Notion。

**以這次 dry-run 的快照再讀一次全文**：在正式端看 `receipts/epNN/check/notion-append-before-prefix-trees.json` 的全文及巢狀 `children`。檢查折疊、無標題或自訂標題的區塊是否已有逐字稿。看見既有稿就跳過，不做 review；不確定就停。確認來源集號、原件 SHA 及這份快照都對得上，才填以下收據。 `SOURCE_EVIDENCE` 只填可追查的轉稿／核對紀錄編號，不填憑證或逐字稿內容。

```bash
CHECK_SHA=把JP101_CHECK_SUMMARY_SHA填在此處
TREES_SHA=把JP101_PREFIX_TREES_SHA填在此處
RAW_JSON_SHA=把傳輸端原始JSON的SHA填在此處
RAW_TXT_SHA=把傳輸端原始TXT的SHA填在此處
SOURCE_EVIDENCE=填來源與集號核對紀錄編號
bash "$P/run-one.sh" review "$EP" "$MANIFEST_SHA" "$CHECK_SHA" "$TREES_SHA" "$RAW_JSON_SHA" "$RAW_TXT_SHA" "$SOURCE_EVIDENCE"
```

預期 `JP101_REVIEW_BOUND`。此步把人工已檢查的全文、同集來源與兩份原件 SHA 綁到同份 staged 清單及前綴快照。缺 `OPERATOR_REVIEW.json` 或任一 SHA 不符，不能 apply。

```bash
# 確認當下無其他寫入者。NEXT 距現在至少 3 分鐘，無正式工作入列。
systemctl --user list-timers --all --no-pager 'jcv-podcast*'
systemctl --user list-jobs --no-pager
bash "$P/run-one.sh" apply "$EP" "$MANIFEST_SHA" "$CHECK_SHA"
```

helper 重新核 host、v9 與 writer、staged SHA、人工收據、dry-run 收據及空頁尾。查得所有 podcast timer 的 NEXT 距當下至少 3 分鐘，才會印出 `JP101_TIMER_GAP_OK`。接著記一次性 `APPLY_ATTEMPT`，交給 v9 writer 以快照 SHA 再查頁面、只追加，不刪除、不覆蓋。傳輸護欄只准對綁定頁面送一次 PATCH；HTTP 421、429 或其他錯誤都不重送。writer 上限 60 秒；`JP101_APPLY_RETURNED` 只是程式回來了，還要獨立讀回。若正好看到稿件已出現，`JP101_SKIP_EXISTING` 停在實寫之前。若 **已建立 `APPLY_ATTEMPT` 後**任何異常（含逾時、斷線、讀回失敗），不得再 apply、不得重新做快照或移除標記。

```bash
bash "$P/run-one.sh" verify "$EP" "$MANIFEST_SHA"
```

預期 40 秒內讀到 `live_state=synced`、正確 UUID、同一 canonical 及 prefix SHA、`archive_blocks=0`、`append_blocks=0`（這條讀回沒寫），最後 `JP101_NOTION_READBACK_VERIFIED`。核成功時 `receipts/epNN/apply/notion-append-only-summary.json` 的 `prefix_sha256_match=true`、`readback_bytes_match=true`、`created_block_ids` 和狀態；另一個 `verify.*/notion-append-only-check-summary.json` 為新讀回。逾時或 apply 斷線無收據，只能用 verify 或已登入介面查現況，留存「已讀回但回應遺失」或「未確認」，不把退出碼當成功。

## 4. 可回退範圍

- apply 前任何一步都可停止。原頁不變，只留下隔離的 staged、快照及收據。不要碰正式 checkout、排程、模型或正式 job state。隔離包不必刪；確認沒有工作後可原包封存。
- **writer 送出第一個 Notion PATCH 後，沒有程式回退。** 逾時或失聯時，請求可能已送達。先保留 `APPLY_ATTEMPT`、快照、apply 成功或失敗收據，重讀同 UUID。不要重送、不要用取代模式或其他 revision rollback 指令。
- 若寫錯，交頁面 owner 在 Notion 手動處理。從成功收據 `created_block_ids`，或把完整前綴快照與 live blocks 比對，圈出這次新增的標題與段落。確認與他人編輯無交疊、且確定屬於本次追加才移除；無法確認時只請 owner 標註「誤附，勿用」，不要刪原口播稿或他人的稿。手動處理後重新唯讀核既有前綴、頁尾及 ID，回報異動與時間。
- 回報每集：`SKIP_EXISTING`／`JP101_NOTION_READBACK_VERIFIED`／`STOPPED`，UUID、清單與 canonical SHA、讀回前綴 SHA、起訖時間、收據路徑。稿文與 provider log 留在正式帳號，不轉貼。
