# Native rollback：完整觀察與可回復狀態的契約問題（待審，未改程式）

候選 commit: 268dd88997ba58ff697840e27b9431795cc2e969
原 synthetic SOURCE／28來源保持 exact，native 不可部署。

## 已實證反例

private-timer-lifecycle-probe.json 是本機 uid1001、真正 dev user manager 與 sd-bus 的私有 transient timer；非正式／staging，也未經 root-owner child，不能代完整 NativeSession。獨立 RefUnit 保原 timer 物件在 Stop/Start 間不被 GC；兩次各自 subscribe-before-job、JobNew/Removed、returned job path/id、done 與雙 properties readback 成功。只動 UUID timer/service，最後兩者 not-found/inactive。原 ActiveState/UnitFileState/SubState恢復，但 InvocationID改變。原Capture語意保留 unitProperties，native_adapter.restore/_recover最終直接與release.baseline完整semantic相等，故必拒RESTORE_BASELINE_MISMATCH。官方API的InvocationID為readonly；無法把舊 activation identity指定回去。

## 原契約下的立即結論

保留全部Capture與proof，該情況只能HELD；不可刪InvocationID、採fresh Capture當baseline、reset originalExpected，或以active/enabled等價冒RESTORED。這是具體驗收矛盾；不把121 component tests當engine完成。現有ff/backup/WAL/inode undo仍另有可修缺陷。

## 可審的最小設計選擇

A：維持原實作的「最後完整等於原baseline」。授權前靜態拒任何需要Stop/Start或更動啟用symlink的計畫；所有無法原identity恢復的交易不得開始。這可維持原契約，但不能交付本次Friday需要的timer切換。

B（主責建議，尚未實作或授權上線）：保留原Permit/Capture/phase/proof schema及完整actual==independently-predicted Capture。每個undo仍由原sealed apply outcome反序導出；檔案bytes/mode/owner/dev/ino、Git ref/index及foreign rows精確恢復。timer的功能設定須回原值；新InvocationID、manager派生的到期時間只能來自本次undo自己matching job的固定完整proof，由root typed predict逐欄推導、全量actual比對，保留舊ID/新ID及原sequence對照。不得忽略欄位／採整個helper Capture／容許foreign事件。若LastTrigger等變化無法證明本次owned causal job，仍HELD。最後與「由原baseline加逐筆受證owned activation結果投影」的恢復目標完整比較，不能直接指定originalExpected。

需要判斷B是原計畫「只回復該transaction自身變更／同一完整Capture逐phase」下合法的typed projector補全，或是需要先修改已審native rollback驗收契約的產品範圍變更。無論答案，主責不自行放鬆現行comparator。

## 若B可進設計的施工界線

WAL／inode custody必須先完成：durable bounded backup+原物件同FS hardlink；root only sealed history replay；所有prepare/apply/undo都走intent→barrier→mutation→typed predict→barrier→durable outcome。FF須先核完整target/ref/index/tracked paths；禁git reset --hard。systemd enable/disable symlink與directory須以原物件CAS持久保存；reload需驗loaded pins而非exit0。無outcome、foreign marker、expiredPermit、lostFD、inode replaced、foreign manager事件一律HELD不覆寫。完成後才有完整NativeSession真Git/FS正例，再走同版CI、D1以及所需真跨family審，不由root/Pi同family簽代。
