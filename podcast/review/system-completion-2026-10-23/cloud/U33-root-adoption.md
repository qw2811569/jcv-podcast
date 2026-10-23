# U33 原因調查與採納結果

EP66的GTC／U35內容先完成並接受，之後才按本人順序追因。本人U36反對以正式存證卡人工稿時，root已直接補五檔原提醒、本週表現與差別，核五算式及兩檔口吻lint，`1e13dd2d`已push，main讀稿同步；不是等本報完成才交稿。

## 真實討論範圍

- Claude真雲端 `session_014BCoY62ye9kBZBo6Kh2vnr`，commit `644606bda885a0d92c9124c6bbb1a364600263d6`，direct parent6c350，完整diff64800bytes；原報告32108bytes／SHA`9b59ff485c09ca223523d46e3f1348c5bb1b9b15530304407dc737a8dea2c69c`。54工單pins原樣，8新原件60453bytes。原WAITING及九次觀察保留，未以派送成功代完成。
- Pi真thread `cd0581bd-4490-4245-8ccc-90269ef67fe2`：先獨立報告，再實讀Claude原報及root差異問題，於同thread回覆`U33-omission-cause-Pi/discussion-addendum.md`，11879bytes／SHA`1d1f74b5c2f13c633ca6a3f38ff542505a76cde886cf7c2c21d1700ae303bc8d`。
- root自行讀producer／manual packet／研究／方向／工單／review及發布consumer，之後讀兩份真報告與Pi回應，作下列採納。這是root彙整真Claude獨立意見並與原Pi實際對照；**沒有Claude收到Pi後的第二回覆，不稱雙方共同簽字或修碼接受**。

## 採納、限縮與不採

| 項目 | 根據與root決定 | 原施工落點 |
|---|---|---|
| 五檔遺漏 | 採納已證因果：五檔原料已在；R0 checker已報漏；交接把「不判」擴成「不念」，known_blocks又當可略過。root驗收延續錯誤，造成可避免延誤，責任不推給IG／本人／Pi。不再以正式率或exact卡面阻擋人工回顧 | C06/C14/C15；本集人工補段已交，正式率另帳 |
| 診斷當版性 | 採納不得拿舊稿SHA的receipt或舊known_blocks冒當版已驗；保留原訊息、原句與處理理由，分清來源缺、正文真漏與checker誤判。**不採**任何content block都需新owner-ruling ID、每次SHA變動缺receipt就不准人工錄音的新硬門 | C06/C14；沿原issues／review，未新造欄位或exit code |
| 中文日期誤判 | Claude／Pi probe均看到行事曆訊號，但本文已有中文數字日期。尚不能說是稿漏或regex漏判；後續用同義中文／阿拉伯日期正例及真缺時間反例核checker。不能逼文案湊regex、也不能把機械訊號當內容真相 | C14原owner後續窄驗；本輪未修碼／未測修法 |
| GTC遺漏 | 採納研究／方向至主筆未留下已結束GTC處置，當時研究任務偏前瞻。程式比已知事件與cutoff、保留未處置；AI做有界當週主角研究及採／不採／待查理由。**不採**每個大會必講、全部史料舊日期就不合格、加一篇新日期就算完整；日期提示只作研究提示 | C03/C04/C05；既有memo／event register／課表，不另平台或課表 |
| 公開與統計 | 本人U36確認每週發布，結合原提醒與已核行情可先寫人工回顧；exact公開卡面與正式settlement仍各有原權威。**不採**單一confirmed把本人確認、caption、卡面SHA與正式率折成同級；不再索同帳號／連結 | C06/C15；不改scanner原母體、期限、benchmark或已錄事實 |
| 比較與深度 | 採納四問／marker／公司名只能驗形式，核心厲害主張仍須可比同業與過往、瓶頸／解法／限制與影響有來源。未有證據就限縮該主張，不強塞每個過場數字的同業史或生活革命 | C04/C09/C14/C15沿R073單一標準，沒有第五問／新審查輪 |

## 原計畫已合併的驗收差額

1. 真入口來源與範圍進同一brief／authorContext；source取得完整不冒事件全覆蓋，未配置補充來源如實顯示。
2. 已知事件時態與處置有原句／日期；舊原件做有效比較可採，新日期但無關不算補完。研究重要性仍由AI判，未知事件不冒全面保障。
3. 同一五檔組拆兩條完成線：人工回顧用本人確認＋原提醒＋已核行情與差別，**等formal才准念是延誤反例**；正式率才用原公開母體、原尺、合法窗、還原報酬與必要報酬指數。
4. 核心主張公平比較及瓶頸／後果有證據；只加姓名或新keyword不算完成，送樣／展示不當交貨／必賺。
5. canonical debt真producer→caller→builder/checker/context→同版issues仍需接通；合法optional仍optional、機械誤判與真漏可辨，不新增owner-ID／receipt硬門。

上述差額已回掛原C03–C06／C14／C15，未另開第17包、第二R1或I3。C05/C06既有窄source接受保留，canonical prior-debt producer未接也不被提示功能代關。C08唯一R1的B1/B3真反例仍REJECT，與本次原因調查、人工稿補段各自分列。

**完成範圍：原因調查、真Claude意見回收、與原Pi的實際差異對照、root採納與原計畫合併。** 尚未完成的是後續runtime修復、當版正反測與正式驗收；不得把本文件當作程式已修、正式可錄、發布或全系統完工。
