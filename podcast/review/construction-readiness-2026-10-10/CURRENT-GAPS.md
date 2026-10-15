# 當前接線／規範接縫（有界source查核）

基準為source-baseline.json的24份明確原件；不是全repo負向證明。Codex R1真MCP generation 2026-10-07T14:05:35Z，fast排除188，已讀changed source；父層定點重讀如下。R1更多歷史與局部來源見原件，不把案頭分析當已修。

| ID | 當版接縫／來源 | 施工處置，不冒稱已完成 |
|---|---|---|
| S01 | podcast/INDEX.md 約31仍說內容不上VM／舊self-media git邊界；cowork-workflow.md仍含Mac絕對路徑；P3 AGENTS/shared facts已為獨立P3＋顯式workspace | R01：入口明確redirect/current/legacy；保留歷史原件，不把全部規範搬一份新authority；與writer snapshot變更分批 |
| S02 | podcast/episode-workflow.md 約61–69仍稱當日市場opt-in；editorial-method/cowork-workflow的R059及lib/wednesday-market-projection.mjs要求EP≥62未錄wed強制投影 | R01/R04：來源與適用cohort對帳，day/slot負例，不能為赶16:30跳過R059或改用昨天 |
| S03 | lib/transcript-authority.mjs selectTranscript只驗selectedBy非空；tools/script-vs-delivery.py 約217的transcript_path固定epN-逐字稿.md，沒有選定authority解析 | R03：完整consumer清單含brief、回看、voice corpus、reading projection；guard／Python有界轉接或同版選定projection需實作及replay。不得只修brief而留下不同實錄被回看 |
| S04 | run-podcast-author-job.mjs 約62/443播出日兩窗16:30/18:30；production-tick約83共享parent鎖；當日錄前目標16:30與現窗不相容 | R04/R05：T−1獨立準備、source ready即派工、資源與觀測分離；真ready_at量測至16:20工程期限／50分鐘預算，不等同已有可行性證明 |
| S05 | lib/production-notify.mjs 約291將preflight預設圖卡；序列化／state更新仍有跨程序lost-update風險，運輸非ACK | R01/R06：分類、dedupe與跨程序atomic追加／CAS或獨立writer設計，不任意覆state。fixture驗兩個lane同時通知、missing ACK及backup。真transport flow test需相應授權，dev只用fake transport |
| S06 | run-temporary-vm-lane.mjs lane表沒有新錄後鏈，單日界線會EXPIRED；formal-vm-runtime tip 624412f為已知候選不是release | R03/R07：沿候選gap audit，不改臨時runner伪常駐、不把candidate直接合併或測試VM既有服務当P3验收 |
| S07 | 10/1逐字原件R045/R046改本機Claude主筆提出詞庫修改、Codex核實錄歸屬且回看前兩集；voice G區仍有舊Cowork維護敘述 | R01：以最新裁示作用域清楚標history/forward current，逐條G子要求分類；不在已綁method快照中途改新規則，不把所有G措辭都稱本人原話 |
| S08 | 原生HTML V1缺正式observed_at/last_success/due/retry/principal/ACK資料與STALE狀態，表單只DEMO | R01/R06：prototype不是准入控制；最小正式操作端實查後出file-level方案。工具可用、畫面可見不證trade principal/CAS或production資料接線 |
| S09 | R051最晚17:00／R050全稿／R053+R055事後建議／R054 Telegram／R056 RSS covered已current；原工程SPEC未逐項閉合。R042 owner_rulings檔已綁進brief，不是缺傳檔就能解釋 | 新治理增補與R01/R04/R06先做effective scope／實際consumer驗證；不重問已定。R059未ready判讀和現行resolver亦須對帳，未定不得擅降gate |

## 明確不採用的建議

- 不採「有八輪ACCEPT就可省需求盤點」；P層仍需同版新提案與matrix，D0另驗。
- 不採「一定要新web app／把Artifact直接作交易入口」；沿已有安全端，能力缺口再有界補adapter。
- 不把R1提名的模型role寫成值班真人／run已ACK；具名承接屬D0/B1真回執。
- 不採未经實測的5/15/30分鐘ACK提醒作正式既定值；列入B1演練／批准配置。
- 不採把未知歷史說已全部讀、把delegation的user role當本人原話。
