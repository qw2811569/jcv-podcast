# E1：已存在的 not-found stub 不能被錯列為 loaded Environment

接同一施工目標，與 pending owner 的 NoSuchUnit 缺席標記語意問題無關；不等待該裁示才修可獨立證明的 source bug。

- Owner：同一 Claude Cloud 實作，Codex 跑原 observer→parent validator 反例，Pi 隨本次 exact diff 審 spec compliance／quality。你不是唯一作業者，不回復其他人的修改。
- Base：先完成／commit B1/B2 consumer 矩陣與報告；再於同 Cloud 分支獨立 commit 此窄差分。不得把 B1/B2 未通改稱通過。
- 僅改 `native_systemd.py::_canonical_observation`、`test_native_owner_observer.py` 與報告。主責已真重現：GetUnit 有 object path、typed row LoadState=not-found 時，observer 把該 timer 的 environment=[] 加進 map，實際 `_validate_observer_proof` 以 CHILD_FAILURE 拒絕。這是合成 bus 經真 observer／parent consumer，不是已跑 native。
- 修法義務：只對實讀 loaded row 放入 environment，保留 not-found row 的原 typed properties；不得補造 loaded pins、不放寬 parent validator、不改 coverage、known-fragment＋NoSuchUnit 拒絕仍保留。不改 SOURCE28、Capture/schema、Permit/baseline、原 FD 或 activation。
- 必要正反例：held not-found timer stub 經完整 observation→proof validator 成功；loaded service Environment pins 原樣；偽造 not-found row 的 Environment 仍拒絕；所有 manager mutation calls=[]。沿既有 `test_native_owner_observer.py` 增 consumer 測例，不只測條件式。
- Done：原注入點 RED→GREEN、owner observer 全套通、原 B1/B2 covering tests保持；回報 exact SHA/source SHA／命令/count/skip。原始反例 `observer-stub-before.json` 保留。不得借此宣稱解掉 NoSuchUnit 切點或 full-native。
