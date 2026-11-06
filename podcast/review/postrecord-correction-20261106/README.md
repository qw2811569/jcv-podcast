本 PR 現行工程與基準結果以 [第三輪報告](round3.md) 及 [逐項驗證](round3-verification.json) 為準；真資料／模型品質沿 [第二輪報告](round2.md)。以下保留第一輪歷史快照，不代後續驗收。

# 自動校對候選交付

Owner: codex:p3-postrecord-correction；scope: 本份 brief 的 L3 分支工程，不部署。

目標：ASR 與 builder 間加入一次完整 cue patch 校對，校對失敗零 append；獨立 review owner 為 Claude，待同 head 審查。

原設計：開發機 `.tmp/transcript-correction/auto-design.md`，本人 2026-11-06(Fri) brief 的審後修改優先。

校準：`python3 podcast/tools/calibrate-asr-correction.py --repo <保有歷史原件的 P3 root> --output <report.json>`。calibration.json 記錄 EP60–63/66/69 原 SRT、proposed fixes、asr-fixes 與當日 report 的 bytes/SHA。歷史 global/ep/proposed 規則由長至短對 raw cue 計 Unicode Levenshtein，零命中明列；最小 changed spans 用 SequenceMatcher。這是歷史分布，不代表舊 numeric/semantic 修正可自動重用。

| 集數 | cues | changed cues | 全集修改率 | cue最大distance |
|---|---:|---:|---:|---:|
| EP60 | 539 | 115 | 4.19% | 7 |
| EP61 | 507 | 106 | 2.69% | 8 |
| EP62 | 744 | 117 | 2.28% | 6 |
| EP63 | 574 | 83 | 1.61% | 5 |
| EP66 | 643 | 157 | 5.30% | 10 |
| EP69 | 919 | 152 | 7.00% | 11 |

最大片段 length/distance=9；全集上限取高於7.00%的整數8%，cue distance取最大11+1=12，patch distance取9+1=10，patch length取覆蓋最大9的下一個2次方=16。不採5%/12字/distance4；完整長規則最長124字，模型仍必須拆成原座標最小片段，不能整句替換。這些固定閾值只抓異常，聲學品質及正式無人值守尚未證明。

依賴：受限 launcher 尚未供應／認證 unknown；launcher_argv 沒有預設值，缺值不能啟用。完整協定、供應目的根／7檔基礎閉包／新 entry 與 pin 程序、正式驗收見 runbook。

狀態：本機 PASS；195 Node consumer、891 test:ci、63 postrecord＋1 runtime budget、3 manifest-only／8 CI guard 全過；CI 與 Claude 同 head review 待完成，見 verification.json。模型／正式／Notion／Drive操作均0。tokens/cached/output/cost 未有本票帳務來源，unknown。

EP66/69 原 cue inventory 加完整公司參照及既有候選，封閉 request bytes 實測336129／381651，低於1MiB；不是 provider context/token 或真呼叫可用性證明。第一輪負件保留在 verification.json 指定位置。
