# DSX POD 技術範圍補充｜採用新官方技術證據

Thread：`83872484-a56a-44b3-85e0-bdb1ca3cb253`。

## 更正範圍

**採用 root／primary worker 新核的官方技術本文：800 VDC 已是 DSX POD core containers 的標準輸入設計介面。** 舊研究「D新聞稿沒有指明800V」只描述那份新聞稿的揭露範圍，仍然準確；不可擴張為「DSX POD沒有800V」或「尚無官方文件連結DSX與800V」。舊報告及原件保留，本補充更新可採用的研究結論。

官方技術頁： https://developer.nvidia.com/blog/achieve-productive-ai-capacity-faster-and-more-predictably-with-nvidia-dsx-pod/

發布：2026-10-21。依本次 root／primary worker 正文核讀交接，Power delivery 段 L68：

> DSX POD makes power delivery seamless with a standard input 800 VDC power design that begins with the electrical input to the core containers and continues through protection, distribution, grounding, rack connections, controls, and telemetry.

後句將上游發電、轉換及各地電氣方案的工程交由 partners；L83–87 說明基地與工廠可平行施工。這支持「現場準備與工廠預整合並行」，不是前置工程消失。

## 主筆最短可用語意

「輝達的技術文件已把800伏特直流電，定為DSX POD核心容器的標準輸入設計，從保護、配電到機櫃連接都納入。整合工作先在工廠做，場地可以同時準備；但誰供應哪些設備、何時交貨和賺多少，還要看各家公司的實際資料。」

## 仍不能跨越的界線

- **設計介面不是指定BOM**：未證明台達／光寶供應哪一項設備、占比或排他地位；Delta具名生態系也不等於指定800V供應商。
- **設計不是商業實績**：未因此證成已量產、客戶驗收、取得訂單或認列收入；early2027仍是交付目標。
- **兩條產品／時程分開**：DSX新建模組容器方案不能套用八月既有機房hybrid power rack的導入時程；同樣採800V不代表同一產品或同一部署條件。
- **最快14天仍有限定**：prepared site的現場部署，不是從零完成全案；不以技術頁新證據解除場地、供應與驗收限制。不升交易優先。

## 來源保全與本輪讀取層級

本輪無新網路、模型或ASR。上述新原文、發布日、行號及機制依使用者轉交的root／primary worker核讀，不宣稱本人再次獨立核讀該頁。使用者指向的 `review/cloud/EP66-U35-DSX-technical-root-native.json` 與 `review/cloud/EP66-U34-Wistron-primary-check/provenance.json` 在本輪指定cwd下均為 `NOT_FOUND`；故未宣稱已讀這兩份本地native，也不補造其SHA或讀取時間。此限制只留交接，不念進公眾稿。

僅追加本補充，不改舊report／receipts，不寫稿、工程、原因調查或Git。
