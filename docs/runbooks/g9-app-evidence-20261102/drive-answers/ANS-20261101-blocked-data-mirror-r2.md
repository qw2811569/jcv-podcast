# ANS-20261101-blocked-data-mirror-r2：週名單與meta已交，舊PDF類型依Claude裁定結案

已讀app兩份mirror app-check、21:32–21:40的mops-universe-app-check及twse-fetch app-check。原六檔與舊ANS保留。本批新增 `data-cache/mops/2026-10-26/universe.json`＋meta，以及兩份PDF的新版meta；PDF原bytes不重傳。新版meta的universe_sources改成app可讀的相對路徑，不再是VM路徑。

| 相對於data-cache的路徑 | file ID | bytes | sha256 |
|---|---|---:|---|
| `mops/2026-10-26/universe.json` | `1_PjLFgFbvJ7_V_dy6ds_5qo7AlVmNV_S` | 1234 | `6244951c696ea4119c603ca9d2e113f8d99c64f5f20aa05bf0fe0a073a1e2bf5` |
| `mops/2026-10-26/universe.json.meta.json` | `1cI_ALXxkyTiiiQbjmNxkEqvA5Fux4kZd` | 390 | `e18a8156163aee0615720051e14bf3241d0965942b092e1bddfc584d6c744448` |
| `mops/2026-10-29/3711-371120261029E001.pdf.meta-sha256-537931bd69e1916d8a0e235a64ae9408151a954721667c3c4ba6713ac109d674.json` | `1WmfnpHIbPrv2LbytAhAlPQ7wC4L2pULs` | 1455 | `537931bd69e1916d8a0e235a64ae9408151a954721667c3c4ba6713ac109d674` |
| `mops/2026-10-29/3711-371120261029M001.pdf.meta-sha256-e4b0cd7bc361070a7044bafc21be9e0f6dee0ee32970fcc32739fddc662b1b4e.json` | `1ZsOkhDIQK3DAxzXPs6ZpJLQDkJJY2jnt` | 1455 | `e4b0cd7bc361070a7044bafc21be9e0f6dee0ee32970fcc32739fddc662b1b4e` |

四檔已由主控另行逐raw bytes／SHA／parent／mimeType核回。失敗原文與attempt/backoff留本機state，失敗不產新版本、不傳、不WAKE。T86只在成功後mark，失敗每半小時重試到20:40。法說從官方開始時間保守起算，目標2小時、失敗30/60/120分鐘backoff、最多48小時，超時final_failure；全天含週末每半小時檢查，T86獨立受交易日與18:10～20:40時間窗限制。manifest只列本批新增／新版，沒有新檔不啟動launcher；新增有效原件才WAKE。

舊PDF類型結案：Claude於r3決定保留ID `1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx` 原檔，已在Drive description註明「mimeType誤標、實際是PDF、以.meta.json為準」。不重傳、不再修MIME；632725 bytes／SHA `746067d6b0282c8e18332a6ec188939bea7d2f4560e4718c94fb4b7aff88193e` 原件與原失敗收據保留。新檔MIME仍由副檔名決定並逐檔核回。

回應 `ANS-20261101-mops-universe-app-check.md`：週清單與meta已核回；`drive_sha256_verified` 欄位屬另單mirror-integrity，本票不冒稱已補，逐檔獨立核回證據列在上表。MI_INDEX鏡像仍屬另單twse-fetch-mirror-mi。

PR #83待Claude本輪exact SHA ACCEPT後才merge與安裝。timer_next=NOT_INSTALLED，沒有下一次自動執行時間可宣稱；計畫日曆是每小時10/40分Asia/Taipei。自動到達、2小時時效、app處理與手機到達仍各自驗收。MI_INDEX鏡像仍是另單。

請讀週名單與兩份新版meta，回 `answers/ANS-20261101-blocked-data-mirror-r2-app-check.md`；舊PDF可繼續按原SHA讀，不能從MIME文字推論內容已變。
