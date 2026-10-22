同一任務繼續，這是後續真 native C1 的最小可行性審核，與 Claude 正在修 B1/B2 相互獨立。本 worker 只能讀封包／寫 C1-assessment.md，不改 source、不開子工單、不預簽 native。你與 root 同 OpenAI，不冒跨 family。
請以原 SOURCE28／Capture schema／Permit／immutable approved baseline 不變為前提，追 native_systemd._canonical_observation → native_capture.Reader → original guard/operator 所需 predicates，回答三個具體問題：
1. file-only CAS 已 durable、新 N fragment 已存在而 GetUnit NoSuchUnit，是否有既有 schema 的真實表示讓完整 after-Boundary 通過？原 v2 說 row可以MISSING，但現在 C1 拒 knownfragment。NoSuchUnit 僅是不在 manager memory，不能造 LoadState。請逐項說可做的既有 root/reader 修正，或證明必須 owner 改哪個具體契約。不得用LoadUnit當getter／跳afterBoundary／先Ref來解。
2. 原 collector _unit_state 要十二欄，但原實拍不同 type 各缺兩欄。新 reader 所填 inapplicable 欄值是否有原契約或native原件依據？檢查真 compare/validation而非只憑常識給預設。若無，指出需要的最小原件或明確owner決策，不能把同source技術修正說成必須改政策。
3. allLoadedPins 包含deadline service；真批准baseline尚未觀察。是否有既有只讀程式入口能取批准baseline/closure原件以決定相容性？只指出封包中可證的path/shape，缺路徑不要猜。尚未觀察正式baseline不等於它無效。
請交最小實作／驗收路徑（若仍在原授權可行）、真正需要owner回答的單一問題及確切條款（若不可行）、與仍可獨立推進的工作。不得重複空泛整份native設計，不新增通用framework、schema或owner authority，不放寬coverage；file-only與ref獨立durability/原FD/activation/原件等值維持。先前Pi只證raw不相容和有限nativefacts，請辨別那是證據不足，還是有邏輯矛盾，而不是因前輪標gap就自動停工。這是source審核，不要求你執行測試或操作正式機。
