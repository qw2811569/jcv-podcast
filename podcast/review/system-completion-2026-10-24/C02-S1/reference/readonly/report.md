# C02 generation／fresh fencing／formal authority 唯讀查證

結論：**有尚未實作的 generation-aware consumer 接線與 fresh fencing；不能只靠 C14 repin／CI 關帳。** 現有 source-trust／immutable snapshot 不必重做。正式 authority 採用與 native end-to-end 另有未驗部分，本報告不宣稱正式休市來源已核完。

原 Pi thread：`05a23126-0698-47a3-a147-e0cd01493812`，由 `cloud/pi-calendar-b-r1-native.json` 與 `cloud/pi-calendar-I1-native.json` 的真 `structuredContent.threadId` 讀回。原窄接受：`cloud/C02-I1-root-acceptance.json`／`C02-I1-pi-review.md`，只接受來源信任、immutable snapshot、static10/23→10/22；四項 remaining 沒有被撤銷。

## 真 source 路徑與已存在保護

| 路徑 | 已實作 | 未接上的責任 |
|---|---|---|
| `prepare-research-mainline-calendar.mjs:281–291` → `closure-witness.mjs:112–151` | opt-in CLI 有 exact manifest SHA、雙市場原件驗證、append-only generation；鎖內重驗，無 mutable latest | 正常 `--write` calendar lane 沒傳 closure pin；沒有為當集 durable authority 指定 generation 的 caller 契約 |
| `closure-witness.mjs:159–172` → `market-closure.mjs:17–20` | 每次 **reader** fresh 重驗 raw/annual/text；遞迴 frozen snapshot＋WeakSet 身分；clone/thin 拒絕 | adapter 只認已讀身分，後續用舊 snapshot 時未再次驗磁碟來源；尚無跨 consumer／mutation boundary fresh fence |
| `market-closure.mjs:10–22` → market-pack／intake／scanner／reveal 等 | static map 已有10/23→10/22；主要 caller 有 closure-aware 日期分支 | production caller 只傳 date，沒有 closure generation pin；不能把 static map 或程式 SHA 當原件 generation |
| `prepare-research-mainline-calendar.mjs` normal lane → `research-mainline-job.mjs:209–234,507–523` → `research-mainline-strategy.mjs:240–326` | annual raw parser 私有 brand、SHA、year；job 的 window_key 綁 annual SHA，buildIssuance 再核 annual bytes | 仍是既有 annual-only v2/v3 authority；未消費 source exception generation，無法代表臨時休市。保原政策，不直接擴改其 parser／legacy execution 語意 |
| `trading-checkpoint.mjs:59–93,199–259` → `build-cowork-brief.mjs:2230–2269` | annual CALENDAR explicit path/SHA/year pin、required_inputs一致、讀時查 SHA，晚到 calendar 不換綁 | brief／checkpoint 只 pin annual，沒有 closure bundle generation／fresh fence；相同10/23可能與 static closure 判斷不同 |
| `editorial-intake.mjs:445`／`check-editorial-intake.mjs:440,523`；`run-slot.mjs:664`；`prepare-reveal-inputs.mjs:40`／`check-research-mainline-strategy.mjs:426` | 已有 static closure 日期與最後完整日檢查 | 相同日期來源不是同一 generation pin；本次只 trace，未假稱全 writer race 已驗 |

精確 grep 原件：`producer-consumer-symbols.stdout`、`production-consumers-filtered.stdout`、`annual-consumer-pins.stdout`、`checkpoint-pins.stdout`；argv/exit 在 `trace-commands.json`。bounded scope為本表主要 producer／consumer，沒有用 graph absence 推斷完整性。Graph generation2026-10-07，18 paths核 coverage：tools excluded、contract missing；已讀當版 source／rg，未 reindex。

## 具名原件：1正例＋3反例

`counterexamples.json`：Node **v24.13.1**，真 node **exit 1**；stdout2846B，SHA `3e016a1c59b0754741bc7256ff0439a965cca24808d3243451295ac8436ee282`，stderr0B。這個 exit1 表示三個未完成契約被實證，不是 harness setup fail。

真既有 closure fixture 搭建在本輸出下 exclusive scratch；official audit 原 bytes 與 annual SHA `7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117` 未改，沒有補10/23 annual row。真 `prepare-research-mainline-calendar.mjs --closure-manifest ... --expected-sha256 ... --bundle-root ...` child **exit0**；append→read→adapter 成功，generation `cb86cf12378be54f405abe62502fcdb2dd1d8a9a39a1a38d4dc617ed9fa65c1f`，snapshot frozen。完整 child argv/output/exit 在 `producer.*`，scratch已刪。

| case | Expected | Actual | 證明界線 |
|---|---|---|---|
| C02-PIN-01 | 已知全日休市的台股收盤觀察應拒絕或 `CONTRACT_AUTHORITY_REQUIRED` | 真 checkpoint normalizer 接受 `2026-10-23(Fri) 台股收盤觀察外資買賣超`；僅 annual ref，generation=null；同時 static closure 回最後完整日10/22 | 真 normalizer／calendar reader；不是完整 audience schema gate或正式發布 |
| C02-PIN-02 | 新前向 authority 消費臨時休市後應出10/22或具名拒絕 | 真 mainline resolver，selection10/16＋既有v3 annual，回 entry10/19、exit10/23 | 是 job 會使用的 resolver 行為。**不要求改這個 legacy 純 resolver 的 annual語意；需在新 authority 前門接例外或拒絕**。未跑完整 issuance |
| C02-FENCE-01 | 消費前 fresh fence 不得接受已漂移來源 | own scratch raw加bytes後，fresh reader拒 `SOURCE_RAW_HASH_OR_SIZE_MISMATCH`；先前讀取的真 branded snapshot 仍被 adapter 接受 | 確認舊 snapshot 不是 fresh證明；不是重開已通 immutable-memory缺陷，也不是整個 production writer race 證據 |

重現命令：`/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node podcast/review/system-completion-2026-10-24/C02-remaining-readonly/counterexamples.mjs`。這是診斷 snapshot，不是要求未來把 legacy resolver 改到此診斷全綠；新前門 Done 見 proposal。

執行瑕疵保留：第一次 fixture loader漏 `auditPath`，exit2原件為 `setup-1.*`；修自己的setup，未改產品或assert。第二次Node完整輸出已留 `run-2.stdout/stderr`，但 controller metadata writer遇 relative_to錯誤，Node exact exit 未留，因此不推定；為取得必要真 exit 才第三次重跑。run-2 child producer檔被最後正式probe覆寫，其counter raw仍保留；不宣稱所有prototype child原件完整。最後正式probe的producer/counter完整原件與exact exit均保全。

## C14 能關與不能關

`c14-pin-observation.json`：當版 manifest 裡 closure helper、market-closure、calendar producer、trading-checkpoint **4/4 path/SHA exact**。這四項目前不需補碼或再改pin；root最後固定新 H2 後仍需依 C14 做同樹 runtime closure／selectors／required CI/readback。這只能證明部署來源包含該碼，不能產生 episode generation pin、fresh fence或正式日曆 authority。

C14 worker已另行釐清 hybrid quadrant renderer本來closure-aware；失敗來源是其shared fixture沒設 `scan.metadata.market_as_of_date` 且filter清空DAY-only rows。**不把那個fixture問題算成本報告第四個production缺陷**，本票不碰 renderer／C14 fixtures，不造10/23行情。

## 真 native／正式才可關的部分

1. root的fresh官方readback放 `C02-official-readback-20261024/`；本worker沒有重查網路。root說年度表有10/26、TWSE popup索引有10/23通知，但未取得TPEx直接notice；TWSE索引／TAIFEX／券商不能代TPEx原件。需真正雙市場 raw、可驗正文、發布／取得時間、annual raw與expected SHA形成正式producer可讀輸入；fixture與先前audit bytes不冒本輪native receipt。
2. current contract doc明寫 source-only待正式採用。既有 v2/v3 的閉合schema與annual raw不可由工程 fixture默改。新authority／version與前向適用邊界需root/Pi先審；不相容路徑回`CONTRACT_AUTHORITY_REQUIRED`，不重簽歷史發行或補合成annual row。
3. adopted同generation實際穿過正常排程、market-pack completeness、intake/scanner/reveal/mainline/brief/freeze與最後寫入前fresh fence；跨process原件漂移須在下一mutation前停止。需真native/readback；本機scratch只能關source行為，不能signednative/formal。

最小票／明確所有權／Done命令：`minimal-work-order-proposal.md`。本worker沒有派Cloud/Pi/Claude、CI/VM/API，沒有改任何production或他人原件；`source-preservation.json`列23項前後SHA。
