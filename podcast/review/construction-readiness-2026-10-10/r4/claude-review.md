SUBJECT_SHA256=5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a
VERDICT=ACCEPT
BLOCKERS=0
P2=0

**結論**：R3 雙方共同提的那個 P2 已經真的修好。之前的問題是自測會讀現行裁示檔，所以只要本人新增一條裁示，自測就會失敗、讓整包停下來。這次我自己寫實驗反證，沒有找到新的設計 P2。我簽的範圍只是「可開新對話、受控 B0/D0 治理施工計畫」。

**實際查了什麼**
- 環境：physical cwd 是 `/home/chenkuichen/app/jcv-podcast`，host 是 jcv-code-dev，shared-context check PASS revision 6。
- SHA：沒用 freeze-review.py，自己寫程式重算。父層和 r4 都是 `5c24…5aef`，10 件逐 byte 相同。R2 七件仍是 `cd07…687d`，R3 十件仍是 `0c1b…c6`，舊輪沒被覆寫。原 SPEC 仍是 `cf856843…abb2`。審查開始和結束各算一次，結果一樣。
- 來源：24＋9 共 33 份來源都沒有 drift。裁示 60 列的整檔 SHA、逐行 SHA 和 id 全部相符，最後一列是 R062。
- 自測：實跑 `PYTHONDONTWRITEBYTECODE=1 python3 ../verify-package.test.py`，exit 0。12 類案例，普通模式和 `-O`（Python 最佳化模式）各跑一次，共 24 例。另有 4 次外部回放，也全部 PASS。結果和主責存的 result 檔相同，而且沒有產生新的 `__pycache__`。

**自己做的反證（都在 TemporaryDirectory）**
1. 用 strace 記錄自測打開的所有檔案。它在 repo 裡只碰三份 .py，72 次 owner-rulings 存取全在 /tmp。
2. 驗證回放測試真的抓得到 bug：把 R3 版的測試放進同一套回放，exit 1。再故意改出一版「會讀現行裁示」的測試，也是 exit 1。所以回放能抓到 R3 那類毛病，不是永遠 PASS 的空測試。
3. 用真內容做端到端實驗：在暫存區複製真的 10 件、33 份來源和真裁示檔，再配上合成的三方 ACCEPT 和 manifest。
   - 基準狀態：checker exit 0。
   - 裁示追加一列：checker exit 2，回報 `PACKAGE_PASS_SOURCE_DRIFT ['podcast/decisions/owner-rulings.jsonl']`，加 `-O` 也一樣；自測仍然 exit 0。
   - 改寫第一列：checker exit 2，自測加 `-O` 仍然 exit 0。

   這證明正常新增裁示只會走第 3 步做影響分類，不會停整包。

**對方 closure**
- Codex R4 是 ACCEPT 0/0。它查核的範圍和我的結果一致。
- Pi 的綜核也是 ACCEPT，而且自己寫明和 Codex 屬於同一個模型側。
- 我在 R3 提的三個非阻擋項都處理了：60 分鐘的殘留文字已改成 50 分鐘和真 ready_at；入口指令加了 no-pyc；manifest 承諾收 launch logs 和 raw JSON。
- R051（16:20／16:30／17:00）、R050 審全稿、R062 只限 EP62 一次、兩條週四六鏈、前兩集回看、修 ASR 錯字加 Notion 交付，這些都沒有回退。

**非阻擋，建議在簽收後生成 README 時一併寫進去（README 本來就不在 subject 裡，寫了不用改 subject）**
- N1 exit code 撞號：Python 找不到腳本時也會回 exit 2（`can't open file`），我實測過從錯的 cwd 跑就會這樣。START-HERE 的指令用相對路徑，有人在 readiness 目錄裡跑，就可能被誤讀成 SOURCE_DRIFT，等於沒驗就放行。建議加一條：「從 `/home/chenkuichen/app/jcv-podcast` 執行；只有 stdout JSON 的 status 是 `PACKAGE_PASS_SOURCE_DRIFT` 並列出 source_drift，才算 drift；沒有這份 JSON 的任何非 0 都當 exit1，停整包。」
- N2：checker 不檢查 manifest 有沒有收齊必要的 artifacts，`artifacts: []` 也會過。生成 manifest 後，請整合者核對 README、MUTUAL、Codex 結束後的最終 run log 和 raw JSON 都在清單裡。
- N3：父層有舊的 `__pycache__`（4 個檔，時間是 02:26 和 02:40），不在 subject 裡，也不影響結果。不要把它收進 manifest。

**尚未驗證的範圍**
- D0 具名 ACK 和檔包、全部歷史（claude.ai 和手機上的）、billing proof
- 原生 UI 共同實點、Telegram 雙向回覆 auth
- staging、正式切換、每天 16:20 前真的能錄的實測、兩週自然交付

這輪是治理文件和 helper 的審查，所以沒有重跑 MCP graph。我沒改 repo，沒部署，沒寫 Notion，也沒再派工；/tmp 的暫存已清掉。這份 ACCEPT 只代表 Claude 一方的判定。
