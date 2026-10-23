# C10 implementation report

狀態：**APPLIED_NOT_ACCEPTED**（待 controller 的 Pi 獨立反證；不宣稱 C10、系統或 EP66 已正式驗收）。

## Matcher 與高信心邊界

- 共用 helper 先移除同行 HTML tag，再限於單行判定，不跨句泛化。
- 高信心 positive：`一筆新錢`、`一筆新的錢`；或裸 `新錢` 在同句後 0–16 字接「進場／投入／投資／買股」動作。
- 明確排除 `新錢包`、`新錢幣`、`換新錢`；程式只定位，不自動換字，不推定法人流入、新增買盤、新鈔或資金來源。
- `publicStyleText` 保留行號；完整 lint-ignore 與 HTML 註解遮罩，未成對邊界維持 fail-closed。

## 唯一 owned test run

- argv：`node --test podcast/tools/cowork-style.test.mjs podcast/tools/lint-deliverable.test.mjs`
- exit：0
- counts：81 tests；81 pass；0 fail；0 skipped；0 cancelled。
- 原件：`test.argv`、`test.stdout`、`test.stderr`、`test.exit`。

## After pins

- `podcast/voice-profile-奎叔.md`: bytes `31134`; sha256 `254c26fa561f0188d2f1bac69aeec68a73845b3faac111e0e7438175095eda41`; blob `8db60c0be99980680bf955a73ad0bf4b52957938`
- `podcast/decisions/owner-rulings.jsonl`: bytes `60120`; sha256 `3a36f505c53fdd655ab7a35f75811c79fb0fe3c4a2f1fa1c650ea72e1acdab45`; blob `b00540f87fe7eedd5456b2f0a048a2049bd8fc18`
- `podcast/tools/lib/public-style-rules.mjs`: bytes `1579`; sha256 `23d307306bf612188eb05ac6dc79e19f969bc8c9f7a6d4c790b89f88066f54d1`; blob `d2773c83002e979677ba32e3bd25a5b11910cd57`
- `podcast/tools/lib/cowork-style.mjs`: bytes `7638`; sha256 `d71ded61d99d97f600a55fc8a0839b348b9e1f0e624aebf3a03a489e45037f5d`; blob `7ff0d0892f2c6c36df86d5143fc1ea435af0447f`
- `podcast/tools/lint-deliverable.mjs`: bytes `29308`; sha256 `a3d76f31e53fdf16b5e09130089a2610225e2381701d2fd48ad5d8728fc0192f`; blob `59e5acfd180818b9d21828f8bf863a8761c50f3f`
- `podcast/tools/cowork-style.test.mjs`: bytes `13276`; sha256 `e5d95ca3852751d5e399fd97313fc25e1dfae9f4c5e8bfb1956bd46ded8d84aa`; blob `d628f6c3bce2e11ce6beff619ba9d0229fcec8ca`
- `podcast/tools/lint-deliverable.test.mjs`: bytes `19192`; sha256 `30cfe0c7da2dc435e0eea638bb4f74238655e62a25ea787e868c1ec41fa64b88`; blob `3d006321aaef2192067ffad4b0abdc750063aba1`

## Append-only ruling proof

- 原 ruling prefix：58,598 bytes；SHA-256 `6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8`；preserved = true。
- R072 只 append 一行；完整保留 R069 與既有 `findMoneyCostCalque` 行為。

## 未測 gap

- 未做整稿自然度語意判斷；linter PASS 不等於自然度驗收。
- 未修改或測試 EP66 稿件。
- 依窄票限制未跑 full CI、VM、FinMind、真行情、模型或外部網路。
