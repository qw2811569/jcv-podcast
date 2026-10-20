# EP65 D2 控制面交付

D2 本地修正完成；23 D tests＋1 真B2→D CLI合成接線＋13既有Notion mock回歸，**37/37 PASS**。不是EP65內容可錄或正式流程驗收。2026-10-18(Sun) 02:12:14 +0800。

- P2-3：regular單檔16MiB／manifest4MiB；共用proof採256檔/source128MiB。sandbox512MiB、工具/支援樹128MiB，各4096檔/8192entries/depth32；先stat與budget再讀。真EP63 143來源、73,176,335 bytes、5,063,857-byte JSON可digest，原件SHA前後相同。另有143檔75,365,011 bytes、189,967-byte manifest、192 chunks完整合成鏈，真checker因缺研究正確BLOCKED。
- P2-4：只改候選標題`候選稿B｜EP65 r0 草稿｜…`，正式仍`EP.65`。同mock workspace先真D syncNotion候選，再真syncRecordingNotion正式writer，兩步成功；既有本人正式頁仍拒絕且零改寫。D selected缺雙稿仍在開client前拒絕，未跳root gate或改正式writer搜尋規則。
- P2-5：init/load/gate呼叫同repo B2 proof CLI（shell:false、60秒、stdout上限1MiB），驗原run與全部native/chunks/final/CORE/方法鏈；不execute exporter。移除legacy init。缺helper明報503，未建state或placeholder PASS。回覆hash逐一對照原sidecars，config/gate/Notion receipt留exact SHA與scope；不rewrite/normalize原manifest。
- 原nonce、CAS、單次消耗、0/1修訂、binding保護、真gate、正式consumer/root gate/鎖均保留。未接producer仍503。

紅綠：`ep65-d2-capacity-notion-red.log`兩真失敗；`file-bytes-red`與`tree-red`分層重現。`capacity-notion-green`為早期容量/Notion綠；`legacy-rejection-red`及`native-chain-progress`保留移除捷徑/inline→bounded過渡證據。最終以`ep65-d2-final-green.log` 23/23、`ep65-d2-b2-integration-final-green.log` 1/1、`ep65-d2-notion-regression-green.log` 13/13為準。helper施工期收據留於pre-freeze檔，未當最新版PASS。

`ep65-d2-final-test-before.json`與`ep65-d2-final-validation.json`證本線四檔、B2四檔與A2 template九檔前後SHA全同。最終helper `5331f966edeea9ab8e0d8a50495c0280dc88c328bdafa1ae033a45ac5f3f9944`；template `a605867c13d44191e6e1546fbe918fc8eb11b02cd04dbae720447b05271b97be`。scope為operator-pinned receipt integrity，非遠端簽章或live證明。

本線程式/測試/README完整清單（同repo根相對路徑）：

- `podcast/tools/ep65-flow.mjs` SHA256 `4599e18a30b3b1b3d3919a39be84600237096e1b38c4e3b15177270ae4a0e799`
- `podcast/tools/ep65-flow.test.mjs` SHA256 `3bdc8deb5d9fac81a77e162bda0d4889faa9eee6f54b07969f5e2a01c5ca2251`
- `podcast/tools/ep65-flow-integration.test.py` SHA256 `896ffa8d62190201ff51033c5ff442658994f3d3fdaf078f1f655d65bd5e86de`
- `podcast/tools/ep65-flow-README.md` SHA256 `74ba1792e79f483df8e2eb1e9267751624ec106ab04c15a08cde995375291129`

完整本線文件/紅綠/收據/逐檔bytes與SHA見`ep65-d2-files.json`；契約`ep65-d2-contract.md`，scope原件在`ep65-d2-evidence/`。必要跨線相依：B2 `ep65-package-proof.py/.test.py`及app-intake原交付、A2 `ep65-data-export.py` template；不copy整合樹。B/D integration的B fixture顯式使用既有worktree之唯讀validator root（canonical缺recording-draft-segments），不是runtime自動fallback。

開工/收尾shared check revision68 PASS，dev metadata核對。graph coverage排除tools，結構查證採精確source fallback。實際dev root仍缺真包/A/B，status只讀且registry SHA前後相同。未commit、部署、叫模型/producer、選稿、寫正式Notion/Drive/錄音或EP64；本人真EP65資料與正式consumer採用仍待主責，writer維持未啟。交主責整合／跨模型複審／CI；不宣稱可部署或可錄。
