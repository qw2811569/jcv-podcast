"""R18 constructor/current-round delta over the bounded add/delete journal."""
import importlib.util
from pathlib import Path
import sys

name = '_r18_composed_journal_original'
path = Path(__file__).resolve().parent.parent/'friday-r18-paths/journal.py'
if name not in sys.modules:
    spec = importlib.util.spec_from_file_location(name,path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
original = sys.modules[name]

class PhaseJournal(original.PhaseJournal):
    def __init__(self,*args,budgets=(),**kwargs):
        supplier = budgets if callable(budgets) else None
        super().__init__(*args,budgets=() if supplier else budgets,**kwargs)
        if supplier is not None:
            self.budgets = supplier

    def restore_barrier(self):
        authorization=self.barrier()
        original.need(type(authorization) is dict and set(authorization)=={'round','runAllowed','leaseHeld','state'} and
             authorization['round']=='R18' and authorization['runAllowed'] is True and
             authorization['leaseHeld'] is True and authorization['state']=='OWNED',
             'PHASE_AUTHORIZATION_LOST')
