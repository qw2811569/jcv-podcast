# G6 週金額四榜與 MI_INDEX 開發備料

既有對應物／交接：twse-fetch-v1.0.2 的 Transport、parse_mi、ranking、calendar_status；blocked-data-mirror 的 record、immutable、pending_uploads、upload 與 mirror.lock。G2 繼續擁有原mirror五項修正；本票不改原mirror／installer／service。新版程式依頻道規則另開版本檔名，計算語義不分叉。

producer：官方 MI_INDEX＋T86 → 保真raw/meta → v1.1.1逐日完整母體ranking → 每日粗估金額累加 → 四榜JSON／Markdown → 既有 uploader → app工具／資料消費。每榜包含每日明細、來源／日期／SHA、缺件清單，單源內部備料不是發布雙證。規格與完整用法見 `podcast/app-tools/twse-fetch/README-v1.1.1.md`。

```bash
# 手動歷史驗證，不宣稱及時性；日期必須≤台北今日。
python3 podcast/tools/weekly-market-materials.py --root /PATH/TO/runtime --date 2026-10-30
# 已有核准 uploader 的正常管道；共用lock，busy保留下槽，不清鎖。
python3 podcast/tools/weekly-market-materials.py --root /PATH/TO/runtime --upload
```

新timer獨立於原08:10～20:40 mirror timer，Mon..Fri 18:20～20:50每30分鐘，預留原T86槽10分鐘。共用lock防止兩程序搶寫。每次補同週已到收盤日缺的MI_INDEX及T86，成功raw不重抓；壞raw不自動覆蓋；WAF原文保留state/failures並可於下槽正常重試，不繞封鎖。pending不發布；20:50最後槽失敗才透過mirror.final_failure交一次終態meta，後續成功沿mirror.supersede_failure新增不可變resolution（綁舊meta SHA及成功raw），保留舊meta與SHA版本；app按同批合法版本讀取。週榜狀態FULL_WEEK／WEEK_TO_DATE／UNAVAILABLE分開；來源不齊的週榜null／四表說明只留state/weekly-results；不把失敗診斷當有效新原件叫醒。公開端以final-failure meta及app工具null說明缺件，有可算週榜才寫data-cache/weekly。未知upload intent透過mirror.check_prior_batches統一阻止新批次；legacy DONE與現代缺MIME恢復都沿G2，不另寫第二套守門，沿原批次readback恢復，不盲重送。

## 安裝與回退

只在開發機jcv-code-dev。shared-context必須PASS、同headCI全綠、Claude啟動後exact ACCEPT、merge commit進release，才安裝；正式部署=no。釘版沿既有Git物件準備方式，13檔閉包含舊mirror及新程式／日曆／unit。若G2先合入改了mirror的import閉包，合後須核prepare清單是否完整，缺依賴先修再驗。

```bash
python3 deploy/prepare-weekly-market.py --repository /PATH/TO/repo --commit FULL_MERGED_SHA --workspace-root /PATH/TO/explicit-workspace --unit-output /PATH/TO/candidate-units
systemd-analyze --user verify /PATH/TO/candidate-units/*.service /PATH/TO/candidate-units/*.timer
```

prepare不啟動、不安裝；保留既有runtime／舊pin。新unit複製至 `~/.config/systemd/user/` 後daemon-reload、enable --now jcv-podcast-weekly-market.timer，讀回實際unit、NextElapseUSecRealtime及pin原SHA。使用既有blocked-data-mirror runtime root，不搬憑證。安裝前把本票已交raw／meta以不覆寫異SHA的方式seed，對照本批RAW_SHA_BYTES_PARENT_MIME_VERIFIED收據，透過既有 --seed-readback 種入done，pending=0。不可用新擷取冒稱歷史交付。

回退：`systemctl --user disable --now jcv-podcast-weekly-market.timer`；既有mirror timer保留，已執行oneshot自然結束。state、raw、Drive原件與舊pin不刪。不要把timer active／next讀回當作首跑／每週到達／app採用／手機完成。

G2 #86介面回覆：upload(root,batch,paths=None)維持相容；新pin明列 canonical workspace-roots.mjs 並由prepare必填 --workspace-root 注入 PODCAST_WORKSPACE_ROOT，避免從不含local config的pin猜workspace。此路徑依現有顯式workspace設定核對；不讀憑證。
