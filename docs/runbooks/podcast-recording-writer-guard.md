# 錄音頁 writer guard（Codex-41 A2；未切換）

既有 author 與 cards timer 持續運行。host-local `.podcast-local.json` 的 `recordingNotionWriter` 未設定或為 `legacy`，沿用原流程；設為 `claude-app`，僅跳過舊 author job 與舊 recording delivery job。其他值拒絕執行。這是流程歸屬，非同 UID 權限隔離。

## 既有對應物

- `podcast/tools/lib/workspace-roots.mjs:readLocalConfiguration` 是既有本機設定入口；`mode`、`writerHost`、`enabledLanes` 同由此讀取，不新增設定系統。正式 `run-temporary-vm-lane.mjs` 已驗完整 config SHA 與 runtime manifest SHA；改開關必重算 config pin。
- `runAuthorJob` 在拿 writer／resume 鎖與模型前回 `SKIPPED`；不改 `latest.json`、額度、交易 marker、已錄／發布事實。
- `runDeliveryJob` 在 workspace、inspect、互審／Notion client 前回 `SKIPPED`，兩個 `syncRecordingNotion` 分支皆不可達。跳過整條舊 delivery，避免仍買無用互審輪。
- 收據沿既有 job 目錄：`podcast/data/{author-jobs,delivery-jobs}/ep<N>/writer-guard.json`，包含 `reason=CLAUDE_APP_RECORDING_WRITER`／lane／episode／checked_at；`--check` 只回結果，不落檔。
- cards tick 的 inbox→mainline→cards 與 delivery 為既有獨立 consumers；guard 不加在 tick 或 cards。delivery 的 `SKIPPED` 不進 WAITING 重試。

## producer 與啟用界線

research brief 的 producer 是 `post-close-trigger.sh:prepare_cowork` → `run-cowork-handoff.mjs --phase research --mode prepare` → `build-cowork-brief.mjs --write`。author 只消費 research brief，執行研究模型、writing prepare、寫稿模型及自審；shell 在 `SELF_REVIEWED_DRAFT` 後才交 delivery。開關不碰盤後 producer，也不把缺原料變 ready。writing brief 依舊由舊 author 的 writing prepare 產生；app 接手後舊 author 不再製造其研究／寫稿輸出，不能聲稱 app 稿已交或 research 缺件已修好。

B 段先核 live 舊工作自然 drain、建立可驗還原包，完成同 SHA source、config、manifest pin 原子交換與 verify-only 後，才沿既有授權啟用新 receive。**不 disable author/cards timer**；不得同時讓舊 source 配新 config 後繼續工作。換 source 所需短暫 quiesce 是部署窗口，與長期停止 producer 分開記帳。保留全部 timer 的原始狀態。

正式本人 user，B 才執行（A 不執行）：

```bash
python3 - <<'PY'
import json, os, pathlib
p = pathlib.Path('/home/chenkuichen/app/jcv-podcast/.podcast-local.json')
v = json.loads(p.read_bytes())
v['recordingNotionWriter'] = 'claude-app'
t = p.with_name(p.name + '.writer-guard.tmp')
t.write_text(json.dumps(v, ensure_ascii=False, indent=2) + '\n')
os.chmod(t, 0o600)
os.replace(t, p)
PY
# 由既有 operator 重算 config／manifest pin，驗同版全 manifest，才准下一輪 job。
node podcast/tools/run-podcast-author-job.mjs --check
node podcast/tools/run-podcast-delivery-job.mjs --check
systemctl --user show jcv-podcast-author.timer jcv-podcast-cards.timer --property=UnitFileState,ActiveState
```

回退先停新 receive、確認 Claude app 不再寫同頁／無 in-flight，還原 B 已驗備份中的完整 config／source／manifest／pin，不能只改開關繞舊 pin。若只回退 writer 歸屬，精確設定命令同上將值改為 `legacy`，重算 pin 後驗回；原設定沒有此欄時恢復原 bytes。author/cards timer 原本未停，無需 enable。新 receive 的停止指令為 `systemctl --user disable --now jcv-podcast-drive-receive.timer`；只有 unit bytes 真有還原時才依既有 operator daemon-reload。A 未執行以上任何變更。

直接人工 `sync-staged-recording-notion.mjs` 不屬舊 delivery timer，本票未改；B 單 writer 盤點仍須排除手動寫同頁與已在執行的舊 process。guard 不會撤回已啟動的寫入。
