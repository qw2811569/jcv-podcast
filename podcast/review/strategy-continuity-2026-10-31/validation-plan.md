# 策略驗證與未完成門

執行位置：開發機的 release base sparse worktree；本線所有 temp／log 在 `.tmp/codex55/work/lane-5/`。完整原 log、exit、argv、cwd 見 `commands.jsonl`，無 CI／npm test／live market fetch。

| 命令 | 本輪結果 | 能證明的範圍 |
|---|---|---|
| `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s podcast/tests -p test_backtest_biaotai_q34.py` | 首次 exit5，sparse 遺漏 verdict fixture；補 exact baseline `ep*/verdicts.computed.json` 後 exit0，10 tests | 只回歸 EP40/42 固定規則；兩次 log 都保留 |
| `node --test podcast/tools/strategy-evaluation-loop.test.mjs podcast/tools/strategy-evaluation.test.mjs` | exit0，66 tests | 原 legacy／cohort issuance 合約，不代 A3/A2 真結算 |
| `python3 .tmp/codex55/work/lane-5/patch-replay.py` | temp overlay 兩個新測試 baseline exit1→patch exit0 | 原模組 normal legacy 與 A3 dry-run scope；合成 fixture 明標 |
| 同上 strategy focused 命令，temp overlay patch＋baseline exact CLI | 修正 harness 後 exit0，68/68 PASS（`strategy-patch-closure-fixed.log`） | 同版兩個新測試及原66項閉包，不代 A3/A2 真結算 |
| `git apply --check podcast/review/strategy-continuity-2026-10-31/strategy-restore.patch` | exit0，未 apply 產品 | patch 只涉及 lib loop 及相應 tests |

審查 patch 前先執行 `sha256sum podcast/tools/lib/strategy-evaluation-loop.mjs podcast/tools/strategy-evaluation-loop.test.mjs`，與 design 的 input-sha256 比對；base 不同或 SHA 漂移拒收，不自行套到新的整合 tree。首輪 patch focused 閉包 68 項中 66 PASS、2 FAIL：CLI symlink 使 `import.meta.url` entrypoint guard 不執行（help 空白／future CLI exit0），屬本線 harness 缺陷；原 log `strategy-patch-closure.log` 保留。已將該 CLI 改為 baseline exact bytes 的具名實檔再驗，其餘 overlay symlink 僅暫用 baseline，不是另一份 canonical；交付後由本線退休，不留可寫 shared authority。

後續完整 consumer 尚未執行，不能列 GREEN：

- 正常例：兩個非空且不同的 frozen A3/A2 roster、原官方 raw fixture、同週窗／benchmark，從真 producer 到新 outcome→新 ledger→report/checker，原 legacy ledger before/after exact。
- 缺官方 outcome：PENDING，0 informative，不創造 0%／失準；reties 沿原帳，未知次數不算零。
- 第二次執行：同 identity／同 raw bytes noop，ledger 長度/hash 不變；同 identity 不同 bytes conflict。
- wrong experiment／arm／issuance hash／window／roster／source drift：全部拒收，兩個 ledger 均不變；coordinated re-sign 也須 raw 重算一致。
- no_position、no_divergence、未到期、typed incomplete 分母正確；MISSED_ISSUANCE 不冒 informative；真 crash recovery 另驗。

預期未來命令（目前模組不存在，NOT_EXECUTED，不能拿 missing import 當 TDD RED）：`node --test podcast/tools/strategy-a3-a2-settlement.test.mjs`。新票先寫上述行為 assertion，建立完整 producer fixture 後才作真正 RED/GREEN。新增官方 fixture 由原 owner 提供既有 bytes，本票不重新抓行情。
