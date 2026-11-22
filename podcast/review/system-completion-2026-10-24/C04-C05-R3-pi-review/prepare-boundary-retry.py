import pathlib,difflib,json
O=pathlib.Path(__file__).parent;s=(O/'positive-boundaries.mjs').read_text()
t=s.replace("const opts={podcastDir:f.root,episodeArg:'ep52',phase:'research',verifySelectionValidation:()=>({ok:true})}","const opts=f.briefOptions")
t=t.replace("put(f.root,'ep52/cowork/staged/研究包.md','# Research pack\\n\\n'+('Independent bounded fixture research. '.repeat(300)))","put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{})")
t=t.replace("const f=callerFixture(52,'methodFriFixture');put(f.root,'ep52/editorial-intake.late-start.json',{episode:'ep52',candidate_union:[{stock_id:'3037'}],tracking_universe:[]})","const f=callerFixture()")
t=t.replace("const doc='ep52/editorial-intake-sources/research/research-documents.json'", """const pre=get(f.root,'ep52/editorial-intake.preclose.json'),first=pre.source_receipts.find(r=>r.id.startsWith('mops_'))
  const roster=get(f.root,first.path);roster.events=[{stock_id:'3037',name:'欣興',presentation_files_zh:['303720260904M001.pdf']}]
  const rosterReceipt=put(f.root,first.path,roster);first.sha256=rosterReceipt.sha256;if(first.bytes!==undefined)first.bytes=rosterReceipt.bytes
  const preReceipt=put(f.root,'ep52/editorial-intake.preclose.json',pre),delta=get(f.root,'ep52/editorial-intake.postclose-delta.json')
  delta.preclose.sha256=preReceipt.sha256;delta.conference_delta.mainline_relevance.source.sha256=preReceipt.sha256;put(f.root,'ep52/editorial-intake.postclose-delta.json',delta)
  const doc='ep52/editorial-intake-sources/research/research-documents.json'""")
t=t.replace("as_of_date:'2026-09-04',complete:true", "as_of_date:'2026-09-04',retrieved_at:'2026-09-06T16:00:00Z',retro_collected:true,complete:true")
t=t.replace("d.source_status==='BOUND_SOURCE'", "d.reading_status==='BOUND_SOURCE'")
(O/'positive-boundaries-complete-fixture.mjs').write_text(t)
(O/'positive-boundaries-fixture-diff.json').write_text(json.dumps({'reason':'Retain original failed attempts; use one native preclose intake (not duplicate late-start), native brief options and stage paths; populate real MOPS document filename + linked receipts and required retrieved_at/retro_collected; read actual typed reading_status field. No production edits; original 54 drivers untouched. B4 legal positive assertion unchanged.','diff':''.join(difflib.unified_diff(s.splitlines(True),t.splitlines(True),fromfile='own/positive-boundaries.mjs',tofile='own/positive-boundaries-complete-fixture.mjs'))},ensure_ascii=False,indent=2)+'\n')
