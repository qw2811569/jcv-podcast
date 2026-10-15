SUBJECT_SHA256=281222a6c984607c3ceffd5d24a9b436f96632c7194da5c0771594a8f22b49ef
（用 `sha256sum` 實算，開頭和結尾各算一次，都和指定值相同；shared-context check PASS rev5；host 是 jcv-code-dev；全程只讀，沒改任何檔）

VERDICT=ACCEPT（這是設計簽收，不代表已實作或可以部署）
BLOCKERS=0

## 新增條目逐條核對 source

- **Pi P1-PI-R3-01（root receipt 要重產）**：已解。authority 判斷 covered（收據有涵蓋這份檔）的條件，是 `row.path === "ep<N>/<檔名>"` 而且 SHA 相同（authority 74–79）。所以 receipt 裡寫 job 路徑，就一定不會被認成 covered。§12.1 改成重產一份 root 路徑的新收據，對症。
  - 另外，現行 `selectTranscript` 碰到 unknown（沒有收據涵蓋的檔）也照樣接受（256–266）。所以「不能選 unknown」只能靠 parent 自己擋。
- **Pi P1-PI-R3-02（下載和 ASR 也放 job root）**：已解，而且這條是必要的。engine 預設把 `<base>.txt`、`.srt`、`.逐字稿.txt` 寫在音檔旁邊（vendor 29、55–59）。這些檔如果落在集資料夾第一層，會被候選規則當成逐字稿撿走（tiers 13–22）。engine 其實已經支援 `--out-dir`；規格寫「不假定 engine 支援」只是比較保守，不算錯。
- **voice 續接**：已解。voice 只寫 `data/voice-lexicon-candidates/ep<N>.json`，而且要求集資料夾第一層已經有 md 才會跑（voice 187–188、200；post-transcript-voice 7–33）。所以放在 COMMITTED 之後執行剛好符合；失敗也只留 GAP，不會碰到 authority。
- **sidecar／SELECTING journal**：已解。另外，authority 讀回時只驗選定的 bytes，不重驗 provenance 收據，也不重驗候選清單（157–177）。所以事後新增檔案不會讓舊 authority 失效，v1 和歷史 authority 不受影響。
- **delivery timeout**：已確認。delivery 的 `MODEL_TIMEOUT_MS` 預設 8 分鐘（delivery 59–61），20 分鐘是 author 的設定（author 203）。
- **evidence_kind 和頁首改中性標示**：已解。

## Codex／Pi 最強反證

- Codex R3 已撤回「root 產物改用 digest 命名」，我這輪沒有新的反駁。
- Pi 的兩條 REVISE，前面已逐條對過 source，都已解。

## 殘餘 P2（不擋簽收）

1. **builder 讀入位置沒寫明**：這是新規則（音檔改放 job root）帶出來的。現行 builder 的 `--audio` 只接受集資料夾裡的檔（41–45）；`published-audio-source` 也只從固定路徑讀，讀不到時不報錯，直接略過（314）。所以如果它只存在 job 裡，builder 會照樣產稿，但開頭廣告不會被標出來，收據也不會綁上這份來源。建議補一句：「候選 builder 從同一個 job 讀 audio 和 published-audio-source；錄後 job 缺 published-audio-source 就 REPAIR_REQUIRED，不靜默略過。」
2. **SELECTING journal 要先存參數**：中斷後補完的路徑只接受一模一樣的 path、SHA、reason、selected_by（241–247）。所以呼叫 CLI 之前，journal 要先把這些存下來，不然續接時只能重叫模型。
3. **§9 負例要加兩條**：「receipt 路徑對錯，parent 拒選 unknown」，以及「選定之後，receipt 被覆寫要被抓到」。因為 authority 本身不會偵測這兩種狀況。

這三條如果要改進 spec 文字，SHA 會變，三方要對新 bytes 重新簽；不改的話，直接帶進 R03 工單。

## MCP 操作

- 用的是 Claude Code 掛的 codebase-memory-mcp 工具，不是 cli。
- `index_status`：podcast-runtime-review，generation 2026-10-07T14:05:35Z，狀態 ready，188 檔沒索引。
- `check_index_coverage`：第一次查時路徑多帶了 `tools/` 前綴，結果全部是 missing（索引根目錄就是 tools）；去掉前綴後重查：
  - builder、authority、tiers、voice、transcribe、selection 都是 metadata_match。
  - author、delivery 是 metadata_changed，所以改讀當版 source。
  - build-research-brief 是 missing，這輪沒有讀它。
- `search_graph` 有跑；`trace_path`：`transcriptReceiptFor` 有 4 個 caller；`runPostTranscriptVoice` 的 caller 只有 builder。
- 有 188 檔沒索引，所以不能拿來證明全 repo 沒有其他功能。
- 這份只代表 Claude 簽，不代 Codex 或 Pi 簽。
