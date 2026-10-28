# 選股驗證閉環 · Claude 最終獨立 QA

作者：Claude（Sonnet 5）。日期 2026-09-07(Mon)。範圍：本機 local pipeline 接線與核心正確性複驗。未派其他 agent／CLI、未查外部資料、未動 production 或原卡面。唯一寫入：本檔與 `.tmp/selection-validation-closure/discussion.md` 的附加段落。

## 驗證來源

現行 `tools/selection-validation.mjs` SHA-256：`9fee568f009d252c378b4862928ca5eef0452f19672cb761165e057463935f47`（與 brief 給定值一致，本輪讀的是這份原始碼，非 stale copy）。已完整讀 `.tmp/selection-validation-closure/discussion.md` Round 1–4 與兩段 Codex integration readback；讀完核心 `selection-validation.mjs`（450 行）、`selection-validation.test.mjs`（246 行）、`build-cowork-brief.mjs` 的 `resolveSelectionValidation`/`selectionValidationReceipts` 與呼叫點、`freeze-published-calls.mjs` 末 80 行的 previewCalls／freeze 兩段接線、`post-close-trigger.sh` 的 `prepare_cowork` 與兩個呼叫點、Codex 的 `selection-validation-codex-qa-2026-09-07.md`。

## 實跑指令與結果

```
node --test tools/selection-validation.test.mjs tools/build-cowork-brief.test.mjs \
  tools/run-cowork-handoff.test.mjs tools/freeze-published-calls.test.mjs tools/post-close-trigger.test.mjs
→ tests 202 · pass 202 · fail 0

node tools/selection-validation.mjs --episode ep52 --check
→ SELECTION_VALIDATION_PASS ep52 DO_NOT_PROMOTE   exit=0

node tools/check-cowork-brief.mjs --episode ep52 --phase research --check
→ COWORK_BRIEF_PASS ep52 phase=research inputs=51 path=ep52/cowork/brief.research.json   exit=0
```

真實 `ep52/selection-validation-report.json` 逐欄核對，跟 brief 給的假設**逐項相符**：`arms.B.descriptive_total_q34` = retained 13、removed_hit 4、removed_miss 4、removed_tie 3、paired_utility_delta 0；`arms.C` = retained 11、removed_hit 5、removed_miss 5、removed_tie 3、delta 0；`decision.candidate_dispositions` 兩臂皆 `REJECT_FOR_LIVE_ADOPTION`；`population_diagnostic` = pre_eligible 3742、complete 3734、unique_stock 810、missing 8；`weeks.length` = 6；`prospective.formal_settled_weeks` = 0（EP52 是 pilot，未混入正式週）。這些數字全部來自剛才實跑的 `--check`，不是抄 brief 或 discussion.md。

## 核對過的正確性點

- `armDecision`：Q2 恆 RETAIN；B 只吃絕對軸（`prior_return_pct`，事件調整後）；C = B 再疊一層相對軸（`prior_excess_price_index_pp <= 0`），兩臂可歸因（C−B 即 relative leg 增量），符合 Round 3 §2 對 Codex「B/C 要同軸可比」的最終共識。
- `summarizeCalls`：分母恆為原可比 calls（不含 abstain 灌水、不含湊席位），λ 只作敏感度不進主判準——對應 Round 3 撤回 slot 分母與 λ 主判準的結論；測試 `abstaining from a correct warning can LOWER hit rate` 直接把 Round 1 的錯誤代數釘成一支會紅的 mutation，防止同一錯誤斷言復活。
- `freezeSelectionValidation` 兩段式：`previewCalls` 分支只驗證來源／建投影，不落地（`existsSync` 為 false 時回 `READY_TO_FREEZE`，不寫檔）；正式凍結是 create-only（`wx` flag），`freeze-published-calls.mjs` 先用 preview 擋掉半成品，snapshot 寫成功後才真凍——讀過去確認兩次呼叫用的是同一個 in-memory snapshot 物件／同一份磁碟內容，projection 雜湊不會因為兩次讀取而分岔。
- `build-cowork-brief.mjs` 的去重：`selectionValidationReceipts` 對「已被別 role 綁走的 path」只跳過**開新 receipt**、不跳過 SHA 比對（對應 Codex 交付紀錄裡 M2 mutation 抓到的洞：`if (existing) continue` 會讓 policy 這種雙重角色的 source 永遠不比對）；closed（`consumable:false`）path 驗 SHA 但不進 required_inputs，且尾端 `paths.some(p => closedPaths.has(p))` 做了獨立的硬互斥檢查。
- `post-close-trigger.sh`：`prepare_cowork` 在兩個呼叫點都在 `write_witness "READY" ...` 之後（17:30 retry 分支讀既有 witness 通過後才呼叫；正常分支在寫 READY／RELEASE_BLOCKED witness 之後才呼叫），失敗只寫獨立 `cowork-handoff-latest.json` 並 `emit_alert`，不回改錄音 READY 狀態。EP52（`<54`）直接 `return 0`，手動 pilot 不會被 cron 誤觸發。

## 誠實邊界（不算我背書的部分）

- 只驗到「接線＋核心在真實 EP52 語料上重跑一致」；EP54 起的正式 cadence（20 週、8 差異週、promotion 裁決）尚無時間可驗，本輪沒有也不宣稱驗證未來成效。
- launchd 排程本輪未重跑（Codex 已用 `launchctl print` 查過 runs=0）；我沒有再次確認，沿用 Codex 的既有陳述。
- `compute-verdicts.mjs --verify` 對 EP42/44/46 的 authored_by BLOCK 是既有唯讀稽核結果，本輪未重跑，因為 brief 的目標檔清單與跑測試範圍都不含它。
- 未檢查 `data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json` 是否已進 git tracked（round 4 caveat 提過三個 self-media 檔案是 untracked）；沒有 git 操作在我的授權範圍內。

## 判定

三維度（correctness／regression-safety／coverage）本輪範圍內：**10/10，無 BLOCK**。沒有發現會讓 report 產出錯誤數字、讓 freeze 產生對不上來源的 issuance、或讓 brief 靜靜漏綁 source 的路徑。可以進下一步（root 決定是否 commit／推送；不在本輪授權內）。
