# EP60 history：恢復 HELD

日期：2026-10-31(Sat)。本票不補寫 history、不重跑 scanner，不從公開名單反推全市場週行。

保存的 canonical scan 明寫 `validation.history_operation=skipped`、`policy_ledger_operation=skipped`，這比單純猜 `--no-history-write` 更精確。但完整 argv／stdout／原 history input SHA 未在有界原件找到。此標記只能證明這份輸出記錄跳過寫入，不能證明歷史上沒有另一輪 upsert 或後續資料搬運遺失。

`production-run-receipt.json` 是 2026-10-03(Sat)01:57 台北時間完成的 release 嘗試，scan-biaotai exit2、disposition BLOCKED。該 receipt 綁 scan SHA `d257bf6922aeafea8711836c37c7afaf1aebe0a8156cc7c4aab437c48465ce43`，與現存 canonical scan SHA 相同；證明失敗時記錄這份 scan，但 receipt 的 state=absent 且 exit2，不證明它由此輪產生或曾 upsert。scan metadata 的產出時間為 2026-10-03(Sat)00:11:12+08:00，原週界 2026-09-28(Mon)–2026-10-02(Fri)，price_start 2026-09-24(Thu)。

scanner 原碼 7107–7110 先存 scan，7112 後才根據 flag 組完整 week_record，7193–7209 依 episode＋start＋end upsert，7216 才印 `[history upsert]`。scan 存在不等於 history 成功。歷史 scan 的 source/version 文字不是原 scanner bytes SHA；不能把現行 scanner 當原版。EP60 後來的已發卡補登記有原本人窄例外，仍不構成當時正常 finalized issuance 或 history。

本地 release history 13週、正式 Codex-35 舊 receipt 14週（多EP64），兩者都缺 EP60；正式 history SHA 為 `df5232c78020072c11d851692735a4171ff418cbae39c091fa694d9f2ca26e14`。正式 bytes 本票未取得，只接受既有 owner receipt；不能拿 release history 當正式套用目標。

## 為何 patch 暫不提供 data hunks

72個 source cache 原絕對路徑均不可讀；source-audit 保留逐項 SHA、路徑及本輪可讀狀態，未把不可讀等同整個 filesystem 絕無副本。原 scanner stdout、完整命令、history input SHA、原 week_record bytes／upsert receipt 都 UNKNOWN；只有 scan／frozen／forecast／published 不能完整重建 history 的原語意輸入，且 selected-prefix preflight=PENDING。`ep60-history-restore.patch` 明標 WITHHELD，無 diff hunks；`git apply --check` 預期非零，這是阻止誤套的負件，不能當有效修復 patch。

## 原 owner 必須提供的最小唯讀封包

1. 原 EP60 week_record exact bytes＋SHA 與其 producer execution 綁定；或原 scanner Git/blob SHA、完整 argv、原 history／called_in input、全數 raw bytes／policy／calendar／publication proofs，足以離線 exact replay。已有晚到補登記不倒認當時已知。
2. 原 scanner stdout/stderr、exit 與 upsert／atomic write receipt。若只能證明 skipped，就保持缺件，不能捏造成功。
3. 現正式 history exact bytes/SHA、四份 EP60 canonical exact bytes/SHA；native summary 不能替代套用前 CAS input。現有 receipt 的正式 history SHA 若已漂移，要由原 owner 提供新封包，不讀 token、不由本票查正式。

資料齊後單集方案：以原 schema 保留 top-level／called_in、所有其他週 object；僅加入來源綁定的 EP60 原週行，identity 同 episode＋week_start＋week_end，任何同 episode 異週界或同週界異episode衝突拒收。恢復紀錄另存真實 recovery 時間／來源 SHA，不能改原 generated_at 或 published_at。相同 row 再跑 noop；不同 row 拒收。先產候選與精確 unified diff、逐檔 SHA、第二次 noop／drift 負測，再交 release owner 原受控 install／rollback。未證 EP69 正常 consumer 被此缺行阻斷，因此仍 P1。

不新增 authority 複本、不修改 Codex-56 scanner／calls；若需 importer，交原 owner 具名獨立模組／API 提案，另票同版審查，不把本票 stub 擴成正式能力。

## 本地精確輸入 SHA

- `podcast/ep60/biaotai-scan.json`: `d257bf6922aeafea8711836c37c7afaf1aebe0a8156cc7c4aab437c48465ce43`
- `podcast/ep60/frozen-calls.json`: `cdd844dc923a753962f3d5078906b19c08d410cfb65aef77349c6b1d557309c2`
- `podcast/ep60/forecast-contracts.json`: `6b1c2cc96f3d11fc685026a4966f75526fddc6bd85655e880c8b0a0ba9be7fb4`
- `podcast/ep60/published-calls.json`: `4dd904fc336672fb75251b885034941b04d9890d43edaba2b72e964cf86566f9`
- `podcast/ep60/production-run-receipt.json`: `a2dcb7e9d71e8c51e2239ab529b998dcddc43fe989e7008f84efe0ae5a5a68d1`
- `podcast/ep60/selection-first-pass.json`: `d257bf6922aeafea8711836c37c7afaf1aebe0a8156cc7c4aab437c48465ce43`
- `podcast/tools/scan_biaotai.py`: `437daeedc03c46578922db27ee93ac30b18d9c65dc9bb6b8c8c51ced083cf228`
- `podcast/tools/biaotai-history.json`: `3ff378821a6cbe7d1bd7b731989bc4b5493ebea0be6ab7f2058e5607352359e2`
- `podcast/tools/biaotai-policy-ledger.jsonl`: `d8f32c71163259210478ead3c7c6752b1a5d8974efdee2910f47f1919574c626`
