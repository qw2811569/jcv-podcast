# B3 未完成：保留 native 拒絕邊界

本版僅提供來源完整性、原 Capture 結構驗證與無副作用拒絕證據。不是 native operator 工程完成，也沒有 staging／正式驗收。所有 CLI mode 都 exit 2；inspect 只讀 source，不讀 plan／release、不取 metadata／unit／Capture。

`authorize()` 不回 Permit；`capture_full()` 不回殘缺 Capture；`execute()`／`restore()` 在任何目標讀取、backup、lease 或 mutation 前拒絕。原 Permit 的 `bindings/expires_monotonic` 與原 Capture 五欄直接載入原 bytes，未新增較鬆 schema。結構驗證接受 SYNTHETIC 完整 fixture，只表示原 validator 接受結構，不證副作用範圍已完整觀測，亦不准交易。

必須由 root 定案／審核的缺口：

1. 新 tree 的 trusted issuer／簽名驗證來源、同輪雙簽有效期限／撤銷與完整 request 欄位。R13 Plan target=`0e84d230`，collector／R18 parser target=`34975bb`，不能從其中一份推造新交易 plan。原 parser 永遠 `deployAllowed:false`，其 evidence 不是 Permit。新 source/plan/CI subject 尚無真獨立簽名，本輪禁止 dispatch，Claude 額度耗盡。
2. 受審 root-parent→owner mutation dispatcher 與正式 checked lease。原 runner 在 dispatch 前拒絕 mutation；原 OwnedLease 只准 SYNTHETIC 私有根。不能藉傳入 runner／旗標切換授權；正式 marker／flock token、fd/inode 身分、失效後保留規則要同時釘選。
3. 同一完整 Capture 的原生 phase contract。原 collector 明確拒絕 native phase；journal／CaptureGuard 的成功線只准 SYNTHETIC。Git filter／外來 index 防線必須先於原生讀取；完整 root proc/cgroup/units/dropins/config/alias/runtime scope 與原始 raw index 私存不能縮減。fresh 只能對照同一 independently predicted Capture，不能作新 baseline。
4. 各 phase 的 checked lease＋Permit/source/tree barrier、精確 own-effects journal／CAS backup readback，以及部分失敗時無法證明狀態的停止規則。`restore(transaction_ref)` 缺受信 locator 與 own-effects 證明；固定 CLI 三欄沒有已定義的 transaction locator。不得把 release path 當 transaction 或 blanket restore runtime。

`NATIVE-SOURCE.json` 枚舉兩個候選 production 檔與實載三個原契約模組；另釘 SOURCE.json 及全部 28 原件。這是本地一致性，尚無 C1 外部 runtime manifest pin／CI membership；測試與本 note 不冒 production source。Python／stdlib 由執行環境供應，不在 repo bytes 閉包。

私有真 Git／檔案／flock 案例證明拒絕後增刪改、ignored 父路徑、外來 index／marker／lock 保全；它們不是 native mutation／rollback 正例。原回歸的成功交易仍為 SYNTHETIC 外部服務替身。新入口沒有通過 native 契約簽核；root/Pi 一次審查待交接，本輪未呼叫模型或造簽。設計若退件，停在明確缺口，不再自動包 wrapper。
