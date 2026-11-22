# K3-R1 封件：指定本機檢查通過，尚有契約覆蓋缺口

真native task `task_e_6adc4dad570c8323a6c29a0cdd7ebf36` READY，原full.diff 91,065B / SHA3241134740ed30fc05a6200498131cd3486edb9e6d9c6fb742aecaf07da7f3f8。21paths=兩source＋19本R1作者原件，scope、native blob/index/實檔及manifest20entries＋manifest自身全部exact。兩source只回收native原patch，controller沒有本機補碼或改assert。

依root本R1最新「source完整後一次必要指定checks」授權，Node24.13.1 direct12/12、card namedfocused3/3、rescue namedfocused1/1，分別exit0/0skip，各只一輪；未加大suite。這是本機層證據，**原Cloud作者Node22 rescue code1/expected124 RED及REPORT的INCOMPLETE_ENVIRONMENT_ACCEPTANCE均保留**。先前原K3的RED、Node24兩版診斷PASS也是另一層，未推判Node22因果，不能當CloudRED已解。

## 真分支與仍缺內容

S1 source已檢查boundeddrain結果；成功reject原identity，false產ChildStartCleanupError/code CHILD_START_CLEANUP_INCOMPLETE/cause原identity/pid/pgid/group_gone:false。真ownedchild kill失效注入測試通過，failure被觀察時groupalive，finally恢復原kill再真drain且assertgone。S2 source在close/bookkeeping前取得PID/掛listeners，guard吞postspawnclosethrow仍保critical；真childclosefault測試保原erroridentity/gone、parent inheritedFD有效。這些分支都有本機原test證據，不替代完整root/Pi判斷。

`validation/closure.json`逐矩陣保仍缺項：

- **L4未證actualgroupgone**：新test採assertProcessStopped，允許zombie／proc消失；雖保原group_gone:false與起初groupalive斷言，不能把not-runnable改成helper processGroupAlive的gone。本次原test沒輸出wrapperPGID，故不能從單一descendant事後狀態推groupgone；沒有改test/包wrapper把此項洗綠。這是契約覆蓋缺口，12pass不能蓋過。
- AsyncFunction/prethenable loop仍缺明示0onSpawn/log0；thengetterthrow只在start前。一般fdcount/no-leak未獨立測；S2注入close是先throw，實際fd由testfinally補關，不能宣稱產品closefault不洩漏。combined closefail+drainfalse未測。
- B1/B2有兩真OSwriter、bytes/SHA/monotonic transcript及marker/log/callback0，ack等待3s有界；writer close等待仍無deadline。B2 guard-check只記clock，hash讀回樣本仍在guard前，不能冒另一個distinct fence窗口或5refs/typed已驗。
- L1沒有先置existinglog的append/permissions明示斷言。沒有删除原groupfalse等assert；作者為新L4收尾加zombie容許，未達本R1工單的strict groupgone要求，交root/Pi裁定，不私補。

## 原件與來源鏈

`provenance-chain.json`分列原K3 native full.diff、原兩source UNACCEPTED delta、本R1 native full.diff、本R1 source-only delta與最終combinedsource-vs84。本R1 source-only fullindex17,396B / SHA685369960c4bfdf39928af449e42c9c0e6112f18d76c4f8f81d7ae2abafd8780；combined fullindex23,000B / SHAd8bc7af6d394d11ca9309374c7481fe8db23ab94186fb2624041170fcf75338e。作者自己的abbrev source diffs原樣保，兩份reverse --check通過；不修改成controllerfullindex。原14nativeblobs在seed仍exact，原12小raw未改。

source-seal.json提供實體候選、HEAD/index tree與兩blob/hash；author/raw/保全部21原件，root同relative C02-S2-K3-R1-child-source/保19作者小件。validation/每suite有argv/stdout/stderr/exit/clock與ownedfixture清理前copy。唯一額外preload只在原t.after rmSync前copy ownedtmp，隨即原cleanup；不改產品/test/assert，不攔kill/結果。rescue真DRAINED/timed_outtrue/exit124，log空/latemarker無，wrapper與child讀回已不存在。direct故障注入的PID終局由原testassert，並非另補診斷。

候選HEAD仍seed900a37f6109cb3694ec1d1d9214d55fd7b048660，source/evidence後驗exact。root84ee/source仍原樣；0整合、0Pi、0第二submit、0新WT、0install。未簽SOURCE_CHILD_START_GUARD_ACCEPTED，也未關fullK/S2/V/M/native/formal；root可據本固定封件沿原Pi覆核，或對缺口決定續票，controller不再動source。
