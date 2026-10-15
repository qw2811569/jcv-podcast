SUBJECT_SHA256=cc12deab34c9f3ac8a08698558f1dfba519fc889e13bb20faa6c93033eb484f4
（用 `sha256sum` 實算，和指定值相符；shared-context check PASS rev5；host 是 jcv-code-dev；全程只讀）

VERDICT=ACCEPT（只是設計簽收，不代表已實作或可部署）

BLOCKERS=0

## 我第二輪提的問題，現在都解了

- **P0-A 逐字稿被覆寫**：§12.1 已解。
  - 新產物先放在 `data/transcript-jobs/<ep>/<build-id>/candidate/`；只要已經有 authority（已選定的正式版），就不再寫集資料夾第一層；新版本只回 `REVISION_REQUIRES_REBIND`。
  - 舊的 v1 收據欄位不動，新證據另外放 sidecar 檔。
  - 規格禁止模型審閱傳 `--review-evidence`，這是對的。因為 source（transcript-authority 272–276）裡，只要傳了這個參數，狀態就會直接升成 human_reviewed（等於宣稱人工聽校過）。
  - 補充：brief 端在還沒有 authority 時本來就會擋下（brief 717–721）。所以「未 commit 保護」主要是防 selection CLI 選到寫一半的檔案。
- **P0-B T−1 凍死錄音日**：§12.2 已解。T−1 不寫 root 的 freeze、methods、official brief 和 Friday pair，只寫 preparation receipt，所以錄音日的正式凍結不受影響。
- **P1-C 空等時窗**：已解。來源 ready 後下一個 tick 就開跑。「最多 6 次」我對過 source：兩個時窗，每窗 research＋writing＋`SAME_WINDOW_REVISION_LIMIT=1`，加起來剛好 6，沒有擴額度。
- **P1-D 研究／公開兩線、P1-E 首波和 R08 分開、P1-F 持倉回覆、P1-H 參數和架構分開**：分別在 §3、§5.2、§8、§12.4、§12.5 落實。
- **P1-G 計費三態**：計費狀態不明就零 spawn，接受。另外建議 receipt 加 `evidence_kind=machine|owner_attested`，不然報表會把「本人讀回」寫成「機器證明」。這條不擋簽收。

## 對方最強反證

- **Codex P0-02（root 產物改用 digest 命名）**：我仍反對，而且有 source 根據。transcript-tiers 8–41 只認固定檔名 `ep<N>-逐字稿.md`，另外任何檔名含集號的 `.txt` 都會自動被當成候選。結果是：digest 命名的 md 不會成為候選，digest 命名的 txt 反而會被誤收。主責採的「首次升格沿用既有檔名」改動範圍最小，比較安全。
- **Codex P0-03 revision transaction、P1-05 `TimeoutStartSec=infinity`、P1-06 回覆 adapter**：都已採用。Friday pair revision 放在完整 R04，首波不宣稱有這功能，跟我第二輪「首波禁止收盤前升格」不衝突。
- **Pi 的雙時鐘**：§12.5 已經分開量 D（本人固定交稿期限）和 ready_at（來源就緒時間），已解。

## 殘餘勘誤（P2，不擋簽收）

1. **delivery timeout 數字和現行程式不符**。§12.5 寫「delivery reviewer 20 分鐘，沿現有上界」，但現行 `MODEL_TIMEOUT_MS` 預設是 8 分鐘（delivery 59–61，formal 分支也一樣）。20 分鐘其實是 author 的 handoff prepare（author 203）。建議改成：「delivery reviewer 沿現有 `MODEL_TIMEOUT_MS`（預設 8 分鐘），要調大須先 staging 實測。」
2. **ASR 輸出位置沒寫明**。ASR 的 SRT／TXT 如果落進集資料夾第一層，就會被 tier 規則當成「還沒 commit 的候選」。建議補一句：「ASR 輸出不落 ep 第一層。」
3. **sidecar 和 voice 的續接沒寫**。建議補一句：「v1 已選定但 sidecar 還沒補記時，只有 selected SHA 等於 reviewed SHA 才補記，不同就 REPAIR_REQUIRED；COMMITTED 之後由 parent 跑一次 voice 候選，失敗照現行記 GAP，不回滾 authority。」

主責如果改字，SHA 就會變，三方要重新簽同一份 bytes。不改的話，這三條直接帶進 R03／R05 工單。

## MCP 證據

- 用的是 Claude Code 掛的 codebase-memory-mcp 服務，不是 native CLI。
- `index_status`：project podcast-runtime-review，generation 2026-10-07T14:05:35Z，狀態 ready，188 檔沒索引。
- `search_graph` 有跑。
- `trace_path`：`listTranscriptCandidates` inbound 有 5 個 caller；`runPostTranscriptVoice` 的 caller 只有 build-transcript。
- `check_index_coverage` 查了 8 個路徑：author、brief、delivery 是 metadata_changed，所以改讀當版 source；其他是 metadata_match，引用的地方也都逐一讀過 source。
- 沒刷新索引、沒改檔、沒派其他模型。這份只代表 Claude 簽，不代 Codex 或 Pi 簽。
