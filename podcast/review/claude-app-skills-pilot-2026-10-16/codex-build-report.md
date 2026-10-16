# Claude app 施工準備交付

結果：`BUILD_PREP_DONE`，範圍是開發機上的 exporter、Drive 上傳計畫介面、Notion 候選設計與純本地 gate、奎叔整稿 Skill 初版、首次設定清單與測試。未達到 app 可正式製作或 EP65 已備妥的完成線。Skill 待主責 Claude 內容複審，雲端連線與實際 consumer 接線另驗。

## 分支與施工基底

- 遠端預設分支經 `git ls-remote --symref origin HEAD` 核對為 `migration/podcast-standalone-20261007`；已 fetch，以 `ab3046d39c48f50e95af6d840c95ec980784dbe5` 開新分支。
- 工作分支：`feat/claude-app-build-prep-20261016`。
- 獨立 worktree：`/home/chenkuichen/app/jcv-podcast.worktrees/claude-app-build-prep-20261016`。
- 此報告與程式在工作分支一起 commit/push，最終 HEAD 以交付末訊及原 review 目錄的 `codex-build-push-receipt.json` 原生 Git readback 為準；避免將 commit 自身 SHA 寫回同一 commit。
- 主 checkout 沒有 commit，也沒有清理其既存修改或證據。未合併、未部署。

## 環境與設計依據

開工已讀 AI_CONTEXT、`shared-context.py check` PASS：revision 43，state SHA `3318efad8894b04c988c1a5f4a28847c216d1273fa8fa24450bb6583655822b1`。physical cwd 起於 P3 指定 review 目錄；hostname 與 GCE metadata instance/project 均核為 `jcv-code-dev` / `serious-courage-498515-g0`。這輪無正式 VM 連線與 GCP 變更。

依 [OWNER-DECISIONS.md](OWNER-DECISIONS.md) 決定②私人 Drive、決定③Notion 候選區及決定①EP65 同包雙稿；依 [PLAN.md](PLAN.md) §3/4/6/7 施工。兩份文件為原件逐 bytes 複製，沒有重寫裁示。讀取 repo INDEX、cowork-workflow、editorial-method 與相關 PLAYBOOK、實際 author policy／Notion writer／production lock 的 source。依 `codebase-memory` 技能採 source fallback：本輪沒有可呼叫的圖譜工具，未聲稱圖譜完整驗證。採 `skill-creator` 建可攜 Skill；同模型子工作與工程檢視均不算跨模型內容簽字，未使用 Pi 或直接繞 launcher 呼叫外部模型。

## 可檢視產物

| 產物 | 路徑與狀態 |
| --- | --- |
| Exporter CLI | `podcast/tools/export-app-package.mjs`：export、verify、drive-plan，必填明確 source/output roots；本地操作 |
| 凍結契約 | `podcast/tools/lib/app-package.mjs`：逐檔bytes/SHA、manifest content-addressed ID、同版重送、generation/parent鏈、原子發佈、路徑及UTF-8/JSON/大小檢查 |
| Drive 介面 | [exporter-and-drive.md](exporter-and-drive.md)；`prepareDriveUploadPlan` 只回 `PLAN_ONLY/executable:false`，無upload實作／token讀取；[drive-plan.fixture.json](drive-plan.fixture.json) 的 folder ID 是明標假資料 |
| EP64 乾跑 | [ep64-export-config.json](ep64-export-config.json)、[ep64-export-receipt.json](ep64-export-receipt.json)、[ep64-package-manifest.json](ep64-package-manifest.json)、[source-preservation.json](source-preservation.json) |
| Notion 設計與介面 | [notion-candidate-design.md](notion-candidate-design.md)；`podcast/tools/lib/app-candidate-contract.mjs`，欄位/狀態、完整分頁nested雙讀、投影、當版互審與owner/來源/錄音/單writer gate，永遠只plan、`operations:[]` |
| Skill 初版 | `podcast/app-skills/jcv-host-script/SKILL.md`，v0.1.0；references內11份完整canonical機械副本及source-manifest；待Claude內容複審 |
| Skill 可攜 ZIP | [jcv-host-script-0.1.0.zip](jcv-host-script-0.1.0.zip)，由 `podcast/tools/build-app-skill-zip.py` 產生，exclusive create與ZIP readback；[skill-zip-receipt.json](skill-zip-receipt.json) 綁原始Skill/規範manifest/ZIP各自SHA |
| 本人第一次設定 | [本人第一次設定.md](本人第一次設定.md)，8步，涵蓋Drive/Notion/Skill/開一集；只等待本輪這一份Skill，不依賴未施工圖卡Skill |

## EP64 乾跑結果與缺件

package_id / manifest SHA：`146eaf291df0bfba38af4f7c3098027fbad61624328ffac771679448a1c4e688`。最終generation 2將規範清單SHA再釘入Skill身分，parent為保留的乾跑初版；兩份export config可依序重建版本鏈。14檔存於工作樹 `podcast/data/app-packages/ep64/<package_id>/`，已重讀hash並驗同版重跑 `changed:false`。這是ignored runtime，保留在開發機；Git只帶config、manifest及receipt，不額外push原研究／榜單原件。

本地EP64 canonical只有preclose，研究取P3已保留的救援原件 `review/formal-cutover-2026-10-15/ep64-record-now-source/research-pack.md`，manifest明標 `retained-evidence`。它包含站牌原文與來源路徑；真正 `valuation-v1-stations.json` 在可用本地來源缺席，沒有冒充原JSON。榜單及market pack是截至2026-10-15(Thu)的preclose，研究描述2026-10-16(Fri)，兩種截點不當成同日齊料；缺當日postclose、thesis、前集實錄與完整單元契約都留gap。

本輪沒有外查或重算行情，也沒有確認研究中的可播數字，未推翻其舊結論。facts的已驗metrics為空，所有包固定 `consumable:false`；乾跑不是合法正式寫作包、不可拿去給EP65使用。上游真資料到齊及內容gate通過後的consumable producer尚待另案接入，這輪不以假欄位洗綠。Skill載入此包應回具體缺件，這是正確拒件。

## 測試與工程檢視

- `node --test podcast/tools/export-app-package.test.mjs podcast/tools/lib/app-candidate-contract.test.mjs`：27/27 PASS，[原文](node-tests.txt)。
- `python3 podcast/tools/build-app-skill-zip.test.py`：3/3 PASS，[原文](python-tests.txt)。
- `quick_validate.py podcast/app-skills/jcv-host-script`：PASS；11份references逐 bytes/SHA與基底canonical一致、Skill相對連結核對通過。
- `node podcast/tools/check-node-runtime-callsites.mjs podcast/tools`：PASS；`git diff --check`：PASS。
- EP64真原件dry-run、逐檔hash、重送冪等、來源pin讀後一致及Skill ZIP CRC/完整bytes讀回已驗。Drive計畫只使用標示TEST_ONLY的folder ID，沒有真雲端請求。

負例含：來源漂移、錯package ID、改一字、額外檔、路徑穿越／symlink、音檔假裝文字、壞UTF-8/JSON、manifest/檔案超限、非法identity/偽造consumable、generation重用／錯parent、錯集／舊包／Skill、缺來源、過期自審/原文互審、錄音binding、canonical漂移、多writer、缺consumer、Notion漏分頁／nested／編輯競爭與畸形intake。工程檢視找出的manifest驗證、讀前限制、版本鏈、文字型別及畸形候選例外已修並補測；檢視是同模型工程檢查。

候選測試中的model/owner/lock/checker原文都是明示fixture；程式驗回執一致性，不證明真review、真數字語意或OS鎖。現行author policy仍是claude-code，consumer尚不支援app provenance；真介接會被 `CONSUMER_UNSUPPORTED` 阻擋。未跑整個repo舊製作測試矩陣，也未執行author/delivery/recording-ready製作命令。

## 首設與後續驗收

主責Claude先讀Skill原文、規範manifest與ZIP，做內容複審；本人按8步清單用Mac/web連自己的私人Drive/Notion、裝複審後Skill，手機實際試讀／留言。UI字樣由子工作本輪核官方正文，清單已附來源；本人帳號入口、組織政策、手機功能仍未驗。官方Notion MCP沿本人存取權限，不能假稱只授權一頁；正式頁禁止app寫入是流程規則。

後續須建真私人folder/database並登記exact ID、實作Drive uploader與readback、接候選reader及受控consumer/author policy、用完整新集封包真驗來源／自審／跨模型反證／第二讀／owner選稿，才能試EP65與正式採用。這些是明列交接，不是已完成能力；本人不用回VS Code做正式環境確認。

未連正式機，未寫Drive或Notion、未建database、未改EP64、未搬憑證、未發Telegram，未變timer或任何錄音／已發布事實。
