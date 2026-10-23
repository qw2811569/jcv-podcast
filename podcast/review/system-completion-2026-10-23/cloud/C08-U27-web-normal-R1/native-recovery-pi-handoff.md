# C08 R1 原生回收交接

Controller 狀態：RECOVERED_NOT_APPLIED_NOT_ACCEPTED；root 的並行採用與複驗由 root 收據另證。本 worker 未套 source、未 stage/commit/push。

- 真 branch `claude/c08-u27-web-normal-r1-mqyysy`，commit `d91390529862a7a1cafe893c1c977aa6738c46d0`，唯一 direct parent `103bfee968ce398723728c4409a04098a7793ca2`；Claude-Session 精確 `session_019xrzBJsXMKvpCTnrJLQquo`。
- Scope：2 owned source＋8新raw；4 readonly逐byte同base。首次回收本機6檔仍before，root後續採用不由本worker改寫。
- web-session.mjs：57060 bytes，SHA256 `19491a6d1bd49cdb3af396eca8745d7199818194678aef426f81b3619aabd034`。
- 同名test：100788 bytes，SHA256 `ab554d17c7e6dee0a15ec12008e86abfa5c05f16bf38e2af55d2c51df5ac7172`。
- `native-full.diff`完整103→R1 delta：191417 bytes，SHA256 `7991d0a7a6ae7cef46ea425d627fe50330db0f9e8527e180a40be1cb31af69a6`。兩source的core.abbrev=7 diff在記憶體精確重現owner106424 bytes／SHA256 `8f87930a0bfc511e1a99b222ac1956cda17d699d90d5ff5fd0b9e9abad13be46`，不另存重複patch。

Cloud Node v22.22.0。direct22/22 exit0；原isolated router author123/123＋helper25/25 exit0。direct22已含在helper25，不能再相加。六個stdout/stderr/exit加result.md/json八原件共80309 bytes精確回收。Controller未本機重跑此版，也未跑full CI。原planned workspace failure與舊G2 probe保留，不因舊per-root API缺binding只回WAITING而冒判綠。

Cloud原stdout可見：有效固定binding跨root cap反例、真兩process競收且只一reservation、same bytes wrong/null/stale parent拒絕、11個完成後漂移/缺件/重算hash案例在四入口拒絕、真child SIGKILL後exact resume；週五另有真selection-validation CLI→真writing prepare CLI含promote及checker、10個缺件/invalid/rebound負例。這是Cloud合成fixture實證；原B1–B4是否修滿仍由Pi同點獨立判定。

需Pi注意：真podcast root未配置binding；只有LOCAL SYNTHETIC authority fixture，owner另行重新provision的可偵測性由Cloud明列缺口。Friday歷史與事件合成，policy唯讀取repo原件，prepare透過symlink執行原tool；無逐字稿的原advisory GAP如實保留。D1/private identity、D2/真web read、D3/raw3 transport、canonical binding仍各自WAITING，consumer未啟動。

初票61個local原件共971978 bytes全SHA保全，原1MiB cap不變。R1 sibling獨立≤512KiB；本worker原件均逐byte mirror main，root後續新增收據保留不代mirror。原Pi thread `1c9c0a84-2952-4d86-b36f-7f26fe2c2200` 由root做唯一R1複驗；無第二Cloud fix或I3。
