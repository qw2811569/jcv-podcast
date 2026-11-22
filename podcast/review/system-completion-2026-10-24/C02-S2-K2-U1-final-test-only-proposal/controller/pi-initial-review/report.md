**裁定：INCOMPLETE，保本次FAIL停票；不接受新prefix。** 原16為15 PASS、A在API前FAIL；另三legacy PASS。footer 20／18／2含失敗parent，不是16全過。

1. **歷史覆檔：CLOSED（source路由）；歷史保全NOT_PROVEN。** D24–27改mkdtemp並輸出真proof path，F有對應路徑；不再固定寫舊prefix。但J明示歷史僅檔名對照，不能簽逐件未變。

2. **舊assert：OPEN。** D55–68保N6 B-only→LINKAGE，SYNC_TIME真到TIME_ORDER；但同步cutoff由E原`01:55:00.844666`換成`01:58:52.525576`，非原值恢復。omitted range、TWSE／例外、effective full ref及P3→P2→BASE/Q triples已有assert；E的data六keys exact assertion未恢復。A誤讀raw array的`.market`，actual是undefined，不是作者所稱twse，更未到VIEW_INVALID。

3. **API邊界：OPEN。** D45真逐call取before／after／ns，G確有零delta投影，不能說沒採證。D67有遞迴freeze、refresh／leaf fresh及callback1；但P0、API三call、RANGE未執行零delta比較assert，read／refresh完整data亦被刪除，不能以量到零代替必需斷言。

4. **逐案採證：OPEN。** record只在assert成功後寫PASS；A失敗沒有case receipt，未履行失敗先存actual／setup分欄。calls有真時序及錯誤，但缺實際args、逐call callback／clock等；err的truthy cause投影不能證完整cause鏈或精確absence。

5. **normal／API原件：NOT_PROVEN完整閉合。** P0／RANGE真PASS，persist有request＋七artifact raw/meta；H確認normalized TWSE、policy triples及callback1。但本包未提供完整read／refresh資料、P/Q原raw封存證明及全部snapshot rows；不可據投影digest簽完整audit。

6. **契約交付：OPEN。** C2適配僅owner/count；G wrapper仍缺fixture_status、seed、proof_view、execution等，case缺baseline／reseal／invocations／cleanup，`calls`非合法alias，source欄形狀亦不符。F3 fixture-contract實件缺失。版本exact是進展，不抵schema。

Root可從既有source/raw另補真行號及mapping；不能補造A呼叫、before、args或assert。缺口保原，不授第二修／重跑／budget，不替其他票及43/90/92/CI/native/formal解除held。
