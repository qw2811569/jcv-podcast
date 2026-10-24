import pathlib,gzip,json,hashlib
O=pathlib.Path(__file__).parent;f=O/'source-audit.json';b=f.read_bytes();z=gzip.compress(b,mtime=0);assert gzip.decompress(z)==b
(O/'source-audit.json.gz').write_bytes(z)
d={'original':'source-audit.json','archive':'source-audit.json.gz','raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'compressed_bytes':len(z),'compressed_sha256':hashlib.sha256(z).hexdigest(),'readback':'gzip -dc source-audit.json.gz','lossless':True}
(O/'source-audit-archive.json').write_text(json.dumps(d,indent=2)+'\n');print(json.dumps(d,indent=2))
