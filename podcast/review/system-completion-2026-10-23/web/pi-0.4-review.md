# U27 Skill 0.4.0 獨立窄審

**ACCEPT_BUILT_ONLY**。只接受候選安裝包及 U27 web-primary 文字；阻擋 0 項，不簽 C08 完工。

整合 HEAD：`ec73290ba667d5dfaa6628ea28c4aaa46f10b555`。來源 session `session_01Ny2L6c9ryY22QAxgkS4PCw`、commit `e6247f8d37a921f9bd52e3cb03e64c02c05a714f`、base `c7f988c26f8fa74f236c4b48afe6b7ffe1a45df2` 依 `native-recovery.json`，14 owned 檔的實體 bytes/SHA 全數吻合。這是本機原件核對，不是重新呼叫 Cloud 或原生 viewer。

## 第 1 組：精確來源、測試及重建

- `podcast/skills/desktop-writer/SKILL.md`：`a203cf7cf330a69c3201e356d25b660d04c0a58668be40f2b5f7e50194c89dca`。
- `references/delivery-contract.md`：`99c2d3b4f7a644ae69b19ccfe71b1c54ecae3c3c31c77bfbba9891d417c900f6`。
- `references/source-manifest.json`：`2436ec7324d5771537cc10f3713c771d1f1aa107fecee43bb521452eb8bcebbc`。
- builder SHA `29cfc4f65a414a48e06fa2fc267f98337a8887710abf2616e6409000ae2e3ba5`、test SHA `c1cc67e0880c197f029ee229998c36ec96a00fedd63bb9a6dc24fcd1c35175c1`，均與 0.3 接受主體相同。
- manifest pins、12 ZIP entries、CRC、時間戳、權限及逐檔 bytes/SHA 實核通過。8 canonical 與 repo 原件、0.3 ZIP 逐 bytes 相同；7 行 R043/R044/R045/R049/R069/R070/R071 與原 JSONL、0.3 摘錄逐 bytes 相同。
- 真跑一次 `/usr/bin/python3 -B -I podcast/tools/build-desktop-writer-skill.test.py -v`：**21/21、exit 0、2.781s**。包含 empty/deep outbox 與 receipt 拒收；未額外擴充負例。
- 真 CLI 重建兩個先前不存在的 ZIP 與 receipt，均 exit 0；兩 ZIP 與原交付完全相同：**157736 bytes**，SHA `ddcb41eeb22e7ce4993a66c03b182fc5cabd103988af2625ae5ac6bb8225f6c4`。使用 builder 原本的 exclusive create，沒有覆寫原包。
- 歷史 desktop 目錄的 ZIP／MD／JSON 前後 SHA 相同；未修改 0.1／0.2／0.3 證據。未另建 /tmp 重建 fixture。

argv、cwd、exit、stdout、stderr、兩個實體重建包與 receipts，以及逐檔核對清單，全留在 [`pi-0.4-review/`](pi-0.4-review/)。測試 stdout 為空，unittest 真輸出在 `tests.stderr`；沒有用摘要冒充原 stdout。

## 第 2 組：僅審 U27 語意

- `SKILL.md`〈在哪裡用〉正確以網頁為主、桌面可攜相容；接線未完成只回待接線，不要求主持人每集搬檔。
- 〈三方分工〉及開頭保留 canonical 優先、CLI 正式主筆及候選原件邊界，入口改版不等於正式 writer 切換。
- `delivery-contract.md`〈收件路線〉一般集沿既有 generic inbox／trusted intake，adapter 明示尚未實作；`run-podcast-inbox-job.mjs:31` 的 schema 確為 `cowork-inbox/1`。有比較意圖才走真兩臂；Skill 自審段不允許假 A/B、換 session 重置 0→1、繞本人 nonce 或已錄保護。此為契約語意接受，不重驗比較 runtime，舊 C08-R1 REJECT 不獲豁免。
- R045/R049/R070/R071 維護歸屬文字忠於完整更正鏈，不加「每集必提」或「binding 完成才可修」前置門檻；沒有把引用更正當新本人裁示。
- 契約及 `native-capabilities-readonly.json` 分開組織 configured、本 Cloud conversation enabled、owner future web 實際能力，不互相代證。

## 三條完成線分列

| 項目 | 本輪結論 |
|---|---|
| Skill 0.4 候選包 | ACCEPT_BUILT_ONLY；未安裝 |
| 原生 Artifact 發布 | 回收證據記 Version 3 `1792736594-e25e` 已發布並讀回；本輪只核回收檔，不重做原生發布／viewer 驗收 |
| 真 web runtime | 未證；packet producer、transport、adapter、owner-web 授權與讀寫來回仍 pending／unknown |

Cloud 作者與本輪 Pi reviewer 都不是 Cloud native viewer；沒有新增模型呼叫。未操作 account install/settings/network/provider/model/native viewer、tablet、phone 或 formal，未跑 fullsuite/CI，未開 producer/transport 工程。
