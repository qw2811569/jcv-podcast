# B3 下一步原生驗收接線（準備稿，非通過收據）

本稿只把原 B3／C1／D1 要求接回真實入口；不另造 driver、不覆蓋任何原 RED 或 source review。持倉看板另由其 owner 處理。

目前 source6 綁 `4c2679b`（root `285f7fc`），prospective-pin-plan.json 已在記憶體驗完36檔閉包及原SOURCE28，實際pins未改。Pi已窄接受B1/B2、E1、R3 production及C1 wire/Q2；新獨立Claude Cloud reviewer與作者最終矩陣仍進行。新 NativePrivate retirement fixture 暴露 LoadUnit helper結束後物件已GC、fixture卻沿用loaded before；diagnostic原件保留，已交作者只改該fixture，production正確拒絕不能弱化。

## 依賴與責任

1. 主責先回收同六production SHA的完整作者matrix／raw，以及獨立Claude source review；root原同點反例／observer wire／五舊案／native私有元件各自保留。新finding修真根因後再驗受影響入口，不以單包結束停止整體。
2. source接受後，主責才套用受審pin proposal，驗原SOURCE28及native36閉包、runtime507各行原件；必要CI membership／原Friday與M1整合依原DAG另審。不得把記憶體proposal當installed bootstrap。未合M2，先明確界定可送驗的candidate tree及原規則所需雙簽／CI；不拼不同tree的綠燈。
3. staging `jcv-staging / jcv-code-dev-20261005` 以共用頁為唯一環境來源；本稿未查live metadata或啟動。真正開機前重新shared check及live metadata。任何成功／失敗收尾都停機讀回TERMINATED。
4. 對受控P3根做完整clone（`.git`真目錄）。`native_capture._RealReader._git_preflight`拒worktree的`.git`指向檔，因此不能把開發WIP工作樹直接叫完整native實測。保完整產品/EP/runtime/六protected scope，不以新目錄或排除規則掩蓋既有資料。
5. 固定入口的root-owned36檔artifact放`/opt/jcv-podcast/friday-operator/<approved-id>`，bootstrap固定`/etc/jcv-podcast/friday-bootstrap.json`、host固定`/etc/jcv-podcast/friday-host.json`、vault沿契約。主責核no-follow custody、owner1001/1002為該host實際值，不能搬開發機憑證。這是必要的獨立安裝步驟，不是apply替自己建立trust root。
6. 不從第一次liveCapture自封批准baseline。先依受審安裝/採集流程保存完整真Capture原件與兩sample，再以source/tree/plan/CI/root+Pi及真正跨family review綁root-owned release refs。原批准baseline bytes保全；若找不到原件或不能取得完整觀察，就具體列缺項，不用synthetic/privateUUID代替。

## 真入口與完整Gate

`native_entry.py inspect|apply|restore --plan <exact reviewed file> --plan-sha256 <actual SHA> --release <approved release id>`是固定CLI形狀。實際執行必須走installed artifact的entry，不是checkout、packet或替代wrapper；本稿不捏造plan path／release id。`host_session`在inspect前也會load_host_config＋verify_release，因此「CLI存在」不代表可以略過信任根或baseline先做成功inspect。

- 原SOURCE.json的nativeAllowed:false／formal:false是刻意保全synthetic來源的檢查，不是native入口的總開關；不得藉改旗標解套。
- 原PROPS12命令在已實測systemd上缺不適用的兩欄；typed reader的空值投影是否與真正批准baseline相符仍未證。不自行補原件、改baseline或縮共同keys；此處不判正式baseline無效。
- full Capture要求每lane（含deadline service）的loaded Environment及allLoadedPins；dev的UNIT_NOT_LOADED如實拒絕。不能從disk複製loaded pins、把未觀察當coverage=true、先Load/Ref當getter或用UUID成功補洞。若要預備安裝/持有物件，必須是另有明確記錄與審核的setup，不是採集中隱藏副作用；baseline須如實包含它。
- C1只准原批准N missing sentinel＋真NoSuch/listedfragment＋root核定filephase/releasebytes/inventory的窄過渡。每一步完整before/after Boundary，下一筆單Ref獨立INTENT/outcome；immutablebaseline／Permit／原FD/inode/activation裁示保持。
- 同一production entry驗正負：完整正常apply→COMMITTED→fresh restore→RESTORED，以及原 foreign-runtime after-file drift→durable prefix→HELD→nextManagerMutationStopped=true／foreign bytes/inode exact；錯root/owner/tree/source/過期或缺簽/lease/foreignRef等在首副作用前拒。不能把元件綠數量加成full-native。
- 與P4共用staging時保其nginx/auth/8443等既有隔離邊界，不碰正式writer。驗收失敗保留負收據與確切first side effect，照原CAS只退自己的after-state；不刪鎖、不stop active writer、不改已錄已發布事實。

Done仍是原B3/C1/D1完整正負、source/plan/CI/同subject雙簽和真原生收據。未達時只列精確未完成項；本稿與任一單元/元件PASS都不授權M2、正式部署或formal:true。
