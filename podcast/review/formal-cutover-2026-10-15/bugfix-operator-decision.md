# bug8 判斷與證據

這支首輪驗收腳本不直接收進長期正式入口。它只適用 Phase5b 2026-10-16(Fri) 09:30–12:30 的一次性證據窗，硬綁指定 uid/instance、baseline、舊manifest/config/pin SHA；將 v2 原樣安裝會讓未來部署讀到過期驗收條件。P3 受版控 `run-temporary-vm-lane.mjs --mode production-vm --verify-only <lane>` 供部署前啟動條件驗收：host/mode/source/config/pin。它不驗自然首輪成功，不能代替自然首輪的 service Result、receipt/log/journal證據。

正式當時 Python 版本是3.10.12，出處 `phase5-diagnostics-r2.json` 的native pythonVersion，主責已重新讀原件交叉確認。R1前的報告誤寫3.9，已更正；3.11以前 fromisoformat不接受terminal Z的標準庫行為對3.10成立，但本次shim只模擬拒收Z，不能冒稱整個Python版本相容。

`bugfix-operator-z-repro.py` 沿原本13個 gate cases，把實際會解析的receipt/checked_at改成Z，用開發host Python3.12執行且僅拒收terminal Z。時間用JS常見三位毫秒 `.500Z`，避免一位小數秒超出3.10格式。fixture seals只綁合成tmp root；未呼叫正式機。舊v1真RED 12個error；既有v2 GREEN 13/13。這些數字只屬離線行為模擬，不代表在正式Python重跑test。部分負例在時間解析前已拒絕，Z鑑別力主要來自ready與需解析的case。

更直接的歷史原生證據已有保存：`phase5-first-run.json` 在正式jcv-dev/instance6713727124463636319執行v1 exit1，訊息Invalid isoformat string且含2026-10-07T08:17:53.944Z；`phase5b-first-run.json` v2為exit0/ok=true/reasons=[]。它們只證當時首輪，不是本批部署驗收。SHA清單見 `bugfix-operator-native-source-sha.json`，主責讀回與Claude獨立引用一致。

既有v2 `parse_iso` 把terminal Z正規化為+00:00；bug8不需改正式製作程式。v1/v2、回歸原件與log留當次review目錄供稽核；若以後重用operator，應先參數化驗收基準再版控與測試，不能把舊封條照搬為長期gate。
