#!/usr/bin/env python3
"""Fail-closed byte transport for the Codex Apps Drive exchange.

The module deliberately separates validation, durable mutation intents, and
provider I/O.  It uses Files HTTP for byte upload and Apps only for upload,
metadata and byte-exact readback.  Provider credentials and signed URLs never
enter a journal or an error message.
"""
from __future__ import annotations

import argparse, base64, datetime as dt, fcntl, hashlib, http.client, json, os
import pathlib, re, selectors, signal, stat, subprocess, sys, time, tomllib
import unicodedata, urllib.parse, uuid
from typing import Any

CONFIG_SCHEMA="podcast-apps-transport-config/v2"; MANIFEST_SCHEMA="podcast-native-transport-manifest/v1"
MAPPING_SCHEMA="podcast-apps-transport-mapping/v2"; WRITER_SCHEMA="podcast-native-writer-ref/v1"
BASE="https://chatgpt.com/backend-api"; EXCHANGE="1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2"
MAX_MEMBER=32*1024*1024; MAX_TOTAL=256*1024*1024; MAX_FILES=256
MAX_MANIFEST=256*1024; MAX_MAPPING=4*1024*1024; MAX_RPC_FRAME=512*1024*1024
MAX_RPC_ESTIMATE=493180248; HEX=re.compile(r"[0-9a-f]{64}\Z")
MIMES={"application/octet-stream","application/json"}; SAFE_ID=re.compile(r"[^\x00-\x1f\x7f]{1,200}\Z")

class TransportError(Exception):
    def __init__(self,code:str,*,cause_code:str|None=None,remote_write_may_have_occurred=False,cleanup="NOT_REQUIRED",message:str|None=None):
        super().__init__(code); self.code=code; self.cause_code=cause_code
        self.remote_write_may_have_occurred=remote_write_may_have_occurred; self.cleanup=cleanup; self.message=message
    def public(self):
        out={"status":"ERROR","code":self.code,"critical":True,"cause_code":self.cause_code,
             "remote_write_may_have_occurred":self.remote_write_may_have_occurred,"cleanup":self.cleanup}
        if self.message is not None: out["message"]=self.message
        return out
def fail(code,**kw): raise TransportError(code,**kw)
def sha(b:bytes)->str:return hashlib.sha256(b).hexdigest()
def canonical(v)->bytes:
    try:return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(",",":"),allow_nan=False).encode()
    except (TypeError,ValueError,OverflowError):fail("JSON_SCHEMA_INVALID")
def pairs(rows):
    out={}
    for k,v in rows:
        if k in out:fail("DUPLICATE_JSON_KEY")
        out[k]=v
    return out
def decode(raw:bytes,code="JSON_SCHEMA_INVALID",limit=MAX_MAPPING):
    if len(raw)>limit:fail("TRANSPORT_CAPACITY_EXCEEDED")
    try:return json.loads(raw.decode(),object_pairs_hook=pairs,parse_constant=lambda _:fail(code))
    except TransportError:raise
    except Exception:fail(code)
def closed(v,keys,code):
    if type(v)is not dict or set(v)!=set(keys):fail(code)
    return v
def integer(v,lo,hi,code):
    if type(v)is not int or not lo<=v<=hi:fail(code)
    return v
def text(v,code,maxlen=500):
    if type(v)is not str or not v or len(v)>maxlen or any(ord(c)<32 or ord(c)==127 for c in v):fail(code)
    return v
def ref(v,code="REFERENCE_INVALID"):
    v=closed(v,{"bytes","sha256"},code); integer(v["bytes"],0,2**53-1,code)
    if type(v["sha256"])is not str or not HEX.fullmatch(v["sha256"]):fail(code)
    return v
def regular(path:pathlib.Path,limit:int)->bytes:
    try:fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    except OSError:fail("INPUT_FILE_INVALID")
    try:
        before=os.fstat(fd)
        if not stat.S_ISREG(before.st_mode)or before.st_size>limit:fail("INPUT_FILE_INVALID")
        out=bytearray()
        while len(out)<=limit:
            chunk=os.read(fd,min(1024*1024,limit+1-len(out)))
            if not chunk:break
            out.extend(chunk)
        after=os.fstat(fd)
        if len(out)>limit:fail("TRANSPORT_CAPACITY_EXCEEDED")
        sig=lambda s:(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
        if sig(before)!=sig(after)or len(out)!=before.st_size:fail("INPUT_DRIFT")
        return bytes(out)
    finally:os.close(fd)
def physical(v,code,exists=True):
    if type(v)is not str or not v or not os.path.isabs(v):fail(code)
    p=pathlib.Path(v)
    try:r=p.resolve(strict=exists)
    except OSError:fail(code)
    if r!=p:fail(code)
    return p
def inside(p,r):
    try:p.relative_to(r);return True
    except ValueError:return False
def safe_rel(v):
    text(v,"MANIFEST_PATH_INVALID",4096)
    if v.startswith("/")or"\\"in v:fail("MANIFEST_PATH_INVALID")
    if any(x in("",".","..")for x in v.split("/")):fail("MANIFEST_PATH_INVALID")
    return v

def _effective_context_home()->pathlib.Path:
    """The sole test seam: return the process's effective Codex context home."""
    raw=os.environ.get("CODEX_HOME")
    return pathlib.Path(raw if raw else pathlib.Path.home()/".codex").resolve(strict=True)

def load_config(source)->tuple[dict,bytes,dict]:
    if isinstance(source,(str,os.PathLike)):
        p=physical(os.fspath(source),"CONFIG_PATH_INVALID"); raw=regular(p,MAX_MAPPING); v=decode(raw,"CONFIG_SCHEMA_INVALID")
    elif type(source)is dict:v=source;raw=canonical(source)
    else:fail("CONFIG_SCHEMA_INVALID")
    keys={"schema","codex_binary","codex_home","chatgpt_base_url","exchange_id","journal_root","snapshot_root","allowed_output_roots","protected_roots"}
    v=closed(v,keys,"CONFIG_SCHEMA_INVALID")
    if v["schema"]!=CONFIG_SCHEMA or v["chatgpt_base_url"]!=BASE or v["exchange_id"]!=EXCHANGE:fail("CONFIG_SCHEMA_INVALID")
    binary=physical(v["codex_binary"],"CONFIG_BINARY_INVALID")
    if not stat.S_ISREG(binary.stat().st_mode)or not os.access(binary,os.X_OK):fail("CONFIG_BINARY_INVALID")
    home=physical(v["codex_home"],"CONFIG_HOME_INVALID")
    if home!=_effective_context_home():fail("CONFIG_HOME_MISMATCH")
    for k in("journal_root","snapshot_root"):
        if not physical(v[k],"CONFIG_ROOT_INVALID").is_dir():fail("CONFIG_ROOT_INVALID")
    for k in("allowed_output_roots","protected_roots"):
        if type(v[k])is not list or not v[k]:fail("CONFIG_SCHEMA_INVALID")
        roots=[physical(x,"CONFIG_ROOT_INVALID")for x in v[k]]
        if len({str(x)for x in roots})!=len(roots):fail("CONFIG_ROOT_ALIAS")
    public={k:v[k]for k in sorted(keys)}
    return v,raw,public
def manifest(raw):
    if len(raw)>MAX_MANIFEST:fail("TRANSPORT_CAPACITY_EXCEEDED")
    v=closed(decode(raw,"MANIFEST_SCHEMA_INVALID",MAX_MANIFEST),{"schema","kind","context","files"},"MANIFEST_SCHEMA_INVALID")
    if v["schema"]!=MANIFEST_SCHEMA or type(v["kind"])is not str or v["kind"]not in{"request","grant","packet","raw3","research-return"}:fail("MANIFEST_SCHEMA_INVALID")
    c=closed(v["context"],{"packet_id","writer_ref"},"CONTEXT_SCHEMA_INVALID")
    if c["packet_id"]is not None:text(c["packet_id"],"CONTEXT_SCHEMA_INVALID")
    if c["writer_ref"]is not None:
        w=closed(c["writer_ref"],{"schema","owner_id","request_id","request_sha256","authority_binding_id","subject_id"},"WRITER_REF_INVALID")
        if w["schema"]!=WRITER_SCHEMA or type(w["owner_id"])is not str or not HEX.fullmatch(w["owner_id"])or type(w["request_sha256"])is not str or not HEX.fullmatch(w["request_sha256"]):fail("WRITER_REF_INVALID")
        for k in("request_id","authority_binding_id","subject_id"):text(w[k],"WRITER_REF_INVALID")
    if type(v["files"])is not list or not 1<=len(v["files"])<=MAX_FILES:fail("TRANSPORT_CAPACITY_EXCEEDED")
    seen=set();fold=set();norm=set();total=0
    for row in v["files"]:
        row=closed(row,{"path","bytes","sha256"},"MANIFEST_FILE_INVALID");p=safe_rel(row["path"])
        keys=(p,p.casefold(),unicodedata.normalize("NFC",p))
        if keys[0]in seen or keys[1]in fold or keys[2]in norm:fail("MANIFEST_PATH_ALIAS")
        seen.add(keys[0]);fold.add(keys[1]);norm.add(keys[2]);total+=integer(row["bytes"],0,MAX_MEMBER,"MANIFEST_FILE_INVALID")
        if type(row["sha256"])is not str or not HEX.fullmatch(row["sha256"]):fail("MANIFEST_FILE_INVALID")
    if total>MAX_TOTAL:fail("TRANSPORT_CAPACITY_EXCEEDED")
    return v,sha(raw)
def check_root(cfg,p,role):
    p=physical(str(p),"WRITE_ROOT_INVALID")
    protected=[pathlib.Path(x)for x in cfg["protected_roots"]]
    if any(inside(p,x)or inside(x,p)for x in protected):fail("PROTECTED_ROOT")
    if role=="output"and not any(inside(p,pathlib.Path(x))for x in cfg["allowed_output_roots"]):fail("OUTPUT_ROOT_NOT_ALLOWED")
    for x in[p,*p.parents]:
        if x.exists()and x.is_symlink():fail("WRITE_ROOT_INVALID")
def exclusive(root,name,data):
    if"/"in name or name in("",".",".."):fail("JOURNAL_INVALID")
    rfd=fd=None
    try:
        rfd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        fd=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=rfd)
        view=memoryview(data)
        while view:view=view[os.write(fd,view):]
        os.fsync(fd);os.fsync(rfd);return True
    except FileExistsError:return False
    except OSError:fail("JOURNAL_WRITE_FAILED")
    finally:
        if fd is not None:os.close(fd)
        if rfd is not None:os.close(rfd)
def ensure_parents(root:pathlib.Path,rel:str)->pathlib.Path:
    """Create manifest parent directories without following a symlink."""
    parts=safe_rel(rel).split("/");fd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        for part in parts[:-1]:
            try:os.mkdir(part,0o700,dir_fd=fd)
            except FileExistsError:pass
            nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=nxt
        os.fsync(fd)
    except OSError:fail("OUTPUT_PARENT_INVALID")
    finally:os.close(fd)
    return root/pathlib.Path(*parts[:-1])
def identity(mid):return mid # intentionally independent of local config formatting/id
def lock_journal(cfg,mid):
    root=pathlib.Path(cfg["journal_root"]);check_root(cfg,root,"journal")
    try:fd=os.open(root/(identity(mid)+".lock"),os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600);fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB);return root,fd
    except BlockingIOError:fail("TRANSPORT_BUSY",remote_write_may_have_occurred=True)
    except OSError:fail("JOURNAL_INVALID")
def snapshot(cfg,source,row,mid,index):
    raw=regular(source,MAX_MEMBER)
    if len(raw)!=row["bytes"]or sha(raw)!=row["sha256"]:fail("SOURCE_BYTES_MISMATCH")
    root=pathlib.Path(cfg["snapshot_root"]);check_root(cfg,root,"snapshot");name=f"{mid}.{index:04d}.{row['sha256']}.snapshot"
    if not exclusive(root,name,raw)and regular(root/name,MAX_MEMBER)!=raw:fail("SNAPSHOT_CONFLICT")
    return root/name
def remote(index,digest):return f"p3r-{digest if index==0 else ''}" # replaced by remote_name below
def remote_name(mid,index,digest):return f"p3r-{mid}-{index:04d}-{digest}"

def _auth(cfg):
    home=pathlib.Path(cfg["codex_home"])
    if home!=_effective_context_home():fail("CONFIG_HOME_MISMATCH")
    auth=decode(regular(home/"auth.json",1024*1024),"AUTH_INVALID",1024*1024)
    try:tc=tomllib.loads(regular(home/"config.toml",1024*1024).decode())
    except Exception:fail("AUTH_CONFIG_INVALID")
    if tc.get("cli_auth_credentials_store","file")!="file" or tc.get("profile"):fail("AUTH_CONFIG_UNSUPPORTED")
    if tc.get("chatgpt_base_url",BASE).rstrip("/")!=BASE:fail("AUTH_CONFIG_UNSUPPORTED")
    for name in("HTTPS_PROXY","HTTP_PROXY","ALL_PROXY","https_proxy","http_proxy","all_proxy"):
        if os.environ.get(name):fail("AUTH_PROXY_UNSUPPORTED")
    if os.environ.get("CODEX_CLOUD_TASKS_BASE_URL")not in(None,"",BASE):fail("AUTH_BASE_UNSUPPORTED")
    tokens=auth.get("tokens")
    if auth.get("auth_mode")!="chatgpt" or type(tokens)is not dict:fail("AUTH_INVALID")
    token=tokens.get("access_token");account=tokens.get("account_id")
    if type(token)is not str or not token or type(account)is not str or not account:fail("AUTH_INVALID")
    return token,account
def _http_connection(url):
    u=urllib.parse.urlsplit(url);return http.client.HTTPSConnection(u.hostname,u.port or 443,timeout=90)
def http_request(method,url,headers,body,allowed):
    u=urllib.parse.urlsplit(url)
    if u.scheme not in allowed:fail("HTTP_URL_INVALID",remote_write_may_have_occurred=method!="GET")
    conn=_http_connection(url)
    try:
        conn.request(method,urllib.parse.urlunsplit(("", "",u.path,u.query,"")),body=body,headers=headers)
        res=conn.getresponse();data=res.read(MAX_RPC_FRAME+1)
        if len(data)>MAX_RPC_FRAME:fail("HTTP_RESPONSE_TOO_LARGE",remote_write_may_have_occurred=method!="GET")
        if 300<=res.status<400:fail("HTTP_REDIRECT",remote_write_may_have_occurred=method!="GET")
        return res.status,data
    except TransportError:raise
    except Exception:fail("HTTP_UNKNOWN",remote_write_may_have_occurred=method!="GET")
    finally:conn.close()
def files_upload(cfg,name,raw,step,jroot):
    token,account=_auth(cfg); headers={"Authorization":"Bearer "+token,"ChatGPT-Account-Id":account,"Content-Type":"application/json","User-Agent":"codex_cli_rs/0.161.0"}
    create=canonical({"file_name":name,"file_size":len(raw),"use_case":"codex"})
    if not exclusive(jroot,step+".create.intent.json",canonical({"remote_name":name,"bytes":len(raw)})):fail("TRANSPORT_OUTCOME_UNKNOWN",remote_write_may_have_occurred=True)
    status,body=http_request("POST",BASE+"/files",headers,create,{"https"})
    if not 200<=status<300:fail("FILES_CREATE_FAILED",remote_write_may_have_occurred=True,message=body.decode(errors="replace")[:4096])
    try:obj=decode(body,"FILES_CREATE_INVALID",MAX_RPC_FRAME);fid=text(obj["file_id"],"FILES_CREATE_INVALID",200);url=text(obj["upload_url"],"FILES_CREATE_INVALID",4096)
    except (KeyError,TransportError):fail("FILES_CREATE_INVALID",remote_write_may_have_occurred=True)
    exclusive(jroot,step+".create.outcome.json",canonical({"file_id":fid}))
    exclusive(jroot,step+".put.intent.json",canonical({"file_id":fid,"bytes":len(raw),"sha256":sha(raw)}))
    ph={"x-ms-blob-type":"BlockBlob","x-ms-client-request-id":str(uuid.uuid4()),"Content-Length":str(len(raw))}
    status,_=http_request("PUT",url,ph,raw,{"http","https"})
    if not 200<=status<300:fail("FILES_PUT_UNKNOWN",remote_write_may_have_occurred=True)
    exclusive(jroot,step+".put.outcome.json",canonical({"file_id":fid}))
    request={"pdf_c2pa_create_request":json.loads(create)}if obj.get("pdf_c2pa_reservation")is True else{}
    retries=0
    while True:
        exclusive(jroot,f"{step}.finalize.{retries}.intent.json",canonical({"file_id":fid,"attempt":retries+1}))
        status,body=http_request("POST",BASE+"/files/"+urllib.parse.quote(fid,safe="")+"/uploaded",headers,canonical(request),{"https"})
        if 200<=status<300:
            out=decode(body,"FILES_FINALIZE_INVALID",MAX_RPC_FRAME)
            if out.get("status")=="retry":
                retries+=1
                if retries>=8:fail("FILES_FINALIZE_PENDING",remote_write_may_have_occurred=True)
                time.sleep(.25);continue
            if out.get("status")!="success":fail("FILES_FINALIZE_INVALID",remote_write_may_have_occurred=True)
            provided=out.get("download_url")
            if type(provided)is not str or type(out.get("file_size_bytes",len(raw)))is not int or out.get("file_size_bytes",len(raw))!=len(raw):fail("FILES_FINALIZE_INVALID",remote_write_may_have_occurred=True)
            exclusive(jroot,step+".finalize.outcome.json",canonical({"file_id":fid,"attempts":retries+1}))
            return fid,provided
        fail("FILES_FINALIZE_UNKNOWN",remote_write_may_have_occurred=True,message=body.decode(errors="replace")[:4096])

class AppServer:
    def __init__(self,binary):
        self.p=None;self.seq=0;self.pending=bytearray();self.stderr=bytearray();self.thread=None;self.tools={}
        try:
            version=subprocess.run([binary,"--version"],capture_output=True,timeout=10,check=False)
            if version.returncode or version.stdout.decode(errors="replace").strip()!="codex-cli 0.161.0":fail("CONFIG_BINARY_VERSION_INVALID")
            self.p=subprocess.Popen([binary,"app-server","--stdio"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,env={k:v for k,v in os.environ.items()if k in{"PATH","HOME","USER","LANG","LC_ALL","TMPDIR"}})
            self.rpc("initialize",{"clientInfo":{"name":"podcast-apps-transport","version":"2"},"capabilities":{"experimentalApi":True,"explicitGatewayOauth":True,"requestAttestation":False}});self.notify("initialized",{})
            start=self.rpc("thread/start",{"ephemeral":True,"approvalPolicy":"never","sandbox":"read-only"});self.thread=(start.get("thread")or{}).get("id")
            if type(self.thread)is not str or start.get("thread",{}).get("ephemeral")is not True:fail("APP_PROTOCOL_INVALID")
            inv=self.rpc("mcpServerStatus/list",{"threadId":self.thread,"limit":50,"detail":"toolsAndAuthOnly"})
            servers=inv.get("data")
            if type(servers)is not list or inv.get("nextCursor"):fail("APP_INVENTORY_INVALID")
            selected=[x for x in servers if type(x)is dict and x.get("name")=="codex_apps"]
            if len(selected)!=1 or type(selected[0].get("tools"))is not dict:fail("APP_INVENTORY_INVALID")
            self.tools=selected[0]["tools"]
            required={"google_drive.upload_file":"file_uri","google_drive.get_file_metadata":"fileId","google_drive.fetch":"url"}
            for name,param in required.items():
                item=self.tools.get(name);schema=item.get("inputSchema")if type(item)is dict else None
                if type(item)is not dict or item.get("name")!=name or type(schema)is not dict or param not in schema.get("required",[])or param not in schema.get("properties",{}):fail("APP_INVENTORY_DRIFT")
            if"file_uri"not in self.tools["google_drive.upload_file"].get("_meta",{}).get("openai/fileParams",[]):fail("APP_INVENTORY_DRIFT")
        except BaseException as primary:
            if self.p is not None:
                try:self.close()
                except BaseException as secondary:setattr(primary,"cleanup_secondary",type(secondary).__name__)
            if isinstance(primary,TransportError):raise
            fail("APP_SERVER_START_FAILED")
    def send(self,v):
        try:self.p.stdin.write(canonical(v)+b"\n");self.p.stdin.flush()
        except Exception:fail("APP_PROTOCOL_EOF")
    def notify(self,m,p):self.send({"jsonrpc":"2.0","method":m,"params":p})
    def rpc(self,m,p,deadline=90):
        self.seq+=1;ident=self.seq;self.send({"jsonrpc":"2.0","id":ident,"method":m,"params":p});sel=selectors.DefaultSelector();sel.register(self.p.stdout,selectors.EVENT_READ,"out");sel.register(self.p.stderr,selectors.EVENT_READ,"err");end=time.monotonic()+deadline
        try:
            while time.monotonic()<end:
                for key,_ in sel.select(min(.2,end-time.monotonic())):
                    chunk=os.read(key.fileobj.fileno(),65536)
                    if not chunk:
                        if key.data=="out":fail("APP_PROTOCOL_EOF")
                        sel.unregister(key.fileobj);continue
                    target=self.pending if key.data=="out"else self.stderr;target.extend(chunk)
                    if len(target)>MAX_RPC_FRAME:fail("APP_RESPONSE_TOO_LARGE")
                    if key.data=="out":
                        while b"\n"in self.pending:
                            line,_,rest=self.pending.partition(b"\n");self.pending=bytearray(rest);value=decode(bytes(line),"APP_PROTOCOL_INVALID",MAX_RPC_FRAME)
                            if value.get("id")!=ident:
                                if "method"in value:continue
                                fail("APP_RESPONSE_ID_MISMATCH")
                            if "error"in value:fail("APP_TOOL_ERROR")
                            result=value.get("result")
                            if type(result)is not dict:fail("APP_PROTOCOL_INVALID")
                            return result
            fail("APP_TIMEOUT")
        finally:sel.close()
    def tool(self,name,args):
        out=self.rpc("mcpServer/tool/call",{"server":"codex_apps","threadId":self.thread,"tool":name,"arguments":args})
        if out.get("isError")is True:fail("APP_TOOL_ERROR")
        out=out.get("structuredContent",out)
        if type(out)is not dict:fail("APP_TOOL_RESULT_INVALID")
        return out
    def close(self):
        if self.p is None:return"NOT_STARTED"
        cleanup="REAPED"
        try:
            if self.p.stdin:self.p.stdin.close()
            self.p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            cleanup="TERMINATED";os.killpg(self.p.pid,signal.SIGTERM)
            try:self.p.wait(timeout=2)
            except subprocess.TimeoutExpired:cleanup="KILLED";os.killpg(self.p.pid,signal.SIGKILL);self.p.wait()
        for s in(self.p.stdout,self.p.stderr):
            if s:
                try:os.set_blocking(s.fileno(),False);s.read(MAX_RPC_FRAME-len(self.stderr))
                except Exception:pass
                s.close()
        if self.p.stdin and not self.p.stdin.closed:self.p.stdin.close()
        return cleanup
def meta(app,fid):
    return app.tool("google_drive.get_file_metadata",{"fileId":fid,"fields":"id,name,mimeType,size,webViewLink,parents,trashed"})
def metafields(v):return(v.get("id",v.get("file_id")),v.get("title",v.get("name")),v.get("mime_type",v.get("mimeType")),v.get("size",v.get("file_size_bytes")),v.get("parent_ids",v.get("parents")),v.get("url",v.get("webViewLink")),v.get("trashed",False))
def fetch(app,url):
    out=app.tool("google_drive.fetch",{"url":url,"download_raw_file":True,"include_base64":True});b64=out.get("b64_string")or(out.get("structuredContent")or{}).get("b64_string")
    if type(b64)is not str:fail("APP_RAW_BYTES_MISSING",remote_write_may_have_occurred=True)
    try:raw=base64.b64decode(b64,validate=True)
    except Exception:fail("APP_RAW_BYTES_INVALID",remote_write_may_have_occurred=True)
    size=out.get("file_size_bytes",len(raw))
    if type(size)is not int or size!=len(raw):fail("APP_RAW_BYTES_INVALID",remote_write_may_have_occurred=True)
    return raw,{"raw_ref":{"bytes":len(raw),"sha256":sha(raw)},"safe_projection_ref":{"bytes":len(canonical({"file_size_bytes":size})),"sha256":sha(canonical({"file_size_bytes":size}))}}
def verify_remote(app,r,want):
    m=meta(app,r["file_id"]);fid,title,mime,size,parents,url,trashed=metafields(m)
    try:size=int(size)
    except Exception:fail("APP_METADATA_MISMATCH",remote_write_may_have_occurred=True)
    if(fid,title,mime,size,parents,trashed)!=(r["file_id"],r["remote_name"],r["mime_type"],want["bytes"],[EXCHANGE],False)or mime not in MIMES or type(url)is not str:fail("APP_METADATA_MISMATCH",remote_write_may_have_occurred=True)
    raw,_=fetch(app,url)
    if len(raw)!=want["bytes"]or sha(raw)!=want["sha256"]:fail("APP_READBACK_MISMATCH",remote_write_may_have_occurred=True)
    return raw
def make_remote(app,cfg,jroot,prefix,index,raw,digest,app_mime):
    name=remote_name(prefix,index,digest);step=f"{identity(prefix)}.{index:04d}"
    folder=meta(app,EXCHANGE)
    if folder.get("id")!=EXCHANGE or folder.get("mime_type")!="application/vnd.google-apps.folder":fail("APP_METADATA_MISMATCH")
    fid,url=files_upload(cfg,name,raw,step,jroot)
    if not exclusive(jroot,step+".upload.intent.json",canonical({"file_id":fid,"remote_name":name})):fail("TRANSPORT_OUTCOME_UNKNOWN",remote_write_may_have_occurred=True)
    out=app.tool("google_drive.upload_file",{"file_uri":{"download_url":url,"file_id":fid},"parent_folder_id":EXCHANGE,"file_name":name,"mime_type":"application/octet-stream"})
    rid=out.get("id",out.get("file_id"));pre=out.get("preload_file_id",fid)
    if type(rid)is not str or not SAFE_ID.fullmatch(rid)or type(pre)is not str or not SAFE_ID.fullmatch(pre):fail("APP_FILE_ID_INVALID",remote_write_may_have_occurred=True)
    exclusive(jroot,step+".upload.outcome.json",canonical({"file_id":rid,"preload_file_id":pre}))
    observed=meta(app,rid);actual_mime=observed.get("mime_type",observed.get("mimeType"))
    if actual_mime not in MIMES:fail("APP_METADATA_MISMATCH",remote_write_may_have_occurred=True)
    r={"index":index,"remote_name":name,"file_id":rid,"preload_file_id":pre,"encoding":"raw-bytes/v1","bytes":len(raw),"sha256":digest,"raw_ref":{"bytes":len(raw),"sha256":digest},"mime_type":actual_mime}
    verify_remote(app,r,{"bytes":len(raw),"sha256":digest});exclusive(jroot,step+".verified.json",canonical({"file_id":rid,"sha256":digest}));return r

def inspect_transport(config,manifest_bytes,source_root=None):
    cfg,raw,pub=load_config(config);m,mid=manifest(manifest_bytes)
    if source_root is not None:
        root=physical(source_root,"SOURCE_ROOT_INVALID")
        for row in m["files"]:
            b=regular(root/row["path"],MAX_MEMBER)
            if(len(b),sha(b))!=(row["bytes"],row["sha256"]):fail("SOURCE_BYTES_MISMATCH")
    return{"status":"INPUTS_VALID","proof_level":"LOCAL_TRANSPORT","identity_attested":False,"manifest_id":mid,"config_id":sha(canonical(pub)),"manifest_ref":{"bytes":len(manifest_bytes),"sha256":mid},"config_raw_ref":{"bytes":len(raw),"sha256":sha(raw)},"max_rpc_frame":MAX_RPC_FRAME,"max_legal_frame_estimate":MAX_RPC_ESTIMATE}
def validate_remote(v,index,mid,want):
    v=closed(v,{"index","remote_name","file_id","preload_file_id","encoding","bytes","sha256","raw_ref","mime_type"},"MAPPING_REMOTE_INVALID")
    if v["index"]!=index or v["remote_name"]!=remote_name(mid,index,want["sha256"])or v["encoding"]!="raw-bytes/v1"or v["mime_type"]not in MIMES:fail("MAPPING_REMOTE_INVALID")
    for k in("file_id","preload_file_id"):text(v[k],"MAPPING_REMOTE_INVALID",200)
    if(v["bytes"],v["sha256"],ref(v["raw_ref"]))!=(want["bytes"],want["sha256"],{"bytes":want["bytes"],"sha256":want["sha256"]}):fail("MAPPING_REMOTE_INVALID")
    return v
def validate_mapping(raw,cfg,manifest_bytes=None):
    v=closed(decode(raw,"MAPPING_SCHEMA_INVALID",MAX_MAPPING),{"schema","encoding","manifest_id","manifest_json","manifest_ref","config_ref","manifest_remote","files","verified_at"},"MAPPING_SCHEMA_INVALID")
    if v["schema"]!=MAPPING_SCHEMA or v["encoding"]!="raw-bytes/v1"or type(v["manifest_json"])is not str:fail("MAPPING_SCHEMA_INVALID")
    embedded=v["manifest_json"].encode();m,mid=manifest(embedded)
    if v["manifest_id"]!=mid or ref(v["manifest_ref"])!={"bytes":len(embedded),"sha256":mid}or(manifest_bytes is not None and embedded!=manifest_bytes):fail("MAPPING_MANIFEST_MISMATCH")
    cr=closed(v["config_ref"],{"config_id","raw_ref","public"},"MAPPING_CONFIG_INVALID");ref(cr["raw_ref"])
    public=closed(cr["public"],{"schema","codex_binary","codex_home","chatgpt_base_url","exchange_id","journal_root","snapshot_root","allowed_output_roots","protected_roots"},"MAPPING_CONFIG_INVALID")
    if cr["config_id"]!=sha(canonical(public))or public["schema"]!=CONFIG_SCHEMA or public["chatgpt_base_url"]!=cfg["chatgpt_base_url"]or public["exchange_id"]!=cfg["exchange_id"]:fail("MAPPING_CONFIG_INVALID")
    ids=set();r=validate_remote(v["manifest_remote"],0,mid,{"bytes":len(embedded),"sha256":mid})
    ids|={r["file_id"],r["preload_file_id"]}
    if type(v["files"])is not list or len(v["files"])!=len(m["files"]):fail("MAPPING_FILES_INVALID")
    for i,(got,want)in enumerate(zip(v["files"],m["files"]),1):
        got=closed(got,{"path","bytes","sha256","remote"},"MAPPING_FILES_INVALID")
        if{k:got[k]for k in("path","bytes","sha256")}!=want:fail("MAPPING_FILES_INVALID")
        rr=validate_remote(got["remote"],i,mid,want)
        if rr["file_id"]in ids or rr["preload_file_id"]in ids:fail("MAPPING_REMOTE_INVALID")
        ids|={rr["file_id"],rr["preload_file_id"]}
    text(v["verified_at"],"MAPPING_SCHEMA_INVALID",100);return v
def _mapping_path(jroot,mid):return jroot/(identity(mid)+".mapping.json")
def send_files(config,manifest_bytes,source_root,receipt_root):
    cfg,craw,pub=load_config(config);m,mid=manifest(manifest_bytes);source=physical(source_root,"SOURCE_ROOT_INVALID")
    if pathlib.Path(receipt_root)!=pathlib.Path(cfg["journal_root"]):fail("RECEIPT_ROOT_MISMATCH")
    jroot,lock=lock_journal(cfg,mid);app=None
    try:
        mp=_mapping_path(jroot,mid)
        if mp.exists():
            raw=regular(mp,MAX_MAPPING);mapping=validate_mapping(raw,cfg,manifest_bytes)
            for row in m["files"]:
                b=regular(source/row["path"],MAX_MEMBER)
                if(len(b),sha(b))!=(row["bytes"],row["sha256"]):fail("SOURCE_BYTES_MISMATCH")
            return{"status":"FILES_VERIFIED_NOOP","proof_level":"LOCAL_TRANSPORT","identity_attested":False,"mapping":mapping}
        if any(jroot.glob(identity(mid)+".*.intent.json")):fail("TRANSPORT_OUTCOME_UNKNOWN",remote_write_may_have_occurred=True)
        snaps=[snapshot(cfg,source/r["path"],r,mid,i)for i,r in enumerate(m["files"],1)]
        app=AppServer(cfg["codex_binary"]);mr=make_remote(app,cfg,jroot,mid,0,manifest_bytes,mid,"application/json")
        files=[]
        for i,(row,p)in enumerate(zip(m["files"],snaps),1):
            raw=regular(p,MAX_MEMBER);rr=make_remote(app,cfg,jroot,mid,i,raw,row["sha256"],"application/octet-stream");files.append({**row,"remote":rr})
        mapping={"schema":MAPPING_SCHEMA,"encoding":"raw-bytes/v1","manifest_id":mid,"manifest_json":manifest_bytes.decode(),"manifest_ref":{"bytes":len(manifest_bytes),"sha256":mid},"config_ref":{"config_id":sha(canonical(pub)),"raw_ref":{"bytes":len(craw),"sha256":sha(craw)},"public":pub},"manifest_remote":mr,"files":files,"verified_at":dt.datetime.now(dt.timezone.utc).isoformat()}
        encoded=canonical(mapping)
        if len(encoded)>MAX_MAPPING:fail("TRANSPORT_CAPACITY_EXCEEDED",remote_write_may_have_occurred=True)
        if not exclusive(jroot,mp.name,encoded)or regular(mp,MAX_MAPPING)!=encoded:fail("MAPPING_WRITE_FAILED",remote_write_may_have_occurred=True)
        return{"status":"FILES_VERIFIED","proof_level":"LOCAL_TRANSPORT","identity_attested":False,"mapping":mapping}
    except TransportError as e:
        if e.remote_write_may_have_occurred:
            try:exclusive(jroot,identity(mid)+".unknown.json",canonical(e.public()))
            except TransportError:pass
        raise
    finally:
        if app:app.close()
        os.close(lock)
def receive_files(config,mapping_bytes,output_root,receipt_root):
    cfg,_,_=load_config(config);output=physical(output_root,"OUTPUT_ROOT_INVALID");check_root(cfg,output,"output")
    if pathlib.Path(receipt_root)!=pathlib.Path(cfg["journal_root"]):fail("RECEIPT_ROOT_MISMATCH")
    mapping=validate_mapping(mapping_bytes,cfg);mr={"bytes":len(mapping_bytes),"sha256":sha(mapping_bytes)};name=f"receive.{mapping['manifest_id']}.{sha(str(output).encode())}.json";receipt=pathlib.Path(receipt_root)/name
    if receipt.exists():
        old=decode(regular(receipt,MAX_MAPPING),"RECEIPT_INVALID")
        if old.get("mapping_ref")!=mr:fail("RECEIPT_CONFLICT")
        for row in mapping["files"]:
            b=regular(output/row["path"],MAX_MEMBER)
            if(len(b),sha(b))!=(row["bytes"],row["sha256"]):fail("OUTPUT_DRIFT")
        return{"status":"FILES_RECEIVED_NOOP","proof_level":"LOCAL_TRANSPORT","identity_attested":False}
    app=AppServer(cfg["codex_binary"])
    try:
        embedded=mapping["manifest_json"].encode();verify_remote(app,mapping["manifest_remote"],{"bytes":len(embedded),"sha256":mapping["manifest_id"]});got=[]
        for row in mapping["files"]:got.append((row["path"],verify_remote(app,row["remote"],row)))
        for rel,data in got:
            target=output/rel
            ensure_parents(output,rel)
            if target.exists():
                if regular(target,MAX_MEMBER)!=data:fail("OUTPUT_CONFLICT")
            elif not exclusive(target.parent,target.name,data):fail("OUTPUT_CONFLICT")
        record={"mapping_ref":mr,"output_root":str(output),"local_config_id":sha(canonical({k:cfg[k]for k in sorted(cfg)})),"files":[{"path":p,"bytes":len(b),"sha256":sha(b)}for p,b in got]}
        if not exclusive(pathlib.Path(receipt_root),name,canonical(record)):fail("RECEIPT_CONFLICT")
        return{"status":"FILES_RECEIVED","proof_level":"LOCAL_TRANSPORT","identity_attested":False}
    finally:app.close()
def reconcile_send(config,manifest_bytes,receipt_root):
    cfg,_,_=load_config(config);_,mid=manifest(manifest_bytes)
    if pathlib.Path(receipt_root)!=pathlib.Path(cfg["journal_root"]):fail("RECEIPT_ROOT_MISMATCH")
    root,lock=lock_journal(cfg,mid)
    try:
        mp=_mapping_path(root,mid)
        if mp.exists():return{"status":"RECONCILED","proof_level":"CONFIGURED_APPS_READBACK_ONLY","identity_attested":False,"mapping":validate_mapping(regular(mp,MAX_MAPPING),cfg,manifest_bytes)}
        fail("TRANSPORT_OUTCOME_UNKNOWN"if any(root.glob(identity(mid)+".*.intent.json"))else"RECONCILE_NOTHING_TO_VERIFY",remote_write_may_have_occurred=True)
    finally:os.close(lock)
def cli():
    p=argparse.ArgumentParser(allow_abbrev=False);p.add_argument("command",choices=("inspect","send","receive","reconcile"))
    for x in("config","config-sha256","receipt-root","manifest","manifest-sha256","source-root","mapping","mapping-sha256","output-root"):p.add_argument("--"+x)
    if any(sys.argv.count(x)>1 for x in sys.argv if x.startswith("--")):fail("CLI_DUPLICATE_FLAG")
    a=p.parse_args();d=vars(a)
    for k in("config","config_sha256","receipt_root"):
        if not d[k]:fail("CLI_MISSING_FLAG")
    cp=physical(d["config"],"CONFIG_PATH_INVALID");cr=regular(cp,MAX_MAPPING)
    if sha(cr)!=d["config_sha256"]:fail("CLI_INPUT_SHA_MISMATCH")
    if a.command in("inspect","send","reconcile"):
        if not d["manifest"]or not d["manifest_sha256"]:fail("CLI_MISSING_FLAG")
        raw=regular(physical(d["manifest"],"MANIFEST_PATH_INVALID"),MAX_MANIFEST)
        if sha(raw)!=d["manifest_sha256"]:fail("CLI_INPUT_SHA_MISMATCH")
        if a.command=="inspect":out=inspect_transport(str(cp),raw,d["source_root"])
        elif a.command=="send":out=send_files(str(cp),raw,d["source_root"],d["receipt_root"])
        else:out=reconcile_send(str(cp),raw,d["receipt_root"])
    else:
        if not d["mapping"]or not d["mapping_sha256"]or not d["output_root"]:fail("CLI_MISSING_FLAG")
        raw=regular(physical(d["mapping"],"MAPPING_PATH_INVALID"),MAX_MAPPING)
        if sha(raw)!=d["mapping_sha256"]:fail("CLI_INPUT_SHA_MISMATCH")
        out=receive_files(str(cp),raw,d["output_root"],d["receipt_root"])
    print(canonical(out).decode());return 0
if __name__=="__main__":
    try:raise SystemExit(cli())
    except TransportError as e:print(canonical(e.public()).decode());raise SystemExit(2)
