Root FULL 讀 d7fbad2 的 168 行操作文件；只改該文件幾個明確錯誤，不增加 code／設計 gate。

1. §3 #6「append 後 policySha 會變」錯誤。現行 native_trust._policy 第220行會 pop releaseRefs；hostConfigSha256 綁**穩定 policy digest**，index 追加不改它。raw SHA／完整 host read witness 確實會變，F5 必須在 holding 先驗合法 append 並 durable INDEX_ADVANCE，再採 last-seen raw/witness，close 起點後 strict freeze。不存在 descriptor 與 index 的 hash 循環。請直接更正文句及順序，不要沿用舊推論。
2. §3 的順序不應是 candidate→plan→長 CI。CI 對確切 frozen source/tree，先於3600秒 fixture。候選在已完成CI之後採，再用真 baseline snapshot 組 plan/兩個 operator-release review/descriptor/index，來源CI證據已先備妥。區分「依賴資料」與「實際時序」，不能在視窗內又等長CI。
3. §4「apply前後 N都必須不存在」錯誤。apply前 N缺席；apply成功應觀察批准後 N磁碟/manager/activation；fresh restore完成後及F5close時才證N缺席/後序GC。原不變baseline保留。把這點對應原CLI的既定apply→restore，不改測試目標。
4. 真template與manifest parser缺口**已在1e6修正，Root實跑原bytes**，不能仍拿你舊S1當未修疑慮。現在 main/WT report `F5-manifest-bound-controlled.json` 是真80123 bytes的0644受控fixture PASS；真開發manifest0664正當custody拒絕，非parser未通。可把實際staging安裝檔仍列pending，勿重開已關source問題。
5. §4「HELD就必須永遠停VM原處等owner」不是新授權規則，刪除這個自訂結論。維持真 holder/LOST/UNKNOWN_PARTIAL與原受控復原界線；按已有staging停止預設，最終須停止並讀回TERMINATED，發生實際未解復原才如實記明/交接，不假造RELEASED或現在自動Unref。本文件不自行授權摧毀holder，也不承諾未做的關機。
6. Root REPL中的module/policy型態由同verified_modules map產出；原 entry.main 呼叫形狀也請列 `entry['main']([...])` 的原 parser路徑，明確不是 writable-source import/new dispatcher/monkeypatch verified_modules。entry.main 每次自行再驗bootstrap，不能為追求同map而override成lambda；保持prep opaque物件存活。文件可列另一原CLI程序，但不要暗稱兩者同一個module object。

G1–G7只是Root操作封包/安裝待辦，不是待本人再裁示的source gate，這點原文件正確。無需擴寫。只修上述事實、commit/push，同時保留前版commit作歷史。
