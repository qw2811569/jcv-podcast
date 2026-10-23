# C09 一次 targeted correction 獨立審核

**ACCEPT_NARROW**：`05e47dc0a20f97668faa53e900570a54bdac1048` 在本輪有界真 caller 反測中修復原 N1／N2。僅接受「來源已漂移不能沿用舊 READY、錯形回執不能中斷錄後 caller」這個範圍；不是詞庫／主持人歸屬核可、Desktop 原生平台或正式驗收。

審核者為未參與作者修改的本機 Codex reviewer。先讀主 root `claude/C09-independent-review.md/json` 與修正 commit 報告，再於 root 套好的 integration tree 唯讀取 source。所有輸入與故障注入都在 `/tmp/p3-c09-correction-independent-4uh7je22`，未改整合程式、Cowork 五檔或正式資料，未 stage／commit。完整 source SHA、stdout／stderr、exit、前後 bytes 與原 producer fingerprint 見 [JSON 回執](C09-correction-independent-review.json)。

## 真實路徑與故障方式

採 integration tree 的未改 `tools/build-transcript.mjs` → `lib/post-transcript-voice.mjs` → 真 `voice-lexicon-candidates.py`。caller 的 EOF hook 仍在 `build-transcript.mjs:489`，沒有另包一個假 caller，也沒有改 hook 去輸出額外測試結果。

隔離 fixture 為自造的 ep1／ep2／ep99 文句與 SRT，不是歷史節目或音訊；ep2／ep99 的 staged 具同集 brief。先跑真 caller／真 producer 產生 READY，獨立重算 receipt 所列的稿、逐字稿、brief 與三個方法檔 bytes／SHA。故障僅以 child-process 的 PATH 放入假 `python3`，模擬 exit 0 不寫或寫指定錯形值；受審 Python 原件及其 method SHA 都沒有被替換。

N1 先以真 producer 依新 SRT 生成控制組，再恢復舊 READY，讓未改 caller 重建相同新逐字稿並遇到 silent-success producer。因此測到的是「current transcript 與舊 receipt 不同」，不是 producer 檔案被改造成不同 method。新舊逐字稿刻意保持相同 byte 長度，以驗證 SHA 檢查。

## 結果

8 個 probe，共 9 次真 caller 呼叫，全數 exit 0；沒有只採信作者測試。

| Probe | 原件與故障 | 實際結果 |
|---|---|---|
| P0 正向 | 真 caller → 真 producer；三集合法成對來源 | READY；所有 source／method fingerprints 重算相符，transcript receipt 的四項 output refs 相符。 |
| P1 冪等 | 同輸入、producer exit 0 不寫 | READY 保留，候選 receipt 與四項產物 bytes 均未改；沒有把合法冪等誤判成 GAP。 |
| N1 舊 READY／本集逐字稿 drift | 同集舊 receipt，current transcript 等長改字；producer exit 0 不寫 | GAP，error 指名 `ep99/ep99-逐字稿.md` 的 SHA；舊 READY 被覆寫，caller exit 0。 |
| N2a null | producer 寫合法 JSON `null` | GAP，沒有 null dereference 外逃。 |
| N2b 壞 JSON | producer 寫未完整 JSON | GAP，parse error 受控。 |
| N2c array | producer 寫 `[]` | GAP，拒絕非物件。 |
| N2d 錯 corpus | READY envelope 但 `corpus.sources=null` | GAP，拒絕錯形 corpus。 |
| N3 唯一補充來源反測 | brief `alpha→bravo`，等長 bytes、SHA 改變；producer exit 0 不寫 | GAP，error 指名 `ep99/cowork/brief.writing.json` 的 SHA，caller exit 0。 |

N1、四項 N2 與 N3 全部確認：候選為同集 GAP、`auto_promote=false`、`candidates=[]`，stderr 有 `VOICE_CANDIDATES_GAP ep99`；逐字稿、timing、collapsed cues、shorts candidates 四項 bytes 與同輸入控制組一致，且 caller 所寫 `transcript-receipt.json` 的 output fingerprints 與現檔相符。這裡的 bytes 保全指 hook 不污染 caller 應產生的結果；N1 的 SRT／逐字稿來源本來就經刻意改字。

## Source 與保全

- 四個套用 code 檔均與修正 commit 的 Git blobs 對得上。受審 consumer SHA：`b5842cdb55c107a5a0f6bc9fbe5c01ed0c4b484ddf620ce1e0a81ff38d578c53`；真 producer SHA：`77290a5dd73fb81c2b0662c7ee5c97187436416564d518ea52b97468a293e709`。caller、依賴與各測試檔的精確 SHA／bytes 列在 JSON。
- `voice-lexicon-奎叔.md`、`pre-write-transcript-review.md`、`script-vs-delivery.py`、`voice-edit-verify.py`、`voice-lexicon-attribution.py` 五檔：base `ee1f967`、原 `303e597`、修正 `05e47dc`、integration worktree 全部逐 byte 相同；本輪前後也相同。
- graph 是 2026-10-07 generation，正向找到 helper 與舊行號，coverage 對新 consumer test 為 missing。判斷依據是當前 source、Git blob SHA 與真 CLI，未把舊圖譜當修正行為證明。

停止於本輪 targeted correction，沒有第二輪修正或擴充反測。未重跑完整作者 suite、未操作 ASR／音訊／Notion／行情／模型／部署；root 可將這個窄接受納入同樹整合驗證，不能累加成整體系統或正式已驗收。
