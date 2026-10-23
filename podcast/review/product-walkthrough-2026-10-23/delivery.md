# 成品導覽交付：韭菜之聲工作台

**已私人發佈到 [Claude 原生互動頁面](https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC)，Version 1（1792723564-ca5a）。** 使用擁有這份 Artifact 的 Claude 帳號登入，首頁按「開始導覽」。後續更新沿用此 URL。

頁面提供「準備節目」「錄完收尾」「看週五進度」三個入口；可試兩稿比較、每稿一次修改、確認採用、錄完保護、圖卡篩選與預覽、週五不同時間和缺件情境。另有「怎麼用」與九步導覽。完整操作見 [how-to-use.md](how-to-use.md)。所有操作為展示資料，尚未連正式製作線。

## 作者與原件

- HTML 與 Cloud 容器瀏覽器 QA：原作者 session_0129dDTbMcNRnM9sQ94UCmUj，最終 [b522eab](https://github.com/qw2811569/jcv-podcast/commit/b522eaba7ee2ce4fe7d3bfd6d69c0202feb8c2ad)。
- 原生發佈與工具讀回：新 Cloud session_018JGmaUSTdwc5VDcEZGAmBY，[731fe9b 診斷](https://github.com/qw2811569/jcv-podcast/commit/731fe9b0dbc00ef7574c1338afa12d95effe7a19)、[b7e3818 發佈紀錄](https://github.com/qw2811569/jcv-podcast/commit/b7e381830dfbb385de12fc904199ddb86287c567)、[788f3ed 完整讀回檔](https://github.com/qw2811569/jcv-podcast/commit/788f3edf701ab706261842def520a32121d2be9f)。
- Artifact id：914131ca-ff45-4016-b72f-3860f91c74c9；原生 header 確認 owned by you、private、no runtime capabilities declared。未改公開分享設定，未覆寫其他 Artifact。
- Root 獨立逐 byte 比對已通過，見 [簽收收據](root-native-publication-acceptance.json) 與 [目前原生收據](native-artifact-receipt.json)。

| 原件 | bytes | SHA256 |
| --- | ---: | --- |
| product-walkthrough.html（b522原件） | 45582 | 65105c2f9968302251041a5b4b6ce8d94787376ef36a3701b4b5b17f0a4b1044 |
| native-publish-recovery/raw/native-readback.html（工具實際存檔） | 46128 | ec7441c5b0a61fe45043d2c5b90d966d4a38f8e5771bfc25e642516631e3e80a |
| readback 核心（offset531、45582bytes） | 45582 | 65105c2f9968302251041a5b4b6ce8d94787376ef36a3701b4b5b17f0a4b1044 |
| how-to-use.md（Root補上已發佈網址） | 3706 | 97b29705f8fe6298d9c8cc4b62c02d928656907147f5decde9122881c0832822 |
| native-artifact-receipt.json（目前狀態） | 4821 | 809c528feb16efdbe49fa9af0c145f4e180fe374e6783b0f91e549843a489490 |

原生前綴531bytes＋核心45582bytes＋後綴15bytes＝46128bytes。Root比對真讀回檔與b522 Git blob完全相同，沒有用source與wrapper重建讀回檔。工具完整publish、file-save read結果及privacy header節錄保存在 [native-tool-results.md](native-publish-recovery/raw/native-tool-results.md)；全文與節錄範圍明確標註。

## 網頁沒有 Allow 的處理

本人已確認原Cloud工單頁沒有Allow；舊操作指示撤回。原後端decision_reason_type=other，無法單由requires_action確定具體原因。CLI已正常升至2.1.309，帳號仍不支援互動接管，Browser Bridge未連。新的Cloud工單先保存診斷，再由官方正常scratchpad流程發佈同一份原件，沒有permission prompt；session與來源位置均不同，不能據此宣稱已定位唯一原因。沒有更改政策、偽造consent、改公開或用其他代管替代Artifact。

原request ee4b1916已被本成品取代。原生讀回原作者worker idle／activeActions=[]，但舊summary仍提需要permission，未冒native取消收據；可選清理的MCP Send Message也需確認，未執行interrupt/archive/delete。Root已由既有官方CLI送出「已完成、不再發佈」通知並獲投遞ACK，不代表作者已處理。這條控制介面的限制不影響已發佈Artifact；[精確收尾狀態](obsolete-publication-cleanup-status.json)。後續一律沿用已發佈URL，不需本人再找Allow。

## 已驗證與界線

- 最終HTML65105的Cloud容器Chromium檢查：raw／wrapped、390淺色／1280深色，五分頁共20個真visibility檢查通過。獨立HTML曾同時顯示五面板，已重現並加入hidden規則修正；舊負例保留。
- 最終互動：A/B、修改額度、採用防重、錄前檢查、錄完保護、圖卡預覽、週五情境、九步導覽、重設通過。字型請求刻意阻擋而有ERR_FAILED，未冒零資源錯誤。原件見 raw/final-browser-check/ 與 root-final-review.json。
- 原生發佈、私人header、完整HTML讀回與Root逐byte比對通過；原生viewer瀏覽器與本人手機尚未實測。
- durable wake subscription 登記mint_failed，發佈與讀取正常；沒有宣稱自動監看評論或更新。
- 工程來源ee1f967／tree0240保持，六Native SHA仍exact，Main HEAD/index保持。CI6四job與完整consumer已接受；native apply／手機到端／formal仍按原gates驗收。EP65已錄受保護、EP64原件不改。

初版d752與修正b522的交付／NOT_PUBLISHED歷史仍保存在原Git commit；本文件呈現目前已發佈狀態。
