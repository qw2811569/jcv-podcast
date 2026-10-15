# P3 可放心施工：理解、施工與監督提案任務

本人最新要求：全面理解到可以放心施工；三方討論如何达到、施作步驟與監督方式；交一份嚴謹提案，供新對話開工。這一輪只調查／規劃／互審，**不授權實作、部署、排程、當集製作、Notion寫入或更改計費**。

## 已知基準
- P3 physical cwd `/home/chenkuichen/app/jcv-podcast`，開發host jcv-code-dev，shared-context PASS rev5。各worker仍自行check；來源漂移停環境操作。
- 工程SPEC：`podcast/review/production-reliability-2026-10-09/SPEC.md`，SHA `cf856843ca95668e68ee3432ab176dd0974db94686a46ec22d4b6c431a8eabb2`，八輪Pi/Claude/Codex同版簽收；不是已部署或完整歷史需求覆蓋證明。不得改此原件。
- 已發布原生HTML預覽：`https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A`，V1／private／core match；本人已回報看到。source `podcast/review/production-interface-preview-2026-10-09/preview.html`，SHA `74509480a723c3c9466c003132ed34b4c9f59571c3f4a2571364376761390fd5`。此前未三方共同介面審核。
- 最新教訓：錯把SDK session缺Artifact＋標準launcher Mac guard推成Linux不能做；後Claude查本機其他會話、找到既有Linux真PTY launcher並成功發布。詳上述preview目錄`claude-conversation-route-report.md`／`native-html-report.md`。不要再叫本人換Mac、開Bridge或重新敘述已有需求。
- 工作樹大量既存他人修改，不清理／提交／restore；只寫本readiness目錄，非stdout review另明示。

## 固定只讀入口
`AGENTS.md`、`INDEX.md`、`podcast/INDEX.md`、`podcast/cowork-workflow.md`、`podcast/editorial-method.md`、`podcast/EPISODE-PLAYBOOK.md`、`podcast/episode-workflow.md`；必要時voice／audience／card規範精確段落。舊文件環境／git邊界不能蓋過shared facts與P3 AGENTS。

## MCP父層偵查（Scout，不是全repoaudit）
project `podcast-runtime-review`，root P3 `podcast/tools`；generation `2026-10-07T14:05:35Z`／fast排除188。index_status ready。search_graph定位：
- `podcast-runtime-review.build-cowork-brief.episodeActualTranscript`（704–734，可能舊line）
- `podcast-runtime-review.lib.transcript-authority.readTranscriptAuthority`（186–208）、`selectTranscript`（247–295）
- `podcast-runtime-review.lib.production-notify.renderNotification`（287–309）
父層check_index_coverage：brief、author-job、delivery-job=metadata_changed，必讀current source；production-tick、transcript-authority、production-notify、builder=metadata_match/best-effort。其他path未查，不推論不存在。每方要真MCP查必要scope、報generation／coverage並fallback source；沒MCP就如實用父層定位，不能冒稱。

## 本輪共同目標
1. 以本人原話／決議／事故把需求與抱怨接到現行入口、producer/consumer、工單、負例及自然驗收，不把文件存在當功能完成。
2. 既有R01–R08不重造；補施工前D0理解覆蓋、具名承接、批次隔離、監督／停工／驗收的明確契約。
3. 介面只簽操作模型與安全語義，不把示意頁當production UI；分析需不需要真正新web app，避免擴scope、假交易入口。
4. 分清：可以立即在開發施工／staging條件／正式切換授權／兩週自然完成。未知外部權限阻放行，不阻前置開發。
5. 「全面」限定為本P3正式製作需求scope，列覆蓋集型／工序／時間與未取得歷史；無絕對完美保證、不偽造全聊天存取。
6. 最終共同對同SHA提案签收；每個異議記採納／反證，對方原件不改。Pi+Codex同模型側，不稱三獨立模型。

## 禁止
外部checkout修改、部署／VM／GCP操作、讀搬token／credential、原queue、公開歷史私訊、改正式state／locks／registry／EP／Notion、另外派模型、付費API／加購credits。輸出保留最少必要歷史引文，不抄整份會話。
