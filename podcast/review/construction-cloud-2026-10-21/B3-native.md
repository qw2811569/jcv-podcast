# B3-native 原生交易邊界施工簡報

## 環境與基線

- Cloud 原生 `pwd`：`/workspace/jcv-podcast`；host：`945ea0d25564`；repo：`/workspace/jcv-podcast`。
- 開工 HEAD `59a09c661ab1e73d57a37801ae4f432f3f924e49`、tree `1f4ce954ed3161def9f58813cb5584c9ec8ee2d5`，符合派工來源；此 checkout branch 顯示 `work`，沒有冒稱 `jcv-code-dev`。
- 此環境沒有 graph MCP；未聲稱查過圖譜，也沒有 VM/GCP/Notion/Telegram/外部 checkout 操作。
- 原 `SOURCE.json` SHA-256：`6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae`；原 28 source 差分 byte count 為 0。

## 先定義的設計

### Trust

`TrustedIssuer` 是建構期注入、固定 root/Pi 兩把至少 32-byte key 的 verifier。Permit 沿用封閉欄位，綁 source subject、當下 Git tree、完整 plan digest、CI subject、release、發證與期限；兩簽以常數時間驗證且最長五分鐘。plan JSON 不能帶入 issuer、runner、uid 或 trust root。正式 CLI 刻意沒有 credential/runner/module/shell 選項；未接上主機 root/Pi wiring 時一律回 `NATIVE_TRUST_WIRING_NOT_PROVISIONED`。

正式交接方式：root/Pi 應在主機受保護 launcher 內建構 `TrustedIssuer`/`NativeSession`，針對同一 `_binding(plan)` 各自簽核；CI subject、release 與 source subject 均由 launcher 固定，不採用 request 自述。此次沒有收到正式 key 或簽字，因此沒有宣稱正式核可。

### Capture

`capture_full()` 每次重新釘 source manifest，並收 HEAD/tree、index bytes digest、tracked、dirty、untracked、ignored、repo 至 `/` 的 ancestor uid/gid/mode、runtime lock、config、所有 tracked 檔 owner/mode/content、unit/timer 欄位、kernel uid/euid 與 transaction lock。Capture subject 是完整主要觀測的 digest，而非呼叫者 supplied baseline。

### Phase

apply 前取得真 `flock`，每個 operation 都由 euid 0 parent fork 固定 owner uid child 執行；child 前後檢查身份。每一 phase 後重新做完整 capture，並只准本交易的 worktree delta；HEAD、index、source 必須仍與初始 Capture 相同。unsafe/symlink path、Git reader/config failure、source drift、lease loss、permit 過期/缺簽均 fail closed。

### Rollback

每一 operation 先保存 bounded 原 bytes/metadata，並在成功後記錄 new row。partial failure 逆序 CAS rollback。顯式 `restore(transaction_ref)` 只接受本 session 已完成 transaction，逐檔要求 current row 等於該交易 new row；若後來有人修改則 `ROLLBACK_CAS_REFUSED`，保留後來內容，不盲蓋。

## RED 與修復紀錄

1. 初次 `python3 -I -B scripts/friday-operator/test_native_adapter.py`：exit 1，0 tests；動態載入未先登記 `sys.modules`，dataclass 拒絕。修復 loader identity。
2. 第二次相同命令：exit 1，Ran 5、errors=1；JSON round-trip 後 Permit 成為 dict，production entry 的嚴格型別拒絕 `PERMIT_TYPE`。修復 entry 只以固定 `Permit(**document['permit'])` schema 還原，沒有放寬 verifier。
3. 修復後相同命令：exit 0，Ran 5、OK；正例由同一 `native_entry.main` 在私有真 Git/FS/flock 完成 apply + restore；反例涵蓋壞 Pi 簽、過期、unsafe path、未接 production trust、CAS 後來修改保全。

## 驗證與限制

- `python3 -I -B scripts/friday-operator/test_native_adapter.py`：exit 0，5 tests，0 skipped。
- `python3 -I -B scripts/friday-operator/run-checks.py`：exit 1；原 suite 在 root-only Cloud（gid=0）命中既有 `NONROOT_SYNTHETIC_GROUP_REQUIRED`，Ran 5、errors=3。沒有改原 gate、加 skip 或放寬它。
- 本機實證僅限私有暫存真 Git、真檔案、真 `flock`、真 fork/kernel UID。沒有 systemd/staging/native VM 證據；正式 issuer keys、root/Pi 同 subject 簽字、正式 owner uid 與 host release wiring 尚待 root/Pi 交付及驗收。
- 沒有 Claude/Pi 實際差分審查證據，故不冒稱跨模型審核完成。
