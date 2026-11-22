## 裁定

- **舊Apps SOURCE：REJECT；NORMAL／LOCAL_TRANSPORT：未證，產品採用0。**
- **新raw方案：ADOPT_WITH_MODIFICATIONS。** 僅方案裁定，不預支新source接受或本次派工。

已讀所供三份舊產品全文、新工單／bundle及canary原件；未取得的官方full diff／32MB proof不冒已閱。0工具／執行／寫入／派工。

舊final **4tests／5errors／exit1**保原，focused1/1已用、dev UNKNOWN。缺fixture環境造成EOF不能抹掉其他source缺口：舊版仍有config_id分鎖namespace、mapping NOOP未重驗本地snapshot、constructor失敗可能無cleanup、blocking readline假timeout等問題。乾淨84起工、不帶Docs codec合理。

## canary的窄結論

所供原件支持Files create→PUT→finalize→provided-file→官方Apps upload→metadata→完整b64讀回這條**raw技術路徑可達**。DEV與正式UID1001原登入各讀到273B／同SHA／尾0a；空preview不能否定完整raw。

這不是新產品source、Desktop caller、本集製稿或正式傳檔接受。原UNKNOWN保留；本人本輪沒有獨立decode／重算SHA。

## 三項必要修改／封定

### 1. 開工前封auth-isolation seam，不讀Cloud live auth

允許一個**私有context-fact取得函式**，正常實作讀本端effective home；測試bootstrap僅將它替換為自有synthetic home事實。不得增加CLI/env「trusted／test成功」旗標，也不得patch auth parser或identity判定結果。

測試仍走同一套：

- physical regular auth/config讀取、store/profile/base/proxy解析；
- config.codex_home與effective context一致性；
- 合法synthetic auth成功，以及錯home／store／profile／base拒絕。

HTTP connection factory只導向local server；fake app-server路徑／版本回應也必須固定封實，不可讓「原官方binary」檢查令合法fixture永遠無法通過。全部標`LOCAL_SYNTHETIC`，不改parent/live HOME／CODEX_HOME、不放真token。

inspect／完成NOOP須在auth內容讀取、SDK spawn及HTTP之前完成；以計數及禁止讀取的fixture證明，不只是自述。

### 2. schema與UNKNOWN狀態封成可跨端、不可重買

整體v1 manifest＋v2 mapping方向可採，但須明確：

- **sender config_ref只作純shape／canonical digest驗證**，不可用本機config loader要求sender binary/home/roots在receiver存在。receiver僅核共同protocol/base/exchange，授寫只依自己的config。
- 固定journal身份不能由新config_id重開namespace；每件intent與transfer identity綁定。PENDING僅表示已知finalize retry耗盡，第二次send仍零mutation；只有同一次執行內明訂的≤8次finalize可續。
- reconcile只讀已知Drive ID；缺ID或任一wire未完整驗證仍UNKNOWN，不以同名搜尋替代、不重建upload。
- index0原manifest也須receive／readback並核exact bytes；完成NOOP重驗全mapping與本地原件，保首次verified_at。
- 明訂MIME驗證依據：canary傳回`application/json`，不能只因upload參數寫octet-stream便假定provider一定回octet-stream；也不能任意接受所有MIME。開工前按已供SDK契約封允許的raw-file結果，拒Google Docs／shortcut／非原exchange。

### 3. 大raw framing與安全留證界線修正

**「至少46MiB frame」不足以保證合法32MiB member。** 所供fetch原件在外層及nested `structuredContent`重複b64；單一JSON-RPC frame可能接近兩份base64，須按真shape計完整上界與總記憶體，逐件處理，不能沿用小JSON parser上限。

另將「完整body先落」明確改為：

- signed URL／token／auth／provider秘密只在RAM，不存原body或其秘密內容hash；
- 保存完整**安全投影**、完整raw payload及必要公開錯誤正文；若無法安全投影，保typed缺件，不原樣落盤洩密。
- RPC讀取／stderr drain／constructor失敗清場均有真deadline與有界kill/wait/reap，不能blocking readline後才檢時鐘。

## 合法正常驗收線

新票必交真public API＋CLI的多檔／subdir／binary／UTF8／兩個指定大檔：

**實際HTTP PUT store→provided-file upload→metadata/fetch→mapping→receive逐byte→雙NOOP且SDK／HTTP計數不增。**

另核source置換、真兩OS單winner、各mutation後partial零重送、cross-host不同本地路徑正常receive，以及完整cleanup／proof。不得以expected bytes直接回傳成功。

同意final規則：**完整suite到footer／exit後封版停**；900秒timeout記INCOMPLETE，不造footer、不改碼重跑。compile／filter／probe均占新4dev帳。

通過上述最多簽**SOURCE／LOCAL_TRANSPORT窄接受**；真大packet雙端、Desktop原生caller、研究／寫稿採用與正式操作仍各自待證。