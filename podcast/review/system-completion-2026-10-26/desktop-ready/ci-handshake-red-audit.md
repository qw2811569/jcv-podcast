# Handshake dev RED：原件窄核

2026-10-27。Task `task_e_6adf87d6d08c8323b594e02bad985e3b`，tree `dfd7ab69a6f697bbde7ff047213fb2d182d94d11`。**維持 DEV_RED_STOPPED／不採 source／不 trial。**僅讀原件及安全解碼，0產品／測試／Cloud／模型／環境 mutation。

## 原件與還原

`cloud/ci-native-handshake-proof/candidate.json` 只列 result、manifest、base64 archive 三檔。result 記 dev exit=1、兩 methods、四 subcases 因新增 foreign full-dict equality 失敗，final_run=false、trial=0、test 已還原 `8dbf405a66f0fccb376b76a5862da87c607d457ea2654a0c87070b28a63360e1`。這些執行結論有 ledger，未附完整 unittest stdout/stderr/footer，不冒稱已讀到失敗 traceback。

manifest SHA `da29598b9bd41ff7d5515b7fa69497a3184e82c38ceea8d52f570df98c1dc24d`；base64 98,175B；gzip 72,673B、SHA `30f0635f1ed451938d2898896b7a8ea320f59e95502f44599cd3540323223466`。各層 bytes/SHA均實核。

還原至 `cloud/ci-native-handshake-proof/unpacked/`：36 regular files／617,448B，安全相對 raw/、無 link／device／sparse／重名，mode0644，逐件 bytes/SHA及寫後讀回同。自身證據：`root-unpack-readback.json`、`root-case-readback.json`；未執行原件。

## 四 case 實際值

共同 prefix：`unpacked/raw/run-1793034310337758009-5742/`。表中 tuple 為 PGID／SID，waited 來自 receipt.adopted_reaps，status 都15。

| case | grand PID／ticks | 原 tuple→escape ack及proc tuple | waited | direct exits |
|---|---|---|---|---|
| setpgrp-normal | 5823／675139 | 5820/5820→5823/5820 | 5823 | 0,0,0 |
| setpgrp-fault | 5830／675393 | 5827/5827→5830/5827 | 5830 | -15,-15,-15 |
| setsid-normal | 5837／675676 | 5834/5834→5837/5837 | 5837 | 0,0,0 |
| setsid-fault | 5844／676085 | 5841/5841→5844/5844 | 5844 | -15,-15,-15 |

- observer 的 discover 指定 child identity 與 edge.child 完全相同；edge 也在 tree group 的 receipt.provenance。ack／外 proc 保同 grand PID/ticks，setpgrp 真換 PGID且保 SID，setsid 真換 PGID/SID。
- observer 事件依次記 original-discover-before-allow_escape、ack/proc verified；normal 才放 allow_parent_exit，fault 記下一 monitor 注錯且 parents held。child 真 argv 含等待兩個不同 barrier、實際 setpgrp/setsid 後寫 ack；不是只以 mode 名稱推定 escape。**執行版 test 缺，尚不能獨立核 wrapper 先呼 orig_discover／未 fake owned，以及事件實際落證程式順序。**archive 交的是 observer 內 ack/proc 副本，沒有另外的 barrier/ack 原檔。
- 三 direct 在 post-escape observer 都非 zombie，receipt 真 OS 存活區間共同重疊約0.223–0.250秒；三 direct 的 finalizer waited 全true。四個指定 grand 都有 exact waited PID/ticks，finalizer.complete=true、residual／unknown_adopted／cleanup_failures 空。fault primary 保 OSError `narrow monitor fault after provenance handshake`，normal 無 primary；這些是各 helper invocation 的結果，不把外層 dev RED 改綠。
- 四 foreign（5818、5825、5832、5839）before→after **只有 state R→S**；pid、start_ticks、ppid、pgrp、session、argv 全相同，after=S／alive=true。其 PID 均未列 cleanup sent 或 adopted_reaps。不能把正常 runnable→sleeping 當身份替換。
- 四 capture.log 都完整閉合7個 frame；獨立解碼逐 offset／length／SHA 核回六 streams＋完整 receipt，與各原檔 byte-exact，observer.log_sha 相符。24 streams 均0B，確有空流閉合，不能冒非空輸出案例。observer.receipt 與 receipt.json 相同。

## 尚缺與最多兩步

四 receipt 都釘執行版 test SHA **`3f60faa787d0ddf383b051cc83e2a5aabdc1c3470f9cd68faba8a6bc9617a16f`**，不是交回的8dbf版。helper pin 為原 `d70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64`，與既有 finalizer helper 原 bytes 相同；23 repository pins／census before/after未變。三檔 diff 沒交產品 delta，不能由 revert 推出執行版其餘19 methods/assert 全保。

1. **先續原件回收，不重跑。**由 Root 沿原 native fileChange／commands 回收 SHA=3f60 的實際 test 全文、source delta、完整 dev argv／UTC／stdout／stderr／footer／exit與runtime pins。若原 native 件已不存在就具名缺件；不得用舊8dbf加自行推測重建，也不得把回收變新驗證額度。
2. **只修 foreign 身份比較。**若三方另封有界 source 修復，將整 dict equality 改核上列六穩定欄，並保 `foreign.poll() is None`、fresh proc same PID/ticks、state非Z／dead與 foreign 未被 signal／reap。允 R/S正常轉換，原 provenance／escape／waited／foreign保護及19 methods/assert 不減。原dev1 RED與未跑final保留；本票1dev已用，不自行重送／補final／換票洗額度。

四 case 資料自洽；執行版 source與封版19項成功原件仍缺。原Pi SOURCE REJECT／trial NO有效。
