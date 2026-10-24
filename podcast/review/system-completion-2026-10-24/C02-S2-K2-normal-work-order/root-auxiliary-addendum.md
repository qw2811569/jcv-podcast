# K2-NORMAL：Root 輔助載體定稿授權

2026-10-24T05:46:15+00:00。這是沿已採G/B及原05a診斷的工程表示，不是新政策、金融裁示或source接受。原draft保留；本addendum優先，解除「須Root逐一寫完小載體鍵名」的等待。

1. Root採draft的registry方案：producer固定讀episode-registry.json且create時核active/E/fri/air_date/selection_date；B.registry_ref綁正常當時raw registry的create-only snapshot完整triple。每fresh重讀固定current registry的該E身份；同E缺失/日期/slot改變拒絕。無關episode/status/active進度變化不改授權也不使歷史B憑全檔SHA誤失效；fresh記錄current bytes雜湊，但不得stat後改填caller的snapshot triple。snapshot不是caller自製的新authority。
2. retrieval closed表示採 {ref,market}，其中ref完整triple，market只twse/tpex，唯一定位receipt.markets中同market；descriptor.market必一致。extraction採 {ref,record_id,method}，record_id固定twse_pdf/tpex_detail；method明別重用原PDF.js extraction或JSON data.content UTF8，驗原audit實際欄位及raw/text關係，不捏本次新抽取。
3. import/adoption及request/PIN/intent的小型exact schemas由真Cloud source作者在上述語意內一次工程定稿，於API-CONTRACT.md及api-contract.json列精確keys/paths。不得新增G/B/descriptor頂層keys、任意required_refs、可變latest、policy權限或大registry框架。import必綁五真input及retrieval/extraction receipt census、真imported_at；adoption必綁同import、profile、明確normal entry與真adopted_at。root已採profile契約可釘原clarification.md完整12174B/SHA c3fcc131d2e70ebf5d754e657e0a56e4d68931559ae11fb16795bbc3ff5211bf；正常seed/copy保原bytes，不能拿source_as_of或本addendum時間冒採用時刻。aux全進fresh census且無G/B循環引用。
4. PIN及owned B/intent定位必為正常producer的固定per-episode路徑，內容create-only，來源是同normal request的真輸出。相同intent重跑完整fresh後沿用原receipt/G/B/bound_at，不因現在時間改變重建；不同intent、consumed重綁拒絕。PIN刪除時，只要原owned B/intent/正常採用原件仍在，就必critical，optional不可null。不得只憑可清空mutableflag、掃latest或試過某任意路徑不存在就降級。partial retry與已完成後刪件須按實有immutable evidence區分，無法證明則拒絕並保原件，不overwrite。
5. YearView仍原七keys，previous-generation/append provenance只能在正常immutable附屬receipt，不往G塞新key或改v2。K2的正常首建與sameintent重跑必真做；尚未實作的額外generation/rebinding分支可明確critical unsupported，保fullK後續義務，不假稱已證全history。
6. K2最小正常正例是source-only genuine CLI/public producer到G/B/PIN/fresh reader。舊strategy calendar私有brand及金融resolver不改；不得手捏calendar冒原parsed brand。11/02–06需求及空命中是此view查詢的窄證，完整v4/STOCK/resolver接線仍V/fullS2必做。

Root review仍核實際aux schema/正常原件/最小負例；作者不因表示自由跳過語意、造簽章或提前接受。此檔不是Cloud RELEASE；先封final compact工單給Root核manifest後才派。
