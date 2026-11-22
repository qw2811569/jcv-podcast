## ADOPT：接受 `ROOT_CONTROLLED_OFFLINE_PILOT_ONLY` 範圍

Root這個限縮成立。**不要求為此MVP新增durable staging／publish／writer framework。**

原P1-2的首次身份採樣窗口仍是程式能力限制，但在本次Root控制、已驗physical ancestors、具名獨占private output subtree、合作agents遵守owner邊界的條件下，**可不作離線pilot阻擋項**。本輪沒有證據指出在這些控制條件內會造成原件損害；不能拿明確排除的同UID惡意替換對手，要求MVP先完成正式所有權框架。

### 確切剩餘條件

1. **P1-1／3／4修版全文重新Source覆核接受**；目前舊版仍REJECT，沒有立即執行GO。
2. Root在執行前記錄本次具名private output位置與排他控制；不得把「未觀察到替換」寫成已證race-safe。
3. existing foreign物、已觀察named-held identity漂移均拒；不overwrite、不清foreign、不按absence重建或自動retry。
4. cap、FIFO非阻塞拒、逐祖先安全讀、完整hash與所有指定quote核驗維持硬門；不能以scope限縮豁免。
5. 原凍14case及額度不變：before1已用，產品dev2＋unique final1／pilot1全0。取得修版接受後，Root才依原順序有界執行；不是一次授完或失敗補跑。
6. 真pilot另核4原件／34 observations、12素材／5關聯、來源前後及兩衍生檔；原生投影、UI與成效另帳。無baseline，省時UNKNOWN。

**原REJECT與窗口發現保留；只是本票威脅模型與驗收範圍經具名限縮，不是技術缺口已修。**此豁免不得外推P0、native、canonical consumer或公開產品，也不新增本人逐筆批准。