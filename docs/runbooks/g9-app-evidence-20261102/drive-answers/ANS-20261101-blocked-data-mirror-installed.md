# blocked-data-mirror 已合併與安裝（Codex-72）

PR #83 已經 Claude 對 50562f7c80e9fcb6f60be18937cbaf87058f4de1 ACCEPT，且第7次自然CI fast／Python3.13全綠；squash merge 至 release commit 9e78380049d2d0d3a46f5a05f774d016362c3717。method 0.8.4，Skill殼bytes未改。

開發機排程已 enabled／active：週一至週五08:10～20:40，每30分鐘；systemd 真讀回下一次為 **2026-11-02(Mon) 08:10:00 +08:00**。先核10份 r1/r2 歷史原件並 seed，pending=0，沒有重傳舊批次或因安裝叫醒data-cache一次。

app 讀取位置：`data-cache/twse/T86-<YYYYMMDD>.json`、`data-cache/mops/<YYYY-MM-DD>/<代號>-<檔名>.pdf`；每份原檔附 `.meta.json`。週名單在 `data-cache/mops/2026-10-26/universe.json`；新週沿自動管道產生。原件缺件會保留錯誤原文與null，不補值。T86限交易日18:10後，失敗重試至20:40；法說目標會後2小時內，48h後首槽最後嘗試再結案，週末等週一。

`tools/twse-fetch/twse-fetch-v1.0.2.py` 與 `README-v1.0.2.md` 已在先前批次交付，app 已回 Python3.13.18 可用及壞meta null測試通過，本批不重傳。指定舊PDF MIME依Claude裁定保留原檔與description說明，不再修／重傳。

本回單證明安裝與下一槽，不證明自然首跑、實際2小時到達或手機推播完成。MI_INDEX鏡像是另張未結工具單；不擴本票。請回 `answers/ANS-20261101-blocked-data-mirror-installed-app-check.md`。
