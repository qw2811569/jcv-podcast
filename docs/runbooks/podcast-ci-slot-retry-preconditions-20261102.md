# R27：PR #39 雙slot重試前置

核對：2026-11-02(Mon) 03:37:42 +0800（Asia/Taipei）；release 固定為 `962237cde1241fa0ecbf9797c502176628bec8bc`。G10 只交文件，舊 PR 關單由原 Claude 決定。

目前仍是 `ROLLED_BACK_V0_C2_REJECTED_RECOVERY_PROVEN`；雙slot native不接受、效能不接受。本票只整理既有source與前置，不改CI VM／本機controller、不送trial、不清HOLD。CI VM變更留O03，由本人＋CI/P2 owner審具體操作。

## 既有對應物與負件

| 原件 | 已知事實 | 不可推論 |
|---|---|---|
| [PR #39](https://github.com/qw2811569/jcv-podcast/pull/39) source head `e1dee9d3a5b36511324ab3508668ebb7fb7e537a` | `48fed28a`限制每輪註冊一slot、deferred不HOLD；`1ce8f61f`修inactive slice `[not set]`；`e1dee9d3`把runner config放每job scratch，bin/externals唯讀。Codex11離線43/43＋shell語法已過。 | 舊PR body仍主要記1ce8，不能當e1dee已native裝驗或雙slot可用。 |
| Codex8r3、[負件留言](https://github.com/qw2811569/jcv-podcast/pull/39#issuecomment-6493004876) | v1 apply後inactive MemoryCurrent ValueError；run40848994870／40848994604 queued、無P3 started；回退被foreign-HOLD規則擋。 | 不是兩個job同時跑成功，也不能將這兩次dispatch從帳上刪除。 |
| Codex10r2 [回退留言](https://github.com/qw2811569/jcv-podcast/pull/39#issuecomment-6495760716)、receipt C1 | v1→v2 apply1，C2等10分鐘缺 `JCV_p2_PARALLEL_READY`／`JCV_VISUAL_FENCE_END`；新trial dispatch0。verify exit2後v2→v0 rollback1、stop2/CAS2，回退C2超集與P1 job123291187056 started成立。 | 只證恢復v0；P1 started不代完整job成功，新trial0不代表整體歷史dispatch0。 |
| Codex11 diagnosis C2 | serial在P2 network同步restart附近斷續；回退boot同段正常。沒有loaded/drop-in/job queue/wchan原件，特定deadlock根因UNKNOWN；P2未引用P3 template，不能由After/Requires猜循環。 | 沒有FAILED不等於ready、沒記錄不等於沒執行；不得直接略過network或改marker assertion求綠。 |
| 共用CI_ACCEPTANCE revision121 C0 | 最後雙slot狀態仍回v0、nativeAccepted=false、C3 PROVISIONAL。Codex61已撤200h額外cold-wake限制，236.5h每UTC月告警保留。 | 200h不再列卡點；撤政策不代雙slot功能／效能、CI現值不冒稱本票新查。 |

以上原件絕對path、bytes與SHA見[機械收據](podcast-old-pr-map-20261102.json) C0/C1/C2；Codex10r2 receipt的歷史VM規格／metadata僅當原輪快照，不複製成目前環境權威。

## 單條正常鏈與交接前置

CI/P2 boot producer（network unit＋install腳本）→完整C2 baseline markers及原生rules→P3 controller fresh capacity→guest單slot registration→v2/e1dee受審scratch／unit→兩個真job overlap→逐slot cleanup→原生資源／peer不干擾→自然idle30。先接通這條真鏈，離線拒絕測試不能替代正常運作。

| 前置／Owner | 現有對應物 | 下一份具體原件／Done | 拒絕／停點 |
|---|---|---|---|
| P2 boot卡點／P2＋CI owner | Codex11 diagnosis、`p2-install.sh` network restart、既有startup marker collector | 先保存當時serial/journal／loaded unit與drop-ins／Job/After/Before/Requires／PID-wchan。若採一次 `restart --no-block`＋monotonic deadline診斷方案，僅owner另封source票；job完成、active/exited、Result=success與UID網路規則全讀回才進C2。 | 根因仍UNKNOWN時不寫deadlock已修；不取消foreign job、不用殺client證job已停，不放寬marker。 |
| source與operator封版／CI＋P3 source owner | #39 e1dee及既有operator60006dd4／collectors c50032b7 | 重核e1dee五檔delta、每job config可寫／binary RO／同filesystem與cleanup lease；封新bundle/template/controller/guest/pin同包，交Claude/P1 exact接受及可review diff。 | 原gate只接受1ce8，不是e1dee授權；不得套舊SHA、token前半驗、或改P1/P2/P4 owner檔。 |
| 原額度／Claude＋O03 owner | codex7b/8r3/9/10r2 receipts及phase2-review.json | 列原apply/stop/CAS/rollback/dispatch/preflight用量、舊授權原文與剩餘；未知維持UNKNOWN。新O03包含新head／具體命令上限／失敗停票／回退界線，才可執行。 | 不把本G10的0native操作當原票剩餘0耗用；不重置舊cap，不直接重跑原apply。 |
| fresh前門／CI owner，O03授權後 | 既有shared-context check、quiet/CAS/serial operator | fresh核host/project/metadata、P1/P2/P4與legacy/slots quiet、所有HOLD、before bytes/keys、local四檔、備份；C2需新boot ID、marker baseline超集、無FAILED與真rules。 | source未受審／外來漂移／不quiet則停；只准核准兩metadata key與P3檔，不能改共用wake／foreign HOLD。 |
| v2真job／CI＋P3 owner，O03授權後 | 固定pair兩ci-trial refs及既有collector | 凍結兩workflow/head/tree與序列基線；新v2 source actual installed及C2過後，只按新額度dispatch。讀GitHub run/attempt/job/runner/labels、checkout tree，兩slot確實同時started／running、各terminal與逐slotcleanup。Chromium需在真正systemd sandbox成功。 | queued、runner0、synthetic two-worker、單job SUCCESS不算雙job；不得重送填缺run，不自動換pair。 |
| 原生樣本／CI＋P1資源owner | C1六項unproven與C3 collector | loaded RuntimeMaxUSec、slice memory.events/OOM、root iptables SHA、proc/ptrace邊界、idle30自然關機、disk low-water各收native原件。另核兄弟slot scratch／runner殘留／credentials清場、P1與P2/P4互不干擾。 | same UID不是敵意隔離；template bytes／成功job不代loaded值、root rules或proc安全。 |
| 效能／CI＋P1 owner | sequence總wall527.872853s，parallel=null；C3 before6/after1 | 同pair同環境量「首次requestStartedAt→最後GitHub job completed_at」，含排隊／註冊；C3按原collector補足至少5個合格after registration tick。若owner維持report-only，保PROVISIONAL且不簽效能PASS。 | 不把單tick 91.998043s或1/6樣本當平行加速；不混前輪另一口徑115.857312s。 |
| 回退／CI＋P1 owner，O03授權後 | 原inverse CAS、quiet／foreign drift、v0 readback | 新票預封after→before CAS、回復原bundle/startup/local來源；按quiet與保存checkpoint/unknown intent處理，fresh核v0 bytes、foreign keys／HOLD／P1自然job與C2超集。 | 外來HOLD不清、未知intent不重送、不以關機／回退成功代功能接受；新native失敗停該票。 |

## 舊額度已知數與仍未知

Codex10r2 receipt明記apply1、verify1、rollback1、VM stop2、metadataCAS2、manualStart0、ownedHoldClear1、foreign HOLD0、新trialDispatch0、preflight重跑0；前一Codex8r3已dispatch兩run，回退當時被擋。這是分輪帳，不是可再執行額度。跨輪總額與下一次剩餘未由G10重新授權，交O03沿原帳核定；本票沒有發apply/preflight/verify/dispatch。

現有phase2-review的quiet≤3600s／maintenance lock≤120s／natural boot≤7200s等是舊1ce8 gate參數，僅列作來源，不能視為e1dee重試已批准。P2 boot根因未確定、新source封包／operator pin未審、v2真job未有、六原生證據缺及C3樣本不足，才是目前應先處理的前置。

## 本票驗收與接手

R27文件Done：前置、既有對應物、owner、正路徑、負件、原額度與O03界線已可review；不是雙slot實作完成。原Claude審本docs SHA後合release；P2／CI owner先收A卡點原件與封source方案，O03再排具體CI VM操作。本G10不更動CI機、controller、units／metadata／HOLD、不叫新模型、不重設額度。文件誤判以docs PR更正，原收據不刪。
