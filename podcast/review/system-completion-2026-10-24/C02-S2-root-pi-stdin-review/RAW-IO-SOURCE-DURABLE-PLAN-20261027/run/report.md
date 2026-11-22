本輪僅供文靜讀，**0工具／執行／寫入／派工**；未獨立解包或重算SHA。

## 一、SDK：仍REJECT SOURCE；IO成果可窄採

接受Root核定的**原3dev＋final1、unused1退休**及14項IO最終全PASS。已修的auth結構、fileParams、metadata參數、finalize流程、actual MIME與raw fetch finding不重開。

但`podcast/tools/podcast-apps-transport.py`／README整體仍不能接受。除Root指出的raw error洩漏、deadline、CODEX_HOME與durability缺口，供碼另可直接確認：

### P1：CLI核SHA與實際採用config不是同一組bytes

`cli()`先讀`cr`核`--config-sha256`，卻把`str(cp)`交給四API；API的`load_config()`**再次開檔**。

所以核SHA後、dispatch前替換config，可令操作使用未被該SHA授權的journal／snapshot／allowed roots等設定。README「opened once, hashed, parsed, and passed」不成立。

須由同一已核Buffer解析並傳遞，不能再讀pathname。現有`D-CLI-REJECTSAFE`只測wrong SHA不足，須加入**通過hash後、dispatch前替換config**的真boundary案例。

### P1：cleanup仍可能遮primary或卡住

- `send_files()`的`finally: app.close(); os.close(lock)`可讓cleanup例外覆蓋原`TransportError`，且前者失敗時不關lock。
- `AppServer.close()`先對buffered stdin做`close()`，可能先flush卡住，**尚未進wait timeout**。

因此只修`rpc()` deadline仍不夠；write-backpressure故障必須連cleanup路徑一起有界，保primary、secondary另帳。

IO checkpoint可記為 **ACCEPT_NARROW—LOCAL IO CONFORMANCE ONLY**，不是可獨立採用的完整SDK來源接受。

## 二、六項決策：ADOPT_WITH_MODIFICATIONS

1. **safe provider error：採。**  
   closed投影、本機分類、禁止raw文字及secret-derived hash成立。但碼名需修正：供碼現有的是`FILES_FINALIZE_UNKNOWN`，不是決策所稱「原碼`FILES_FINALIZE_FAILED`」。保原UNKNOWN語意，任何改名須明列版本演進。`numeric_code`依channel驗型／範圍，Python bool不得當int。

2. **RPC／context：採附修改。**  
   deadline涵蓋serialize→write→flush→read→parse及notification處理；補**cleanup也不得被buffer flush卡死**。CODEX_HOME只forward父程序原值，不能由cfg換家。

3. **NOOP snapshots：採。**  
   須封manifest原bytes、snapshot集合、config pin、逐步receipts與mapping的完整關聯；不能僅各自schema／hash合法就稱complete。mutable source變更不撤銷既有完整snapshot，但缺損不得重建或重傳。

4. **receive：採附修改。**  
   除same-output競跑，須測**不同manifest寫同output／重疊member**，避免只用manifest lock留下跨manifest競寫。既存exact檔可採用，但必須安全讀驗、建立durability，不overwrite。partial無receipt維持UNKNOWN/HOLD。

5. **reconcile：採。**  
   known IDs必須來自完整、相互綁定的durable receipts；不能由mapping自述單獨授權。只補local mapping，不補造任何遠端結果。

6. **CLI seam／cross-host：條件採方案。**  
   one-shot trace尚未供實碼，**不能先接受bootstrap**。實作須核exact SDK filename／code frame、只替換兩facts、首次進`cli`前完成後立即移除；不得改validator／argv解析／status。kernel argv與effective argv分帳，也不稱直接執行SDK檔案。跨host另票成立。

另須封**config／journal namespace不可換根重買**：`identity(mid)`只保同journal內identity，並不阻caller改`journal_root`重新send。若由Root外部固定config提供此保證，須明列信任前提並納測；不能聲稱SDK目前已全域阻止。

## 三、38-case框架：ADOPT_WITH_MODIFICATIONS，非框架接受

方向可採：真OS／HTTP／stdio、四API正常鏈、32MiB全bytes、獨立goldens與原14串行保留，皆有實質價值。凍版前須補：

- 將上述**CLI config替換、cleanup backpressure／primary、跨manifest receive競寫、config namespace**納具名subcases；可保38 IDs，但逐subcase expected／boundary／evidence要封齊。
- `exclusive`不只測不同bytes碰撞：補**同bytes foreign inode替換、file／dir fsync失敗、readback identity**；不能以bytes相同代own durable原件。
- baseline的write-deadline反例可能真卡死：外層監督可為安全收場kill/wait，但只能記**未證產品有界**，不得變PASS。若依既定契約成EXECUTION_UNKNOWN，停交Root，不自行續launch。
- safe-error每個stage都核mutation uncertainty；`retryable=true`只是分類，不授重播。
- 封完整suite／case／cleanup期限與最大實際raw量，不能只封磁碟預算。

Root新版**test最多4dev＋baseline-final1、outgoing整包32MiB**優先於舊plan／JSON的1dev、兩stage及16MB提案；須同步消除矛盾。這是新scope帳，不返還原unused1。

**下一步僅可由Root依修訂封件安排三testpaths source-only；本答覆不派工、不授launch。** 測試實碼、CLI bootstrap與baseline證據接受後，才交兩檔產品owner；仍不代CI／Desktop／native／正式。