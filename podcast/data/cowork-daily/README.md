# Cowork 每日市場分析入口

這裡放 Claude Cowork 的每日盤後分析原稿，供週三／週五 Podcast 研究 brief 引用。

- 檔名固定用 `YYYY-MM-DD.md`。
- 首行固定寫 `<!-- as_of: YYYY-MM-DD -->`；日期必須與檔名及 `episode-registry.air_date` 完全一致，且首行不得放 agent 操作自述。
- 這是內部研究入口，可保留來源衝突、缺口與待驗項目。
- 公開腳本不得直接帶入「查不到」「資料不足」或代理人操作紀錄。
- `build-cowork-brief.mjs` 會以 path、SHA-256 與 bytes 綁定當次使用的原稿；不靠模型記憶。
