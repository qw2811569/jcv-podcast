# 最後同版矩陣（準備件，尚未授執行）

Owner：原 Claude Cloud author；Root 給定 final commit／tree／source6／tests hashes 後才執行。現在容量窄修未接受，不得先開始。Root 接續負責 source pin、專用 CI 與真正 native；staging 維持關機。

沿前輪既有20-suite完整矩陣，不縮減原斷言，不以 selected case 取代完整 typed matrix：

```text
adapter
backup_streaming
capture
ci
ff_canonical
git_ff
git_undo
manager
marker_git
owned_lease
owner_observer
reload_backend
restore_canonical
systemd
trust
typed_restore_canonical
retire_activation
transaction
unit_load
unit_reference
```

每項執行 `python3 -I -B scripts/friday-operator/test_native_<name>.py`，使用凍結的 Root 整合樹（含最新 MEMBERS、fixture teardown、G1／budget），不是作者較早自己的分支。先核 source6／所有測試／SOURCE28／Native pins，再用前輪同樣的非0 owner1001:1002、clear-groups、最小 env 執行。沿原並行矩陣核 backup／原 FD 行為；原件進全新目錄，不覆寫前輪。

Node：先記錄既有真正 Node executable、version 與該 owner 的可執行性，再在最小 PATH 包含它的實際 bin。不得讓 `env -i PATH=/usr/bin:/bin` 意外遮掉已安裝 Node；也不偽造 binary、放寬 Node gate、改production或假 native bus。

逐 suite 保存 exact argv／UID:GID／開始結束／exit／ran／fail／error／skip／raw SHA。20項 source6／test hashes 首尾相同；SOURCE28 bytes／nativeAllowed:false／formal:false 原樣。保留 typed 全套及 backup 負例，不把多個版本綠燈合計。

NativePrivate／StagingServicePrepNative 的真 root／owner user-manager／staging要求若在Cloud不滿足，要保留其真正失敗及精確測試名稱，不能改skip或合成pass。Portable與此環境缺項分清；真正同版專用CI及native補證仍由Root執行。原run-checks.py及M1/Friday/Bug45三個Node入口在原CI四jobs同tree完整跑，不以這20套代替。

Done：交來源seal、全20項收據與raw、精確已通項／失敗項／環境缺項、typed耗時、backup與FD結果；commit/push報告至原Cloud author branch供Root回收。Root的CI凍結來源分支不得因報告／log再改tree，後續證據另存。尚無 final freeze ID，這份不是開始信號。
