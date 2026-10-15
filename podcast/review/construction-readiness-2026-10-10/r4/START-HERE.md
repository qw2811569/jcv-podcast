# 新對話開發施工入口

## 本人可貼的第一句

> 讀 `/home/chenkuichen/app/jcv-podcast/podcast/review/construction-readiness-2026-10-10/README.md` 及其中已簽施工包。依同版提案先完成B0/D0，通過後在jcv-code-dev開始B1及後續可開發批次，每批按獨立review／實測／監督續作，不反覆問是否繼續。只授權開發與隔離fixture，不含staging/正式部署、改timer、動當集稿件／registry／交易／公開Notion、登入／計費變更或讀搬憑證。跨repo依賴另派正確owner，不從P3修改外部checkout。

## 整合主責第一輪必做

1. physical cwd／repo／host、shared-context完整讀/check，不能把facts快照當live部署授權。
2. 讀PROPOSAL／REQUIREMENTS／本入口、同版MUTUAL-REVIEW、原工程SPEC及P3權威；驗`PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-readiness-2026-10-10/verify-package.py`及`PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/construction-readiness-2026-10-10/verify-package.test.py`。SUBJECT／審閱原件／ARTIFACT完整性失敗exit1才停整包；SOURCE_DRIFT是exit2且包本身可仍完整，轉第3步，只停受影響batch。self-test完全合成、不讀現行裁示；失敗是checker／自測環境異常，由工程修復，不當SOURCE_DRIFT也不問本人重裁。沒有manifest就停，不猜舊稿已批准。checker在python -O/PYTHONOPTIMIZE模式下也必須拒絕REVISE／drift，不允許assert被略過印PASS。
3. `git status --short`及當版檔案SHA；比較source-baseline＋supplement與ruling index。基準source drift不是抹掉舊證據，也不是自動問本人：分無關／新增合法裁示／需重審／原行改寫，列對每family/consumer/batch的影響；純開發無關批可繼續，受影響批未處置停。刷新只另存新baseline，不覆寫舊source或manifest，重大設計變更新subject再簽。只有原話真衝突或必要外部授權才最少問本人。
4. 建隔離worktree／分支及資料sandbox，固定source與允許檔包；不得從dirty working tree混帶未審他人修改。worktree須保留必要gitignored資料的只讀或隔離fixture清單，不能假設clean checkout就能跑全套。
5. 提出自己確實承接的principal/session與B0→B1具名人員；角色提案不等於ACK。先盤点family下所有有效子条款與衝突、current/legacy入口及producer/consumer，把不能補取的重大歷史影響列清楚。
6. D0檢查表全過，才發B1 bounded file manifest；有界Pi worker無shell，整合主責負責實測。R02跨repo與任何live模型需其policy／owner另驗，不能直接在此輪spawn正式production worker。
7. 每批紅→綠、現有回歸、peer對同hash反證、append receipt／介入記帳、更新當前cursor；觸停條件只停受影響批，非依賴批可繼續。正式/staging授權到相應gate才問本人。

## 首批允許類別／禁區

B0只做P3治理索引／測試fixture／批次manifest，不改runtime／method authority。B1具體寫入檔名由B0先列，最小ops read-only projection和tests／owner-input contract；不直接建web app／真正交易UI。檔包未具體到file paths不派worker。

禁寫已錄已發布EP、交易ledger、registry、authority／選定收據、消費中source/method snapshots、Notion頁、原queue/credentials、外部checkout、systemd/timer／cloud設定。需要正式行為的測試走isolatedfixture或授權staging，不用真當集試。

## 不可忘

- R051已定15:30供料／16:30前開錄目標，16:20未ready延後、最晚17:00。不重問交稿時刻／雙審／Telegram；來源晚到記原時點未達，17:00後業務處置才需本人決定。
- 原生HTMLUI目前DEMO，看到／點過不算auth/input/production就绪，後續改artifact沿既有URL，不另建同名。
- 工程SPEC舊SHA不變；本包新的治理／需求覆蓋簽收不外推為實作或正式授權。
