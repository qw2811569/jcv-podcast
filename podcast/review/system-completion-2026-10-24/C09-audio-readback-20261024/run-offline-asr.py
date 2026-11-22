from pathlib import Path
import os,sys,json,hashlib,subprocess,datetime,time
root=Path("/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024")
out=root/"podcast/review/system-completion-2026-10-24/C09-audio-readback-20261024"
audio=out/"ep66.mp3"
assert audio.stat().st_size==58377878
assert hashlib.sha256(audio.read_bytes()).hexdigest()=="1d3c11c4430ca21c7e673d1f8996e1fba74adf6e94de023f6b7585ad440cb99c"
argv=["/home/chenkuichen/app/jcv-podcast/.venv/bin/python","-u",str(root/"podcast/tools/transcribe.py"),str(audio),"large-v3","--out-dir",str(out/"asr-draft")]
env=os.environ.copy()
env.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",OMP_NUM_THREADS="4",OPENBLAS_NUM_THREADS="4",MKL_NUM_THREADS="4")
pins=[{"path":str(root/p),"sha256":hashlib.sha256((root/p).read_bytes()).hexdigest()} for p in ["podcast/tools/transcribe.py","podcast/vendor/transcription/transcribe.py","podcast/tools/kuishu-prompt.txt"]]
receipt={"schema":"ep66-existing-wrapper-offline-asr/v1","started_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"argv":argv,"source_pins":pins,"audio_sha256":"1d3c11c4430ca21c7e673d1f8996e1fba74adf6e94de023f6b7585ad440cb99c","offline_flags":{"HF_HUB_OFFLINE":"1","TRANSFORMERS_OFFLINE":"1"},"thread_limits":4,"new_installs":0,"canonical_or_binding_write":False,"status":"RUNNING"}
(out/"asr-invocation.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+"\n")
start=time.monotonic()
with (out/"asr.stdout").open("wb") as stdout,(out/"asr.stderr").open("wb") as stderr:
    result=subprocess.run(argv,cwd=root,env=env,stdout=stdout,stderr=stderr)
receipt.update(exit=result.returncode,seconds=time.monotonic()-start,finished_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),status="ASR_DRAFT_COMPLETE" if result.returncode==0 else "ASR_FAILED_PRESERVED")
for row in pins:assert hashlib.sha256(Path(row["path"]).read_bytes()).hexdigest()==row["sha256"]
receipt["outputs"]=[]
for p in sorted((out/"asr-draft").glob("*")):
    if p.is_file():
        data=p.read_bytes();receipt["outputs"].append({"path":str(p.relative_to(out)),"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()})
(out/"asr-invocation.json").write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+"\n")
print(json.dumps(receipt,ensure_ascii=False))
sys.exit(result.returncode)
