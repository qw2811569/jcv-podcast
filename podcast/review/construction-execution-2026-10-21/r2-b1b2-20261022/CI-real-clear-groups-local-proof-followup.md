Root actual LOCAL systemd255 UUID component completed, noCI/metadata/sourcechange. Use explicitcapdrop flags inproposal: !/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs -- Runner.Listener... . ActualRootproof aftersetsall5caps0,groups[],sameUID/GID,NNP1,CPU6-7,Memory4G,Runtime50,ProtectSystem readonly/ProtectHome/privateTmp allstill enforced. Initialbeforebaseline hadnonzeroCapInh andharnessincorrectlyexpectedtargetzero; originalrawpreserved/auditedwithoutrelabel, beforeGroup13=>after0andcapallzero real. BothUUIDservicesstopped/filesremoved. ThisisnarrowdevKernelcomponent notCIproof; documentation/mockdata notenough forCIupdate. Evidenceprojection:
{
  "at": "2026-10-22T11:34:10.302291+00:00",
  "status": "PASS_REAL_LOCAL_GROUP_DROP_AND_SANDBOX_COMPONENT",
  "rawReceiptSha256": "789641526ab4fb13d62180874ff567f7bf6a83b9bf2e0b5bd3a73e7bb1ecbf69",
  "rawReceipt": "CI-real-groups-private-component.json",
  "initialHarnessScopeCorrection": "Initial baseline row failed a target-only CapInh=0 assertion; its actual baseline legitimately records nonzero CapInh. Original raw left unchanged. This audit checks baseline as observed and the strict all-zero capabilities target only on after.",
  "beforeActualGroups": [
    4,
    20,
    24,
    25,
    29,
    30,
    44,
    46,
    105,
    111,
    1000,
    1001,
    1002
  ],
  "beforeActualCapInh": "0000000000200100",
  "afterActualProof": {
    "uid": 1001,
    "euid": 1001,
    "gid": 1002,
    "egid": 1002,
    "groups": [],
    "pid": 2770171,
    "caps": {
      "CapInh": "0000000000000000",
      "CapPrm": "0000000000000000",
      "CapEff": "0000000000000000",
      "CapBnd": "0000000000000000",
      "CapAmb": "0000000000000000",
      "NoNewPrivs": "1",
      "Cpus_allowed_list": "6-7"
    },
    "outsideWriteErrno": 30,
    "homeStatErrno": 13,
    "privateTmpWritten": true,
    "cgroup": "0::/system.slice/jcv-podcast-ci-groups-380eaa22958b4b7fa12fcfc774aa426c-after.service\n"
  },
  "bothCasesSameNonrootUidGid": true,
  "sameSandboxProbesPassed": true,
  "sourceUnitHashes": {
    "before": "2d0c3f5470d5a4c342e5ad116c8637f76bda532dc9ace042fb86ed820db4a158",
    "after": "bcf78562a79fac927ebdf4dfd04537400489cd07666fc53023ff53a320dbaa5b"
  },
  "allOwnUnitFilesRemovedAndStopped": true,
  "CIHostMetadataAndOtherServicesChanged": false,
  "scope": "localsystemd255 ownUUID kernel component only, not CI VM install/loaded or fullsuite acceptance"
}

Pleasecontinue report-only design,noCode/VM/Rootbranch/20tests changes. Observermockfixturebb remainsunacceptedWIP; nofurtherfixtureedits. Needalloriginal20testsrealFF preserved andsourceC9feunitrollback. RootnativeByteRaw path/sourceUnitHashavailableinthisprojection, stageauthorreceiptsseparate.
