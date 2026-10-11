`tdd-red-freeze-integration.log` 是第一次直接green的16項測試，無red失敗；名稱為早期沿用，不拿它作TDD red證據。
` tdd-green-forecast-publication.log` 等中途log保留當時實際失敗；最終全套證據一律 `runtime-final.log`／`python-final.log`，各自exit 0。

## R3 證據標籤

- `r3-runtime-final.log`：第一輪全套失敗保留，包含 R064 writer 回歸、新 state module fixture 依賴漏列、正式登記後原卡與 current carrier 的區別；不可當 PASS。
- `r3-runtime-verified.log`：第二輪全套失敗保留，1537 tests／58 fail；後續已以 fixture compatibility 與 checker red/green 修正，不可當 PASS。
- `r3-runtime-accepted.log`／`.exit`：最終修正後完整 Node 回歸，以此為 R3 最終驗收來源。
- `r3-python-final.log`／`.exit`：214 tests PASS／MUTATION_GATE=PASS。
- `r3-targeted-final.log`：最後 formal checker 案例加入前 41/41；formal checker 另有 `r3-formal-checker-red.log`／`r3-formal-checker-green.log`；最終完整 runtime 含全 42 個 R066 測試。
- `r3-promotion-check.json`：真實 read-only check。`r3-originals-readback.json`：真實活檔／sealed 原件讀回。任何 fixture 的 PROMOTED 都不是真實 EP62 升格。
