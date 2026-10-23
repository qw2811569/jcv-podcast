# P3 C09 錄後口吻維護接線：結果報告（2026-10-23）

- 基底：`qw2811569/jcv-podcast` @ `ee1f967dab3a0c369d6616fac52178a30d437eaf`（`p3/b3-r2-completion-20261022`），已核對 HEAD 一致。
- 工作分支：`claude/voice-lexicon-staged-source-kr4nun`（只 push 此分支；未 merge、未 deploy）。
- 機器可讀收據：`voice-maintenance-receipt.json`（同目錄；含改動檔 SHA／bytes、保護檔 SHA、測試清單、repo dry-run 結果）。

## 1. 做了什麼（有界修正，已實作）

### 1.1 producer：`podcast/tools/voice-lexicon-candidates.py`

既有 Cowork-owned `voice-lexicon-attribution.build_corpus()` 已支援 `include_staged`。producer 改為**顯式**呼叫
`build_corpus(root, include_staged=True)`，未改該 helper 的任何規則；本檔只在其上加驗證：

| 情況 | 處理 |
|---|---|
| 有 `draft.md` | 照舊優先選 draft（helper 規則），`script_kind=draft.md` |
| 只有 `cowork/staged/broadcast-script.md` | 需同集 `cowork/brief.writing.json`：`episode==epN` 且 `output_contract.staged_path==epN/cowork/staged/broadcast-script.md`；稿首行若標 `EP.x` 必須等於 N。否則排除 |
| staged 被 binding 綁且 SHA 相符 | `baseline=matches_recording_binding_staged` |
| staged 被 binding 綁但 SHA 不同 | 排除（來源漂移） |
| binding 綁的是 `draft.md`，但 draft 已不在 | 排除，原因「不自動重綁」；若是本集即 `status=GAP` |
| binding 存在但沒綁稿（如 ep55） | 可進候選，`baseline=current_staged_unverified_at_recording`＋`binding_note` |
| 廣告未分離（`published-audio-source.json`）／訪談講者（`speakers.json` 或「來賓:」） | **照舊排除**，staged 不放鬆 |

輸出新增（皆為附加欄位，schema 名稱不變 `voice-lexicon-candidates/1`）：

- `corpus.sources[].script_kind`、目前原件 `script/transcript` 的 path／bytes／sha256（沿用）、`brief.writing.json`／`recording-completed.json` 指紋；staged 未經 binding 證明者在 `limitations` 明寫「staged 存在不證明是錄音當時原稿，候選需 Cowork 對原件審核」。
- `timeline[].script_kind`、`source_limited`；`candidates[].source_limited`、`evidence[].source_limited`。
- `gap_reason`：GAP 時說明本集為何不在母體。
- `maintenance` 回執：選稿方法、受限集清單、`candidate_status=CANDIDATE_ONLY`、`approval=pending_cowork_review`、寫入／不寫入清單。
- 候選仍為 `approval=pending`、`auto_promote=false`、`gate_changes=false`；判定門檻（≥3 集、錄音 0 次等）未改。

### 1.2 consumer：`podcast/tools/lib/post-transcript-voice.mjs`

- 失敗路徑照舊原子覆寫 GAP（抽成 `writeGap`）。
- **新增**：producer exit 0 也要讀回 `data/voice-lexicon-candidates/epN.json`，檢查 schema／episode／status／`auto_promote=false`；讀不到或不是本集即覆寫為 GAP，不信 stdout、不留舊 READY。
- 回傳值增加 `status`；`ok` 改為只有 `CANDIDATES_READY` 才 true。`build-transcript.mjs` 不讀回傳值，行為不受影響（其 15 條測試仍通過）。

## 2. 測試（scope：cloud container 本地 `node --test`＋tmpdir fixture；**非 native 主機、非 formal**）

指令：

```
node --test podcast/tools/voice-lexicon-candidates.test.mjs podcast/tools/post-transcript-voice.test.mjs \
  podcast/tools/post-transcript-voice.consumer.test.mjs podcast/tools/build-transcript.test.mjs
```

結果：28/28 pass（Node v22.22.0、Python 3.13.16）。新增 5 條：

1. canonical draft 優先於 staged；只有合法 staged 進候選並標來源限制（SHA 與實檔一致、`source_limited`）。
2. 不符同集（稿首 EP9、brief 指別集、缺 brief）或來源漂移（binding SHA 不同）拒絕；binding 綁 draft 但原件缺 → GAP「不自動重綁」。
3. staged 也不放鬆廣告／講者排除；重跑 bytes 冪等，原稿／逐字稿 bytes 不變。
4. **真 consumer**：`runPostTranscriptVoice` → 真 producer（複製三支 .py 到 fixture）→ 讀候選 JSON，驗 READY、refusal 候選 pending、`source_limited`、未產生詞庫檔。
5. consumer：producer 失敗（壞 UTF-8）或 exit 0 卻沒寫正確檔（舊檔為別集 READY），都覆寫為本集 GAP。

新測試檔由既有 `test:node`（`podcast/tools/*.test.mjs`）glob 涵蓋，未改 package.json／CI。工具排除規則未為測試放寬。

## 3. 本 repo 實檔 dry-run（`--check`，不寫檔）

| 集 | status | 本集稿源 | 說明 |
|---|---|---|---|
| ep55 | CANDIDATES_READY | staged，未經 binding 證明 | binding 只綁卡片 HTML，未綁稿 |
| ep56 | CANDIDATES_READY | draft，binding 相符 | 母體含 ep55（受限） |
| ep57 | GAP | staged | 上架音檔可能含廣告 → 正確排除 |
| ep58 | CANDIDATES_READY | staged，無 binding | 受限 |
| ep59 | CANDIDATES_READY | staged，無 binding | 受限 |
| ep60 | GAP | — | 本 checkout 無 draft、也無 staged broadcast-script |
| ep61 | GAP | — | 無稿；且有 published-audio-source |

每集 14–15 個候選、其中 4–5 個依賴受限 staged 證據，全部 `pending`。**repo 內既有 `data/voice-lexicon-candidates/ep55–60.json` 仍是舊 GAP 版本，本輪未重產、未提交**（不在檔案 ownership 內；要更新由主責在主機以既有入口重跑）。

### 與任務描述的差異（照實回報）

任務描述說 ep57–60、ep62 為「staged-only」、ep61／ep63 因廣告排除。本 checkout（ee1f967）實況：ep57 有 `published-audio-source.json`，因此仍按廣告規則排除；ep60 沒有 `cowork/staged/broadcast-script.md`；ep62–66 目錄不存在。主機實檔若不同，以主機重跑結果為準，本報告不推定。

## 4. 未做／界線

- 未改 `voice-lexicon-奎叔.md`、`voice-lexicon-attribution.py`、`script-vs-delivery.py`、`voice-edit-verify.py`（SHA 見收據）；`pre-write-transcript-review.md` 本 checkout 不存在，未建立。
- 未改 owner-rulings／profile、budget；未新增禁語、未自動入詞庫；不以口吻詞密度證明自然。
- 未 merge／deploy、未碰正式機、Notion、音訊；未碰 EP65（已發布保護）與 EP66。

## 5. 給 Cowork 的工單（不需改 protected 檔；屬審核與後續）

1. 審 `source_limited=true` 的候選：對 ep55／58／59 的錄前原件（非目前 staged）核對；若 staged 錄後有改，該集證據應作廢。
2. 若要讓 staged 集升為 `matches_recording_binding_staged`：錄後 binding 需綁 `cowork/staged/broadcast-script.md`（屬 bind-recording 流程，非本輪 ownership）；歷史集不回補、不重綁。
3. ep57／ep61 的廣告分離與 ep60 缺稿仍是 GAP，需原件才能解除。
