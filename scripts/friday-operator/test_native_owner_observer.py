"""Focused synthetic-bus tests for the non-loading owner observer."""
import importlib.util
from pathlib import Path
import sys
import unittest

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("native_systemd_observer_test",HERE/"native_systemd.py")
systemd=importlib.util.module_from_spec(spec);sys.modules[spec.name]=systemd;spec.loader.exec_module(systemd)


class FakeBus:
    def __init__(self):
        self.calls=[];self.owners=[":1.9",":1.9"]
        self.loaded=[("jcv-podcast@alpha.service","/org/freedesktop/systemd1/unit/jcv_2dpodcast_40alpha_2eservice"),
                     ("jcv-podcast-transient.timer","/org/freedesktop/systemd1/unit/jcv_2dpodcast_2dtransient_2etimer")]
        self.files=[("jcv-podcast-known.timer","enabled"),
                    ("unrelated.timer","disabled")]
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


class OwnerObserverTests(unittest.TestCase):
    def test_exact_typed_object_path_reads_and_nonloading_absence(self):
        bus=FakeBus();proof=systemd._canonical_observation(bus,["jcv-podcast-absent.service"])
        service=proof["units"]["jcv-podcast@alpha.service"]
        timer=proof["units"]["jcv-podcast-transient.timer"]
        self.assertEqual(service["MainPID"],"321")
        self.assertEqual(service["Result"],"success")
        self.assertEqual(service["LastTriggerUSec"],"")
        self.assertEqual((timer["LastTriggerUSec"],timer["NextElapseUSecRealtime"]),("",""))
        self.assertEqual(proof["units"]["jcv-podcast-absent.service"]["LoadState"],"not-found")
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
        bus=FakeBus();bus.loaded[0]=(bus.loaded[0][0],"/tmp/not-systemd")
        with self.assertRaisesRegex(systemd.Refused,"SYSTEMD_OBSERVER_INVALID"):
            systemd._canonical_observation(bus,[])


if __name__=="__main__":
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(OwnerObserverTests))
    print("SYNTHETIC_BUS_ONLY tests=%d failures=%d errors=%d skipped=%d"%(result.testsRun,len(result.failures),len(result.errors),len(result.skipped)))
    raise SystemExit(not result.wasSuccessful())
