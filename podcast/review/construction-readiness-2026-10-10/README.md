# Podcast 施工提案與新對話入口

**結果：R4同版10件，Pi／Claude／Codex均ACCEPT，BLOCKERS=0、P2=0。**

Subject SHA256：`5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a`。
這是受控B0/D0施工治理計畫簽收；Pi與Codex同模型側，是三方參與、兩個模型側，不稱三個獨立模型。

## 新對話先讀

1. `START-HERE.md`：可貼給新對話的授權範圍與D0步驟。
2. `PROPOSAL.md`：B0–B6／R01–R08相依、監督、停工、回滾。
3. `REQUIREMENTS.md`＋`RULING-COVERAGE.json`：26類需求與60筆既存裁示的source／producer／consumer／驗收指引；索引不是新authority，不是60項都已實作。
4. `HISTORY.md`＋雙方R1原件：本人抱怨、原話分類與未取得歷史；`CURRENT-GAPS.md`有9個已查接縫。
5. `MUTUAL-REVIEW.md`與`package-manifest.json`：實際退回／修正／同版收據與檔案hash。

## 已糾正的固定要求，不再重問

- R051：16:20完整可錄就緒、16:30開錄目標；未就緒依已定延後，最晚17:00。50分鐘工程預算未實測，不假稱準時；週三資料曾16:15–16:17才ready，只剩3–5分鐘，必測真critical path。
- R050／R062：錄音日全稿雙審維持；EP62一次本人例外不是未來集的通用放行、不是完整gate PASS。
- 回看前兩集；週四／六音檔ASR與Cowork事後建議是兩條都要落地的線，後者T−1吸收。
- Telegram推播已定；本人不應操作CLI／VSCode催工。auth reply adapter必實查，HTML表單不是本人真交易授權。
- 双模型校逐字稿錯字與Notion交付需求保留，文字校對不冒稱人工聽校；已播RSS、已發卡片與研究來源分證據。

## 真核驗命令與退出碼

先確認P3 physical cwd，**從repo根執行**：

```bash
cd /home/chenkuichen/app/jcv-podcast
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-readiness-2026-10-10/verify-package.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-readiness-2026-10-10/verify-package.test.py
```

- checker stdout JSON `status=PASS`＋exit0：本包、同版收據及33份來源現時未變。
- **只有**stdout為有效JSON、`status=PACKAGE_PASS_SOURCE_DRIFT`且列`source_drift`的exit2才是來源變動；轉D0影響評估，只停受影響批，不重問已定裁示。
- 找不到script也可能exit2；無上述JSON的任何非零都當工具／包失敗停下，不把「can't open file」誤作已驗包。
- self-test為全合成24例＋4次外部來源變更回放；不讀現行裁示、不碰runtime。其失敗是checker／測試環境問題，不是本人需要重新裁示。
- 不覆寫舊收據、baseline、manifest或此輪result。正常來源變動另留impact/new baseline，重大設計變更重簽新subject。

manifest已由整合者核對收齊README／MUTUAL／原始Claude JSON／Codex最終run log／各輪freeze／checker與單元結果；不只相信泛用checker能自動發現清單漏項。`__pycache__`不納證據。hash是內容一致證據，不是數位密鑰簽章。

## 不冒稱完成

未改runtime／當集／ledger／registry／authority／Notion／timer／VM／計費／憑證，不實作或部署。本輪測的是施工包checker，不是新製作功能。

新對話仍須B0展開子條款／current-legacy與dirty-release對帳、D0具名ACK／精確檔包、明示開發授權；staging／正式切換另授權，最後自然交付才關工程單。

雲端完整對話、全部腳本逐檔audit、費用關閉與帳單、正式auth回覆、原生UI共同實點、staging／正式與兩週自然錄音均未證明。已可查範圍有出處，未取歷史明列，不要求本人重述可取得的資料。

舊原生HTML仍DEMO：`https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A`。本輪共同審的是操作／施工契約，**未更新該V1、未當它正式UI或真交易端簽收**。

共用context初查revision5，复審已revision6/PASS；新對話再讀唯一共用頁並check，不外推P4/P2驗收為P3。
