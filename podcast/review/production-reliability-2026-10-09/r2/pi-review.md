# Pi 第二輪反證與修訂責任

Subject：`spec-input.md`，SHA256=c5a388c1e47c83dcc2e786561d3ae4faf1c7452663b41d769b37f2f3d6b9a223。
Verdict：REVISE。這是規格審查，不是部署驗收。

## Concede／Refute

- 接受Claude「現有selectTranscript沒有機械產出／選定分離」；當版source只驗selectedBy非空，不能在規格裡把程序要求當現成功能。
- 接受Codex「Notion不該阻下集研究」；整合版圖與state還線性連Notion，正文雖說可分開仍矛盾，必須改。
- 不採Claude「程式成所有規範唯一權威」：程式應供接線投影，不能覆蓋本人裁示與內容canonical。
- 不採任何未量測的固定45／90分鐘能保證準時說法；正式應同時計來源就緒後服務延遲與本人固定deadline，缺來源仍需算未準時而不是重設時鐘。

## P1修法

P1-PI-01：拆research-ready與public-reading兩個完成狀態，提供明確獨立retry／NOOP，authority選定合法便供下集，未校公開版pending。

P1-PI-02：現有builder沒有out-dir，直接寫五件canonical，authority只認ep一層。新runner不可直接原地跑。新增bounded候選輸出、完整build輸入digest、first-install commit與已選定保護，promotion前不讓consumer吃半套；ASR與builder cache分開，改修正表不重跑音檔。

P1-PI-03：T−1獨立preparation資料身份，絕不假造full official研究brief、當日witness或未ready的R059。隔日採用要比對原件／方法差分，正式brief與互審重綁。Friday事件pair需要真正revision transaction，現有promote只接受相同pair，不能「先刪canonical再跑」當受控方案。

P1-PI-04：首波cutover與完整自動製作scope分開。R07若只依R02/R03/R06不能宣稱錄前也已優化；R08必須依R04/R05的負例／自然回執。

P1-PI-05：服務provider preflight對unknown paid-usage必須fail-closed；沒有讀回就不能以訂閱登入判零費。帳號設定是部署前提，不是消除設計缺口的藉口。互審本身並未實作此防護，仍不得宣稱本輪零新增帳單已驗。

P1-PI-06：值班owner須指定實際收件／ack渠道；固定持倉回覆應有不依赖開發聊天的有界入口（既有檔案schema／CLI可優先），無需重做萬能agent。正常過渡不push，deadline与本人待答不被去重遮蔽。

## Source／MCP

本輪native index_status、search_graph、check_index_coverage；project podcast-runtime-review，generation2026-10-07T14:05:35Z。author/delivery/brief builder metadata_changed，已讀當版。selectTranscript／production-notify metadata_match，仍source核對；另讀transcript-tiers及build-transcript寫入段、promote-friday-events pair比較段與formal分支handoff。fast排除188檔，不作全面負向證明。

沒有修改runtime／episode artifacts；這些問題須修入最終規格並送兩方同版重審。
