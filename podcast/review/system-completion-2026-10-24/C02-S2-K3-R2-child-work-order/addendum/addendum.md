# K3-R2 addendum：guard吞掉no-child startthrow真RED

唯一Node24.13.1 API probe得到RED（exit1）：missing-parent log的openSync拋ENOENT，被guard自己catch保存後正常return；350ms race只觀察到pending，未reject原error。onSpawn0、childmarker/log/parent均不存在，ownedfixture已清。options.timeoutMs30已先到期，因pgid=null不settle；這是350ms bounded掛住證據，不把它誇成無限時間實測。stdout/stderr/argv/runtime/clock/elapsed/exit在同目錄。原source SHA281569…與draft/pins未改，0大suite/Cloud/Pi/network/正式CLI。

同R1 source startcatch只在child!==null才latch，guard吞掉open/spawn同步throw後started=true、無child/listener卻走timer，是既有「guard吞startthrow不得洗綠」契約缺口。R2必修所有guarded startfailure都sticky latch，包含open與同步spawn在no-child時的throw；即使guard吞錯，也應有界reject===保存原Error，spawn0/onSpawn0/log0，不形成pending。新directtest補這個API負例及對應同步spawnthrow；故障注入與真OS起步分列，保noguard原Promise rejection，不新增API/產品path。postspawn仍依R2 fd/groupcleanup與既定ChildStartCleanupError cause規則；不能把nochild原錯誤洗成127或cleanupfalse包裝。

這是原兩檔G5範圍的窄addendum，不改原draft、原RED/每版本PASS，不授權seed/submit。待rootreview/release。
