import json,pathlib,hashlib,datetime,urllib.request,base64,re
from zoneinfo import ZoneInfo
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def meta(k):
 r=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+k,headers={'Metadata-Flavor':'Google'})
 return opener.open(r,timeout=5).read().decode().strip()
identity={k:meta(k) for k in ['instance/name','project/project-id']}
assert identity=={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'}
root=pathlib.Path('/home/chenkuichen/app/jcv-podcast/podcast')
MAX_FILE=4*1024*1024
MAX_TOTAL=5000000
requested=["ep66/editorial-intake-sources/preclose/sector-board.preclose.json","data/raw/b3501796fa58821d8f427d3f975cbcb03861c78e4ff89216960751f82d555ae1.json","data/raw/960dfde4c2e915d9e23ce0250e99477cee565acc674e74ed615bcf6173595c6f.json","data/raw/9e4ffc871de975da7bdc7e847f80d5a7390af4d3ba01137f2e571a8e89245e36.json","data/raw/01ef00a1d0e770b509c6c91906fc713dc2b412160476991e6774874e4c38b4b5.json","data/raw/50f64fd44f68ced9bb95b5598d572a72801ef98b93d32859339b9d6b89c1267e.json","data/raw/18d63094734e27b6e07b4a898e05d692cc88c9737b989efe2e175be7f66c66e0.json","data/raw/4532595b66253b8c2c802a5c6bf32a97da4b7a6145afa552e6ec40a1622ce5cb.json","data/raw/7344b15a44d5ca4dfcedb461ace3c1d51615f1a0d674c3794dc7538448691395.json","data/raw/6ff52330cf9587200b76d28da278b1b4c8a6cade30bcec2a16953a2cd31bff76.json","data/raw/dcbdadf1f6d2ec8211a470ebb0d926b049eb4572c6bb32eeb855d29b19e06ab3.json","data/raw/e9b3a8427c71257037c44f6a9c0fb72ce5dcf85abe218ec44c4480356ffdf4ac.json","data/raw/3bfd33dfd685376328ba162efbe3891bbfd1c6a828ff7604f77ab9c48733fd85.json","data/raw/1992ab2e2b98697b7f938370aff19ef8a9442455e3bd9676ffa1fb0d8a94a93a.json","data/raw/b6f0d47d9d14a7813d0fefed56fc98a3e73845bbea6e5b3fc07f471dea78c5b7.json","data/raw/850616a5fad7f4b95301f9d9bc1404de1e53ef0472e9ff4d55a9fb0d18387f8c.json","data/raw/873d8c891baf2d633e67718f40733842d950ad442d6f488b2b0c9f9afcede989.json","data/raw/d1617bd544bdb7a6a0894db7bf013d18eefd245991d4c6fa3df0e2130cc6027a.json","data/raw/82572f697779f55c0d3d22b2749e2502cdc58a4c6c1da8bef4638d807b7a3d8c.json","data/raw/a8d8c3af820b11fd6a4e58bece9f94a9a0eb22dcf428646dcb90636b94b7bbf0.json","data/raw/c2831086b73ffa523bd0ad9807b67c986eefe990a927444c7b0f9f4a29c56db7.json","data/raw/cd34edebee81f323b7d4ee92119afc8f4ddb65d888db12f65b5f7b8a4fd91f89.json","data/raw/0f8fb51789f9a0a4486cacadce72646bc35c75d779f32ae93a50eeffeb0a90ed.json","data/raw/616b396d7b3fcd0cafeea2952465433f2ccac7328f6cb45090f72a2c54c1070b.json","data/raw/d764cec1a4415b1153d63a5bd85a08cd7c5d89332f65d8f5daa41bfff0e179e1.json","data/raw/17c984f773a12d4352e15df15806b367ebccd4b2da5d08a9bdc9f84c900236d2.json","data/raw/9912a7f1bb07fae9b5c98b9058ace978f860686ae5a82966ca60e3db70dd6a82.json","data/raw/b9db99cf17c805086fb5f24680ceb3d048c94f479cca4f3f504e78efaa85b284.json","data/raw/8d2264fc700262b6a83a0047812f71a207b183e7551348e4324540659fa6ece6.json","data/raw/2ee00f5ec4abe69117c00801c46ef2671bbe8e785d89459b6a349d772d8797cf.json","data/raw/e8fc561c6bc717ab8f7d5af4f8c8f172e283eb1babd8d0df6b72dc18a614fb4a.json","data/raw/9e06742a1392778db235bf40a395e47319630adebec5a8a5411401f7cda5b175.json","data/raw/c918d5acc5fa288ae1f9f0fceade82fc3fa09cf0d3c6e61c71c1edd18c50b257.json","data/raw/a928d082dec71b4d015288ff642a386fc08b77df3bd6e4e21c526c2b78481134.json","data/raw/842bf8ddaefe34156ee11aaa6ca5e530b4182c3a12337e1dd6382eca8385c825.json","data/raw/b5d1d30d37816933318d6c60b9fa299d3ff32c774ef528261cedb8d47b723ef5.json","data/raw/a74d657b9bda664c5e50996f61de5466354e53ca8856d66ff0493242d123fdf1.json","data/raw/7d4111a584a7b62a6428397070d2ebc9b9c0172c21353a8cc852b89640b0f8a3.json","data/raw/e3126351dfbd46878c61462aee34daf53fc1d771e4e45ffe947863e560aa28e1.json","data/raw/f819b2abbc9522f9b57903433758db094c049abd4424fe0c9133ef12c7c9b246.json","data/raw/a924e22c55013a5693698b49acb03ad4dc79998f8aa97bd936acd28e28684a68.json","data/raw/e2e8cc38bc08fa7d005689b1e5275929f1ee3ee13997218c4d5ad6e1635ac7ea.json"]
out={'schema_version':'ep66-source-readback-r2/v1','identity':identity,'read_only':True,'fetched_at':datetime.datetime.now(ZoneInfo('Asia/Taipei')).isoformat(),'limits':{'per_file_raw_bytes':MAX_FILE,'total_raw_bytes':MAX_TOTAL,'final_bundle_limit_bytes':8*1024*1024},'documents':{},'gaps':[],'audio_downloaded':False,'credentials_read':False}
total=0
for rel in requested:
 assert not pathlib.Path(rel).is_absolute() and '..' not in pathlib.Path(rel).parts
 p=root/rel
 assert not any(root.joinpath(*pathlib.Path(rel).parts[:i+1]).is_symlink() for i in range(len(pathlib.Path(rel).parts)))
 if not p.exists():out['documents'][rel]={'path':rel,'exists':False};continue
 assert p.is_file()
 raw=p.read_bytes()
 d={'origin':'formal-native','path':rel,'exists':True,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'mtime':datetime.datetime.fromtimestamp(p.stat().st_mtime,ZoneInfo('Asia/Taipei')).isoformat()}
 if len(raw)>MAX_FILE:d['base64']=None;d['gap']='per_file_4MiB_limit'
 elif total+len(raw)>MAX_TOTAL:d['base64']=None;d['gap']='capture_budget_reserved_for_final_8MiB_bundle'
 else:d['base64']=base64.b64encode(raw).decode('ascii');total+=len(raw)
 if d.get('gap'):out['gaps'].append({k:d[k] for k in ['path','bytes','sha256','gap']})
 out['documents'][rel]=d
out['total_raw_bytes']=total
print(json.dumps(out,ensure_ascii=False))
