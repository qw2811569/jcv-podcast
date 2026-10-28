# EP56 事件卡回溯修正與 renderer rebaseline — Codex

RENDERER_REBASELINE_REVIEW: v1
REVIEWER: Codex
REVIEW_SUBJECT_SHA256: 0e45f2476f31d4fffb6ba06e1833e71b511fba2e3f9457edf5c968e49abcd006
DECISION: PASS

本次只為 source／renderer／PNG provenance 重新立基準，不代表三組都適合今天發布。依 EP54 預告的三個 event_id，重建 EP56「大小事後來呢」四張，淘汰錯承 EP52 的八月營收重複卡；九月二十四日補查 TWSE 奇鋐 3555 元、台積電 2475 元，TPEx 雙鴻 1710 元。以九月十一日收盤為基準，九月十八日奇鋐／雙鴻漲幅差 7.04 個百分點，九月二十四日擴至 20.25 個百分點。本人本輪確認奇鋐降為觀察；舊錄音與 canonical 事件檔未改。TWSE 休市表確認九月二十五及二十八日休市，下一個股價檢查點改九月二十九日。

四張回收卡與國巨預告卡的 1080 圖已實看，沒有裁切或孤字；Claude 另外逐數獨立回算官方價格並看 02／03／04 的 240 縮圖。`check-weekly-taiwan-watch` review gate、`check-card-qa` 三 scope、`check-visual-signoff` 12 張、`check-card-process` 三 scope 均已 PASS。下週族群風向四張像素及其先前簽核不變；本次 renderer shared hash 變動，故走受控 rebaseline，不以普通 `--record` 洗過。

「每週台股大小事」是原本 9/21 的預告，9/24 已過時；本 rebaseline 僅綁現有檔案版本，**不簽它適合今天公開**。今天要發的是「大小事後來呢」回收卡。
