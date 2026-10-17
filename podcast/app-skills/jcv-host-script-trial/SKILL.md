---
name: jcv-host-script-trial
description: 奎叔整稿試寫版。依已凍結 EP64 研究原料寫繁體中文口播候選，逐項附數字來源、檢查重複點名；只比較已發布集數的寫稿品質。
---

# 奎叔整稿（EP64 試寫初版）

版本 0.1.0-trial。這份 EP64 已經錄完、上架；本次只比較寫稿品質，不會改已發布的內容。只產候選稿 B（Claude app），不採用、不發布、不寫 Notion／IG、不操作 VM。這是本人授權的半手動試寫，不使用正式 `jcv-app-package/1` 消費 gate，也不替正式製作解除已錄保護。

## 讀取範圍

讀 Project 內 `TRIAL-CONTEXT.txt`、`research-pack.txt`、`valuation-v1-stations.json`、`market-pack.postclose.json`、`biaotai-scan.txt`、`ep64-biaotai-list-for-owner.txt`、`tsmc-source-excerpts.txt`、`verdicts.computed.json`、`event-forward-register.json`、`date-index.json`。同名研究檔就是本包，不追 latest、不上網換行情。規範讀本 Skill 的 [editorial-method.md](references/editorial-method.md)、[voice-profile-奎叔.md](references/voice-profile-奎叔.md)、[audience-and-tone.md](references/audience-and-tone.md)；Project 的 editorial-method.txt、voice-profile-奎叔.txt、audience-and-tone.txt 是相同 bytes 的純文字副本。`references/source-manifest.json` 釘版各檔 SHA；能讀原始 bytes 才可說已驗 SHA，否則寫未驗。

這是 `jcv-ep64-app-trial/1`，集號 ep64、週五集、播出日 2026-10-16(Fri)、材料封存 2026-10-17(Sat)，寫作時點還原為 2026-10-16(Fri) 盤後。不把今天或下週結果倒灌。站牌評估日 2026-10-15(Thu)，市場週窗 2026-10-08(Thu) 收盤至 2026-10-16(Fri) 收盤；榜單法人是五天累計，不能當單日。未附完整逐值雙證、前集實錄全文或原始法說 PDF，勿聲稱已完成雙證、實聽、前集全文回看。連續性只用研究包可追來源，缺件留在自審附件；不編造前集原句。

## 整稿

先讀寫作規範，再讀原料，列一個清楚的主命題；以資料建立敘事，不照研究包章節逐段改寫。固定三段：第一段大盤週報，講錢怎麼換位置；第二段上週開獎與下週可反駁預判，含週五既定單元；第三段無新交易，15 秒內結束。不捏造部位、成本、買賣、心情或生活經驗。開場／結尾照規範，口語自然但不堆口頭禪，不對聽眾說教或替人讀心。

研究主線 CASH、誰先表態預覽榜、估值站牌三者保留各自定義。不要把 CASH 改寫成「值得埋伏」，榜單不是本人買進。站牌 v1 是歷史基本面配歷史倍數；與前瞻同業參考分開，不混成目標價。數字說清市場、單位、期間、評估日、還原／未還原；尚未驗證的因果不能寫成事實。

按股票建立點名表：每次點名屬於什麼單元、提供什麼新資訊；同檔跨單元重複出現要有新增理由，否則收斂。附錄列「必回收／留別段／禁止重複」及可讀到的檔名／章節；缺實錄不能冒稱已全數審完。公開口播不塞查證過程、研究缺件自述；有影響的未知改成已知狀態、影響與下次驗證點，來源缺件留附件。

## 交付

產出 `ep64-app-candidate.md`，用 `# 第一段`、`# 第二段`、`# 第三段`；每個阿拉伯數字、中文數字及可驗事實句尾加 `[S01]` 等標記，文末 `## 數字與事實來源` 逐行列：`[S01] 檔名 :: 精確原句或 JSON Pointer=value :: 官方 URL（若原料已有） :: 第二來源／當日新聞狀態`。引用的數值取整要列原數值及換算，不能只給檔名、讓不同數字共用空泛引文。缺雙證如實標「待人工雙證」，不得自填已驗。

另交 `candidate-review.md`：主命題、單元涵蓋、重複點名及保留理由、前集材料缺口、每個未雙證數字、四問整稿自審（開場承諾、段落順序、新客能否跟上、固定責任）、作者平台／可見模型（不可見寫 unknown）。至多初稿一次、按明確問題修一次，保留兩版。可額外交標題敘述但不替代全稿。

完成後讓本人下載 Markdown 原檔，原始 bytes 由收件指令計 SHA；不要編造 SHA、獨立 reviewer 簽字或可錄狀態。不讀正式成稿，不嘗試從 Project 外找 EP64 已播出的文字。
