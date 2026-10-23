# EP66 U34 緯創／DSX POD 官方來源窄查

結論：已有足夠官方資料把「產業為何改變」寫深。本人轉述的「黃仁勳只為他服務」「四個月到兩週」「一次七台機櫃」尚未取得對應的 Berlin 原聲或可讀字幕，不能把這三句當成已核實的引言，也不能據此說本人轉述錯誤。本票僅查證，未改口播稿、程式、Skill、原始資料或 Git。

## 三項裁定

| 要核的敘述 | 目前可證明 | 尚缺／寫稿邊界 |
|---|---|---|
| 黃仁勳稱讚緯創只替 NVIDIA 服務、專做機櫃 | 10/21 DSX POD 官方合作名單同列緯創、QCT、Foxconn（Ingrasys）、台達電等；緯創 10/13 官方稿展出多種運算、儲存、網通系統 | 這不能決定演講中 only／dedicated 的主詞究竟是公司、工廠、產線或 POD，也不能推成排他訂單。精確原句與時間碼未取得。 |
| 從四個月縮成兩週 | NVIDIA 10/21 新聞稿明載：場地的電力、冷卻、網路等已備妥後，現場部署由六個月縮至最快 14 天；不是接單到出貨，也不含所有基地工程 | 「四個月」可能是另一工程階段或另一說法，目前未找到同口徑官方原文。不可把它直接修成整個出貨週期只要兩週。 |
| 一次出七台機櫃 | 官方正文支持機櫃等系統在工廠整合、驗證後，以容器部署單元運送；單一 Vera Rubin NVL72 機櫃有 72 GPU／36 CPU | Berlin 的「每 POD 七個實體運算機櫃」目前只找到非本票採信層的報導線索，未取得可讀官方原聲、字幕或文字規格。暫不拿七台或 504 GPU 當本票已核事實。 |

來源：[NVIDIA 10/21 公告](https://nvidianews.nvidia.com/news/nvidia-introduces-dsx-pod-ai-factories-to-accelerate-europes-infrastructure-deployment)、[官方技術長文](https://developer.nvidia.com/blog/achieve-productive-ai-capacity-faster-and-more-predictably-with-nvidia-dsx-pod/)、[緯創 10/13 官方稿](https://www.wistron.com/ch/Newsroom/2026-10-13)。

## 可交給 Claude 的敘述骨架（事實與推論分開）

**已核事實：以前卡在哪。** 傳統現場整合需要安裝機櫃、拉線、接管，再做系統驗證；電力、液冷、網路互相牽制，專業工班與現場工程成為排程關卡。

**已核事實：現在移動哪一段工作。** DSX POD 把機櫃間線路、配管與功能驗證往工廠移；製造商整合容器的同時，另一批人準備基地。到場後仍要定位、連接外部水電網、確認運輸與系統狀態。這不是把所有工程消掉，而是讓兩段工作平行進行。[官方技術長文之 Technical requirements／Parallelizing factory integration and site preparation](https://developer.nvidia.com/blog/achieve-productive-ai-capacity-faster-and-more-predictably-with-nvidia-dsx-pod/)。

**同業比較的可核範圍。** 緯創、QCT 與 Ingrasys 都在同一批合作名單，官方產品頁也列出各家。現有資料能談的是：各家都要把運算、供電、冷卻與網路做成能整套交付的系統；無法用這份名單排出誰較純、誰獨占，更不能推成三家公司已有不同金額訂單。[DSX POD 合作夥伴與 FAQ](https://www.nvidia.com/en-us/data-center/products/dsx/pod/)。緯創 7 月官方 D1 廠稿描述的是德州特定工廠及 NVIDIA 相關製造安排，不能借它替代 Berlin 尚未取得的那一句主詞。[D1 廠官方稿](https://www.wistron.com/ch/Newsroom/2026-07-22)。

**產業含義〔推論〕。** 交付競爭可能從「能做出機櫃」往「能整套接通並通過驗收」移。受益能力可能包含整合、測試、液冷及電力工程；是否轉成個別公司的營收、毛利或訂單，仍需其公司揭露。NVIDIA 公告的全球交付目標是 2027 年初，不能改寫為現在已出貨。

**生活含義〔推論〕。** 若場地與外部設施配合，較早啟用的算力可能讓 AI 服務較早擴容。現有資料未證明一般使用者的訂閱費因此下降、等待時間必然減少，或模型能力因此進步；不把這些當已發生的結果。

**下次要對帳的具體事。** 2027 年初是否出現實際交付、接通與驗收；每家參與的產品與工程範圍；公司是否披露營收或訂單貢獻；部署速度是否仍受場地供電及冷卻限制。

## 機櫃數字不能混用

[3/16 官方 Vera Rubin POD 技術文](https://developer.nvidia.com/blog/nvidia-vera-rubin-pod-seven-chips-five-rack-scale-systems-one-ai-supercomputer) 的「七」指晶片種類，「五」指 rack-scale 系統種類，該架構描述 40 個實體機櫃；NVL72 的 72 指 GPU 數。未來 Rubin Ultra NVL576 另以八個 NVL72 規模機櫃組合。這些口徑不能拿來證明或反駁 Berlin DSX POD 每容器是否七櫃。若日後確認七個 NVL72 運算櫃，504 GPU 是條件算式 7×72，不是目前已核的整個園區總量。

## 真正讀回到哪裡

- [Berlin 官方頁](https://www.nvidia.com/en-eu/gtc/keynote.md/) 的實際播放器指向 [v-NGxyPjcrE](https://www.youtube.com/watch?v=v-NGxyPjcrE)，標題與頻道均核為 NVIDIA 的 Berlin 2026 keynote；5519 秒。該頁 JSON-LD 仍殘留 March 影片，不能只看結構化資料。
- [Berlin 官方 liveblog](https://blogs.nvidia.com/blog/gtc-berlin-2026-keynote/) 真連到 [DSX 段 R3x_MFzpUTQ](https://www.youtube.com/watch?v=R3x_MFzpUTQ)，官方 NVIDIA Developer 頻道，212 秒。兩支影片的英文 caption track 均標為平台自動字幕 asr；沒有假稱人工官方逐字稿。
- 兩支影片頁內實際提供的字幕 URL 均回 HTTP 200／0 bytes。完整影片頁內提供的 get_transcript 入口回 HTTP 400／FAILED_PRECONDITION。僅讀現有平台字幕入口，沒有下載影音，也沒有執行 ASR。
- [通用官方 transcript.md](https://www.nvidia.com/gtc/keynote/transcript.md) 實際標日期 2026/3/16、影片 jw_o0xr8MWU、02:18:51；不是 10/21 Berlin 逐字稿。本票已排除，未拿它來補引言。
- 原始回應的 URL、時間、bytes／SHA（有實際取得者）及判定在 provenance.json。未保存大 HTML 或完整逐字稿，以遵守 128 KiB 上限；缺少可讀字幕不等於該句不存在。後續不再擴張搜尋輪。
