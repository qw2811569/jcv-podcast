# 錄音頁 writer guard（Codex-41 A2；未切換）

> 本文為 Codex-41 歷史切換紀錄。G7 已移除 author、recording-refresh、recording-deadline 的程式碼排程來源；文中「不 disable author」只記當時界線，不是重新安裝或啟用舊 unit 的指示。正式機刪除仍待另票驗收。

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
systemctl --user show jcv-podcast-cards.timer --property=UnitFileState,ActiveState
```

回退先停新 receive、確認 Claude app 不再寫同頁／無 in-flight，還原 B 已驗備份中的完整 config／source／manifest／pin，不能只改開關繞舊 pin。若只回退 writer 歸屬，精確設定命令同上將值改為 `legacy`，重算 pin 後驗回；原設定沒有此欄時恢復原 bytes。author/cards timer 原本未停，無需 enable。新 receive 的停止指令為 `systemctl --user disable --now jcv-podcast-drive-receive.timer`；只有 unit bytes 真有還原時才依既有 operator daemon-reload。A 未執行以上任何變更。

直接人工 `sync-staged-recording-notion.mjs` 不屬舊 delivery timer，本票未改；B 單 writer 盤點仍須排除手動寫同頁與已在執行的舊 process。guard 不會撤回已啟動的寫入。

## Codex-44：截止備援也服從 writer 開關

`recordingNotionWriter=claude-app` 時，deadline 若正常錄前 gate 尚未通過，回 `SKIPPED`／`WAITING_CLAUDE_APP_CANDIDATE`，只寫 `podcast/data/recording-deadline/epN/writer-guard.json`，沿 `notifyLaneResult` 送「截止時仍未收到 Claude app 候選稿」並去重；不拿 fallback writer lock、不扣模型額度、不補產、不叫模型、不寫 Notion。通知失敗沿既有通知機制下次重送，transport accepted 不代表本人已讀；既有跨 process 通知 state 競態並未由本票改造。訊息是提醒接續候選路徑，不證明 Drive 完全沒有檔案。`--check` 只驗載入／writer與當日target，不寫收據或通知；它不驗內容可錄。未設定仍為 `legacy`，原 fallback 路徑不變。preflight 沒有修改，原持倉、事件與磁碟告警保留。

### EP69 從收件到可錄：目前真實接線

1. 2026-11-03(Tue)／2026-11-04(Wed) 上游產生本集真原料、brief與Drive packet；Claude app 讀原件，寫口播、標題敘述、自審三稿及交付manifest，Notion頁只由app寫。未來slot尚未實跑，不提前標成功。
2. 正式 receive tick 讀最大完整revision，保原bytes／SHA，落在 `podcast/data/drive-candidates/ep69/rN/` 與 `delivery-state.json`，只到 `DELIVERED`／`CANDIDATE_ONLY`。diagnostics只警告，不採用、不改canonical、不寫Notion。
3. **需要主筆／Code接手：** 主筆確認並完成當版自審，Code依既有brief／staged的同版內容審查與採用，讓 `cowork/staged/broadcast-script.md`／`title-and-description.md`、`ep69/draft.md`／`title-and-description.md` 與候選原檔exact。R074下不能藉舊delivery job繞回Notion；app writer guard會使該job SKIPPED。現行程式沒有「收件後自動採用」接線，也沒有新的一鍵採用CLI；不得為了讓checker綠直接複製或偽造簽名。這項是現行人工交接／缺口，不新增本人逐集批准。
4. Code執行 `node podcast/tools/check-drive-candidate-handoff.mjs --state <ep69/rN/delivery-state.json絕對路徑> --podcast-dir <podcast絕對路徑>`。#53會核原檔／staged／canonical同版，再跑 `check-cowork-staged` writing gate與完整 `check-recording-ready`。只有 `RECORDING_READY` 才通過可錄機械門；`WAITING_CANONICAL`等狀態照實待辦，不由deadline代寫。
5. **需要本人實際錄音。** 錄完用原 `bind-recording.mjs ep69 --audio <mp3>` 綁音檔，再跑handoff核同版，`RECORDED_BOUND`才代表錄音已綁；Notion手機可讀／本人採用／發布仍各自驗收。

來源：`lib/drive-candidate-delivery.mjs`、`lib/drive-candidate-handoff.mjs`、`run-podcast-delivery-job.mjs`的writer guard與`docs/runbooks/podcast-drive-receive-deploy.md`。完整流程並未因本票source／CI通過而完成。
