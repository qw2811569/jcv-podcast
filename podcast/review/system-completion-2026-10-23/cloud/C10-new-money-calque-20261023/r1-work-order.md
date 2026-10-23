# C10 U29 · 唯一同點 R1 工單

**狀態 WAITING_ROOT_BASE；只準備，未派送。** Controller 派送時另外提供已推送新 base 完整40hex，替換 prompt 中 `__ROOT_NEW_BASE_FULL40__`；不要以改 tracked 工單再commit追自己的SHA。沒有 root 新full SHA時不派送。

你不是唯一工作者，不改／還原他人。root是本地唯一stager/committer/pusher，Pi／Skill／EP66由root及各owner負責。這是既有C10唯一一次same-point fix，不是新implementation、第二次獨立review或I3。

## 必讀原件與既有拒收

- 原真 Cloud：`task_e_6adb14a7ff5c8323a0d5d7f5977f09b0`，base4487b6f3322eea55220fef8165021943e3468c04。原81/81只是當時owner測試，不是獨立接受。
- 真 Pi thread `68f88c43-2582-4641-9531-f960715c7998`，原報告 `podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023/pi-review.md`，SHA256`c18be9e2a0a96889f046d717ba23ebe7f3432cabeb1f45aaae3cf7d7a5a95acc`。報告原文的threadId未由工具提供，維持原件，以實際native envelope/root連結，不回填舊報告。
- 讀相鄰pi-review.json、pi-review/cases.json（28語境）、g1-table.json及必要原argv/stdout/exit。原實測28contexts、112真CLI，5RED／23符合預期；沒有consumer漏接。不要重寫／刪除原RED、改expected遷就regex，或把既有其他rule引起exit1當新規則證據。
- 原6evidence錯置於native根implementation/，root僅授權byte-exact recovery relocation到recovery-evidence/；guard的REJECT與映射原件保留。這是歷史違約，不在R1重派修路徑或說成完全合規。

## 起工序：新base→before7pins→code-only seed一次→after7pins→只改3檔

1. 核 `git rev-parse HEAD` 必須等於controller給定`__ROOT_NEW_BASE_FULL40__`。不猜base，不以4487或4007代用，不自行checkout/reset。
2. 核 `podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023/r1-seed-preparation.json` 與code-only seed：**66,495bytes SHA256`36b84b0ed3a9178a93fa86d8896748c707c684ca6f0c0ae265894a353febb934`**。精確7個native source chunks／8hunks，0evidence，原chunk順序／bytes不變。preparation逐列before/after7pins與每hunk範圍/hash。舊4487與4007的7before Git blobs完全相同僅為歷史核對，不替代新base核對。
3. 新base的Git blobs與worktree這7檔都必須逐byte符合preparation.before pins。若已有after、dirty／foreign bytes就停止；不重套、force／three-way／reject／修context。
4. 只做一次 `git apply --check podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023/seed-code-only.patch`，一次 `git apply podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023/seed-code-only.patch`，再核7檔完全等於initial after pins，**尚未修改R1前**保存preseed/postseed收據。
5. 禁止apply88,618bytes原full native diff（13chunks，含6證據），也不apply原證據或再次append R072。初版7code seed後才修3檔。base已含舊evidence時全部逐byte保留。

## Exact fix ownership

- `podcast/tools/lib/public-style-rules.mjs`：只修 `findNewMoneyCalque` 的金融語境判定；可同步其緊鄰專屬說明註解，使註解符合修後判定。不改其他export：R069 `findMoneyCostCalque`函式bytes必須不變，SHA256`7740350fff7f765786e1b31207f46052e4c0881e05355b8720543d1636d1bca1`；publicStyleText／破折號helper、mask與行號不動。
- `podcast/tools/cowork-style.test.mjs`。
- `podcast/tools/lint-deliverable.test.mjs`。

seed後的其餘4檔（voice §8.5、R072所在owner-rulings、cowork-style consumer、lint-deliverable consumer）全維持initial after bytes。Pi已核其規範／歸屬／保全正確，不因這次matcher修正追改R072、任何歷史ruling或原話；不改frozen packet／method／詞庫，不自動換文案。

EP66、Skill、C05/C08、package/workflow、VMmanifest、其他source及所有原Cloud/Pi證據唯讀。不安裝、不真行情/FinMind/網路/VM/模型呼叫，不跑full CI。生產與正式流程不操作。

**新證據只准寫完整repo-relative目錄 `podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023/R1/`，不要寫repo根implementation/或模糊的「當前資料夾」**。本次新增R1證據總≤1MiB，保留完整test argv/stdout/stderr/exit及before-seed/after-seed/after-R1 pins。不要複製全部舊證據、native full diff或依賴進新R1目錄。

## 唯一5 RED，expected不可改

| case | 完整句子 | 修後新規則expected |
|---|---|---|
| ep66-retain | 先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。 | 攔；helper及script/metadata finding，CLI第2行新錢rule |
| red-envelope-quantity | 這一筆新錢是過年換鈔包紅包用的。 | 放行新錢rule |
| red-envelope-quantity-de | 這一筆新的錢是過年換鈔包紅包用的。 | 放行新錢rule |
| gift-which | 換好新錢之後買哪個禮盒？ | 放行新錢rule |
| consumer-which | 新錢拿來買哪個便當？ | 放行新錢rule；既有舊比喻便當仍可各自報錯，不能偽稱整CLIexit0 |

核心是**有明確金融配置語境才攔**。量詞「一筆」不自動等於投資；「買哪」不自動等於股票；換鈔不是只有緊鄰「換」一字。補上保留現金這種真實配置語境，又保留日常物件／換鈔／消費含義。限定有界單行／相關句語境，不跨無關句子找投資詞。不要做全面NLP、外部模型或無界heuristic。

保留原28contexts全部expected：特別是「那下禮拜，如果只有一筆新的錢，我的排序是這樣。」仍應攔、明確買股票／投入／進場、span split／cash、wallet/coins附近股票／投資、自然改寫、comment／lint-ignore／同列mask外、未成對fail-closed、R069正反例。保留所有初版正負tests，不以刪negative、增加skip或放寬consumer掩蓋。

## 有界測試與回報

G1：只跑一次兩份owned suites（需把這5RED加為有意義的新正反測）：

```sh
node --test podcast/tools/cowork-style.test.mjs podcast/tools/lint-deliverable.test.mjs
```

G2：依原Pi的28context table做同點原件回歸；直接import真helper/analyzeCoworkStyle與真CLI podcast/card/report，caption沿card入口，沒有新增profile／mock matcher。可將28案固定fixture放新R1目錄並保存真expected／observed。不要自拓新矩陣或行情，最多這兩個probe組。不能只看CLI exit；consumer-which須確認沒有新錢rule，即使既有便當rule仍使exit1。原81／原PiRED都保留；修後測試失敗保留原stdout/exit，不假填PASS。

最後R1/report.md與result.json明說：preseed7pins／postseed7pins／R1後7pins，只有3fix檔相對postseed有變化；5RED逐一實際結果、原28expected是否全保留、owned test實際counts/argv/exit、原證據保全與新增evidencebytes、明確剩餘gap。狀態只可SOURCE_CANDIDATE_NOT_ACCEPTED；root回同一Pi thread做唯一同點複驗。若仍RED則保留拒收，不自行買第二次fix、不I3。
