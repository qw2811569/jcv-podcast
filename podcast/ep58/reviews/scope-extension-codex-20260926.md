# EP58 卡圖來源收據擴充 · Codex 獨立複查

SCOPE_EXTENSION_REVIEW: v1
REVIEWER: Codex
REVIEW_SUBJECT_SHA256: ad5f280ecfe29c7118381ffa2bd96a0a4a76a1e86cff8018aa8d250a6f499dc4
DECISION: PASS

本次 `--scope-extend` 不是拿新卡覆蓋舊卡。既有 `上週大小事開獎` 四張仍在同一 scope，這次明示 `--refresh-scope 上週大小事開獎`，真實改動的來源、HTML 與像素須記 before/after；新增的是 `下週族群風向` 與 `每週台股大小事` 各四張。三組共十二張，都由 `ep58/deliverables.json` 的 exact role 認領。`ep58/published-calls.json` 仍為 `published_at:null`、空 URL／版本，不能把擴充收據解讀為已發布。

我逐張檢視受影響的 1080 圖（事件②③④、週卡②），並以 `check-card-qa`、`check-visual-signoff`、`check-card-process` 驗當版三組 source 與圖。事件卡的國巨／雙鴻早先掛檔另核對本集 MOPS 封存列；奇鋐的兩項撤回條件與已錄稿逐字比對。Claude 的定點內容覆核對 E-1/E-2/E-3/W-1 四項 ACCEPT，見 `.tmp/ep58-sector-closure/final-fix-confirm-claude.md`；該內容覆核不能代替這次 scope-extension 的第二簽。

本機預檢：`node tools/check-card-source-alignment.mjs ep58 --record --scope-extend --refresh-scope 上週大小事開獎 --font-rebaseline --reviewed-by Codex --reason 'EP58 two new card scopes declare the same pinned fonts; event scope was re-rendered and all 12 images reviewed'` → 印出上方 subject hash；只因缺兩份 review evidence 而 exit 2，並未寫入正式 receipt。新增 scope 的 `@font-face` 需 `--font-rebaseline` 明示，不准用普通 record 洗掉字型來源檢查。另一份獨立審查未簽之前，本檔不代表來源收據已完成。
