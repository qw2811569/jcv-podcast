"""Compose reviewed Git trust at Backend/Collector dispatch; native stays locked.

No deployment engine or permit. Synthetic mutations reach only a private temp
fixture, through the original closed request builder with its sanitized env.
"""
import os
import re
from pathlib import Path
import stat
import subprocess
import sys

R=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(R/'friday-r16-git'))
import git_trust

class GitRoutes:
    def __init__(self, repo, *, old_head, target, changed=(), owner=None, synthetic=False):
        self.trust=git_trust.RootOwnerRunner(repo,old_head=old_head,target=target,changed=changed,owner=owner)
        self.repo=self.trust.repo
        self.synthetic=synthetic is True
        self._collectors={};self._backends={}
        if self.synthetic:self._fixture()

    def _fixture(self):
        rt=git_trust.original()
        rt.need(self.repo.parent.name.startswith('SYNTHETIC-') and
                any(p in self.repo.parents for p in (Path('/tmp'),Path('/var/tmp'))),
                'GIT_ROUTE_NATIVE_LOCKED')
        row=self.repo.parent.stat()
        rt.need(row.st_uid==os.geteuid() and stat.S_IMODE(row.st_mode)&0o077==0 and
                (self.repo/'.R14-SYNTHETIC-SANDBOX').read_bytes()==b'SYNTHETIC\n',
                'GIT_ROUTE_PRIVATE_FIXTURE_REQUIRED')
        self.trust._runner._physical_scope()

    def _request(self, argv):
        raw=tuple(argv)
        # The phase rollback refresh is an exact synthetic-only operation without
        # a path update operand. Reuse original request metadata/closure.
        refresh=('git','update-index','--refresh')
        if self.synthetic and raw==refresh:
            request=self.trust.build_child_request(('git','merge','--ff-only',self.trust._runner.target))
            return request._replace(argv=(*request.argv[:-3],*refresh[1:]))
        prefix=('/usr/bin/git','-c','core.fsmonitor=false','-c','diff.autoRefreshIndex=false')
        if raw[:5]==prefix:
            git_trust.original().need(self.synthetic,'NATIVE_PHASE_GIT_PREFIX_LOCKED')
            raw=('/usr/bin/git','-c','core.fsmonitor=false',*raw[5:])
        return self.trust.build_child_request(raw)

    def runner(self, argv, *, cwd):
        rt=git_trust.original()
        rt.need(Path(cwd)==self.repo,'GIT_ROUTE_ROOT_DRIFT')
        # Exact closed argv, physical root, .git and local config are checked at
        # every call, including every collector read and recovery operation.
        request=self._request(argv)
        rt.need(request.argv[0]=='/usr/bin/git','GIT_ROUTE_GIT_ONLY')
        if not self.synthetic:
            return self.trust.run(argv)
        self._fixture()
        command=(request.argv[0],'-c','diff.autoRefreshIndex=false',*request.argv[1:])
        value=subprocess.run(command,cwd=request.cwd,env=dict(request.env),
            shell=False,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,timeout=90,close_fds=True)
        self._request(argv)
        return value

    def bind_backend(self,backend):
        rt=git_trust.original()
        rt.need(backend.p.root==self.repo,'GIT_ROUTE_ROOT_DRIFT')
        rt.need(not self.synthetic or backend.p.synthetic is True,'GIT_ROUTE_NATIVE_LOCKED')
        if id(backend) in self._backends:return
        delegate=backend.runner
        def dispatch(args,*,cwd):
            rt.need(backend.p.root==self.repo and Path(cwd)==self.repo,'GIT_ROUTE_ROOT_DRIFT')
            if args[0] in ('git','/usr/bin/git'):return self.runner(args,cwd=cwd)
            return delegate(args,cwd=cwd)
        backend.runner=dispatch;self._backends[id(backend)]=backend

    def bind_collector(self,collector):
        rt=git_trust.original()
        rt.need(collector.repo==self.repo,'GIT_ROUTE_ROOT_DRIFT')
        rt.need(not self.synthetic or collector.native is False,'GIT_ROUTE_NATIVE_LOCKED')
        if id(collector) in self._collectors:return
        delegate=collector.execute
        def dispatch(args,drop=True):
            rt.need(collector.repo==self.repo,'GIT_ROUTE_ROOT_DRIFT')
            if args[0] not in ('git','/usr/bin/git'):return delegate(args,drop=drop)
            request=self._request(args)
            rt.need(not request.mutation,'COLLECTOR_GIT_MUTATION_LOCKED')
            kinds=('git-head','git-origin','git-status','git-index','git-staged',
                   'git-unstaged','git-tracked','git-tree','git-ignored','git-untracked')
            allowed={collector.command(kind) for kind in kinds}
            raw=tuple(args)
            if len(raw)==5 and raw[:4]==('/usr/bin/git','merge-base','--is-ancestor','HEAD') and re.fullmatch('[a-f0-9]{40}',raw[4]):
                allowed.add(collector.command('git-ancestor',raw[4]))
            if len(raw)==4 and raw[:3]==('/usr/bin/git','cat-file','blob') and re.fullmatch('[a-f0-9]{40}',raw[3]):
                allowed.add(collector.command('git-blob',raw[3]))
            rt.need(raw in allowed,'COLLECTOR_GIT_COMMAND_NOT_CLOSED')
            result=self.runner(args,cwd=collector.repo)
            rt.need(result.returncode==0,'COMMAND_READER_FAILED')
            return result.stdout
        collector.execute=dispatch;self._collectors[id(collector)]=collector
