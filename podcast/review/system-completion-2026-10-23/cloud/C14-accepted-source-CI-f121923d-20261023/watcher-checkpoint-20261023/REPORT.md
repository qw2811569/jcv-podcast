# 原CI watcher bounded checkpoint

最後兩次native GET於 **2026-10-23 16:13:42–43 UTC** 完成，分別距各job前次GET完成172.71／172.61秒，皆nativeExit0，source H與attempt1核對正確。此checkpoint後不再poll／retry；沒有取消或重投CI，兩job保留自然執行。

H=`f121923dbff2d12d067d3d3b47c8538159008307`；固定source tree T=`c98f4b6ef34b0a10e0a631ca814743128884f951`。T是既有凍結source identity，本次不冒稱新job checkout完整witness已驗。

| 原job／run | 最後原生狀態 | 原生created_at | 排隊／等待時間 |
| --- | --- | --- | --- |
| manual fast120471084575／39970356054 | **queued、runnerId0、conclusionnull** | 14:31:28Z | 至16:13:42.993Z為**1h42m14s** |
| auto PR operator120470049384／39970058002 | **in_progress、runner157、conclusionnull** | 14:29:25Z | native started_at16:13:32Z；排隊至開始**1h44m07s**，snapshot時已running約11秒 |

manual fast的API started_at仍等於created_at，不能因非null便冒稱執行；其queued/runner0與無conclusion才是當前狀態。auto operator這次確有in_progress／runner157／新started_at，故如實記為已開始，尚無終局或完整terminal log。兩者都未判pass/fail。

最終status原件另存 `../observer-extra-20261023T161342462880Z/`，本JSON引用其原生argv/nativeExit/bytes/SHA，沒有重抓既有terminal jobs：

- manual fast metadata862B，SHA `b80406a1085d86bd2d63584bc781627cce65ef40855b32a4f543d981b12970c6`。
- auto operator metadata4067B，SHA `e169b76587aeb187a5f3565427f8de4ddfc015056ae0dc1ad5a026afc72abecc`。

本輪已收manual bug45 job120471084348 SUCCESS，1118／1118、0fail/skip；四個原件在 `../job-120471084348/`。完整log3575991B、SHA `cdb54c0a88a5ef341d77fda2bfb60c9abe7e9df56d1db170abc339532457b693`，metadata/log retrieval nativeExit0。checkout/tree step原生success只是step observation，本agent未獨立驗row/seal，也不以單一job升全CI接受。四檔exact bytes/SHA列在checkpoint JSON。

15:59一次admission refresh另有具名舊快照：無P3/global hold、timeractive，同repo runner156 online/busy。這不是16:13的fresh runner／guest readback，不據此推測157忙於別的job或目前outage。原件在 `../admission-refresh-20261023T155933424321Z/`。

`observer-ended.json`保留只結束自身read-only Python observer的receipt：核它正在sleep、沒有gh child，才SIGTERM，unified exec回nativeExit143。先停自身60s輪詢是為保證最後GET遵守>=120s且沒有額外poll；沒有對CI job、runner、controller或VM發signal。

本輪明確缺口是：manual fast尚未分配runner，auto operator尚在執行，兩份終局結果／terminal full log尚缺。已保留pending，不等待它們來冒稱sourceCI／M2／native／formal通過。原失敗報告、root report/progress、source/ref/index與其他並行變更全部未動；沒有新的source trace、tests／Pi／Cloud／模型呼叫、Git mutation、VM或metadata變動。
