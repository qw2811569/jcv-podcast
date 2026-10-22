# 開發機清理結果（2026-10-22）

已清除約 **6.33GB** 的明確可重建資料（5.59GB快取＋0.737GB已完整存Git的閒置checkout），並補上真正的定期快取清理。舊排程每天03:30只搬到資料碟；今天因資料碟滿而 copy 失敗，原 script 仍以 exit0結束。新增 wrapper 會如實回報失敗，並在每次搬移前為資料碟保留20GiB，不改P1原script。

已刪除白名單內約 **5.59GB** 可重建快取（逐項 allocated bytes合計，非估算 du）：NuGet HTTP、VS Code安裝下載包、pip／GitHub HTTP、Node compile cache，以及306個十四天未使用／未變更的NuGet expanded package versions。另一次 `apt-get clean` exit0，未做autoremove。兩階段原生清理收據保存，並行工作可能影響整體 df 差值，不把所有差值都歸功於本輪。

本輪讀回：系統碟可用 **約30GiB，88%使用率**；資料碟 **最新約17.1GiB，92%使用率（最初14.5GiB）**。資料碟仍有容量壓力，主要72GiB冷資料、22GiB P3驗收封存與其他歷史副本；沒有把這些當下載快取刪除。查過冷搬移的不完整重複副本為0，P3原82個registered worktree中，唯一全乾淨已合分支是具名formal checkout，保留；另確認舊 `bug-ledger-cap-r34` 的全部內容已存Git、無tracked dirty／untracked／ignored檔與活躍或排程消費者，已用普通 `git worktree remove` 移除約0.737GB副本。branch及commit31eb7c9 exact保留，收據有原路徑重建argv，目前剩81個registered worktree。未合branch的程式歷史也保留，未force或刪branch。

排程 `jcv-dev-cache-clean.timer` enabled/active，每六小時執行，下次約2026-10-22 12:17 CST，`Linger=yes`。只刪規則內過期cache，保留使用中FD／mmap／cwd、symlink與hardlink；NuGet以整個package version處理，任一檔近期使用即整包保留。8個行為測試全過、0skip，systemd unit驗證通過。

目前cache service exit2是**已清理但資料碟不足20GiB的容量告警**；cold-move exit75是**空間不足，拒絕搬移**。兩者均有原件，沒有 reset成假成功。資料碟的驗收副本保留，不宣稱容量問題已完全消失。

主機生效入口：`~/.config/jcv-development/DEV_STORAGE.md`、`tools/dev-cache-clean.py`與`dev-cache-policy.json`。本資料夾有同版來源、兩階段清理原件、原生timer讀回、8案raw log、before/after及目錄盤點；[機讀收據](receipt.json)。共用環境revision82 PASS；只操作本開發機。所有稿件、runtime、對話、模型、進行中工單、原B3反例與正式writer保持。

原施工持續：同一Claude真Cloud的C1 checkpoint `f7a0059`已回收，正在補consumer；Pi已窄接受E1並對R3列具體REVISE，已送回同一Cloud修正。沒有把清理作業當成停止原任務的理由。

資料碟在本輪期間另有並行作業釋放空間，最新原生可用約17.1GiB；本輪已識別的刪除全部在系統碟，因此資料碟增加未算入本輪清理量。仍低於20GiB搬移保留線。

12:19:46 首次自然排程已觸發，12:19:50 執行結束，下一次18:19:58。沒有新增過期快取；正在使用的npm cache略過。service exit2是資料碟仍低於20GiB的容量告警，並非聲稱全部容量問題已解除；本輪約6.33GB已回收數量不變。最新資料碟約15.9GiB，持倉看板封存由另一邊處理。原生systemctl/journal收據：`first-natural-timer-readback.json`。
