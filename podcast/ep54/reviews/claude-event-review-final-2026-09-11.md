# EP54 事件回顧四張卡 — 最終獨立複核（Claude Sonnet 5）

日期：2026-09-11｜範圍：card-data.json / editorial.json / calendar-feed.json / caption.md / event-review-verdicts.json / 四張 PNG（240px）

## 卡片本身：PASS

- 四張圖卡文字、標題、細節表、footer 逐句核對 card-data.json ↔ editorial.json ↔ 四張 PNG，一致，無裁字/重疊/日期口吻錯誤。
- 禾伸堂公告日已正確標 `2026-09-07(Mon)`（卡03標頭與 fact 皆是），未與原條件期限 `9/10` 混淆。
- CPI 卡（04）全篇統一寫「台股收盤時尚未公布」這個截點，無提前定論，「下一個檢查點」正確指向 `2026-09-14(Mon)`。
- 數字全部阿拉伯數字（5,148.06億元／14.4億元／33.22%／37%／20:30），卡片文字沒查到中文數字寫法。
- 未見「沒有回頭改」旁白殘留、未見「營收→股價」因果斷言、未見禾伸堂/MLCC 全族群過度推論——卡02/03 都收斂在「該公司」與「高階MLCC」範圍，沒有擴大到整個被動元件族群。

## 必改項（不在卡片文字上，但影響這批交付的誠實度）

**calendar-feed.json 的 `raw_sha256` 是假的，5 個不同來源共用同一組雜湊值：**

`holystone-august-2026-revenue` / `moneydj-holystone-august-2026-revenue` / `tsmc-august-2026-revenue` / `cna-tsmc-august-2026-revenue` / `bls-cpi-august-2026-schedule` 這五筆，內容完全不同（禾伸堂公告頁、MoneyDJ新聞、TSMC公告頁、CNA新聞、BLS排程頁），卻全部記成同一個 `raw_sha256: c6bd7ea033483c71a0390fc1a845fbab571f91b895fe55a444e67512418bef56`。

已去翻 `sources/web-verification-20260911.source.txt` 對照，裡面 TSMC 段落跟 BLS 段落文字完全不同（TSMC是公告全文、BLS是排程表），證明底層內容不同，那麼 5 筆不可能雜湊相同——這是複製貼上或占位值，不是真的逐來源內容雜湊。

只有 `cna-closing-20260911-cpi-watch` 一筆雜湊值不同（`18d8a06f...`），是唯一看起來真的算過的。

這條踩到資料誠實鐵律那條線：editorial.json 的 `authored_from` 寫「五源本輪web輸出存sources/...」，等於宣稱五源都經過驗證留痕，但雜湊欄位本身就是假造的收據。**不擋這次錄音（卡片文字沒錯），但這個雜湊值不能當作已驗證的憑證用在下一集或任何稽核；建議 production 之後修 calendar-feed 產生器，把這五筆的 `raw_sha256` 補成各自真實內容的雜湊，或者乾脆拿掉這個誤導性欄位。**

## 結論

四張卡：**PASS，可用**。
`calendar-feed.json` 雜湊欄位：**須另案修正**（非本次卡片交付的阻擋項）。
