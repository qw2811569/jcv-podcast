#!/usr/bin/env python3
"""Exact UTF-8 reading documents from a complete verified EP65 native run.

This is a local projection; it does not attest Drive delivery, app ingestion or
model context coverage. No source is summarized or silently omitted.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile

P=Path(__file__).parent
s=importlib.util.spec_from_file_location('ep65_reading_proof',P/'ep65-package-proof.py')
proof=importlib.util.module_from_spec(s);s.loader.exec_module(proof)
s=importlib.util.spec_from_file_location('ep65_reading_distribution',P/'ep65-distribution.py')
distribution=importlib.util.module_from_spec(s);s.loader.exec_module(distribution)
MIB=1024*1024

def sha(b):return hashlib.sha256(b).hexdigest()
def raw(v):return (json.dumps(v,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode()
def need(ok,code):
 if not ok:raise ValueError(code)

def destination(value):
 p=Path(value).absolute();need('..' not in p.parts,'OUTPUT_PATH_INVALID')
 for part in reversed([p,*p.parents]):need(not part.is_symlink(),'SYMLINK_FORBIDDEN')
 return distribution.writable(p)

def projection(run,pin,document_bytes,max_documents):
 need(type(document_bytes) is int and 1024<=document_bytes<=4*MIB,'DOCUMENT_SIZE_INVALID')
 need(type(max_documents) is int and 1<=max_documents<=16,'DOCUMENT_COUNT_INVALID')
 checked=proof.verify_frozen_run(run,pin)
 files={};documents=[];sources=[]
 header=('EP65 2026-10-21(Wed)\npackage_sha256='+pin+'\n'
         '完整來源閱讀投影；內容與原包完全相同，不是摘要。分段的 byte offset 及 SHA 請見 reading-manifest.json。\n'
         '這份文件不證明 Claude app 已完整讀取，也不代表已通過錄音或發布檢查。\n').encode()
 def new_document():
  need(len(documents)+sum(n.endswith('.pdf') for n in files)<max_documents,'READING_DOCUMENT_LIMIT')
  documents.append(bytearray(header));return f'reading-{len(documents):02d}.txt'
 for row in checked['manifest']['files']:
  b=proof.read(run/'sources',row['path'],proof.MAX_FILE,allow_empty=True)
  need(len(b)==row['bytes'] and sha(b)==row['sha256'],'SOURCE_BYTES_DRIFT')
  entry={'path':row['path'],'source_path':row.get('source_path',row['path']),'bytes':len(b),'sha256':sha(b),'spans':[]}
  if row['path'].lower().endswith('.pdf'):
   need(b.startswith(b'%PDF-'),'PDF_HEADER_INVALID')
   need(len(documents)+sum(n.endswith('.pdf') for n in files)<max_documents,'READING_DOCUMENT_LIMIT')
   name=f'attachment-{len(sources)+1:03d}.pdf';files[name]=b
   entry['spans']=[{'document':name,'document_offset':0,'source_offset':0,'bytes':len(b)}]
  else:
   try:b.decode('utf-8')
   except UnicodeDecodeError:raise ValueError('SOURCE_NOT_UTF8:'+row['path']) from None
   need(b'\0' not in b,'SOURCE_TEXT_NUL:'+row['path'])
   offset=0
   while offset<len(b) or (offset==0 and not b):
    label=raw({'source':row['path'],'source_sha256':sha(b),'source_bytes':len(b),'source_offset':offset})
    if not documents or len(documents[-1])+len(label)+8>document_bytes:new_document()
    doc=documents[-1];doc.extend(b'\n'+label)
    count=min(len(b)-offset,document_bytes-len(doc)-1)
    # Choose a UTF-8 code point boundary while retaining every original byte.
    while count>0 and offset+count<len(b) and b[offset+count]&0xc0==0x80:count-=1
    need(count>0 or not b,'DOCUMENT_SIZE_INVALID')
    entry['spans'].append({'document':f'reading-{len(documents):02d}.txt','document_offset':len(doc),'source_offset':offset,'bytes':count})
    doc.extend(b[offset:offset+count]);doc.extend(b'\n');offset+=count
    if not b:break
  sources.append(entry)
 for i,b in enumerate(documents):files[f'reading-{i+1:02d}.txt']=bytes(b)
 manifest={'schema':'ep65-app-reading/1','episode':'ep65','air_date':'2026-10-21(Wed)',
           'package_sha256':pin,'producer_sha256':sha(Path(__file__).read_bytes()),
           'native_sha256':sha(proof.read(run,'native.json',proof.MAX_NATIVE)),
           'status':'LOCAL_READING_PROJECTION_ONLY','app_read_verified':False,'uploaded':False,
           'sources':sources,'documents':[{'path':n,'bytes':len(b),'sha256':sha(b)} for n,b in sorted(files.items())],
           'limits':{'document_bytes':document_bytes,'max_documents':max_documents},
           'scope':'Exact local source coverage only; no provider, app, model-context or content acceptance.'}
 files['reading-manifest.json']=raw(manifest)
 return files,manifest

def prepare(run,pin,output,document_bytes=2*MIB,max_documents=8):
 run=proof.safe_root(run);output=destination(output)
 need(not output.is_relative_to(run) and not run.is_relative_to(output),'OUTPUT_OVERLAP')
 need(not output.exists(),'OUTPUT_EXISTS')
 files,manifest=projection(run,pin,document_bytes,max_documents)
 # Validate the whole package and all size/type constraints before output creation.
 need(output.parent.is_dir(),'OUTPUT_PARENT_MISSING')
 with tempfile.TemporaryDirectory(prefix='.ep65-reading-',dir=output.parent) as tmp:
  staged=Path(tmp)/'reading';staged.mkdir(mode=0o700)
  for name,b in files.items():
   with (staged/name).open('xb') as f:f.write(b);f.flush();os.fsync(f.fileno())
  proof.verify_frozen_run(run,pin)
  need(not output.exists(),'OUTPUT_EXISTS');os.rename(staged,output)
 return {'ok':True,'status':manifest['status'],'package_sha256':pin,'app_read_verified':False,'uploaded':False,
         'reading_manifest_sha256':sha(files['reading-manifest.json']),'documents':len(manifest['documents'])}

def verify(run,pin,output):
 run=proof.safe_root(run);output=proof.safe_root(output)
 manifest=proof.load(proof.read(output,'reading-manifest.json',4*MIB))
 limits=manifest.get('limits',{})
 files,expected=projection(run,pin,limits.get('document_bytes'),limits.get('max_documents'))
 need(manifest==expected,'READING_MANIFEST_DRIFT')
 need(set(p.name for p in output.iterdir())==set(files),'OUTPUT_INVENTORY_DRIFT')
 for name,b in files.items():
  need(proof.read(output,name,max(len(b),1),allow_empty=True)==b,'READING_BYTES_DRIFT')
 return {'ok':True,'status':'LOCAL_READING_BYTES_VERIFIED','package_sha256':pin,'app_read_verified':False,'uploaded':False}

def main():
 p=argparse.ArgumentParser();p.add_argument('command',choices=['prepare','verify'])
 for name in ['package-dir','package-sha','output-root']:p.add_argument('--'+name,required=True)
 p.add_argument('--document-bytes',type=int,default=2*MIB);p.add_argument('--max-documents',type=int,default=8)
 a=p.parse_args()
 try:
  result=prepare(a.package_dir,a.package_sha,a.output_root,a.document_bytes,a.max_documents) if a.command=='prepare' else verify(a.package_dir,a.package_sha,a.output_root)
  print(json.dumps(result,ensure_ascii=False));return 0
 except (ValueError,OSError,KeyError,TypeError) as e:
  print(json.dumps({'ok':False,'status':'BLOCKED','error':str(e),'uploaded':False,'app_read_verified':False},ensure_ascii=False));return 2
if __name__=='__main__':raise SystemExit(main())
