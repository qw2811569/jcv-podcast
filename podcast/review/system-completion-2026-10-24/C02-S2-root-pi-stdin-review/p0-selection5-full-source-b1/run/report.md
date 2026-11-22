本輪 **0工具／執行／寫入／派工**；依供示五檔全文靜態覆核，未重算pins或查raw。

## 裁定：ACCEPT_NARROW——限B1所供Source與接線範圍

本包未見可具體成立的新P0／P1；不消除A的兩項REJECT，也不簽完整IO閉包。

### 分件判斷

| 路徑 | 本次結論 |
|---|---|
| `podcast/tools/build-cowork-brief.mjs` | **窄採**：fixed native entry進入既有context，固定research／bound／非replay／非resume，呼原builder；finally配對leave並保原primary。 |
| `podcast/tools/lib/episode-contract.mjs` | **窄採**：實際讀取經facade；native品牌錯誤先原物件重拋，未以一般contract診斷取代。 |
| `podcast/tools/check-post-close-witness.mjs` | **窄採**：registry／witness讀取經facade，來源、日期及原READY政策未被旁路。 |
| `podcast/tools/check-replay-isolation.mjs` | **窄採**：正常入口仍核replay receipt absence；native固定路徑不進replay驗證／產製。 |
| `podcast/tools/lib/recording-checker-boundaries.mjs` | **窄採所供必要catch修改**；其child分支不因此取得native安全接受。 |

### 實際正常路徑觀察

- 原阻點的research-brief首次讀取、receipt／JSON／RSS讀取、weekly-scorecard枚舉及forbidden baseline，現在都透過module-local facade，未見本檔另握原`node:fs`繞過。
- `researchBriefBinds()`原先吞錯回false，現已先重拋native品牌錯誤；其他轉缺料、BLOCKED或字串的catch亦有相同先行處理。
- `buildNativeCoworkBrief()`不mint／release context、不接受reader callback；leave只退出ambient，held資源仍由A管理。W的後置guard與C的最終assert不能省略。
- native write仍在scoped readonly build外，走原六mechanics／finite view；沒有把facade拒寫當成正常producer實作。

### IMAP及callee邊界

EP≥63 Wed仍實際呼叫 `resolveIndustryMapBinding()`，ready綁receipt＋packet，deferred綁deferral並保留不可消費packet界線；本檔沒有硬回null、PASS或直接拒絕所有IMAP正常輸入。**同active heldScope是否完整接通，仍待固定IMAP全文覆核。**

`recording-checker-boundaries.mjs`仍包含真spawn分支。僅憑本包不能斷言它們在fixed native正常鏈可達或不可達；須沿後續實際caller核定。若native可達，便不能借本次窄採允許child重讀live paths。

整體維持 **HELD／UNTESTED／UNADOPTED／noGO**；B2／B3／C及其他callee待審。原T100凍結、產品4dev＋final1全0、A兩P1及所有舊負件保留。