# 真互讀、退回與同版簽收

## 輪次

| 輪 | 同版對象 | Claude | Codex | 處置 |
|---|---|---|---|---|
| R1 | CHARTER／當版sources／原話調查，非凍結施工簽收 | 指出漏R051／雙鏈／兩集回看／本人端等 | 查current-legacy、source接縫與D0治理 | Pi整合，不假稱全歷史／全repo |
| R2 | 七件，`cd07340ce09e8289650ca3f0a6a145d1fba7bc0d799a016dbc58c63f4d3d687d` | REVISE，0 blocker／2 P2 | REVISE，0／1 | 改50分鐘／真ready時序；source drift不誤停整包；assert改explicit require；修歸因 |
| R3 | 十件，`0c1b8c6b03e5c6f7dbb54b5c7c3fab43a0840e13bb5124bdde1466774e8ac7c6` | REVISE，0／1 | REVISE，0／1 | 雙方獨立重現unit依賴真裁示，正常append會再次卡包；改全合成並加source-independence回放 |
| R4 | 十件，`5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a` | ACCEPT，0／0 | ACCEPT，0／0 | Pi同版綜核ACCEPT 0／0；三方參與，兩模型側 |

各方R4均真實重算、重跑unit；Claude另strace證只讀三份helper、mutation反證及實際內容暫存端到端；這些是其原件自述，主責不冒称全raw tool-wire可得。Claude JSON result與保存正文逐字核；Codex結果與最後run log留存。Pi驗整包／基準來源，不稱自己是獨立第三模型。

## 同版scope

R4 freeze含：PROPOSAL、REQUIREMENTS、START-HERE、CURRENT-GAPS、USER-INTENT、HISTORY、RULING-COVERAGE，以及freeze-review.py／verify-package.py／verify-package.test.py。原R8工程SPEC完整SHA仍`cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2`，不改原件；新包增補有效裁示與施工治理，不冒用舊八輪作全面需求／UI驗收。

三方共同接受的是：可開新對話、完成B0/D0後在明示有界開發授權中施工的計畫；不等於D0 ACK／runtime／staging／正式／自然完成。

## 收據小差異與非阻擋建議

Claude R4首行完整64字SHA正確，正文縮寫尾碼`5aef`誤寫；主責／Codex／JSON首行及獨立重算皆為上述完整SHA，以完整值為準，原正文不改。

採納其N1：README明定repo根、stdout JSON status／source_drift一起確認，Python找不到script的exit2不算合法drift。N2：整合者核對manifest必要artifact集合，防泛用checker的空清單漏驗；README／本檔及終止後logs確實入manifest。N3：舊__pycache__不收。這些不改R4十件bytes。

## 剩餘准入，不藏成已通過

B0有效ruling子條款與R059未ready判讀／current resolver、舊權威衝突須對帳；D0真实principal/session ACK、file-level包與可重建HEAD/current/release基準待新對話。手機／claude.ai歷史缺口、billing proof、真正owner-input auth、原生實點、staging／正式及自然時限未驗。未知或變動依法停受影響批，不默認本人重述／工程移交已完成。
