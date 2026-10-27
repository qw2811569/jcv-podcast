# 製作中斷的受控恢復入口

補寫、Notion 草稿重同步與監測各有自己的收據；部署完成不會自動補寫或同步。執行前依 repo 的環境入口核對目前 writer 與部署版本。

## 作者補寫

依 [author-resume.md](author-resume.md) 準備當次本人授權與精確 state／transaction SHA。入口保留原窗額度與費用歷史，取得既有 production／worker／session 鎖後才消耗授權。缺原研究封存、仍有 child、已錄或已發布均拒絕；不得刪鎖或重設 state 代替授權。

## 已修改 staged 稿的 Notion 重同步

在 repo root 執行：

```text
node podcast/tools/sync-staged-recording-notion.mjs ep<N> --resync <REQUEST.json 的絕對路徑>
```

REQUEST 必須在本 repo 的 podcast root 內，所有來源與證據路徑都要是 root 內的一般檔案。request 的 `schema_version` 是 `notion-recording-resync/v1`，綁集號、原 page ID、原 receipt bytes SHA、原 projection、保留的舊稿／標題，以及當版 staged 稿／標題／projection SHA。用 `tools/lib/staged-recording-sync.mjs` 匯出的 `resyncSubject` 計算同一版本主體，再附真實重新審查與本人授權的原件引用／SHA；不能用只有集號或自述已審的旗標替代。完整欄位與拒絕案例見 [staged sync](tools/lib/staged-recording-sync.mjs) 及 [測試](tools/sync-staged-recording-notion.test.mjs)。

遠端頁的 `製作狀態` 必須明確是 `草稿`；null、待錄音、已錄或已發布不會被自認成草稿。遠端舊段落與可編輯屬性須符合原 receipt，已錄／已發布的本機證據也會阻擋。沒有 `--resync` 的既有路徑在來源改動後仍回 `NOTION_SOURCE_CHANGED_REVIEW_REQUIRED`。

重同步先把原 receipt、遠端頁／blocks、舊新來源與審查／授權原件封存在 `ep<N>/cowork/notion-resync-history/<subject>/`，再依 transaction 復原中斷的刪除／追加／標題更新，最後讀回驗證。它不寫 canonical 稿，也不產生錄音完成事實。Notion 沒有 CAS，仍須維持單一 writer。

## lane 監測與盤後待料

正式模板的 begin／end hooks 及獨立 `jcv-podcast-lane-health.timer` 共用既有通知管道。新獨立 service 必須安裝自己的 CONFIG／MANIFEST pin drop-in；模板的 drop-in 不會自動繼承。來源或設定 pin 不符就拒絕執行。

連續真正失敗及關鍵時點缺產出會具名提醒；官方待料與當輪原生 author flock 忙碌保留 exit 碼，按已驗證證據分類。有效錄音事實停止錄前提醒；壞錄音 marker 只報狀態待查，不冒稱可錄。secondary 通知隔離到子程序，原 transport timeout／deadline 沒有放寬。`accepted` 只代表傳輸端接受，不能當成本人已讀。

postclose 在週三／週五使用有限的 10 分鐘補跑時段，18:00 結束；成功後沿既有原件重驗，不以重試覆寫 frozen 資料或降低日期／雙市場 gate。既有腳本與 timer 是時段細節的來源。

## 一次性首輪驗收工具

Phase5b 的 `check-first-run-v2.py` 留在當次 review 證據目錄，不安裝成長期 operator。它綁當時的封條與自然首輪時間窗，直接重用會讀到過期基準；terminal `Z` 的相容修正與歷史正式 Python3.10.12 的原生成功收據見 [一次性工具判斷](review/formal-cutover-2026-10-15/bugfix-operator-decision.md)。

受版控的部署啟動條件檢查仍是 `run-temporary-vm-lane.mjs --mode production-vm --verify-only <lane>`，核 host／mode／來源／config／pin。自然首輪是否成功另讀真 service Result、當輪 receipt／log／journal，不能用 verify-only 代替。
