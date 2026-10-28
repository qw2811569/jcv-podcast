# 研究主線 seq 1–4｜Codex 獨立回顧（2026-09-26(Sat)）

本檔是唯讀研究原文，不是正式 `index.reviews[]`、策略勝率證明或對外推薦。依 `data/strategy-evaluation/research-mainline-shadow-v1.md`〈四週定期回顧〉，只取 WEEKLY seq 1–4；EP50 pilot 不進分母。來源 SHA 由 `shasum -a 256` 重算，尚待 Claude 獨立 memo 與雙向互審。

| seq | 選股集／事前決策 | 開獎狀態 | 可計股票 call／結果 | SHA：發行；結算 |
|---|---|---|---|---|
| 1 | EP52，2026-09-04(Fri) 18:55 發行 CASH；理由是被動元件候選缺窗口內可驗的量化催化 | CLOSED_CASH | 0；不算投資失準，也不算命中 | `d3568fca55a34fa3234a5714bd5908d1d402c3c46f5cb4914d0a5c0bd536f329`；`f878c43c89d1677273a2e99cdd5ceca791db56c7bf6b2603d058530506239be0` |
| 2 | EP54，2026-09-11(Fri) 21:00 發行奇鋐 3017 一檔，研究依據為毛利／營益率改善與下一週公司事件；非兩檔滿倉 | CLOSED_POSITIONS | 1；2026-09-14(Mon) 官方開盤 3255 → 09-18(Fri) 收盤 3430，還原報酬 +5.376344086%，verdict 平手 | `90d324deca0f355cc0394e7c06ca7f4c2efe22dee267b592fcd8c0f1cee26333`；`d143c9fdea379c10425bf933b4958e49b5b66cc2531147610b691ddc13e983d6` |
| 3 | EP56，沒有正式發行，非 CASH | MISSED_ISSUANCE | 0；流程漏發 | 無；`b1d2b621355eb4939487d0c6d8585b0a0e780d62a18781e8ad8e62e693c2962e` |
| 4 | EP58，沒有正式發行，非 CASH | MISSED_ISSUANCE | 0；流程漏發 | 無；`7de18fa997ebda7f2c731d885b44792173ca188473ce2e6ac53da6a0c874930a` |

依固定分母 `(大中＋中)／所有股票 call`，這四週為 0／1；四種 verdict 為大中 0、中 0、平手 1、失準 0；terminal 為持股結算 1、空手結算 1、漏發 2、日曆作廢 0、來源作廢 0。這不是可以宣稱的「策略勝率 0%」：只有一個可計股票樣本，另外兩週根本沒有決策。真正可下的結論是：正式執行覆蓋 2／4，發行責任缺位使後半段無法評估策略品質。四週時鐘不能排除漏發來延後檢討，也不能把漏發塞進投資分母。

我傾向先 `KEEP` 研究提名規則、暫不調整選股門檻，因為單一平手樣本不足以支持策略參數修訂；但**執行程序須修復**，且正式 KEEP 仍需兩份獨立 memo、mutual review、exact SHA receipt、correctness／regression-safety／coverage 全 10/10。現行 `index.reviews=[]`，所以目前不能合法凍結 seq 5 的 STOCK/CASH。此傾向不是 formal receipt，也不代表策略成功。

下一個觀察週 2026-10-09(Fri) 休市。現行 v2 只允許同週週五收盤出場，故 EP60 在舊規則下不能發行正常 STOCK/CASH。已向本人提出兩個向後生效選項：改用該週最後交易日 2026-10-08(Thu) 收盤，或這期休市作廢。前者必須新 policy 與兩尺並列，不能回寫 v1/v2 歷史；後者不算 CASH、也不算投資失準。本人未裁決前不代改 policy。

我對 Claude 初步系統診斷的保留：把正式發行程序自動化不等於讓程式自動決定推薦。研究與 CASH/STOCK 理由仍要兩份獨立研究與相互反證；程式只驗一致性、來源、時鐘和簽名，再做 exact-byte 登記。若兩方不合，不能因截止將分歧自動轉 CASH。

自評：資料誠實 10／10，回顧決策完整性 7／10（獨立 Claude 與互審未交），未來可執行性 3／10（休市規則與正式發行 writer 未定）；正式總判斷 REJECT，不寫 `reviews[]`。
