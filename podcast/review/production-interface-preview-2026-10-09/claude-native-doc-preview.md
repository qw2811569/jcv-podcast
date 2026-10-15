# 本人需要原生Claude網頁預覽：使用實際可用的Claude Docs

本人要求：「你們先做個預覽圖，給我看最後的介面，以及我可以怎麼使用加以說明，用到claude原生網頁給我看」「你呼叫claude讓他處理，其他repo都可以就你這裡不行」。前一委託由Pi自行加了「原樣HTML Artifact＋private原生讀回」限制，不是本人要求只能Artifact。

現在請**真正製作可用的Claude原生Docs預覽／使用說明頁**，不是再次只寫能力調查。標題「韭菜之聲｜主持人工作桌・介面預覽與使用說明」。這是獨立新Doc，不修改任何既有課程／週三Artifact或其他Doc。

先讀同目錄claude-takeover-report.md。你前輪已找到mcp__claude_ai_Claude_Docs工具，可再次ToolSearch並完整讀官方guide確認可用創建／編輯／widget／讀回方式。原生Docs不是Artifact，必須如實標明，不能宣稱同HTML逐byte發布；native-status的Artifact欄位保持pending/null，另新增native_doc狀態與真工具回執。

## 來源及scope
- 本目錄preview.html為介面視覺與四頁籤參考；README.md是使用步驟；preview-test-result.json只代表離線UI測試。
- 已互審規格在P3 podcast/review/production-reliability-2026-10-09/SPEC.md，第8／12節；只讀，不改。
- 共用context先讀/check，physical cwd P3開發VM。只寫本preview目錄的回執／報告；不能改P1/P2/P4、EP稿、registry、排程、正式VM／GCP／Notion。

## 要交的頁面
1. 導言：原生Claude Docs上的介面示意與使用說明，非Artifact、非已部署服務；所有集數、18:00／DEMO-v3／交易與狀態是示範。
2. **首頁預覽圖／視覺示意**：盡量用Docs官方支持的cards/layout/widget呈現左導覽「今日製作／錄後與逐字稿／我怎麼使用／任務與分工」、中央單一錄音結論、右側本人待答與五條獨立完成線。先用實際支持的原生widgets，不猜HTML/CSS/JS可嵌入。如果工具可合法帶圖片就納入desktop.png／guide.png；無upload工具不偷讀token、不外部公開圖片，改原生排版示意，明說不是同像素截圖。
3. 可用官方原生widget便提供示範checkbox／情境切換／表單：只在本頁DEMO，reload消失完全可接受！沒有backend、不送交易；回覆後仍審稿，不直接可錄。若工具只支持靜態頁，四個情境做四張cards並誠實標靜態，不冒稱互動。
4. 使用說明四步：看今日結論→有待答才回覆交易事實→可錄才開唯一稿→錄後分研究／公開，不把ASR當人工聽校。
5. 任務順序／角色（R01→R02→R03/R06→R07首波；R04/R05可先並行；完成後R08），尚未具名派工。正式時刻／deadline／登入費用讀回／操作端需另驗。原生Doc不控制production，正式功能需後端auth／收據／staging與自然排程驗收。
6. 工程待修責任與通知送出≠ACK≠修復完成；本人不負責接線救火。

## 真交付與邊界
- 本人已授權此新預覽Doc建立，唯一一次建立，建立成功立刻把doc ID及平台返回URL窄存本目錄回執，避免重複。未知同名作品不要改既有，工具沒查名功能就用本輪新Doc ID续作，不冒稱查重。
- 使用工具的正常建立分享預設，不操作分享／公開；讀得到實際ownership/sharing才聲稱private，讀不到寫未驗，不假稱Only you。內容只有示範、不帶交易、憑證、VM IP或私人課程原件，不能公開其他資產。
- 原生read回正文、頁標題、Doc ID、使用指南、五線與分工欄位；URL只用平台真正返回／官方工具明定路徑且註明來源，不能捏造link。若只回ID而沒有可核URL，先查guide/metadata合法取得，不以猜測URL結案。
- 保存必要原生create/edit/read回執到本目錄native-doc-receipt.json（不存tokens），新增claude-native-doc-report.md，更新native-status.json的獨立native_doc欄位。Artifact依舊pending，不能混兩種載體。
- 不新增模型API、credits、connector付費、不再派模型、不繞launcher、不複製secret。原生Docs工具由你的已授權Claude connector提供，直接使用。

stdout先交真正可開的Doc網址（若已取得）與畫面內容／互動範圍，再列分享或使用者viewer未驗。你的任務是建立本次可用native預覽，不是請本人手動重做。確實建立失敗才報actual工具錯誤及已保存的Doc ID，不盲重建。
