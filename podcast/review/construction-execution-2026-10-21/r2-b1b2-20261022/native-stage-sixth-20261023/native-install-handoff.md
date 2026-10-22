# 下一步：提供 P3 實際安裝與設定，再進原生驗收

Owner：P3 原生安裝由主責 Codex 操作；P2 手機／supervisor／可信 actor 與私人連線由原 P2 owner 交付。沿本輪施工，不另改已接受的程式來處理環境缺件。

## 本次已讀到的原件

- CI6 固定 `ee1f967dab3a0c369d6616fac52178a30d437eaf`／tree `0240d39c147d5af62b3932a96d60eb41e0b1a966`：四項同版成功、未改 native trust 完整 CI consumer 通過、runner115–118 全移除、P3 清場完成。GitHub 證據 commit `85725953da628a0dbde637a2aa1c844c119f044b`。
- 真 staging：`jcv-staging`／`jcv-code-dev-20261005`／ID `3948745368206475401`，owner `chenkuichen` UID1001/GID1002，約75GB可用。
- `host-facts.json`：`/home/chenkuichen/app/jcv-podcast`、其 `.git`、owner 的 `.config/systemd/user`、`/etc/jcv-podcast/friday-bootstrap.json` 與 `friday-host.json` 均不存在。沒有宣稱已安裝或跑過 native entry。
- `installation-inventory.json`：現有 P3 是 `/opt/jcv-podcast-web-sandbox/releases/feedback-f81bd65f49ab51a81256` 的舊手機沙盒，system unit user 為 `podcast-web-sandbox`；這不是本輪要求的 P3 owner Git repo。owner `app/` 只有既有 `test` checkout，該外部 checkout 不修改。
- P2 PR5 最新讀回仍為 `48110ae0e441e1f9e9148e658ce94f13885f709f`、draft；owner 明列正式 supervisor/proxy、真手機、私人 Drive/app、當集真包與 Notion 全文仍待到端。見 `p2-owner-pr5-readback.json`，不代簽。
- 官方非秘密 staging kit 已將共用環境69更新到82／`47fa3d8a8e2f52b1cd57e70579e357cd91f8b58931f29075fd2c5a9db623c024`，實際 apply 與 CLI check 均 PASS；保留 receiver 的舊版備份。沒有搬憑證或啟停服務。

## 接續所需的具體交付

1. P3 owner 的實際 staging 安裝／設定清單：隔離 repo、允許的 before commit、host-local config 路徑與批准 SHA、六筆真 protected 檔、producer 原 lock 路徑與原件；有私人值就留 staging，不用示範值補成「真設定」。Drive/app／隔離 Notion DB 等缺件沿 E0 owner 補齊。
2. P2 owner 同版 native 啟動／supervisor／登入／actor 交付，含實際來源和原件；P3 CI 不替代此項。手機 D1 仍需真正本人操作及 Notion 全文讀回。
3. 主責在核對交付後準備 P3 自己的 owner Git repo（實體 `.git` 目錄、無 alternates/filter、不帶 GIT_*）；事前就將 ee1 target objects 完整放入。保留 owner 的實際 before HEAD／manifest／config，不從範例捏造 baseline。
4. 沿已受審的操作序列安裝 Root 保管 Native36：`staging-frozen-artifact-ee1f967/`，archive SHA `649bc08b5bc96c96f1f1e1418c9bc1400a7ede1902c4ddd68bb07f8881730a41`、bootstrap SHA `5f805aef8320f4917ae368aadd0e971d722d63d5feb43eec334539aa441568ea`。完整 source tar SHA `b4c0e3cc8081e74c1b96a94a8fc0572ee22e3d4de1fc12e13bba7a4ccf01ca0a`。
5. 事前準備如需載入 OLD 十 timer／十一 service，明記這是 pre-baseline host preparation，保留準備前 bytes／mode／inode／activation，另有精確 undo；N timer 保持 file／manager 均不存在，不能預裝它來避開新檔到 RefUnit 的真路徑。不得觸發真 writer。
6. 同一真 Root TTY、原 bootstrap／entry、原 F5 3600秒 fixture：candidate 原件→明確批准其 digest→真 plan/config/units/完整CI subject→兩份 fresh operator-release review→data-only preflight→Root index append／真 INDEX_ADVANCE→inspect/apply→fresh restore→原 fixture close。用 `native-release-data-ee1-current.recipe.py` 的已列事實差分，不改 consumer 或放寬 Capture／Permit／原FD／baseline／deadline。

## 驗收與停點

完整 native 需真 COMMITTED／fresh RESTORED／RELEASED 及原生回讀。只安裝檔案、source tests 或 CI 不能簽 native。若材料尚缺，保留真缺件與原件；不產生虛構設定、假 actor、假的全綠 baseline 或新 wrapper。P4 與既有手機沙盒原件各自保全，測完 staging 停機並讀回 TERMINATED，只撤本窗自己的臨時 SSH 公鑰和私鑰。

本文件是可接續的環境交付清單，沒有將尚未嘗試的 native 路徑記為程式失敗，也沒有簽 native／staging／手機／formal 接受。
