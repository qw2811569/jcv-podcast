import pathlib,json,gzip,hashlib
O=pathlib.Path(__file__).parent;records=[]
assert (O/'before.json').read_bytes()==(O/'after.json').read_bytes()
for name in ['before','after']:
 b=(O/(name+'.json')).read_bytes();z=gzip.compress(b,mtime=0);assert gzip.decompress(z)==b
 (O/(name+'.json.gz')).write_bytes(z)
 records.append({'original':name+'.json','archive':name+'.json.gz','raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'archive_bytes':len(z),'archive_sha256':hashlib.sha256(z).hexdigest(),'readback':'gzip -dc '+name+'.json.gz'})
d=json.loads(b)
(O/'snapshot-archives.json').write_text(json.dumps({'lossless':True,'before_after_identical':True,'archives':records},indent=2)+'\n')
(O/'final-source-pins.json').write_text(json.dumps({'head':d['head'],'status':d['status'],'source10':d['source10'],'protected':d['protected'],'all_references_authors_controller_inputs_dependencies':'Full exact initial/final inventories in before.json.gz / after.json.gz','before_after_identical':True},indent=2)+'\n')
print(json.dumps({'snapshots_byte_identical':True,'lossless_archives':records},indent=2))
