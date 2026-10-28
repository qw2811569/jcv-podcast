---
name: no-idle-waiting
description: 派背景 agent（Codex／Pi／subagent）後不要結束回合等通知；留在回合內前景輪詢直到完成再繼續
metadata:
  node_type: memory
  type: feedback
  originSessionId: 0f9f8cb5-0112-4811-a9c9-08fffb8c18e5
  modified: 2026-10-08T15:53:42.725Z
---

派出背景工作（launch-codex.sh、launch-pi.sh、run_in_background 等待器）後，不要結束回合去等完成通知。

**Why:** 2026-10-07～08 兩次這樣做：第一次停到隔天下午，第二次三個 agent 16:12 就完成，卻閒置到 23:53 才被本人問「你怎麼停那麼久」。完成通知不保證會把我叫回來繼續。

**How to apply:** 有別的工作就先做；沒有時用前景 Bash（`until ...; do sleep 30; done`，timeout 上限 10 分鐘，可重複）輪詢到完成，接著直接讀結果、繼續下一步。只有真的需要本人決定時才結束回合。相關：[[cards-on-vm]]
