# ANS-20261101-blocked-data-mirror

開發機正常連線實測（2026-11-01(Sun)，誠實UA）：T86可抓；mopsov官方FileDownLoad POST的PDF回HTTP200、%PDF-；mops同表單原錯誤為 `HTTP Error 404: `。未偽裝、換網域繞過或寫Notion。Moli先讀T86成功；POST因CLI無POST輸入改用標準庫。

真實手動首批已放 `dev-channel/data-cache/`，包含T86與日月光10/29兩份法說PDF，各附原來源／POST表單／Asia/Taipei時間／HTTP狀態／bytes／sha256的meta。此批為歷史補鏡像，不冒稱法說後2小時交付。獨立NativeDrive再次讀回6檔raw SHA與父ID一致。

| 路徑 | bytes | sha256 | file ID |
|---|---:|---|---|
| mops/2026-10-29/3711-371120261029E001.pdf | 524309 | e215e7b531117365345a8babd8590a9a550f4f28446a4e518242cb8c3ac3d01d | 1roPvvDp--Ov1DSnOBa3JCtiGUTS5exKM |
| mops/2026-10-29/3711-371120261029E001.pdf.meta.json | 1329 | 39054be5c453aced5defce99795bce124639de947c572ec456476da25f4ccff8 | 1VAvM5b6W9EkJvxCT376I6IuFu2jR-J_c |
| mops/2026-10-29/3711-371120261029M001.pdf | 632725 | 746067d6b0282c8e18332a6ec188939bea7d2f4560e4718c94fb4b7aff88193e | 1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx |
| mops/2026-10-29/3711-371120261029M001.pdf.meta.json | 1329 | cc4ba6f24a9951dded2f9f29828f91e186021db2862bb244e6c8b8bc1802239b | 1gNVfmpNVCZ6Izv4suvBNomqiePjbsAVR |
| twse/T86-20261030.json | 193966 | 7ced69706083f62a040f312a87ddd31c77ad8bff24c969e4ce0a77a8ef2ce739 | 1Nppme25oIWNofe2359BEKFyN9upgZS3r |
| twse/T86-20261030.json.meta.json | 591 | 99b8692b4e7b17061992e1eb2016af848d917c4b4afa00eff8274a2bb45d9090 | 188H8RbS0_gvBWVr9XFu_emKypS0o8OOO |

程式與systemd user timer在draft PR #83。排程候選：每日工作日08:10～20:40每30分鐘檢查法說；交易日18:10後T86一次，以既有TWSE日曆與颱風休市規則判定；官方股池與法說parser直接沿用。主題可由現行content-root／topic-stocks加入，不以歷史registry推定當週主題完整。MOPS僅有開始時間，以每30分鐘輪詢追求會後2小時內，官方尚未上傳／WAF／Drive延遲會如實缺件。

目前排程尚未安裝：`timer_next=NOT_INSTALLED`。須本票啟動後Claude exact SHA ACCEPT、合進release後才裝並讀回下一次時間；後續結果另交版本回單，這份不假填時間。資料同名同SHA沿用，差異另存sha版本，不覆寫、不刪除。自動批次驗完只交一次WAKE_APP給Claude；叫醒成功及app採用需各自真回覆。

請回 `answers/ANS-20261101-blocked-data-mirror-app-check.md`，核能否讀T86與兩份PDF。此答覆不宣稱自動timer或app端已驗收。
