"""Seal of the frozen tree: head/tree, source6, all 20 tests, SOURCE28, NATIVE-SOURCE, runtime manifest."""
import hashlib,json,sys,os,glob
D=sys.argv[1];h=lambda p:hashlib.sha256(open(os.path.join(D,p),'rb').read()).hexdigest()
src=['native_entry.py','native_adapter.py','native_capture.py','native_trust.py','native_transaction.py','native_systemd.py']
tests=sorted(os.path.relpath(p,D) for p in glob.glob(D+'/scripts/friday-operator/test_native_*.py'))
s28=json.load(open(D+'/scripts/friday-operator/SOURCE.json'))
print(json.dumps({'source':{k:h('scripts/friday-operator/'+k) for k in src},'tests':{t:h(t) for t in tests},
 'source28Sha256':h('scripts/friday-operator/SOURCE.json'),'nativeSourceSha256':h('scripts/friday-operator/NATIVE-SOURCE.json'),
 'runtimeManifestSha256':h('deploy/vm-runtime-manifest.json'),
 'source28':{'nativeAllowed':s28.get('nativeAllowed','<absent>'),'formal':s28.get('formal','<absent>')}},indent=1,sort_keys=True))
