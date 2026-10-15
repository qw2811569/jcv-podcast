# 施工列表與爭議程序：共同簽收／新對話交接

## 結論與版本

Pi、Codex、Claude 已共同接受同版 `WORKLIST.md`，三份原件均 ACCEPT、BLOCKERS=0、P2=0。三名工作者、兩個模型側；Pi與Codex同模型側，不稱三個獨立模型。

- 本列表subject SHA256：`11742b54edcb5f8dd5a2fa881a83a622d0ee6e0419700110654686816a9c70b2`。
- 原R4封存包subject SHA256：`5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a`。原包不改。
- 原件：`r2-claude-review.md`、`r2-codex-review.md`、`r2-pi-review.md`；Claude JSON及Codex終止後run log另存、核對正文，不以整合摘要代簽。
- 本人本輪要求：細項及爭議程序達共識、放到施工列表、共同簽收完才回報；未新增裁示编号，未授權開工或部署。

## 實際收斂

R1：Claude REVISE 0/3、Codex ACCEPT 0/0，未宣告共識。保留 `r1-WORKLIST.md` 及兩份審查原件。採納Claude三項反證後R2互讀R1原件、重算當版SHA，再接受：

1. D/S/N完成層級、release與自然驗收不互等；D0只事故盤點／重大效力對帳；補實錄及ASR／鎖相依，B4純開發不等成本全live，live模型仍須有效policy。
2. 爭議紀錄協調者不得是爭議方／受審作者；配置review預算、非爭議承接，無法閉合停受影響批，不由整合者覆寫反證或叫本人裁碼。
3. 封存包及本人有效裁示優先；保留非施工異模型語義複審與實測；新對話同時讀兩包，不改封存入口。

A01–A30與根因工作法、爭議種類／紀錄／閉合步驟全部在 `WORKLIST.md`，不是僅放在本簽收摘要。

## 非阻擋意見與D0待辦

以下是審查意見追蹤，**不是新增authority或修改已簽subject**：A21「仍待對帳」須依A01在D0處置，不延到B4；表內「升整合者」受非爭議方及未閉合停點約束，不能自裁。D0按實際角色登記承接順序與完整producer→consumer相依（含A25→A20/A26、A17→A15/A27），維持單writer。措辭／簡繁微調留下一版，不改本SHA。

收據核驗採納：SIGNOFF須含兩份SHA；Codex正文須對得上run log最後輸出；Claude JSON result須等於保存正文。checker另做合成負例，不能說三方已審施工程式或密鑰簽章。

## 核驗

從 `/home/chenkuichen/app/jcv-podcast` 執行：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-worklist-2026-10-10/verify-signoff.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-worklist-2026-10-10/verify-signoff.test.py
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-readiness-2026-10-10/verify-package.py
```

本列表checker缺件／漂移／REVISE／P2／provider error均FAIL。原包SOURCE_DRIFT按其START-HERE影響分類，不冒當新授權。SHA只證bytes一致，真簽收原件及launcher輸出仍須保存。

## 新對話第一句

以下保留R4 START-HERE原授權句逐字不變，只追加讀本列表與核驗要求；本人貼到新對話才構成該輪開發授權，本輪不開始施工：

> 讀 `/home/chenkuichen/app/jcv-podcast/podcast/review/construction-readiness-2026-10-10/README.md` 及其中已簽施工包。依同版提案先完成B0/D0，通過後在jcv-code-dev開始B1及後續可開發批次，每批按獨立review／實測／監督續作，不反覆問是否繼續。只授權開發與隔離fixture，不含staging/正式部署、改timer、動當集稿件／registry／交易／公開Notion、登入／計費變更或讀搬憑證。跨repo依賴另派正確owner，不從P3修改外部checkout。
>
> 另讀 `/home/chenkuichen/app/jcv-podcast/podcast/review/construction-worklist-2026-10-10/SIGNOFF.md` 與 `WORKLIST.md`，核驗同版簽收。本列表subject為 `11742b54edcb5f8dd5a2fa881a83a622d0ee6e0419700110654686816a9c70b2`；原R4 subject為 `5c2446e232dd3c7496317b197d97602ad968c0aab111b4df2bae0aee1e2aa55a`。按30項施工單及爭議程序續接。

## 尚未完成／下一步

簽收只證明細項與程序設計已共識，**不等於30單已施工、D0 ACK／檔包、staging、正式切換或自然交付**。全部私人歷史、費用、手機實收／真回覆與公開讀回尚未全面驗證。下一步為本人開新對話讀本交接及封存包，先做B0/D0，無真ACK／有界檔包不派工。
