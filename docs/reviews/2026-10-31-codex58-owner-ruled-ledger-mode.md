# Codex-58：R075 Claude app 原卡入帳模式

狀態：REVIEW_READY；base `release/p3-drive-flow-v3`／`2931452abbde90ee13b2c3ba5495e3eefca1402b`。正式零寫入，待 Claude 審核後才可安裝與入帳。CI 最多三次；不因 queued 喚醒已達月時數上限的 CI VM。

## 既有對應物

先用 codebase-memory 查 `jcv-podcast-tools-release-v3`，generation `2026-10-30T22:35:53Z`，再讀具名 source；freeze／verify／market-closure 的 coverage 為 `no_recorded_issue`。查詢到的 `lib/biaotai-scanner-history.mjs` 沒有 source，已用實際 Python 原件更正，不拿圖譜缺項當不存在的證明。

| 需求 | 既有對應物與本次處置 |
|---|---|
| 凍結與覆核 | 擴充原 `podcast/tools/freeze-published-calls.mjs`、`verify-published-calls.mjs`；helper `lib/owner-ruled-card.mjs` 沒有 CLI，不另設工具。未帶 `--source` 的 freeze 保持舊路徑；verify 自動辨識已封存的新來源。 |
| 逐卡本人授權 | 原 `lib/finalization-gap.mjs` 是 EP60 的 exact-card 特例；Codex-56 已否證套用 EP66。本票不再增加無效白名單，改用 brief 已明示的新模式。R075 原決議在 PR #64，舊禁止改 gate 的票界由本次明確授權取代。 |
| 觀察窗／休市 | 使用 `episode-registry.json` 與既有 `lib/market-closure.mjs`；不從卡面抽日期。觀察週與錄音收盤窗分欄，不互充。 |
| 真實代號 | 沿 `scan_biaotai.py::fetch_company_maps` 的 TWSE `t187ap03_L`／TPEx `mopsfin_t187ap03_O` 官方端點；保存兩市場原表、來源 URL 與 SHA。 |
| 開獎與統計 | 原 `calls-stats.mjs` 只讀 `ep*/scoring-population.json`，沒有另造命中率總帳。新模式的 `--settle` 產出這份既有 consumer 可讀的 canonical，verify 重新從官方價格原表計算並核對。 |
| history | 原 `scan_biaotai.py` 的 `weeks` 是 scanner 執行紀錄，不能替不存在的掃描造一週。本票在同一 `tools/biaotai-history.json` 新增 `owner_ruled_cards`／`owner_ruled_results` 來源與 SHA 列；舊 weeks 完整保留。 |
| 安裝閉包 | 沿 `deploy/vm-runtime-manifest.json`／`check-runtime-closure.py`／`runtime-manifest.test.py`；更新兩入口 pin，新增 helper，469 files，沒有把 episode 原件混入 source manifest。 |

## 公開介面與必要輸入

```bash
node podcast/tools/freeze-published-calls.mjs ep66 \
  --source owner-ruled-card --owner-ruling R075 \
  --card /approved/ep66/card.html --card-sha256 <64-hex> \
  --roster /approved/ep66/roster.json \
  --official-list /approved/official-list.json
node podcast/tools/verify-published-calls.mjs ep66
node podcast/tools/freeze-published-calls.mjs ep66 \
  --source owner-ruled-card --settle --official-prices /approved/official-prices.json
node podcast/tools/verify-published-calls.mjs ep66
node podcast/tools/calls-stats.mjs --md --as-of 2026-10-31
```

`roster` 為 `{episode:"EP66", calls:[{code,name,order,quadrant}]}`，order 必須從 1 連續、代號唯一。入帳必要的前三欄為 code／name／order；開獎額外要求 quadrant，不能推測。PNG 另需 `--manifest`，其 `{episode,card_sha256,calls}` 必須綁同一原卡，逐列 code／name／order 核對；HTML 可直接核原件文字。原卡與輸入封存在 `ep<N>/owner-ruled-card/`，canonical 是既有 `published-calls.json`。不接受 `--force`，已存在者不覆寫。

`official-list` 是 `{sources:[{market,url,rows}]}`，兩市場必須齊備，URL 只接受上表兩個官方端點；未指定檔案時程式直接讀同兩個官方 API。`official-prices` 是 `{quotes:[{market,url,payload}]}`，payload 必須是 TWSE MI_INDEX／TPEx dailyQuotes 原表；程式核 URL、參數、完整年份／同窗日期、stat、唯一代號與有限正收盤值，不接受手填一張 code→price 表。

canonical 逐條記錄以下豁免，各列都為 `waived_by: R075`：`card-qa.config`、`card_observation_week_marker`、`card_finalization_gap_marker`、`scan_week_window_validator`。

`published_at` 留 null，`published_urls` 留空；`recorded_at` 為真實入帳時間。來源標記 `owner-ruled-card`／`owner_ruling_id:R075`／`excluded_from_formal_model_alpha:true`，不補事前契約、舊 preflight PASS 或平台發布日期。

## 真實原件重放

開發機原件與完整收據在 `/home/chenkuichen/app/jcv-podcast/.tmp/codex58/`：

- EP66 HTML SHA `b5cfad2f0324945cdb6a78e9a499d30d67c920513c84a2dd8e333cac57810357`；卡④順序 `6902／1714／6139／2439／3227`。
- EP68 HTML SHA `be5baef1133e8e585b49bc294406260865b54e746c45be024eb937d371d9dd4b`；卡④順序 `4979／6805／2355`。稿中 editorial 不進這份 roster。
- `real-card-final-replay.json`：以最終整樹及本票新鮮正式 registry／history bytes 重放，兩集 freeze／verify 均 exit0，EP66 `--settle`／既有 calls-stats exit0，舊 history weeks exact。先前版本另保留 `real-card-replay.json`／`real-card-final-verify.json`，不混作最終版證據。
- 官方清單用 Moli 取得，原回傳 `twse-moli.json`／`tpex-moli.json` 均 HTTP 200。TWSE 出表 `2026-10-30(Fri)` 1099 筆，TPEx `2026-10-31(Sat)` 897 筆，八個代號均存在。此為入帳時的代號存在性核對，沒有冒稱事前清單。
- 價格原表沿 Codex-30b 保存的 `scan-cache/mi_20261022.json`、`mi_20261029.json`、`tpexq_20261022.json`、`tpexq_20261029.json`；封包 `official-prices.json`。程式核回傳年份／日與 URL 一致。
- EP66 錄音窗為 `2026-10-22(Thu)→2026-10-29(Thu)`；按 EP68 r3 S12 的收盤價口徑重放為四中一失準，亞翔失準。這是 `owner-recorded-close-to-close`，不是除權息還原總報酬或原模型 alpha 驗收。此 r3 截止特例只屬 EP66；EP68 仍由 registry 算 `2026-10-30(Fri)→2026-11-06(Fri)` 完整收盤窗，不將 EP66 特例外推。

錄音原件：`podcast/review/drive-writing/ep68/20261030T121257644517Z/broadcast-script.md`，SHA `9c0d325e97014a245794bdee938ea96fcef40d650e926fc9c0cbbb67a6a59d5a`，S12。該原稿與卡面未改。

## 驗證

- mattpocock TDD：CLI／canonical／history／calls-stats 是 brief 已指定的 seams，沒有 stub 核心。`tdd-01`、02、03、04、06、07、08、09 的 red→green 原 log 留存。
- `focused-final.log`：freeze 全套、新模式、market-closure、finalization-gap，最終整樹 101/101 PASS。先前版 `focused.log` 100/100 另保留。
- `legacy-parity-final.log`：兩項 R075 baseline PASS。與已部署 `2931452a` 比 stdout、stderr、canonical bytes、公開鎖及卡 SHA 竄改拒絕。基線完整 SHA 另釘死；shallow CI 沒 Git 物件時移除新增入口後，也必須 exact 符合這兩個獨立基線 SHA。
- `closure-final.json`：PASS，469 files、missing／unshipped／hash_mismatches 均空。`runtime-closure-final.log` 2/2 PASS：manifest-only 十 lane／writer guard／feed synthetic verification，不是正式 native 驗收。
- CI workflow 新增本模式及舊版 bytes parity；CI 排隊不是測試通過，最多三次。

## Claude 審核與正式操作門

本票在 REVIEW_READY 交原件給原 Claude 主控，不自行加開第二個 Claude 對話、模型或製稿工作。審過才可正式寫入。`prod-preflight.json`／`prod-preflight-transport.json` 是本票新鮮唯讀收據：metadata 確認 jcv-dev／instance `6713727124463636319`／正式 project，shared-context revision116 PASS；EP66／68 published 與 EP68 scoring 均不存在；正式零寫入。

審核後 operator 須沿 Codex-49 控制器：刷新 metadata／shared check／原件與 pin；備份實際要改的三個 runtime files、manifest、雙 pin consumers、history 與新增檔存在性，完成還原包可驗性。只停原本需 drain 的 timer，等待既有 holder 自然結束，不 mask、不殺服務、不清鎖；feed／receive／試放 timer 不動。正式 registry／既有稿卡不改。

安裝僅為這三個 runtime source 與更新 manifest，兩個 manifest pin consumers 同步驗回；保留實際正式 config hash，不用 repo 內的示意 config 取代。再用核准原件依上列順序入 EP66、官方價格結算到 EP68、入 EP68 三檔；每步 verify PASS、history pin 與舊 weeks 保留、正式前後收據都齊，才能回報完成。硬失敗才依 Codex-49 原邊界回退；既有 cards exit4／舊 QA 差異是軟訊號，不自行回退或宣稱完成。

EP70 目前 registry 尚無，不手補，不在本輪 preview。rollover 後以同版 EP68 原件接新模式的正式開獎驗收；舊 `prepare-reveal-inputs`／scanner 的事前模型契約沒有因此改成接受此來源。探索時 `tdd-05-red.log` 證明舊 scanner 會略過 null published_at，該探索保負件、未修改 scanner 或假造 scan；不把本票 calls-stats 成功宣稱成舊 scanner／全節目流程驗收。
