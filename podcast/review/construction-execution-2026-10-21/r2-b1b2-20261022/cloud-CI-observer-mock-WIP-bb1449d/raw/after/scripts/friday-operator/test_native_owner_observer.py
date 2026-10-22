"""Focused synthetic-bus tests for the non-loading owner observer."""
import copy
import importlib.util
import os
from pathlib import Path
import sys
import time
import types
import unittest
from unittest import mock

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("native_systemd_observer_test",HERE/"native_systemd.py")
systemd=importlib.util.module_from_spec(spec);sys.modules[spec.name]=systemd;spec.loader.exec_module(systemd)


class FakeBus:
    def __init__(self):
        self.calls=[];self.owners=[":1.9",":1.9"]
        self.loaded=[("jcv-podcast@alpha.service","/org/freedesktop/systemd1/unit/jcv_2dpodcast_40alpha_2eservice"),
                     ("jcv-podcast-transient.timer","/org/freedesktop/systemd1/unit/jcv_2dpodcast_2dtransient_2etimer"),
                     ("jcv-podcast-known.timer","/org/freedesktop/systemd1/unit/jcv_2dpodcast_2dknown_2etimer")]
        self.files=[("/home/test/.config/systemd/user/jcv-podcast-known.timer","enabled"),
                    ("/usr/lib/systemd/user/unrelated.timer","disabled")]
    def manager_owner(self):self.calls.append(("owner",));return self.owners.pop(0)
    def list_units(self):self.calls.append(("ListUnits",));return self.loaded
    def list_unit_files(self):self.calls.append(("ListUnitFiles",));return self.files
    def get_unit(self,name):
        self.calls.append(("GetUnit",name))
        return dict(self.loaded).get(name)
    def get_property(self,path,interface,prop,signature):
        self.calls.append(("Get",path,interface,prop,signature))
        values={"LoadState":"loaded","ActiveState":"inactive","SubState":"dead",
                "UnitFileState":"enabled","ControlGroup":"","FragmentPath":"",
                "DropInPaths":[],"InvocationID":bytes.fromhex("11"*16),
                "MainPID":321,"Result":"success","LastTriggerUSec":0,
                "NextElapseUSecRealtime":0,
                "Environment":["PODCAST_VM_MANIFEST_SHA256="+"a"*64,
                               "PODCAST_VM_CONFIG_SHA256="+"b"*64]}
        return values[prop]
    def close(self):self.calls.append(("close",))


class OwnerObserverTests(unittest.TestCase):
    def test_exact_typed_object_path_reads_and_nonloading_absence(self):
        bus=FakeBus();proof=systemd._canonical_observation(bus,["jcv-podcast-absent.service"])
        service=proof["units"]["jcv-podcast@alpha.service"]
        timer=proof["units"]["jcv-podcast-transient.timer"]
        self.assertEqual(service["MainPID"],"321")
        self.assertEqual(service["Result"],"success")
        self.assertEqual(service["LastTriggerUSec"],"")
        self.assertEqual((timer["LastTriggerUSec"],timer["NextElapseUSecRealtime"]),("",""))
        self.assertEqual(proof["units"]["jcv-podcast-absent.service"],
                         systemd._missing_observation("jcv-podcast-absent.service"))
        self.assertIn("jcv-podcast-transient.timer",proof["discovered"])
        main=[c for c in bus.calls if len(c)>4 and c[3]=="MainPID"]
        self.assertEqual(main,[('Get','/org/freedesktop/systemd1/unit/jcv_2dpodcast_40alpha_2eservice',
                                'org.freedesktop.systemd1.Service','MainPID','u')])
        self.assertFalse(any(c[0] in {"LoadUnit","RefUnit","UnrefUnit","StartUnit","StopUnit"} for c in bus.calls))

    def test_environment_is_returned_only_from_loaded_service_object(self):
        proof=systemd._canonical_observation(FakeBus(),[])
        self.assertEqual(proof["environment"]["jcv-podcast@alpha.service"][0],
                         "PODCAST_VM_MANIFEST_SHA256="+"a"*64)
        self.assertEqual(proof["environment"]["jcv-podcast-transient.timer"],[])

    def test_manager_epoch_change_refuses(self):
        bus=FakeBus();bus.owners=[":1.9",":1.10"]
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OWNER_CHANGED"):
            systemd._canonical_observation(bus,[])

    def test_wrong_native_type_refuses(self):
        bus=FakeBus();real=bus.get_property
        def wrong(path,interface,prop,signature):
            return "321" if prop=="MainPID" else real(path,interface,prop,signature)
        bus.get_property=wrong
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])

    def test_malformed_discovery_and_object_path_refuse(self):
        bus=FakeBus();bus.loaded=[("jcv-podcast-bad.socket","/bad")]
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])

    def test_absolute_unit_file_discovery_and_conflicts(self):
        bus=FakeBus();proof=systemd._canonical_observation(bus,[])
        self.assertIn("jcv-podcast-known.timer",proof["discovered"])
        bus=FakeBus();bus.files=[("jcv-podcast-known.timer","enabled")]
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])
        bus=FakeBus();bus.files += [("/other/jcv-podcast-known.timer","disabled")]
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])

    def test_nosuchunit_with_on_disk_fragment_is_not_fabricated_as_not_found(self):
        bus=FakeBus();bus.loaded=[x for x in bus.loaded if x[0]!="jcv-podcast-known.timer"]
        with self.assertRaisesRegex(systemd.Refused,"^UNIT_NOT_LOADED$"):
            systemd._canonical_observation(bus,[])
        self.assertFalse(any(c[0] in {"LoadUnit","RefUnit"} for c in bus.calls))
        # A template name is never loadable; its absence is not a load gap.
        bus=FakeBus();bus.files.append(("/home/test/.config/systemd/user/jcv-podcast@.service","static"))
        proof=systemd._canonical_observation(bus,["jcv-podcast@.service"])
        self.assertEqual(proof["units"]["jcv-podcast@.service"]["LoadState"],"not-found")

    def test_single_target_helper_read_has_no_discovery(self):
        bus=FakeBus();row=systemd._show("jcv-podcast@alpha.service",1,bus)
        self.assertEqual(row["MainPID"],"321")
        self.assertFalse(any(c[0] in ("ListUnits","ListUnitFiles") for c in bus.calls))
        self.assertEqual([c for c in bus.calls if c[0]=="GetUnit"],[("GetUnit","jcv-podcast@alpha.service")])

    def test_timestamps_zero_infinity_and_finite(self):
        self.assertEqual(systemd._timestamp(0),"")
        self.assertEqual(systemd._timestamp((1<<64)-1),"")
        for zone, expected in (("UTC", "Wed 2026-10-21 00:00:00 UTC"),
                               ("Asia/Taipei", "Wed 2026-10-21 08:00:00 CST")):
            try:
                with mock.patch.dict(os.environ, {"TZ": zone}):
                    time.tzset()
                    self.assertEqual(systemd._timestamp(1792540800*1000000), expected)
            finally:
                time.tzset()

    def test_actual_getters_share_nonloading_typed_observer(self):
        made=[]
        def factory(_timeout):
            bus=FakeBus();made.append(bus);return bus
        with mock.patch.object(systemd,"_ObserverBus",side_effect=factory):
            row=systemd._show("jcv-podcast@alpha.service",1)
            pins=systemd._environment("jcv-podcast@alpha.service",1)
            missing=systemd._unit_load_show("jcv-podcast-absent.timer",1)
        self.assertEqual(row["MainPID"],"321")
        self.assertEqual(pins,{"manifest":"a"*64,"config":"b"*64})
        self.assertEqual(missing,systemd._MISSING_TIMER)
        self.assertTrue(all(not any(call[0] in {"LoadUnit","StartUnit","StopUnit","RefUnit"}
                                    for call in bus.calls) for bus in made))

    def stub_bus(self):
        # A RefUnit-held timer without a fragment: GetUnit has an object whose
        # typed properties read LoadState=not-found.
        bus=FakeBus();stub="jcv-podcast-held.timer"
        bus.loaded.append((stub,"/org/freedesktop/systemd1/unit/jcv_2dpodcast_2dheld_2etimer"))
        real=bus.get_property
        def get(path,interface,prop,signature):
            value=real(path,interface,prop,signature)
            if path.endswith("held_2etimer"):
                value={"LoadState":"not-found","UnitFileState":"","FragmentPath":""}.get(prop,value)
            return value
        bus.get_property=get
        return bus,stub

    def validate(self,proof,names,absent=None):
        owner={"uid":1001,"gid":1002}
        full=dict(proof,pid=2,startTicks=3,sourceSha256="a"*64,uid=1001,gid=1002,groups=[])
        return systemd._validate_observer_proof(full,names,owner,"a"*64,2,3,absent)

    def test_held_not_found_stub_passes_full_observation_and_validator(self):
        bus,stub=self.stub_bus();proof=systemd._canonical_observation(bus,[stub])
        self.assertEqual(proof["units"][stub]["LoadState"],"not-found")
        self.assertEqual(proof["units"][stub]["InvocationID"],"11"*16)
        self.assertNotIn(stub,proof["environment"])
        self.assertIs(self.validate(proof,[stub])["units"][stub],proof["units"][stub])
        # Loaded service pins are unchanged by the stub fix.
        self.assertEqual(proof["environment"]["jcv-podcast@alpha.service"],
                         ["PODCAST_VM_MANIFEST_SHA256="+"a"*64,"PODCAST_VM_CONFIG_SHA256="+"b"*64])
        self.assertEqual(proof["environment"]["jcv-podcast-transient.timer"],[])
        self.assertEqual([c for c in bus.calls if c[0] in {"LoadUnit","RefUnit","UnrefUnit","StartUnit","StopUnit"}],[])

    def test_forged_not_found_row_with_environment_is_still_refused(self):
        bus,stub=self.stub_bus();proof=systemd._canonical_observation(bus,[stub])
        proof["environment"][stub]=[]
        with self.assertRaisesRegex(systemd.Refused,"CHILD_FAILURE"):
            self.validate(proof,[stub])

    # ---- C1: owner decision B3-MANAGER-ABSENCE-20261022 (synthetic bus) ----
    N="jcv-podcast-friday-cards-deadline.timer"
    NPATH="/home/test/.config/systemd/user/jcv-podcast-friday-cards-deadline.timer"

    def absence_bus(self):
        # Approved N fragment written by its file-only CAS; no manager object.
        bus=FakeBus();bus.files.append((self.NPATH,"disabled"));return bus

    def test_c1_allowed_absence_is_canonical_missing_row_with_separate_witness(self):
        bus=self.absence_bus();proof=systemd._canonical_observation(bus,[self.N],{self.N:self.NPATH})
        self.assertEqual(proof["units"][self.N],systemd._missing_observation(self.N))
        self.assertEqual(proof["units"][self.N],systemd._MISSING_TIMER)
        self.assertEqual(proof["absence"],{self.N:{"getUnit":"NoSuchUnit","fragmentPath":self.NPATH,
                                                     "unitFileState":"disabled"}})
        self.assertNotIn(self.N,proof["environment"])
        # No Properties.Get was attempted for N: the row is not a native reading.
        self.assertEqual([c for c in bus.calls if c[0]=="Get" and "deadline" in c[1]],[])
        self.assertEqual([c for c in bus.calls if c[0]=="GetUnit" and c[1]==self.N],[("GetUnit",self.N)])
        self.assertIs(self.validate(proof,[self.N],{self.N:self.NPATH})["absence"],proof["absence"])
        self.assertEqual(proof["environment"]["jcv-podcast@alpha.service"],
                         ["PODCAST_VM_MANIFEST_SHA256="+"a"*64,"PODCAST_VM_CONFIG_SHA256="+"b"*64])
        self.assertEqual([c for c in bus.calls if c[0] in {"LoadUnit","RefUnit","UnrefUnit","StartUnit","StopUnit"}],[])

    def test_c1_without_allowance_or_with_wrong_path_still_refuses(self):
        for absent in (None,{},{self.N:"/other/jcv-podcast-friday-cards-deadline.timer"}):
            with self.assertRaisesRegex(systemd.Refused,"^UNIT_NOT_LOADED$"):
                systemd._canonical_observation(self.absence_bus(),[self.N],absent)

    def test_c1_allowance_does_not_admit_another_unexpected_known_fragment(self):
        bus=self.absence_bus();bus.loaded=[x for x in bus.loaded if x[0]!="jcv-podcast-known.timer"]
        with self.assertRaisesRegex(systemd.Refused,"^UNIT_NOT_LOADED$"):
            systemd._canonical_observation(bus,[self.N],{self.N:self.NPATH})

    def test_c1_malformed_allowance_refuses(self):
        N,P=self.N,self.NPATH;K="jcv-podcast-known.timer"
        for configured,absent in (([],{N:P}),                                   # name not configured
                                  ([N],{N:"relative/"+N}),([N],{N:"/x/other.timer"}),
                                  ([N,"jcv-podcast@.service"],{"jcv-podcast@.service":"/x/jcv-podcast@.service"}),
                                  ([N,K],{N:P,K:"/x/"+K}),([N],[N])):          # more than one / not a map
            with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
                systemd._canonical_observation(self.absence_bus(),configured,absent)

    def test_c1_loaded_or_held_n_keeps_its_actual_typed_row(self):
        bus=self.absence_bus()
        bus.loaded.append((self.N,"/org/freedesktop/systemd1/unit/jcv_2dpodcast_2dfriday_2dcards_2ddeadline_2etimer"))
        proof=systemd._canonical_observation(bus,[self.N],{self.N:self.NPATH})
        self.assertEqual(proof["units"][self.N]["LoadState"],"loaded")
        self.assertEqual(proof["units"][self.N]["InvocationID"],"11"*16)
        self.assertEqual(proof["absence"],{})
        self.assertEqual(proof["environment"][self.N],[])

    def test_c1_validator_refuses_forged_absence_witness(self):
        proof=systemd._canonical_observation(self.absence_bus(),[self.N],{self.N:self.NPATH})
        with self.assertRaisesRegex(systemd.Refused,"CHILD_FAILURE"):
            self.validate(proof,[self.N])                                   # no allowance
        for forge in (lambda p:p["absence"][self.N].update(fragmentPath="/x/"+self.N),
                      lambda p:p["absence"][self.N].update(getUnit="Loaded"),
                      lambda p:p["absence"][self.N].update(unitFileState=""),
                      lambda p:p["environment"].update({self.N:[]}),
                      lambda p:p["units"][self.N].update(LoadState="loaded"),
                      lambda p:p["absence"].update({"jcv-podcast-known.timer":dict(p["absence"][self.N])})):
            forged=copy.deepcopy(proof);forge(forged)
            with self.assertRaisesRegex(systemd.Refused,"CHILD_FAILURE"):
                self.validate(forged,[self.N],{self.N:self.NPATH})

    # ---- C1-1: the REAL sealed-child dispatch (_main --sealed-observer-child) ----
    def dispatch(self, payload, bus, groups=()):
        """Run the real child entry in-process: memfd source + SHA check, stdin
        payload, the _main observer schema gate (incl. the strict account/home
        validation), _observer_child's uid/gid/groups/environment check and the
        parent validator.  SYNTHETIC_BUS_AND_GROUP_FACTS: _ObserverBus and the
        child's supplementary group list (``groups``, default empty) are explicit
        unit inputs; uid/gid, pwd and the physical home stay the real process
        facts.  Nothing is spawned or loaded; kernel groups are not cleared."""
        import io, json, pwd
        account=pwd.getpwuid(os.getuid())
        self.assertTrue(account.pw_uid and os.path.realpath(account.pw_dir)==account.pw_dir and
                        os.stat(account.pw_dir).st_uid==account.pw_uid,
                        "dispatch needs a non-root owner with its own physical home")
        owner={"name":account.pw_name,"uid":account.pw_uid,"gid":account.pw_gid}
        payload=dict(payload,owner=owner,home=account.pw_dir)
        source=systemd._source_bytes();sha=systemd.hashlib.sha256(source).hexdigest()
        env={"HOME":account.pw_dir,"USER":owner["name"],"LOGNAME":owner["name"],"PATH":"/usr/bin:/bin",
             "LANG":"C.UTF-8","LC_ALL":"C.UTF-8","XDG_RUNTIME_DIR":"/run/user/%d"%owner["uid"],
             "DBUS_SESSION_BUS_ADDRESS":"unix:path=/run/user/%d/bus"%owner["uid"]}
        made=[];fd=os.memfd_create("observer-dispatch-test")
        try:
            os.write(fd,source);out=io.StringIO()
            stdin=types.SimpleNamespace(buffer=io.BytesIO(json.dumps(payload).encode()))
            def factory(timeout):made.append(timeout);return bus
            with mock.patch.object(systemd.sys,"argv",["/proc/self/fd/%d"%fd,"--sealed-observer-child",sha]), \
                 mock.patch.object(systemd.sys,"stdin",stdin),mock.patch.object(systemd.sys,"stdout",out), \
                 mock.patch.object(systemd,"_ObserverBus",side_effect=factory), \
                 mock.patch.object(systemd.os,"getgroups",return_value=list(groups)), \
                 mock.patch.dict(os.environ,env,clear=True):
                code=systemd._main()
        finally:os.close(fd)
        data=json.loads(out.getvalue())
        if code==0:
            with open("/proc/self/stat","rb") as stream:ticks=systemd._start_ticks(stream.read())
            data=systemd._validate_observer_proof(data,payload["names"],owner,sha,os.getpid(),ticks,payload["absent"])
        return code,data,made

    def test_c1_sealed_dispatch_reaches_observer_with_empty_or_approved_allowance(self):
        code,proof,made=self.dispatch({"names":[],"absent":{},"timeout":5},FakeBus())
        self.assertEqual((code,len(made)),(0,1),proof)
        self.assertEqual(proof["absence"],{})
        bus=self.absence_bus()
        code,proof,made=self.dispatch({"names":[self.N],"absent":{self.N:self.NPATH},"timeout":5},bus)
        self.assertEqual((code,len(made)),(0,1),proof)
        self.assertEqual(proof["absence"],{self.N:{"getUnit":"NoSuchUnit","fragmentPath":self.NPATH,"unitFileState":"disabled"}})
        self.assertEqual(proof["units"][self.N],systemd._MISSING_TIMER)
        self.assertEqual([c for c in bus.calls if c[0] in {"LoadUnit","RefUnit","UnrefUnit","StartUnit","StopUnit"}],[])

    def test_c1_sealed_dispatch_refuses_malformed_payload_before_any_bus(self):
        for label,payload,reason in (
                ("legacy four-key payload",{"names":[],"timeout":5},"BAD_INPUT"),
                ("extra key",{"names":[],"absent":{},"timeout":5,"extra":1},"BAD_INPUT"),
                ("malformed allowance",{"names":[self.N],"absent":{self.N:"relative"},"timeout":5},"SYSTEMD_OBSERVER_INVALID"),
                ("allowance outside names",{"names":[],"absent":{self.N:self.NPATH},"timeout":5},"SYSTEMD_OBSERVER_INVALID")):
            with self.subTest(label):
                code,data,made=self.dispatch(payload,self.absence_bus())
                self.assertEqual((code,data,made),(70,{"error":reason},[]))

    def test_c1_sealed_dispatch_refuses_supplementary_groups_before_any_bus(self):
        # SYNTHETIC group facts through the same real _main: any supplementary
        # group is PRIVILEGE_FAILURE before the bus is created.
        account=__import__("pwd").getpwuid(os.getuid())
        for groups in ([account.pw_gid],[0],[account.pw_gid,4242]):
            with self.subTest(groups=groups):
                code,data,made=self.dispatch({"names":[],"absent":{},"timeout":5},FakeBus(),groups)
                self.assertEqual((code,data,made),(70,{"error":"PRIVILEGE_FAILURE"},[]))

    def test_child_proof_validator_rejects_malformed_without_keyerror(self):
        with self.assertRaisesRegex(systemd.Refused,"CHILD_FAILURE"):
            systemd._validate_observer_proof({"schema":"bad"},[],{"uid":1,"gid":1},"a"*64,2,3)
        bus=FakeBus();bus.loaded[0]=(bus.loaded[0][0],"/tmp/not-systemd")
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])


if __name__=="__main__":
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(OwnerObserverTests))
    print("SYNTHETIC_BUS_AND_GROUP_FACTS tests=%d failures=%d errors=%d skipped=%d"%(result.testsRun,len(result.failures),len(result.errors),len(result.skipped)))
    raise SystemExit(not result.wasSuccessful())
