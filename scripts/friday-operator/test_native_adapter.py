import hashlib, importlib.util, json, os, pathlib, subprocess, sys, tempfile, unittest

HERE=pathlib.Path(__file__).resolve().parent
def load(name):
    s=importlib.util.spec_from_file_location(name,HERE/(name+".py")); m=importlib.util.module_from_spec(s);sys.modules[name]=m;s.loader.exec_module(m);return m
n=load("native_adapter"); e=load("native_entry")

class NativeTests(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory(); self.root=pathlib.Path(self.t.name)/"repo"; self.root.mkdir()
        subprocess.run(["git","init","-q",str(self.root)],check=True)
        subprocess.run(["git","-C",str(self.root),"config","user.email","test@example.invalid"],check=True)
        subprocess.run(["git","-C",str(self.root),"config","user.name","test"],check=True)
        (self.root/"base").write_text("base\n"); subprocess.run(["git","-C",str(self.root),"add","base"],check=True); subprocess.run(["git","-C",str(self.root),"commit","-qm","base"],check=True)
        self.issuer=n.TrustedIssuer({"root":b"r"*32,"pi":b"p"*32})
        self.s=n.NativeSession(self.root,issuer=self.issuer,source_subject="a"*64,ci_subject="b"*64,release="R")
    def tearDown(self):self.t.cleanup()
    def request(self,plan):
        permit=self.issuer.issue(self.s._binding(plan)); return {"plan":plan,"permit":permit}
    def entry(self,action,doc):
        p=pathlib.Path(self.t.name)/"plan.json"
        def default(x): return x.__dict__
        raw=json.dumps(doc,default=default).encode();p.write_bytes(raw)
        return e.main([action,"--plan",str(p),"--plan-sha256",hashlib.sha256(raw).hexdigest(),"--release","R"],session=self.s)
    def test_production_entry_apply_and_restore(self):
        plan={"operations":[{"path":"out.txt","content":"new\n","mode":0o600}]}; result=self.entry("apply",self.request(plan))
        self.assertEqual((self.root/"out.txt").read_text(),"new\n")
        restored=self.entry("restore",{"transaction":result["transaction"]});self.assertEqual(restored["status"],"RESTORED");self.assertFalse((self.root/"out.txt").exists())
    def test_bad_signature_and_expiry_refuse(self):
        plan={"operations":[]}; req=self.request(plan); bad=dict(req["permit"].signatures);bad["pi"]="0"*64
        req["permit"]=n.Permit(**{**req["permit"].__dict__,"signatures":bad})
        with self.assertRaisesRegex(n.Refused,"DUAL_SIGNATURE"):self.s.execute(req)
        late=n.TrustedIssuer({"root":b"r"*32,"pi":b"p"*32},clock=lambda:1000); old=late.issue(self.s._binding(plan),ttl=1);late._clock=lambda:1002;self.s.issuer=late
        with self.assertRaisesRegex(n.Refused,"PERMIT_EXPIRED"):self.s.execute({"plan":plan,"permit":old})
    def test_cas_restore_preserves_later_change(self):
        plan={"operations":[{"path":"out","content":"ours","mode":0o600}]}; result=self.s.execute(self.request(plan));(self.root/"out").write_text("later")
        with self.assertRaisesRegex(n.Refused,"ROLLBACK_CAS_REFUSED"):self.s.restore(result["transaction"])
        self.assertEqual((self.root/"out").read_text(),"later")
    def test_source_drift_and_unsafe_path_refuse(self):
        plan={"operations":[{"path":"../escape","content":"x","mode":0o600}]}
        with self.assertRaisesRegex(n.Refused,"UNSAFE_PATH"):self.s.execute(self.request(plan))
    def test_cli_has_no_trust_injection(self):
        p=pathlib.Path(self.t.name)/"p";p.write_text("{}")
        with self.assertRaisesRegex(SystemExit,"NATIVE_TRUST_WIRING_NOT_PROVISIONED"):e.main(["inspect","--plan",str(p),"--plan-sha256",hashlib.sha256(b"{}").hexdigest(),"--release","R"])

if __name__=="__main__":unittest.main(verbosity=2)
