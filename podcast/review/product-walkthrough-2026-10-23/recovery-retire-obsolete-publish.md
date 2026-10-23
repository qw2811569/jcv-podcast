Root 已完整讀完你788f3ed的10份原件，拿實際 native-readback.html 獨立驗過46128 bytes/ec7441c5、核心45582 bytes/65105 exact，主責已簽 ACCEPT_NATIVE_PRIVATE_ARTIFACT_EXACT_READBACK。現在只剩取消舊的重複「發佈等待」，不是停止工程；不要再 publish，不改成品。

你已確認有正式 interrupt_session 工具。現在明確授權這個極窄的收尾：

1. 先 get_session 讀 session_0129dDTbMcNRnM9sQ94UCmUj，只有仍是工具 Artifact、唯一待確認request ee4b1916-f4c0-46bb-8e89-f37e04db78a5、source SHA65105、工作內容僅為這份已被取代的 publish turn，才繼續；若已變成別的工作或有人送入新施工任務，停止此步、不 interrupt。
2. 若正式工具支援，先 send_message 給原session：本次成品已由018J成功發佈為 https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC / id914131ca-ff45-4016-b72f-3860f91c74c9 / version1792723564-ca5a / private，原生readback46128/ec7441c5與source45582/65105完全一致，Root已簽收。先前待確認publish已過時，**不再發佈、忽略先前準備重試的指示**，也不改工程或文件；只確認收到。來源與原對話歷史都保留。
3. 再以正式 interrupt_session 僅中斷這個過時的 publish turn，使那筆待確認呼叫結束。不得核准舊publish、不得archive/delete對話、不動任何施工/CI/native/staging或其他session。get_session 再核一次確認仍只有這筆過時publish才 interrupt，避免同時有新任務被中斷。
4. 讀回原session不再requires_action/舊request消失，保存工具原始結果、before/after安全欄位，commit/push你原native-publish-recovery/目錄。若工具拒絕/不支援就存真實blocker，不猜API、不改政策、不嘗試其他session。

本收尾是同一件已成功發佈成品的過時工具呼叫清理。絕不是終止P3工程、恢復舊branch或改變後續native驗收邊界。交付後這份成品永遠沿用上述真Artifact原URL。
