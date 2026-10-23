# C10-U29 唯一獨立反證：REJECT

對象：Cloud task `task_e_6adb14a7ff5c8323a0d5d7f5977f09b0`，base `4487b6f3322eea55220fef8165021943e3468c04`，七個 recovered source/test/canonical pins。共享環境 r84 PASS；physical worktree 為 `jcv-podcast.worktrees/p3-system-completion-20261023`，host 為 `jcv-code-dev`。本次沒有實作、自修或第二次 review。

## G1：真實反例

Node `v24.13.1`：一次短 probe 直接 import 原 shared helper 與 `analyzeCoworkStyle`；28 個完整語境，每案均跑 script、metadata 及實際 CLI podcast/card/report，caption 沿 card 入口（不是新增 caption profile）。共 112 次 CLI，無 core mock。原 argv/stdout/stderr/exit 全留 `pi-review/g1-*`，完整獨立 expected/observed 表為 `pi-review/g1-table.json`。

下表每案在 helper、script、metadata、podcast、card、caption、report 結果一致。所有 fixture 公開句位於第 2 行；預期依完整作者意圖，不沿用 regex 定義。

| case | 完整句子 | 預期／實際 |
|---|---|---|
| ep66-retain | 先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。 | 應攔／未攔；所有 CLI exit0、PASS，script/metadata 無 finding |
| ep66-ranking | 那下禮拜，如果只有一筆新的錢，我的排序是這樣。 | 應攔／有攔；CLI exit1、`:2: [新錢直譯]` |
| red-envelope-quantity | 這一筆新錢是過年換鈔包紅包用的。 | 應放行／誤攔；CLI exit1、`:2: [新錢直譯]` |
| red-envelope-quantity-de | 這一筆新的錢是過年換鈔包紅包用的。 | 應放行／誤攔；CLI exit1、`:2: [新錢直譯]` |
| gift-which | 換好新錢之後買哪個禮盒？ | 應放行／誤攔；CLI exit1、`:2: [新錢直譯]` |
| consumer-which | 新錢拿來買哪個便當？ | 新錢規則應放行／誤攔；CLI 同時另有既有 `[舊比喻] 便當`，未以 exit1 冒充本規則證據 |

**阻擋點同屬 `podcast/tools/lib/public-style-rules.mjs:12–16` 的金融語境判定：**量詞分支無條件命中，`買哪` 不專指投資，`(?<!換)` 只排緊鄰單字，且裸詞 lookahead 不含「保留現金」。不是 consumer 漏接：`lib/cowork-style.mjs:46–48` 與 `lint-deliverable.mjs:213–214` 都忠實傳播同一錯判。

28 案有 5 個語境 RED、23 個符合預期。其他已實跑項：明確買股票／投入／進場、兩種同行 HTML span split、新錢包／過年換新錢／新錢幣（含附近股票／投資）、自然改寫、HTML comment、成對 lint-ignore、同列 mask 外命中、未成對 fail-closed，以及 R069 錢變貴／資金變貴／HTML split 與具體殖利率、借款利息、融資成本、股票變貴的放行。這不代表所有語意變體皆可自動辨識。EP66 原檔未讀寫；兩句使用本次工單給定原句作 scratch fixture，不聲稱其歷史 TXT 行號。

## G2：完整性與界線

- 七檔前後 bytes/SHA 相同，逐一符合 recovered pins；由 native diff 在記憶體反向重建七份 base bytes，均符合原 before pins，沒有 Git 操作或寫入 implementation mirror。
- rulings 前綴 58,598 bytes、SHA `6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8` 保留；只有一行 R072，U29 完整原話逐字相同，current/schema/owner attribution 與新內容／受控修訂邊界正確。未改 R045/R049/R069 或其他歷史。
- voice 僅 §8.5 追加一行；移除該行即完全等於原 bytes。R069 helper bytes 不變，SHA `7740350fff7f765786e1b31207f46052e4c0881e05355b8720543d1636d1bca1`。
- 原 native diff 88,618 bytes、SHA `31e95b97d3228ec38c9f0ceba632721658cf165d9bf79258a7ffeccf4420425a`；原票據（含 failing guard、recovery 原件）前後 hash 全同，詳 `pi-review/before.json`、`g2-integrity.json`。六證據 root `implementation/` 的原生 layout 違約仍成立；只認 root 授權的 byte-exact recovery-evidence mapping，不宣稱完全合規或將原 rootimplementation 安裝。
- 原 Cloud 81/81 僅歷史自報，未當獨立結果，也未重跑全套。不碰 C05/C08、Skill 0.4.1 包裝、其他 worker；沒有網路／模型／FinMind／VM／憑證／安裝／完整 CI／Git／EP66 變更。CLI 在新 /tmp 讀 scratch fixtures，直接使用原工具與既有依賴，無網路呼叫；沒有另設 OS network sandbox。

## 唯一允許的後續同點修正範圍

由原 owner 至多一次 targeted fix：限共用 `findNewMoneyCalque` 的明確金融語境判定及兩份既有 owned tests，補入本次保留現金漏報、換鈔量詞與一般消費誤報反例；保留已有 true positives、日常 negatives、mask/行號與 R069 行為。不要以放寬／刪掉反證 expected 遷就 matcher，不用改 EP66、R072 或任何舊 ruling，不改歷史 packet，不要求全面語意自動化。本人不自修、不追加 integration I3；候選目前不接受。

threadId：工具沒有提供，由實際 envelope/root 連結；未捏造 ID。
